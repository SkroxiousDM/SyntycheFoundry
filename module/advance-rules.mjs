// The rules for spending XP on an Advance (Core Rules §12.2). This file doesn't use Foundry, so the tests can check it on its own.
import { tycheCap } from "./roll-rules.mjs";
import { ADVANCE_COST } from "./session-rules.mjs";
import { PARTS, idsFor, knows, readSpells } from "./spell-rules.mjs";

/** The 15 options in the book's order, with the Advance that opens each one. */
export const OPTIONS = {
  skill: 1, specialisation: 1, pool: 1, edge: 1, tag: 1, scar: 1, quick: 1, refresh: 1, playbook: 1,
  focus2: 3, focus3: 6, effort2: 3, effort3: 9, veteran: 6, capstone: 12
};

/** Options that an optional module adds while it is on. Spellcraft teaches a component and a rote (Module G.1). */
const SPELL_OPTIONS = { component: 1 };
const optionsFor = ({ spellcraft }) => (spellcraft ? { ...OPTIONS, ...SPELL_OPTIONS } : OPTIONS);

/** What one Pool Advance adds to a maximum. */
export const POOL_STEP = 3;
/** The abilities a character needs from their own Playbook before its capstone. */
export const CAPSTONE_NEEDS = 4;

const MOST = { skill: 4, edge: 3, refresh: 3 };
const LEAST_REFRESH = 1;
const text = value => String(value ?? "").trim();
const no = (reason, data = {}) => ({ reason, data });

/** Each tier needs at least as many skills as the tier above it (Core Rules §3.3). */
export function keepsPyramid(skills) {
  const count = rating => Object.values(skills).filter(value => value === rating).length;
  return [1, 2, 3].every(rating => count(rating) >= count(rating + 1));
}

/** The Refresh an ability costs as an Advance. A capstone has no extra cost. */
export const refreshCost = (option, { major }) => (option === "capstone" ? 0 : (option === "veteran" ? 1 : 0) + (major ? 1 : 0));

/** A character from before version 0.21.0 may have none of the fields for Advances. */
const fill = system => ({ veterans: [], specialisations: [], quickRecovery: false, ...system, advances: { taken: 0, ...system.advances }, spells: readSpells(system) });

/** Every ability the character has, from any Playbook or Focus. */
const heldIds = system => [...system.abilities, ...system.veterans.map(({ id }) => id)];

/** The Playbooks that aren't the character's own. An imported copy has the same key. */
export const otherPlaybooks = (own, all) => all.filter(({ name, system }) => name !== own.name && !(system.key && system.key === own.system.key));

/** The abilities an option offers. Only a Veteran ability needs "from". An ability that is in two compendiums is listed once. */
function abilitiesFor(option, system, { playbook, focus, playbooks }) {
  const from = {
    playbook: () => playbook.system.abilities.filter(({ capstone }) => !capstone),
    capstone: () => playbook.system.abilities.filter(({ capstone }) => capstone),
    focus2: () => focus.system.abilities.filter(({ tier }) => text(tier).startsWith("2")),
    focus3: () => focus.system.abilities.filter(({ tier }) => text(tier).startsWith("3")),
    veteran: () => otherPlaybooks(playbook, playbooks).flatMap(entry => entry.system.abilities.filter(({ capstone }) => !capstone).map(ability => ({ ...ability, from: entry.name })))
  }[option]();
  const held = heldIds(system);
  const refresh = system.tyche.refresh;
  return from.filter(({ id }, index) => id && !held.includes(id) && from.findIndex(other => other.id === id) === index).map(ability => {
    const cost = refreshCost(option, ability);
    return { id: ability.id, ability, cost, open: refresh - cost >= LEAST_REFRESH };
  });
}

/** Look for an option's choices. Returns { reason, data } if the character can't take it, or { choices }. */
const FIND = {
  skill({ skills }) {
    const choices = Object.keys(skills).filter(id => skills[id] < MOST.skill && keepsPyramid({ ...skills, [id]: skills[id] + 1 }));
    if (choices.length) return { choices: choices.map(id => ({ id, from: skills[id], to: skills[id] + 1, open: true })) };
    return no(keepsPyramid(skills) ? "skillsFull" : "pyramid");
  },
  specialisation({ skills }) {
    const rated = Object.keys(skills).filter(id => skills[id] > 0);
    return rated.length ? { choices: rated.map(id => ({ id, open: true })) } : no("noSkill");
  },
  pool: ({ pools }) => ({ choices: Object.entries(pools).map(([id, { max }]) => ({ id, from: max, to: max + POOL_STEP, open: true })) }),
  edge({ pools }) {
    const choices = Object.entries(pools).filter(([, { edge }]) => edge < MOST.edge).map(([id, { edge }]) => ({ id, from: edge, to: edge + 1, open: true }));
    return choices.length ? { choices } : no("edgeFull");
  },
  /** The first empty slot, if there is one, then every tag that could be rewritten. */
  tag({ tags }) {
    const slots = Object.entries(tags).map(([id, { name }]) => ({ id, name: text(name), open: true }));
    return { choices: [...slots.filter(({ name }) => !name).slice(0, 1), ...slots.filter(({ name }) => name)] };
  },
  scar: ({ scars }) => (scars.length ? { choices: scars.map(({ id }) => ({ id, open: true })) } : no("noScar")),
  quick: ({ quickRecovery }) => (quickRecovery ? no("quickTaken") : {}),
  refresh: ({ tyche }) => (tyche.refresh >= MOST.refresh ? no("refreshFull") : {}),
  playbook: (system, entries) => findAbility("playbook", system, entries),
  focus2: (system, entries) => findAbility("focus2", system, entries),
  focus3: (system, entries) => findAbility("focus3", system, entries),
  effort2: ({ effortLevel }) => (effortLevel === 1 ? {} : no("effortHeld", { level: 2 })),
  effort3: ({ effortLevel }) => (effortLevel === 2 ? {} : effortLevel < 2 ? no("effortFirst") : no("effortHeld", { level: 3 })),
  veteran: (system, entries) => findAbility("veteran", system, entries),
  component({ spells }) {
    const choices = Object.keys(PARTS).flatMap(part => idsFor(part).filter(id => !knows(spells, part, id)).map(id => ({ id: `${part}.${id}`, part, component: id, open: true })));
    return choices.length ? { choices } : no("spellsFull");
  },
  capstone(system, entries) {
    const own = entries.playbook?.system.abilities ?? [];
    const has = ({ id }) => system.abilities.includes(id);
    if (own.some(ability => ability.capstone && has(ability))) return no("capstoneHeld");
    const count = own.filter(ability => !ability.capstone && has(ability)).length;
    if (entries.playbook && count < CAPSTONE_NEEDS) return no("capstoneNeeds", { needs: CAPSTONE_NEEDS, count });
    return findAbility("capstone", system, entries);
  }
};

function findAbility(option, system, entries) {
  const kind = option.startsWith("focus") ? "focus" : "playbook";
  if (!entries[kind]) return no(kind === "focus" ? "noFocus" : "noPlaybook");
  if (option === "veteran" && !otherPlaybooks(entries.playbook, entries.playbooks).length) return no("noOthers");
  const choices = abilitiesFor(option, system, entries);
  if (!choices.length) return no("noneLeft");
  return choices.some(({ open }) => open) ? { choices } : no("refreshLow");
}

/** Reasons that no later Advance would change, so they're given ahead of the opening number. */
const LASTING = ["quickTaken", "effortHeld", "capstoneHeld"];

/**
 * List the 15 options, then any that an optional module adds.
 * @param {object} saved     The character's saved data.
 * @param {object} entries   Its own playbook and focus, if they were dragged onto the sheet, "playbooks", every Playbook it can read, and
 *                           "spellcraft", whether that module is on.
 * @returns {{id: string, reason: string, data: object, choices: object[]}[]}  An empty reason means the option can be taken.
 */
export function listOptions(saved, entries) {
  const system = fill(saved);
  const next = system.advances.taken + 1;
  return Object.entries(optionsFor(entries)).map(([id, opens]) => {
    const found = FIND[id](system, entries);
    if (next < opens && !LASTING.includes(found.reason)) return { id, choices: [], ...no("opens", { opens }) };
    return { id, reason: "", data: {}, choices: [], ...found };
  });
}

/** The parts of an ability that a character keeps, so it still reads the same without its Playbook. */
function copyAbility({ id, name, tier, major, capstone, trigger, cost, benefit, limit, modules, gmNotes, from }) {
  return { id, name, tier, major, capstone, trigger, cost, benefit, limit, modules: [...modules ?? []], gmNotes: [...gmNotes ?? []], from };
}

/** What each option changes, apart from the XP and the count. "changes" says it in a form the window and card can put into words. */
const CHANGE = {
  skill: ({ choice: { id, from, to } }) => ({ update: { [`system.skills.${id}`]: to }, changes: [{ kind: "skill", id, from, to }] }),
  specialisation({ system, choice: { id }, words, newId }) {
    if (!words) return { problem: "words" };
    return { update: { "system.specialisations": [...system.specialisations, { id: newId, skill: id, name: words }] }, changes: [{ kind: "specialisation", id, name: words }] };
  },
  pool: ({ choice: { id, from, to } }) => ({ update: { [`system.pools.${id}.max`]: to }, changes: [{ kind: "pool", id, from, to }] }),
  edge: ({ choice: { id, from, to } }) => ({ update: { [`system.pools.${id}.edge`]: to }, changes: [{ kind: "edge", id, from, to }] }),
  tag({ choice: { id, name }, words }) {
    if (!words) return { problem: "words" };
    if (words === name) return { problem: "sameTag" };
    // A rewritten tag that is Burned or suppressed stays that way. An empty slot might have an old tick in it.
    return name
      ? { update: { [`system.tags.${id}.name`]: words }, changes: [{ kind: "tagRewritten", old: name, name: words }] }
      : { update: { [`system.tags.${id}`]: { name: words, burned: false, suppressed: false } }, changes: [{ kind: "tagAdded", name: words }] };
  },
  scar({ system, choice: { id } }) {
    const { name } = system.scars.find(scar => scar.id === id);
    return { update: { "system.scars": system.scars.filter(scar => scar.id !== id) }, changes: [{ kind: "scar", name: text(name) }] };
  },
  quick: () => ({ update: { "system.quickRecovery": true }, changes: [{ kind: "quick" }] }),
  refresh: ({ system: { tyche } }) => ({ update: { "system.tyche.refresh": tyche.refresh + 1 }, changes: [{ kind: "refresh", from: tyche.refresh, to: tyche.refresh + 1 }] }),
  /** The rote uses the new component. Its other two parts can be ones the character knows, or be chosen later. */
  component({ system: { spells }, choice: { part, component }, words, newId, rest }) {
    if (!words) return { problem: "words" };
    const others = Object.fromEntries(Object.keys(PARTS).filter(id => id !== part).map(id => [id, knows(spells, id, rest?.[id]) ? rest[id] : ""]));
    const spell = { element: "", art: "", conduit: "", ...others, [part]: component };
    const field = PARTS[part];
    return {
      update: {
        [`system.spells.${field}`]: [...spells[field], component],
        "system.spells.rotes": [...spells.rotes, { id: newId, name: words, ...spell, target: "", effect: "", scope: "", duration: "", danger: "" }]
      },
      changes: [{ kind: "component", part, id: component }, { kind: "rote", name: words, ...spell }]
    };
  },
  playbook: takeAbility, focus2: takeAbility, focus3: takeAbility, veteran: takeAbility, capstone: takeAbility,
  effort2: raiseEffort, effort3: raiseEffort
};

function raiseEffort({ system: { effortLevel } }) {
  return { update: { "system.effortLevel": effortLevel + 1 }, changes: [{ kind: "effort", from: effortLevel, to: effortLevel + 1 }] };
}

function takeAbility({ option, system, choice: { ability, cost } }) {
  const { refresh, value } = system.tyche;
  const cap = tycheCap(refresh - cost);
  const veteran = option === "veteran";
  return {
    update: {
      ...(veteran ? { "system.veterans": [...system.veterans, copyAbility(ability)] } : { "system.abilities": [...system.abilities, ability.id] }),
      ...(cost && { "system.tyche.refresh": refresh - cost }),
      ...(cost && value > cap && { "system.tyche.value": cap })
    },
    changes: [
      { kind: veteran ? "veteran" : "ability", name: ability.name, from: ability.from },
      ...(cost ? [{ kind: "refresh", from: refresh, to: refresh - cost }] : []),
      ...(cost && value > cap ? [{ kind: "tyche", from: value, to: cap }] : [])
    ]
  };
}

/**
 * Work out one Advance. Nothing is saved.
 * @param {object} saved     The character's saved data.
 * @param {object} entries   See listOptions.
 * @param {object} answers   { option, choice, words, newId, rest }. The choice is a skill, pool, tag slot, Scar, ability or component id.
 *                           "rest" holds the other parts of a new rote.
 * @returns {{problem: string, data: object}|{option: string, number: number, update: object, changes: object[]}}
 */
export function planAdvance(saved, entries, { option, choice, words, newId = "", rest }) {
  const system = fill(saved);
  const stop = (problem, data = {}) => ({ problem, data });
  if (system.xp < ADVANCE_COST) return stop("xp");
  if (!Object.hasOwn(optionsFor(entries), option ?? "")) return stop("option");
  const { reason, data, choices } = listOptions(system, entries).find(({ id }) => id === option);
  if (reason) return stop(reason, data);
  const chosen = choices.find(({ id }) => id === choice);
  if (choices.length && !chosen) return stop("choice");
  if (chosen && !chosen.open) return stop("refreshLow");
  const { problem, update, changes } = CHANGE[option]({ option, system, choice: chosen, words: text(words), newId, rest });
  if (problem) return stop(problem);
  const number = system.advances.taken + 1;
  return { option, number, changes, update: { ...update, "system.xp": system.xp - ADVANCE_COST, "system.advances.taken": number } };
}
