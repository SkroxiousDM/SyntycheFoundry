// Opens the roll window, pays for bonus dice, rolls and posts the result to chat.
import { cardData, dryNote, rollDice } from "./card.mjs";
import { POOLS, SKILLS, TAGS } from "./data-models.mjs";
import { statusName, statusValue } from "./lists.mjs";
import { IMPEDE, POSITION_DICE } from "./effect-rules.mjs";
import { BONUS_SOURCES, DIFFICULTIES, MAX_BONUS_DICE, effortCost, findShortage, sharedCost } from "./roll-rules.mjs";
import { effortEdgeOf, isStealthHarder, usedGear } from "./gear-rules.mjs";
import { skillsFor } from "./conflict-rules.mjs";
import { ROTE_DICE, SCOPES, SPELL_POOL, SPELL_PRICE, pointsForEffort } from "./spell-rules.mjs";
import { magicRisk, spellName } from "./spell-settings.mjs";
import { SCENE_CHANGED, activeConditions } from "./scene-list.mjs";
import { changeTotals, getTotals, TOTALS_CHANGED } from "./shared-totals.mjs";
import { levelOf, pickModifiers } from "./track-rules.mjs";
import { say, signed } from "./words.mjs";

const TEMPLATES = "systems/syntyche-2d12/templates";
/** The most tags that can add Power to one roll (Core Rules §3.4). */
export const MAX_TAGS = 2;
const { renderTemplate } = foundry.applications.handlebars;

/** Read a whole number from the roll window, kept between two limits. An empty box counts as 0. */
export const whole = (value, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(value) || 0)));

/**
 * Ask for the roll's details, pay for its bonus dice, then roll. Nothing happens if the player closes the window.
 * For a roll in the conflict window, "turn" says which action it is for, and the player picks the skill in the roll window.
 * For a roll that treats someone, "treat" is what its card saves about the patient. See treat.mjs.
 * For a roll that casts a spell, "spell" is what planSpell in spell-rules.mjs returns.
 * @returns {Promise<object|undefined>} The chat message, if there was a roll.
 */
export async function rollSkill(actor, fixedSkill, turn = null, treat = null, spell = null) {
  const answers = await askForRoll(actor, fixedSkill, turn, spell ? SCOPES[spell.scope] : treat?.difficulty, spell);
  if (!answers) return;
  const skill = turn ? answers.skill : fixedSkill;
  if (turn && !(skill in SKILLS)) return;
  // Foundry leaves locked boxes out of the answers, and an automatic success locks the pool menu.
  answers.pool ??= SKILLS[skill];
  // The conflict can move on while the window is open. Check before anything is paid.
  if (turn && !turn.isOpen()) return void ui.notifications.warn(say("Conflict.TooLate"));
  const bonus = countBonusDice(answers, dicePlaces(turn, spell));
  const problem = findProblem(actor, bonus, answers, spell);
  if (problem) return void ui.notifications.warn(problem);
  if (await payForRoll(actor, bonus, answers, spell)) return makeRoll(actor, skill, answers, bonus, turn, treat, spell);
}

/** Say why the roll can't go ahead, or return null. */
function findProblem(actor, bonus, { pool, secondDie }, spell) {
  const { effortLevel, pools } = actor.system;
  if (spell && pools[SPELL_POOL].value < SPELL_PRICE) return say("Spell.NoPneuma");
  const shortage = findShortage({
    bonus, effortLevel, secondDie, edge: effortEdgeOf(actor.system, pool), points: pointsForEffort(pools[pool].value, pool, spell), weal: getTotals().weal
  });
  if (shortage?.reason === "pool" && spell && pool === SPELL_POOL) return say("Spell.EffortShort");
  if (shortage) return say(`Shortage.${shortage.reason}`, { ...shortage, pool: say(`Pool.${pool}`) });
  if ((bonus.weal || bonus.woe) && !game.users.activeGM) return say("Totals.NoGM");
  return null;
}

/** What the roll takes from each pool: Effort, and the price of a spell. */
function poolCosts(actor, bonus, pool, spell) {
  const costs = { [pool]: effortCost(effortEdgeOf(actor.system, pool)) * bonus.effort };
  if (spell) costs[SPELL_POOL] = (costs[SPELL_POOL] ?? 0) + SPELL_PRICE;
  return Object.entries(costs).filter(([, points]) => points > 0);
}

/** Take the points for Effort, a spell, and Weal and Woe dice. Returns false if they couldn't be paid. */
async function payForRoll(actor, bonus, { pool, secondDie }, spell) {
  const { weal, woe } = sharedCost(bonus, secondDie);
  if ((bonus.weal || bonus.woe) && !await changeTotals({ add: { weal: -weal, woe } })) return false;
  const costs = poolCosts(actor, bonus, pool, spell).map(([id, points]) => [`system.pools.${id}.value`, actor.system.pools[id].value - points]);
  if (costs.length) await actor.update(Object.fromEntries(costs));
  return true;
}

/** The skills for an action in a conflict. The book's come first, and the highest of them starts selected. A spell always uses Arcana. */
function skillChoices(actor, { type, place }, spell) {
  const { skills } = actor.system;
  if (spell) return { first: "arcana", groups: [{ label: say("Setup.BookSkills"), choices: [{ id: "arcana", label: `${say("Skill.arcana")} ${signed(skills.arcana)}`, selected: true }] }] };
  const book = skillsFor(type, place.action, skills);
  const others = Object.keys(SKILLS).filter(id => !book.includes(id)).sort((one, other) => skills[other] - skills[one]);
  const first = book[0] ?? others[0];
  const choices = ids => ids.map(id => ({ id, label: `${say(`Skill.${id}`)} ${signed(skills[id])}`, selected: id === first }));
  const groups = [{ label: say("Setup.BookSkills"), choices: choices(book) }, { label: say("Setup.OtherSkills"), choices: choices(others) }];
  return { first, groups: groups.filter(group => group.choices.length) };
}

/** What the conflict window's rolls add to a roll window. */
export const turnContext = turn => turn && { versus: turn.place.result === "versus", carried: carriedLabels(turn.carried).join(" ") };

/** Say what Impede and Gain Position do to an action. */
export function carriedLabels(carried) {
  return [carried?.impede && say("Marker.OnImpede", { value: signed(IMPEDE) }), carried?.position && say("Marker.OnPosition", { dice: POSITION_DICE })].filter(Boolean);
}

/** The die from Gain Position counts towards the most a roll can have. */
export const freeDice = turn => (turn?.carried?.position ? POSITION_DICE : 0);
const roteDice = spell => (spell?.rote ? ROTE_DICE : 0);
const dicePlaces = (turn, spell) => MAX_BONUS_DICE - freeDice(turn) - roteDice(spell);
/** A spell's Element is always one of the tags (Module G.4). */
const tagPlaces = spell => MAX_TAGS - (spell ? 1 : 0);

/** Impede changes the total along with any status or Condition. */
export const impedeModifier = turn => (turn?.carried?.impede ? [[say("Marker.impede"), IMPEDE]] : []);

/** The extra answers from the conflict window's rolls. An automatic success replaces the dice with its listed Power. */
export function readTurn(answers) {
  return {
    auto: answers.auto ? whole(answers.listed, 0, 99) : null,
    weaknesses: whole(answers.weaknesses, 0, 99),
    otherPower: whole(answers.otherPower, 0, 99)
  };
}

/** Lock the parts that an automatic success doesn't use. Returns the function that checks again. */
export function watchAuto(element) {
  const auto = element.querySelector("[name=auto]");
  const update = () => {
    if (!auto) return;
    for (const part of element.querySelectorAll(".dice-only")) part.disabled = auto.checked;
    element.querySelector("[name=listed]").disabled = !auto.checked;
  };
  auto?.addEventListener("change", update);
  return update;
}

const turnTitle = (actor, { place }) => `${actor.name}: ${say(`Rating.${place.action}`)}`;

/** What the roll window says about a spell. */
function spellContext(actor, spell) {
  return spell && {
    name: spellName(spell), risky: magicRisk(),
    dangers: say(spell.dangers.length > 1 ? "Spell.DangersNote" : "Spell.DangerNote", { text: spell.dangers.map(id => say(`Spell.danger.${id}`)).join(", ") }),
    hints: [
      say("Spell.Price", { points: actor.system.pools[SPELL_POOL].value }),
      say("Spell.TagHint", { element: say(`Spell.element.${spell.element}`) }),
      spell.rote && say("Spell.RoteHint")
    ].filter(Boolean)
  };
}

/** A spell's Difficulties are named by scope, except in a conflict, where scope doesn't change them (Module G.4). */
function difficultyLabel(id, spell) {
  const label = `${say(`Difficulty.${id}`)} ${DIFFICULTIES[id]}`;
  const scope = spell && Object.keys(SCOPES).find(key => SCOPES[key] === id);
  return scope ? say("Spell.ScopeDifficulty", { scope: say(`Spell.Scope.${scope}`), difficulty: label }) : label;
}

async function askForRoll(actor, fixedSkill, turn, difficulty = "standard", spell = null) {
  const choices = turn && skillChoices(actor, turn, spell);
  const skill = choices?.first ?? fixedSkill;
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/roll-window.hbs`, {
    turn: turnContext(turn),
    skills: choices?.groups,
    difficulties: Object.entries(DIFFICULTIES).map(([id, target]) => ({
      target, label: difficultyLabel(id, turn ? null : spell), selected: id === (turn ? "standard" : difficulty)
    })),
    spell: spellContext(actor, spell),
    otherTags: tagPlaces(spell),
    pools: POOLS.map(id => ({
      id,
      label: say("Roll.PoolChoice", { pool: say(`Pool.${id}`), cost: effortCost(effortEdgeOf(actor.system, id)), points: actor.system.pools[id].value }),
      selected: id === SKILLS[skill]
    })),
    sources: Object.entries(BONUS_SOURCES).map(([id, most]) => ({
      id, label: say(`Bonus.${id}`), hint: say(`BonusHint.${id}`),
      boxes: Array.from({ length: most }, (_, index) => `${id}${index + 1}`)
    })),
    ...modifierChoices(actor),
    tags: TAGS.map(id => ({ id, ...actor.system.tags[id] })).filter(tag => tag.name),
    gear: (actor.system.gear ?? []).filter(item => item.name)
  });

  let refresh = () => {};
  const watching = [TOTALS_CHANGED, SCENE_CHANGED, "updateActor"].map(name => [name, Hooks.on(name, () => refresh())]);
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: turn ? turnTitle(actor, turn) : spell ? say("Spell.RollTitle", { name: spellName(spell), rating: signed(actor.system.skills.arcana) }) : say("Roll.Title", { skill: say(`Skill.${skill}`), rating: signed(actor.system.skills[skill]) }) },
    position: { width: 460 },
    content,
    ok: { action: "ok", label: say("Roll.Button"), icon: "fa-solid fa-dice" },
    rejectClose: false,
    render: (event, dialog) => {
      const picker = dialog.element.querySelector("select[name=skill]");
      picker?.addEventListener("change", () => {
        const pool = dialog.element.querySelector("[name=pool]");
        pool.value = SKILLS[picker.value];
        pool.dispatchEvent(new Event("change"));
      });
      const checks = [watchAuto(dialog.element), watchBonusDice(dialog.element, actor, dicePlaces(turn, spell), spell), watchModifiers(dialog.element, actor), watchTags(dialog.element, tagPlaces(spell)), watchSpecialisations(dialog.element, actor, skill), watchLoad(dialog.element, actor, skill)];
      refresh = () => checks.forEach(check => check());
      refresh();
    }
  });
  for (const [name, id] of watching) Hooks.off(name, id);
  return answers;
}

const NO_DICE = Object.fromEntries(Object.keys(BONUS_SOURCES).map(id => [id, 0]));

/**
 * Once every bonus die the roll has room for is ticked, lock the boxes that are left. For one Weal die and one Woe die, ask which pays 2. If
 * the ticked dice can't be paid for, say why and lock the Roll button. Returns the function that checks again.
 */
function watchBonusDice(element, actor, most, spell) {
  const boxes = [...element.querySelectorAll(".bonus-dice input")];
  const pool = element.querySelector("[name=pool]");
  const secondDie = element.querySelector("[name=secondDie]");
  const message = element.querySelector(".problem");
  const button = element.querySelector("[data-action=ok]");
  const auto = element.querySelector("[name=auto]");
  const update = () => {
    const full = boxes.filter(box => box.checked).length >= most;
    for (const box of boxes) box.disabled = full && !box.checked;
    const bonus = countBonusDice(Object.fromEntries(boxes.map(box => [box.name, box.checked])), most);
    secondDie.closest(".row").hidden = !(bonus.weal && bonus.woe);
    // An automatic success has no dice to pay for, but a spell still has its price.
    const problem = findProblem(actor, auto?.checked ? NO_DICE : bonus, { pool: pool.value, secondDie: secondDie.value }, spell);
    message.textContent = problem ?? "";
    message.hidden = !problem;
    if (button) button.disabled = !!problem;
  };
  for (const input of [...boxes, pool, secondDie, auto].filter(Boolean)) input.addEventListener("change", update);
  return update;
}

/**
 * List the Conditions that apply, and show what counts on the roll. Returns the function that does both again. A Condition's row is kept
 * while its scene isn't active, so its answer is still there if the scene comes back.
 */
export function watchModifiers(element, actor) {
  const place = element.querySelector(".conditions");
  const line = element.querySelector(".counted");
  const rows = new Map();
  let shown = null;
  const count = () => {
    const inputs = [...element.querySelectorAll("[name^=status-], [name^=condition-]")];
    const answers = Object.fromEntries(inputs.map(input => [input.name, input.type === "checkbox" ? input.checked : input.value]));
    const counted = countModifiers(actor, answers).map(({ name, value }) => `${name} ${signed(value)}`);
    line.textContent = counted.length ? say("Roll.Counted", { list: counted.join(", ") }) : "";
  };
  const update = () => {
    const conditions = activeConditions();
    const now = JSON.stringify(conditions);
    // Moving a row takes the keyboard away from it, so leave the rows alone unless something changed.
    if (now !== shown) {
      shown = now;
      place.replaceChildren(...conditions.map(condition => {
        if (!rows.has(condition.id)) rows.set(condition.id, conditionRow(condition.id, count));
        const row = rows.get(condition.id);
        row.querySelector("span").replaceChildren(`${condition.name} ${levelOf(condition.marks)} `, make("small", condition.scope));
        return row;
      }));
      if (!conditions.length) place.append(make("small", say("Roll.NoConditions")));
    }
    count();
  };
  for (const input of element.querySelectorAll("[name^=status-]")) input.addEventListener("change", count);
  return update;
}

/** Name the character's Specialisations in the chosen skill beside their die. The player decides whether one fits, so the die isn't ticked for them. */
export function watchSpecialisations(element, actor, fixedSkill) {
  const line = element.querySelector("[data-names=specialisation]");
  const picker = element.querySelector("select[name=skill]");
  const update = () => {
    const names = (actor.system.specialisations ?? []).filter(({ skill }) => skill === (picker?.value ?? fixedSkill)).map(({ name }) => name);
    line.textContent = names.length ? say("Specialisation.Yours", { list: names.join(", ") }) : "";
  };
  picker?.addEventListener("change", update);
  return update;
}

/** Remind the player what a heavy load does to Stealth. The GM still sets the Difficulty, and a versus has none. */
export function watchLoad(element, actor, fixedSkill) {
  const line = element.querySelector(".heavy-load");
  const picker = element.querySelector("select[name=skill]");
  const update = () => {
    if (line) line.hidden = !isStealthHarder(actor.system, picker?.value ?? fixedSkill);
  };
  picker?.addEventListener("change", update);
  return update;
}

const make = (tag, text = "") => Object.assign(document.createElement(tag), { textContent: text });

/** One Condition's row, with the menu that says whether it helps or hinders. */
function conditionRow(id, onChange) {
  const row = Object.assign(make("label"), { className: "row" });
  const menu = Object.assign(make("select"), { className: "short", name: `condition-${id}` });
  for (const [value, label] of [["", "Roll.NoEffect"], ["helps", "Roll.Helps"], ["hinders", "Roll.Hinders"]]) menu.append(Object.assign(make("option", say(label)), { value }));
  menu.addEventListener("change", onChange);
  row.append(make("span"), menu);
  return row;
}

/** Once two tags count, or as many as there is room for, lock the boxes that are left. Burned tags are always locked. An adversary has no box for other tags. */
export function watchTags(element, most = MAX_TAGS) {
  const boxes = [...element.querySelectorAll(".tag-choices [type=checkbox]:not([disabled])")];
  const other = element.querySelector("[name=otherTags]");
  const update = () => {
    const full = boxes.filter(box => box.checked).length + whole(other?.value, 0, most) >= most;
    for (const box of boxes) box.disabled = full && !box.checked;
  };
  for (const input of [...boxes, other].filter(Boolean)) input.addEventListener("change", update);
  return update;
}

/** The highest helpful and harmful status, then the highest helpful and harmful Condition, from those the player chose. */
export function countModifiers(actor, answers) {
  const statuses = actor.system.statuses.filter(({ id }) => answers[`status-${id}`]).map(status => ({ name: status.name, value: statusValue(status) }));
  const signs = { helps: 1, hinders: -1 };
  const conditions = activeConditions().map(({ id, name, marks }) => ({ name, value: levelOf(marks) * (signs[answers[`condition-${id}`]] ?? 0) }));
  return [...pickModifiers(statuses), ...pickModifiers(conditions)];
}

/** The statuses a roll window lists. watchModifiers adds the Conditions, because they change with the scene. */
export function modifierChoices(actor) {
  return {
    statuses: actor.system.statuses.map(status => ({ id: status.id, label: statusName(status), scope: status.scope }))
  };
}

/** Post a card to chat and return its message, following the player's chat setting. "ic" is for speech, so a card made in that mode is public. */
export async function postCard(actor, data) {
  const ChatMessage = getDocumentClass("ChatMessage");
  const mode = game.settings.get("core", "messageMode");
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), ...data }, { messageMode: mode === "ic" ? "public" : mode });
}

async function makeRoll(actor, skill, answers, bonus, turn, treat, spell) {
  const extra = turn && readTurn(answers);
  const auto = (extra?.auto ?? null) !== null;
  const modifiers = [
    [say(`Skill.${skill}`), actor.system.skills[skill]],
    ...countModifiers(actor, answers).map(({ name, value }) => [name, value]),
    ...impedeModifier(turn),
    [say("Roll.OtherModifier"), whole(answers.otherModifier, -99, 99)]
  ];
  const modifier = modifiers.reduce((total, [, value]) => total + value, 0);
  const position = auto ? 0 : freeDice(turn);
  const rote = auto ? 0 : roteDice(spell);
  const bonusDice = Object.values(bonus).reduce((total, dice) => total + dice, position + rote);
  const risky = whole(answers.risky, 0, 3);
  const { rolls, dice } = await rollDice({ bonusDice, modifier, risky, auto });

  // A versus has no Difficulty. If the other side's action is lost, the roll is against this one.
  const difficulty = Number(answers.difficulty) || DIFFICULTIES.standard;
  const tagsUsed = TAGS.filter(id => answers[id] && actor.system.tags[id].name && !actor.system.tags[id].burned && !actor.system.tags[id].suppressed).slice(0, tagPlaces(spell));
  const gearUsed = usedGear(actor.system.gear, answers, tagPlaces(spell) - tagsUsed.length);
  const dry = runDry(actor, poolCosts(actor, bonus, answers.pool, spell));
  const card = {
    actor: actor.uuid,
    heading: headingFor({ actor, skill, turn, auto, spell, difficulty }),
    difficulty, risky, modifier, bonus, dice,
    tags: Math.min(MAX_TAGS, tagsUsed.length + gearUsed.length + whole(answers.otherTags, 0, tagPlaces(spell)) + (spell ? 1 : 0)),
    tagsUsed, // These can't also be burned on this roll.
    tagNames: [...(spell ? [say("Spell.ElementTag", { element: say(`Spell.element.${spell.element}`) })] : []), ...tagsUsed.map(id => actor.system.tags[id].name), ...gearUsed.map(({ name }) => name)].join(", "),
    modifiers: modifiers.filter(([, value], index) => index === 0 || value).map(([label, value]) => `${label} ${signed(value)}`),
    pool: answers.pool,
    costs: [...(spell ? [say("Spell.Paid")] : []), ...(rote ? [say("Spell.RoteDie")] : []), ...(position ? [say("Marker.UsedPosition")] : []), ...bonusDiceCosts(bonus, actor, answers)],
    dry: dry.map(pool => dryNote(actor.name, pool)),
    dryOwed: dry.map(pool => ({ actor: actor.uuid, pool })), // Running-dry statuses still to record.
    helpers: 0, // Bonus dice from Help that allies have paid for.
    invokes: 0, // Times an Invoke has added +2.
    complications: [],
    effects: [], // Effects bought with Power. See effect-rules.mjs.
    power: { effort: 0, weal: 0, burned: 0 }, // Power bought after the roll, or gained by burning tags.
    banked: null, // Power turned into Weal. Any number here means the card is finished.
    ...(treat && { treat }),
    ...(spell && { spell }),
    ...(turn && { ...extra, conflict: turn.place, against: null, committed: null, over: false })
  };

  return postCard(actor, { ...await cardData(card), rolls, sound: CONFIG.sounds.dice });
}

function headingFor({ actor, skill, turn, auto, spell, difficulty }) {
  if (turn) {
    const title = `${turnTitle(actor, turn)}${auto ? "" : ` (${say(`Skill.${skill}`)})`}`;
    return spell ? say("Spell.TurnHeading", { title, name: spellName(spell) }) : title;
  }
  return spell ? say("Spell.Heading", { name: spellName(spell), difficulty }) : say("Card.Heading", { skill: say(`Skill.${skill}`), difficulty });
}

/** Count the ticked boxes for each source, never going past the dice there is room for. An automatic success has none. */
function countBonusDice(answers, most) {
  let left = answers.auto ? 0 : most;
  const bonus = {};
  for (const [id, most] of Object.entries(BONUS_SOURCES)) {
    let dice = 0;
    for (let box = 1; box <= most; box++) if (answers[`${id}${box}`]) dice++;
    bonus[id] = Math.min(dice, left);
    left -= bonus[id];
  }
  return bonus;
}

/** Say what was paid for each bonus die. An ally pays for Help from the chat card. */
function bonusDiceCosts(bonus, actor, { pool, secondDie }) {
  const each = effortCost(effortEdgeOf(actor.system, pool));
  const { weal, woe } = sharedCost(bonus, secondDie);
  const costs = {
    effort: { points: each * bonus.effort, pool: say(`Pool.${pool}`) },
    weal: { points: weal },
    woe: { points: woe },
    specialisation: {}
  };
  return Object.keys(bonus).filter(id => bonus[id] && costs[id]).map(id => say(`Cost.${id}`, { dice: bonus[id], ...costs[id] }));
}

/** Spending a pool's last points on Effort or a spell makes the character run dry (Core Rules §6.1). Lists the pools that did. */
const runDry = (actor, costs) => costs.map(([pool]) => pool).filter(pool => actor.system.pools[pool].value === 0);
