// The window that spends 6 XP on an Advance (Core Rules §12.2). The rules are in advance-rules.mjs.
import { ABILITY_TEMPLATE, abilityView, heldEntries } from "./abilities.mjs";
import { specialisationName } from "./advance-lists.mjs";
import { OPTIONS, listOptions, planAdvance } from "./advance-rules.mjs";
import { scarName } from "./scars.mjs";
import { ADVANCE_COST } from "./session-rules.mjs";
import { PARTS, readSpells } from "./spell-rules.mjs";
import { spellName, spellcraftOn } from "./spell-settings.mjs";
import { say, signed } from "./words.mjs";

const TEMPLATES = "systems/syntyche-2d12/templates";
const { renderTemplate } = foundry.applications.handlebars;

/** Characters with this window open on this computer, so a double click can't open two. */
const busy = new Set();

const skillName = id => say(`Skill.${id}`);
const poolName = id => say(`Pool.${id}`);
const partName = (part, id) => say(`Spell.${part}.${id}`);
/** What advance-rules.mjs needs besides the character's saved data. */
const entriesFor = (actor, playbooks) => ({ ...heldEntries(actor), playbooks, spellcraft: spellcraftOn() });

/** Every Playbook in the system's own compendiums and those of the modules that are turned on. World compendiums are left out. */
export async function readPlaybooks() {
  const packs = game.packs.filter(({ documentName, metadata, visible, index }) =>
    documentName === "Item" && ["system", "module"].includes(metadata.packageType) && visible && index.some(({ type }) => type === "playbook"));
  const lists = await Promise.all(packs.map(async pack => {
    try {
      return await pack.getDocuments({ type: "playbook" });
    } catch (error) {
      console.error(error); // One broken compendium shouldn't stop an Advance that doesn't need it.
      return [];
    }
  }));
  return lists.flat();
}

/** What each choice says in the menu. */
const CHOICE = {
  skill: ({ id, from, to }) => say("Advance.Becomes", { name: skillName(id), from: signed(from), to: signed(to) }),
  specialisation: ({ id }, { skills }) => `${skillName(id)} ${signed(skills[id])}`,
  pool: ({ id, from, to }) => say("Advance.Becomes", { name: poolName(id), from, to }),
  edge: ({ id, from, to }) => say("Advance.Becomes", { name: poolName(id), from, to }),
  tag: ({ name }) => (name ? say("Advance.Rewrite", { name }) : say("Advance.EmptySlot")),
  scar({ id }, { scars }) {
    const scar = scars.find(entry => entry.id === id);
    return `${scarName(scar)} (${poolName(scar.pool)})`;
  },
  component: ({ part, component }) => partName(part, component),
  ability({ ability, cost, open }) {
    const { title } = abilityView(ability, "playbook");
    return !open ? say("Advance.TooDear", { name: title, cost }) : cost ? say("Advance.WithCost", { name: title, cost }) : title;
  }
};

/** The menu's choices, in groups. Veteran abilities have a group for each Playbook, and components one for each kind. */
function choiceGroups({ id, choices }, system, picked) {
  const groups = new Map();
  for (const choice of choices) {
    const label = choice.part ? say(`Spell.Parts.${choice.part}`) : choice.ability?.from ?? "";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push({ id: choice.id, open: choice.open, chosen: choice.id === picked, label: CHOICE[choice.ability ? "ability" : id](choice, system) });
  }
  return [...groups].map(([label, rows]) => ({ label, rows }));
}

/** Say one change from advance-rules.mjs in words. */
const CHANGE = {
  skill: ({ id, from, to }) => say("Advance.Becomes", { name: skillName(id), from: signed(from), to: signed(to) }),
  specialisation: ({ id, name }) => say("Advance.Change.specialisation", { name: specialisationName({ skill: id, name }) }),
  pool: ({ id, from, to }) => say("Advance.Change.pool", { name: poolName(id), from, to }),
  edge: ({ id, from, to }) => say("Advance.Change.edge", { name: poolName(id), from, to }),
  tagRewritten: ({ old, name }) => say("Advance.Change.tagRewritten", { old, name }),
  tagAdded: ({ name }) => say("Advance.Change.tagAdded", { name }),
  scar: ({ name }) => say("Advance.Change.scar", { name: scarName({ name }) }),
  quick: () => say("Advance.Change.quick"),
  refresh: ({ from, to }) => say("Advance.Becomes", { name: say("Sheet.Refresh"), from, to }),
  effort: ({ from, to }) => say("Advance.Becomes", { name: say("Sheet.EffortLevel"), from, to }),
  ability: ({ name }) => say("Advance.Change.ability", { name }),
  component: ({ part, id }) => say("Advance.Change.component", { part: say(`Spell.Part.${part}`), name: partName(part, id) }),
  rote: ({ name, ...spell }) => say(spell.element && spell.art && spell.conduit ? "Advance.Change.rote" : "Advance.Change.roteLater", { name, spell: spellName(spell) }),
  veteran: ({ name, from }) => say("Advance.Change.veteran", { name, playbook: from }),
  tyche: ({ from, to }) => say("Advance.Change.tyche", { from, to })
};

/** The short words after the option's name in the history, such as "Craft +1". */
const DETAIL = {
  skill: ({ id, to }) => `${skillName(id)} ${signed(to)}`,
  specialisation: ({ id, name }) => specialisationName({ skill: id, name }),
  pool: ({ id, from, to }) => `${poolName(id)} ${signed(to - from)}`,
  edge: ({ id, to }) => `${poolName(id)} ${to}`,
  tagRewritten: ({ old, name }) => say("Advance.TagLine", { old, name }),
  tagAdded: ({ name }) => name,
  scar: ({ name }) => scarName({ name }),
  refresh: ({ to }) => String(to),
  component: ({ part, id }) => partName(part, id),
  ability: ({ name }) => name,
  veteran: ({ name, from }) => `${name} (${from})`
};

/** An Advance as the history and the card write it, such as "Skill: Craft +1". */
export function describeAdvance({ option, changes: [first] }) {
  const name = say(`Advance.Option.${option}`);
  const detail = DETAIL[first.kind]?.(first);
  return detail ? say("Advance.Text", { option: name, detail }) : name;
}

const describeChanges = ({ number, changes }, { xp }) => [
  ...changes.map(change => CHANGE[change.kind](change)),
  say("Advance.Becomes", { name: say("Belief.XP"), from: xp, to: xp - ADVANCE_COST }),
  say("Advance.Becomes", { name: say("Advance.Taken"), from: number - 1, to: number })
];

const NEEDS_WORDS = ["specialisation", "tag", "component"];
const REMINDERS = ["pool", "scar", "refresh", "component"];

/** Ask for the Advance, then save it and tell everyone. */
export async function takeAdvance(actor) {
  if (busy.has(actor.uuid)) return;
  if (actor._source.system.xp < ADVANCE_COST) return void ui.notifications.warn(say("Advance.Reason.xp"));
  busy.add(actor.uuid);
  try {
    const playbooks = await readPlaybooks();
    const work = answers => planAdvance(actor._source.system, entriesFor(actor, playbooks), answers);
    const chosen = await askAdvance(actor, playbooks, work);
    if (!chosen) return;
    // The sheet can change on another computer just before the player confirms. Save only what the window showed.
    const plan = work(chosen.answers);
    if (plan.problem || JSON.stringify(plan) !== JSON.stringify(chosen.plan)) return void ui.notifications.warn(say("Advance.Changed"));
    await save(actor, plan, chosen.answers.newId);
  } finally {
    busy.delete(actor.uuid);
  }
}

async function save(actor, plan, id) {
  const { system } = actor._source;
  const text = describeAdvance(plan);
  const changes = describeChanges(plan, system);
  await actor.update({ ...plan.update, "system.advances.history": [...system.advances?.history ?? [], { id, number: plan.number, text }] });
  const content = await renderTemplate(`${TEMPLATES}/advance-card.hbs`, {
    heading: say("Advance.CardHeading", { name: actor.name }), line: say("Advance.Line", { number: plan.number, text }), changes
  });
  const ChatMessage = getDocumentClass("ChatMessage");
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content }, { messageMode: "public" });
}

/** Menus for the other two parts of a new rote, from what the character knows. */
function restMenus(system, { choice, rest }) {
  const [part] = choice.split(".");
  if (!(part in PARTS)) return [];
  const spells = readSpells(system);
  return Object.keys(PARTS).filter(id => id !== part).map(id => ({
    name: `rest-${id}`, label: say(`Advance.Rest.${id}`), options: spells[PARTS[id]].map(value => ({ value, label: partName(id, value), selected: value === rest[id] }))
  }));
}

/** Everything templates/advance-window.hbs shows. */
async function windowContext(actor, playbooks, answers) {
  const { system } = actor._source;
  const taken = system.advances?.taken ?? 0;
  return {
    status: say("Advance.Status", { xp: system.xp, number: taken + 1 }),
    options: await Promise.all(listOptions(system, entriesFor(actor, playbooks)).map(async option => {
      const { id, reason, data, choices } = option;
      const chosen = !reason && id === answers.option;
      const ability = chosen && choices.find(choice => choice.id === answers.choice)?.ability;
      return {
        id, chosen,
        label: say(`Advance.Option.${id}`),
        gain: say(`Advance.Gain.${id}`),
        opens: OPTIONS[id] > 1 && reason !== "opens" ? say("Advance.From", { number: OPTIONS[id] }) : "",
        reason: reason && say(`Advance.Reason.${reason}`, data),
        choices: chosen && choices.length ? choiceGroups(option, system, answers.choice) : null,
        choiceLabel: chosen && choices.length ? say(`Advance.Pick.${id}`) : "",
        wordsLabel: chosen && NEEDS_WORDS.includes(id) ? say(`Advance.Words.${id}`) : "",
        words: answers.words,
        rest: chosen && id === "component" ? restMenus(system, answers) : [],
        reminder: chosen && REMINDERS.includes(id) ? say(`Advance.Reminder.${id}`) : "",
        ability: ability ? await renderTemplate(ABILITY_TEMPLATE, abilityView(ability, id.startsWith("focus") ? "focus" : "playbook")) : ""
      };
    }))
  };
}

/** Run the window. Returns the answers and the plan it showed, or undefined if it was closed. */
async function askAdvance(actor, playbooks, work) {
  const answers = { option: "", choice: "", words: "", rest: {}, newId: foundry.utils.randomID() };
  const content = document.createElement("div");
  content.innerHTML = '<div class="syntyche-advance"><div class="syntyche-roll"></div><div class="outcome" aria-live="polite"></div></div>';
  let plan, element, drawn = 0;

  const showOutcome = () => {
    plan = work(answers);
    const outcome = element.querySelector(".outcome");
    const line = Object.assign(document.createElement("strong"), { textContent: plan.problem ? say(`Advance.Reason.${plan.problem}`, plan.data) : say("Advance.Will") });
    const list = document.createElement("ul");
    for (const text of plan.problem ? [] : describeChanges(plan, actor._source.system)) list.append(Object.assign(document.createElement("li"), { textContent: text }));
    outcome.replaceChildren(line, ...(plan.problem ? [] : [list]));
    element.querySelector("[data-action=ok]").disabled = Boolean(plan.problem);
  };

  /** Draw the options again. The keyboard stays where it was. */
  const draw = async () => {
    const turn = ++drawn;
    const html = await renderTemplate(`${TEMPLATES}/advance-window.hbs`, await windowContext(actor, playbooks, answers));
    if (turn !== drawn) return; // Something newer is already being drawn.
    const body = element.querySelector(".syntyche-roll");
    const active = body.contains(document.activeElement) ? document.activeElement : null;
    const at = active?.name === "words" ? [active.selectionStart, active.selectionEnd] : null;
    const find = active && (active.name === "option" ? `[name=option][value="${active.value}"]` : `[name="${active.name}"]`);
    body.innerHTML = html;
    const next = find && body.querySelector(find);
    next?.focus({ preventScroll: true });
    if (at && next) {
      next.value = answers.words;
      next.setSelectionRange(...at);
    }
    showOutcome();
  };

  const onChange = ({ target: { name, value } }) => {
    if (name === "option") Object.assign(answers, { option: value, choice: "", words: "", rest: {} });
    else if (name === "choice") answers.choice = value;
    else if (name.startsWith("rest-")) answers.rest = { ...answers.rest, [name.slice(5)]: value };
    else return;
    return draw();
  };
  const onInput = ({ target: { name, value } }) => {
    if (name !== "words") return;
    answers.words = value;
    showOutcome();
  };

  // Another window or computer can change the character, or its Playbook and Focus, while this is open.
  const follow = document => { if (element && (document === actor || document.parent === actor)) return draw(); };
  const watching = ["updateActor", "createItem", "updateItem", "deleteItem"].map(name => [name, Hooks.on(name, follow)]);
  try {
    const confirmed = await foundry.applications.api.DialogV2.input({
      classes: ["syntyche"],
      window: { title: say("Advance.Title", { name: actor.name }) },
      position: { width: 580 },
      content,
      ok: { action: "ok", label: say("Advance.Confirm") },
      rejectClose: false,
      render: (event, dialog) => {
        element = dialog.element;
        const body = element.querySelector(".syntyche-roll");
        body.addEventListener("change", onChange);
        body.addEventListener("input", onInput);
        showOutcome();
        return draw();
      }
    });
    return confirmed ? { answers, plan } : undefined;
  } finally {
    for (const [name, id] of watching) Hooks.off(name, id);
  }
}
