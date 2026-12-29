// Rolls an adversary's rating. The GM pays Woe for bonus dice, and the card goes to chat.
import { POWER_TAGS } from "./adversary-model.mjs";
import { MAX_DICE, findDiceProblem, versusOutcomes } from "./adversary-rules.mjs";
import { cardData, rollDice } from "./card.mjs";
import { MAX_TAGS, countModifiers, freeDice, impedeModifier, modifierChoices, postCard, readTurn, turnContext, watchAuto, watchModifiers, watchTags, whole } from "./roll.mjs";
import { DIFFICULTIES } from "./roll-rules.mjs";
import { SCENE_CHANGED } from "./scene-list.mjs";
import { TOTALS_CHANGED, changeTotals, getTotals } from "./shared-totals.mjs";
import { say, signed } from "./words.mjs";

const TEMPLATES = "systems/syntyche-2d12/templates";
const VERSUS = "versus";
const { renderTemplate } = foundry.applications.handlebars;

/**
 * Ask for the roll's details, pay for its bonus dice, then roll. Nothing happens if the GM closes the window.
 * For a roll in the conflict window, "turn" says which action it is for. Returns the chat message, if there was a roll.
 */
export async function rollRating(actor, id, turn = null) {
  if (actor.system.ratings[id] === null) return void ui.notifications.warn(say("Adversary.NoRating", { rating: say(`Rating.${id}`) }));
  const answers = await askForRoll(actor, id, turn);
  if (!answers) return;
  if (turn && !turn.isOpen()) return void ui.notifications.warn(say("Conflict.TooLate"));
  const dice = readDice(answers);
  const problem = findProblem(dice, answers.auto ? 0 : freeDice(turn));
  if (problem) return void ui.notifications.warn(problem);
  if (dice.bought && !await changeTotals({ add: { woe: -dice.bought } })) return;
  return makeRoll(actor, id, answers, dice, turn);
}

/** The conflict window can replace the sheet's rating, such as for a Desperate boss. */
const ratingFor = (actor, id, turn) => turn?.rating ?? actor.system.ratings[id];

const readDice = answers => answers.auto ? { bought: 0, free: 0 } : ({ bought: whole(answers.bought, 0, MAX_DICE), free: whole(answers.free, 0, MAX_DICE) });

/** Say why the roll can't go ahead, or return null. */
function findProblem({ bought, free }, position) {
  const problem = findDiceProblem({ bought, free: free + position, woe: getTotals().woe });
  return problem && say(`Adversary.${problem.reason}`, problem);
}

async function askForRoll(actor, id, turn) {
  const { powerTags, otherNote } = actor.system;
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/adversary-roll-window.hbs`, {
    versus: VERSUS,
    turn: turnContext(turn),
    phase: turn?.note,
    note: id === "other" ? otherNote : "",
    difficulties: Object.entries(DIFFICULTIES).map(([key, target]) => ({
      target, label: `${say(`Difficulty.${key}`)} ${target}`, selected: key === "standard"
    })),
    ...modifierChoices(actor),
    tags: POWER_TAGS.map(tag => ({ id: tag, ...powerTags[tag] })).filter(tag => tag.name)
  });

  let refresh = () => {};
  const watching = [TOTALS_CHANGED, SCENE_CHANGED, "updateActor"].map(name => [name, Hooks.on(name, () => refresh())]);
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: `${actor.name}: ${say("Roll.Title", { skill: say(`Rating.${id}`), rating: signed(ratingFor(actor, id, turn)) })}` },
    position: { width: 460 },
    content,
    ok: { action: "ok", label: say("Roll.Button"), icon: "fa-solid fa-dice" },
    rejectClose: false,
    render: (event, dialog) => {
      const checks = [watchAuto(dialog.element), watchDice(dialog.element, freeDice(turn)), watchModifiers(dialog.element, actor), watchTags(dialog.element)];
      refresh = () => checks.forEach(check => check());
      refresh();
    }
  });
  for (const [name, hook] of watching) Hooks.off(name, hook);
  return answers;
}

/** Say if there are too many dice or too little Woe, and lock the Roll button. Returns the function that checks again. */
function watchDice(element, position) {
  const inputs = [...element.querySelectorAll("[name=bought], [name=free]")];
  const message = element.querySelector(".problem");
  const button = element.querySelector("[data-action=ok]");
  const auto = element.querySelector("[name=auto]");
  const update = () => {
    const problem = findProblem(readDice({ auto: auto?.checked, ...Object.fromEntries(inputs.map(input => [input.name, input.value])) }), auto?.checked ? 0 : position);
    message.textContent = problem ?? "";
    message.hidden = !problem;
    if (button) button.disabled = !!problem;
    element.querySelector(".woe-left").textContent = say("Adversary.WoeLeft", { woe: getTotals().woe });
  };
  for (const input of [...inputs, auto].filter(Boolean)) input.addEventListener("change", update);
  return update;
}

async function makeRoll(actor, id, answers, { bought, free }, turn) {
  const { powerTags } = actor.system;
  const label = say(`Rating.${id}`);
  const modifiers = [
    [label, ratingFor(actor, id, turn)],
    ...countModifiers(actor, answers).map(({ name, value }) => [name, value]),
    ...impedeModifier(turn),
    [say("Roll.OtherModifier"), whole(answers.otherModifier, -99, 99)]
  ];
  const modifier = modifiers.reduce((total, [, value]) => total + value, 0);
  const extra = turn && readTurn(answers);
  const auto = (extra?.auto ?? null) !== null;
  const position = auto ? 0 : freeDice(turn);
  const { rolls, dice } = await rollDice({ bonusDice: bought + free + position, modifier, risky: 0, auto });
  // Players may not have found these tags yet, so the card counts them and doesn't name them.
  const tags = POWER_TAGS.filter(tag => answers[tag] && powerTags[tag].name && !powerTags[tag].suppressed).slice(0, MAX_TAGS).length;

  const versus = !turn && answers.difficulty === VERSUS;
  const difficulty = Number(answers.difficulty) || DIFFICULTIES.standard;
  const card = {
    actor: actor.uuid, adversary: true,
    heading: turn ? `${actor.name}: ${label}` : say(versus ? "Adversary.VersusHeading" : "Card.Heading", { skill: label, difficulty }),
    difficulty, risky: 0, modifier, dice, tags, tagsUsed: [],
    modifiers: modifiers.filter(([, value], index) => index === 0 || value).map(([name, value]) => `${name} ${signed(value)}`),
    costs: [
      bought && say("Adversary.PaidDice", { dice: bought, woe: bought }), free && say("Adversary.FreeDice", { dice: free }), position && say("Marker.UsedPosition")
    ].filter(Boolean),
    bonus: { effort: 0, weal: 0, woe: 0, help: 0, specialisation: 0 },
    dry: [], dryOwed: [], helpers: 0, invokes: 0, complications: [], effects: [], power: { effort: 0, weal: 0, burned: 0 }, banked: null,
    ...(versus && { versus, against: null, compare: compareNotes(dice, tags) }),
    ...(turn && { auto: extra.auto, otherPower: extra.otherPower, conflict: turn.place, against: null, committed: null, over: false })
  };
  return postCard(actor, { ...await cardData(card), rolls, sound: CONFIG.sounds.dice });
}

/** What a versus roll would mean, shown until the GM types the other side's total. */
function compareNotes({ complication, others }, tags) {
  const { win, loss } = versusOutcomes({ complication, other: Math.max(...others) });
  const power = 1 + tags + (win === "criticalSuccess" ? 1 : 0);
  return [say("Adversary.Win", { outcome: say(`Outcome.${win}`), power }), say("Adversary.Loss", { outcome: say(`Outcome.${loss}`) }), say("Adversary.Tie")];
}
