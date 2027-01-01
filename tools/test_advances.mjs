// Checks Advances, Specialisations and Veteran abilities against the book (Core Rules §3.3 and §12.2). Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { PARTS, idsFor } from "../module/spell-rules.mjs";
import { OPTIONS, keepsPyramid, listOptions, planAdvance } from "../module/advance-rules.mjs";
import { makeItems } from "./build-packs.js";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const { languages } = JSON.parse(readFileSync(new URL("../system.json", import.meta.url), "utf8"));
const words = languages.map(({ path }) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => {
  const text = key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at?.[part], words);
  assert.equal(typeof text, "string", key);
  return text.replace(/{(\w+)}/g, (token, name) => {
    assert.ok(name in data, `${key} needs ${name}`);
    return data[name];
  });
};

const playbooks = makeItems("playbooks");
const [own, other] = playbooks;
const core = makeItems("focuses")[0];
const plain = own.system.abilities.filter(({ capstone, major }) => !capstone && !major);
const star = own.system.abilities.find(({ capstone, major }) => !capstone && major);
const crown = own.system.abilities.find(({ capstone }) => capstone);
/** The same shape as the entries in the Acheron module, which has no Playbooks of its own. */
const settingFocus = { type: "focus", name: "Setting Focus", system: { key: "setting-focus", abilities: ["1", "2a", "2b", "3a", "3b"].map(tier => ({ id: `setting-${tier}`, name: `Setting ${tier}`, tier, major: tier === "3b", capstone: false, trigger: "", cost: "", benefit: "<p>Text</p>", limit: "", modules: [], gmNotes: [] })) } };

const SKILLS = ["athletics", "brawl", "fight", "endure", "survival", "shoot", "stealth", "drive", "craft", "notice", "investigate", "lore"];
const newSkills = () => Object.fromEntries(SKILLS.map((id, index) => [id, [4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 0, 0][index]]));

/** A new character from before version 0.21.0, so the fields for Advances aren't set. */
const person = changes => ({
  xp: 7, skills: newSkills(), effortLevel: 1, tyche: { value: 3, refresh: 3 }, abilities: [], scars: [],
  pools: Object.fromEntries(["soma", "metis", "psyche", "pneuma"].map(id => [id, { value: 5, max: 9, edge: 0 }])),
  tags: { bond1: { name: "Guild Thief", burned: true }, bond2: {}, bond3: {} }, ...changes
});
const at = (taken, changes) => person({ advances: { taken, history: [] }, ...changes });
const entries = { playbook: own, focus: core, playbooks };
const reasons = (system, held = entries) => Object.fromEntries(listOptions(system, held).map(({ id, reason }) => [id, reason]));
const choicesOf = (system, option, held = entries) => listOptions(system, held).find(({ id }) => id === option).choices.map(({ id }) => id);

test("each option opens at the book's Advance, counting the one being taken", () => {
  for (const [id, opens] of Object.entries(OPTIONS)) {
    if (opens === 1) continue;
    assert.equal(reasons(at(opens - 2))[id], "opens", id);
    assert.notEqual(reasons(at(opens - 1))[id], "opens", id);
  }
  assert.equal(Object.keys(OPTIONS).length, 15);
});

test("the first skill Advance adds a new skill, and the next can raise one", () => {
  assert.deepEqual(choicesOf(person(), "skill"), ["investigate", "lore"]);
  const { update, changes } = planAdvance(person(), entries, { option: "skill", choice: "lore" });
  assert.deepEqual(update, { "system.skills.lore": 1, "system.xp": 1, "system.advances.taken": 1 });
  assert.deepEqual(changes, [{ kind: "skill", id: "lore", from: 0, to: 1 }]);
  assert.ok(choicesOf(person({ skills: { ...newSkills(), lore: 1 } }), "skill").includes("stealth"));
  assert.ok(!keepsPyramid({ a: 2, b: 2, c: 1 }));
  assert.equal(reasons(person({ skills: { a: 4, b: 4 } })).skill, "pyramid");
});

test("an Advance needs 6 XP, an option and its choice", () => {
  const problem = (system, answers) => planAdvance(system, entries, answers).problem;
  assert.equal(problem(person({ xp: 5 }), { option: "quick" }), "xp");
  assert.equal(problem(person(), {}), "option");
  assert.equal(problem(person(), { option: "toString" }), "option");
  assert.equal(problem(person(), { option: "pool", choice: "" }), "choice");
  assert.equal(problem(person(), { option: "skill", choice: "athletics" }), "choice");
  assert.equal(problem(person(), { option: "specialisation", choice: "craft", words: "  " }), "words");
  assert.equal(problem(person(), { option: "tag", choice: "bond1", words: "Guild Thief" }), "sameTag");
});

test("the simple options change what the book says and nothing else", () => {
  const change = (system, answers) => {
    const { "system.xp": xp, "system.advances.taken": taken, ...rest } = planAdvance(system, entries, { newId: "n", ...answers }).update;
    assert.equal(xp, system.xp - 6);
    assert.equal(taken, (system.advances?.taken ?? 0) + 1);
    return rest;
  };
  assert.deepEqual(change(person(), { option: "pool", choice: "metis" }), { "system.pools.metis.max": 12 });
  assert.deepEqual(change(person(), { option: "edge", choice: "metis" }), { "system.pools.metis.edge": 1 });
  assert.deepEqual(change(person(), { option: "specialisation", choice: "craft", words: " Locks " }), { "system.specialisations": [{ id: "n", skill: "craft", name: "Locks" }] });
  assert.deepEqual(change(person(), { option: "tag", choice: "bond1", words: "Guild Master" }), { "system.tags.bond1.name": "Guild Master" });
  assert.deepEqual(change(person(), { option: "tag", choice: "bond2", words: "Exile" }), { "system.tags.bond2": { name: "Exile", burned: false, suppressed: false } });
  assert.deepEqual(choicesOf(person(), "tag"), ["bond2", "bond1"]);
  assert.deepEqual(change(person({ scars: [{ id: "a", name: "Limp" }, { id: "b", name: "" }] }), { option: "scar", choice: "a" }), { "system.scars": [{ id: "b", name: "" }] });
  assert.deepEqual(change(person(), { option: "quick" }), { "system.quickRecovery": true });
  assert.deepEqual(change(person({ tyche: { value: 3, refresh: 1 } }), { option: "refresh" }), { "system.tyche.refresh": 2 });
  assert.deepEqual(change(at(2), { option: "effort2" }), { "system.effortLevel": 2 });
  assert.deepEqual(change(at(8, { effortLevel: 2 }), { option: "effort3" }), { "system.effortLevel": 3 });
});

test("an option that is used up or has nothing to offer says why", () => {
  const said = reasons(person({ quickRecovery: true, skills: {} }), { playbooks });
  assert.deepEqual([said.quick, said.scar, said.refresh, said.specialisation, said.playbook], ["quickTaken", "noScar", "refreshFull", "noSkill", "noPlaybook"]);
  const late = reasons(at(11), { playbooks });
  assert.deepEqual([late.focus2, late.focus3, late.veteran, late.capstone, late.effort3], ["noFocus", "noFocus", "noPlaybook", "noPlaybook", "effortFirst"]);
  assert.equal(reasons(at(11), { ...entries, playbooks: [own] }).veteran, "noOthers");
});

test("Tier 3 of a Focus needs no Tier 2 ability, and a setting's Focus works like the book's", () => {
  for (const focus of [core, settingFocus]) {
    assert.equal(choicesOf(at(5), "focus3", { ...entries, focus }).length, 2, focus.name);
    assert.equal(choicesOf(at(2), "focus2", { ...entries, focus }).length, 2, focus.name);
  }
  const { update } = planAdvance(at(5), { ...entries, focus: settingFocus }, { option: "focus3", choice: "setting-3b" });
  assert.deepEqual(update["system.abilities"], ["setting-3b"]);
  assert.equal(update["system.tyche.refresh"], 2);
});

test("a ★ ability costs Refresh, which can't go below 1, and lowers Tychē Points to the new most", () => {
  const { update, changes } = planAdvance(person({ tyche: { value: 6, refresh: 3 } }), entries, { option: "playbook", choice: star.id });
  assert.equal(update["system.tyche.refresh"], 2);
  assert.equal(update["system.tyche.value"], 5);
  assert.deepEqual(changes.map(({ kind }) => kind), ["ability", "refresh", "tyche"]);
  assert.equal(planAdvance(person({ tyche: { value: 1, refresh: 1 } }), entries, { option: "playbook", choice: star.id }).problem, "refreshLow");
  assert.equal(planAdvance(person({ tyche: { value: 1, refresh: 1 } }), entries, { option: "playbook", choice: plain[0].id }).update["system.tyche.refresh"], undefined);
  assert.ok(!choicesOf(person(), "playbook").includes(crown.id));
});

test("a Veteran ability is a copy from another Playbook, and capstones are left out", () => {
  const ids = choicesOf(at(5), "veteran");
  assert.ok(ids.includes(other.system.abilities[0].id));
  for (const { system } of playbooks) for (const { id, capstone } of system.abilities) if (capstone || system === own.system) assert.ok(!ids.includes(id), id);
  const ability = other.system.abilities.find(({ major, capstone }) => major && !capstone);
  const { update } = planAdvance(at(5), entries, { option: "veteran", choice: ability.id });
  assert.equal(update["system.veterans"][0].from, other.name);
  assert.equal(update["system.veterans"][0].benefit, ability.benefit);
  assert.equal(update["system.tyche.refresh"], 1);
  assert.equal(update["system.abilities"], undefined);
  assert.equal(planAdvance(at(5, { tyche: { value: 1, refresh: 2 } }), entries, { option: "veteran", choice: ability.id }).problem, "refreshLow");
  assert.ok(!choicesOf(at(5, { veterans: update["system.veterans"] }), "veteran").includes(ability.id));
  assert.equal(choicesOf(at(5), "veteran", { ...entries, playbooks: [...playbooks, ...playbooks] }).length, ids.length);
});

test("a capstone needs 4 abilities from the character's own Playbook, and costs no Refresh", () => {
  const four = own.system.abilities.filter(({ capstone }) => !capstone).slice(0, 4).map(({ id }) => id);
  const short = at(11, { abilities: four.slice(1), veterans: [{ id: other.system.abilities[0].id }] });
  assert.deepEqual(listOptions(short, entries).at(-1).data, { needs: 4, count: 3 });
  const { update } = planAdvance(at(11, { abilities: four }), entries, { option: "capstone", choice: crown.id });
  assert.deepEqual(update["system.abilities"], [...four, crown.id]);
  assert.equal(update["system.tyche.refresh"], undefined);
  assert.equal(reasons(at(3, { abilities: [crown.id] })).capstone, "capstoneHeld");
});

// The windows. The dialog's own drawing needs a browser, so these answer it without one.
let packs, warnings, messages, answer, spellcraft = false;
globalThis.foundry = {
  abstract: { TypeDataModel: class {} },
  data: { fields: {} },
  utils: { randomID: () => "new", getProperty: (object, path) => path.split(".").reduce((value, key) => value?.[key], object) },
  applications: { api: { ApplicationV2: class {}, HandlebarsApplicationMixin: Base => class extends Base {}, DialogV2: { input: async options => answer(options), confirm: async options => answer(options) } }, handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) } }
};
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.Hooks = { on: () => 1, off: () => {} };
globalThis.CONFIG = { queries: {} };
globalThis.document = { createElement: () => ({ append() {}, set innerHTML(html) { this.html = html; } }) };
globalThis.getDocumentClass = () => ({ getSpeaker: data => data, create: async (data, options) => messages.push({ ...data, options }) });
globalThis.game = { i18n: { format, localize: format }, user: { isGM: false }, get packs() { return packs; }, settings: { get: (system, name) => name === "spellcraft" && spellcraft } };
const { describeAdvance, readPlaybooks, takeAdvance } = await import("../module/advance.mjs");
const { changeRecords, historyRows, specialisationContext } = await import("../module/advance-lists.mjs");
const { chosenAbilities } = await import("../module/abilities.mjs");
const { watchSpecialisations } = await import("../module/roll.mjs");

const pack = (packageType, changes) => ({ documentName: "Item", metadata: { packageType }, visible: true, index: [{ type: "playbook" }], getDocuments: async () => playbooks, ...changes });
function makeActor(system) {
  const actor = { uuid: "Actor.k", name: "Kade", items: [{ ...own }, { ...core }], system, _source: { system }, saves: [] };
  actor.update = async changes => {
    actor.saves.push(changes);
    for (const [path, value] of Object.entries(changes)) {
      const keys = path.split(".").slice(1), last = keys.pop();
      keys.reduce((at, key) => (at[key] ??= {}), system)[last] = value;
    }
  };
  return actor;
}

/** Stands in for the window: picks the answers, reads what it says, then does something before Confirm. */
const fillIn = (picked, before = () => {}) => async ({ render }) => {
  const parts = {};
  const part = name => parts[name] ??= { listeners: {}, contains: () => false, querySelector: () => null, addEventListener(type, run) { this.listeners[type] = run; }, replaceChildren(...list) { this.shown = list; } };
  await render(null, { element: { querySelector: part } });
  const body = parts[".syntyche-roll"];
  for (const [name, value] of Object.entries(picked)) await body.listeners[name === "words" ? "input" : "change"]({ target: { name, value } });
  if (parts["[data-action=ok]"].disabled) return null;
  await before();
  return {};
};

beforeEach(() => { packs = [pack("system")]; warnings = []; messages = []; });

test("Playbooks come from the system and its modules, but not from the world or a compendium the player can't open", async () => {
  const none = () => assert.fail("read a compendium it shouldn't");
  packs = [pack("system"), pack("module", { getDocuments: async () => { throw new Error("Expected by this test"); } }), pack("module", { getDocuments: async () => [settingFocus] }),
    pack("world", { getDocuments: none }), pack("module", { visible: false, getDocuments: none }), pack("module", { index: [{ type: "focus" }], getDocuments: none }), pack("system", { documentName: "Actor", getDocuments: none })];
  const { error } = console;
  console.error = () => {};
  try { assert.equal((await readPlaybooks()).length, 7); } finally { console.error = error; }
});

test("Confirm saves the Advance once, with its history and a public card", async () => {
  const actor = makeActor(person());
  answer = fillIn({ option: "skill", choice: "lore" });
  await Promise.all([takeAdvance(actor), takeAdvance(actor)]);
  assert.equal(actor.saves.length, 1);
  assert.equal(actor.system.xp, 1);
  assert.deepEqual(actor.system.advances, { taken: 1, history: [{ id: "new", number: 1, text: "Skill: Lore +1" }] });
  assert.equal(historyRows(actor.system.advances.history)[0].text, "1. Skill: Lore +1");
  assert.equal(messages.length, 1);
  assert.equal(messages[0].options.messageMode, "public");
  assert.deepEqual(JSON.parse(messages[0].content).changes, ["Lore: +0 becomes +1", "XP: 7 becomes 1", "Advances taken: 0 becomes 1"]);
});

test("closing the window, too little XP or an unfinished answer saves nothing", async () => {
  const actor = makeActor(person());
  answer = async () => null;
  await takeAdvance(actor);
  answer = fillIn({ option: "tag", choice: "bond2" });
  await takeAdvance(actor);
  actor.system.xp = 5;
  answer = () => assert.fail("the window opened");
  await takeAdvance(actor);
  assert.deepEqual([actor.saves, messages, warnings], [[], [], ["You need 6 XP to take an Advance."]]);
});

test("a change just before Confirm saves nothing and says so", async () => {
  const actor = makeActor(person());
  answer = fillIn({ option: "pool", choice: "soma" }, () => { actor.system.pools.soma.max = 10; });
  await takeAdvance(actor);
  assert.equal(actor.saves.length, 0);
  assert.match(warnings[0], /changed while the window was open/);
});

test("every option can be written in the history", () => {
  const four = own.system.abilities.filter(({ capstone }) => !capstone).slice(0, 4).map(({ id }) => id);
  const system = at(11, { tyche: { value: 1, refresh: 2 }, scars: [{ id: "a", name: "", pool: "soma" }], abilities: four, effortLevel: 1 });
  for (const { id, choices } of listOptions(system, entries).filter(({ reason }) => !reason)) {
    const plan = planAdvance(system, entries, { option: id, choice: choices.find(({ open }) => open)?.id, words: "Words" });
    assert.ok(describeAdvance(plan).startsWith(format(`SYNTYCHE.Advance.Option.${id}`)), id);
    assert.doesNotMatch(describeAdvance(plan), /undefined|{/);
  }
});

test("removing a history line leaves the count, the XP and the change alone", async () => {
  const actor = makeActor(at(2, { advances: { taken: 2, history: [{ id: "a", number: 1, text: "Quick Recovery" }, { id: "b", number: 2, text: "Pool: Sōma +3" }] } }));
  answer = async () => false;
  await changeRecords(actor, { kind: "advance", change: "remove", id: "a" });
  assert.equal(actor.saves.length, 0);
  answer = async () => true;
  await changeRecords(actor, { kind: "advance", change: "remove", id: "a" });
  assert.deepEqual(actor.saves, [{ "system.advances.history": [{ id: "b", number: 2, text: "Pool: Sōma +3" }] }]);
});

test("Specialisations can be added, edited and removed by hand", async () => {
  const actor = makeActor(person());
  assert.equal(specialisationContext(undefined).rows.length, 0);
  answer = async () => ({ skill: "medicine", name: " Trauma Care " });
  await changeRecords(actor, { kind: "specialisation", change: "add" });
  assert.equal(specialisationContext(actor.system.specialisations, true).rows[0].title, "Medicine (Trauma Care)");
  answer = async () => ({ skill: "craft", name: "Locks" });
  await changeRecords(actor, { kind: "specialisation", change: "edit", id: "new" });
  assert.deepEqual(actor.system.specialisations, [{ id: "new", skill: "craft", name: "Locks" }]);
  answer = async () => true;
  await changeRecords(actor, { kind: "specialisation", change: "remove", id: "new" });
  assert.deepEqual(actor.system.specialisations, []);
  await changeRecords(actor, { kind: "toString", change: "remove", id: "new" });
});

test("the roll window names the chosen skill's Specialisations and doesn't tick the die", () => {
  const actor = makeActor(person({ specialisations: [{ id: "a", skill: "craft", name: "Locks" }, { id: "b", skill: "lore", name: "Ruins" }] }));
  const line = {}, picker = { value: "lore", addEventListener() {} };
  const element = picking => ({ querySelector: query => (query.includes("data-names") ? line : picking ? picker : null) });
  watchSpecialisations(element(false), actor, "craft")();
  assert.equal(line.textContent, "You have: Locks");
  watchSpecialisations(element(true), actor, "craft")();
  assert.equal(line.textContent, "You have: Ruins");
  delete actor.system.specialisations;
  watchSpecialisations(element(false), actor, "craft")();
  assert.equal(line.textContent, "");
});

test("the Abilities tab shows Veteran abilities with their Playbook's name", () => {
  const actor = makeActor(person());
  assert.deepEqual(chosenAbilities(actor), []);
  const { update } = planAdvance(at(5), entries, { option: "veteran", choice: choicesOf(at(5), "veteran")[0] });
  actor.system.veterans = update["system.veterans"];
  const [shown] = chosenAbilities(actor);
  assert.ok(shown.veteran && shown.from.startsWith("Veteran ability from "));
});

test("Learn a component is offered only while Spellcraft is on, and saves the component with its rote", async () => {
  assert.equal(listOptions(at(3), entries).length, 15);
  assert.equal(planAdvance(at(3), entries, { option: "component", choice: "element.fire", words: "Ember Ring" }).problem, "option");
  spellcraft = true;
  try {
    const actor = makeActor(at(3, { xp: 6, spells: { elements: ["air"], arts: ["warding"], conduits: ["circle"], rotes: [], prepared: [], witch: false } }));
    answer = fillIn({ option: "component", choice: "element.fire", "rest-art": "warding", "rest-conduit": "brew", words: "Ember Ring" });
    await takeAdvance(actor);
    const { spells, xp } = actor.system;
    assert.equal(xp, 0);
    assert.deepEqual(spells.elements, ["air", "fire"]);
    // A part the character doesn't know is left to choose later.
    assert.deepEqual(spells.rotes.map(({ name, element, art, conduit }) => [name, element, art, conduit]), [["Ember Ring", "fire", "warding", ""]]);
  } finally { spellcraft = false; }
});

test("an older character with no Spellbook can learn a first component, and one who knows them all can't", () => {
  const on = { ...entries, spellcraft: true };
  const { update } = planAdvance(at(3), on, { option: "component", choice: "conduit.word", words: "Hush", newId: "r" });
  assert.deepEqual(update["system.spells.conduits"], ["word"]);
  assert.equal(planAdvance(at(3), on, { option: "component", choice: "conduit.word" }).problem, "words");
  const all = Object.fromEntries(Object.entries(PARTS).map(([part, field]) => [field, [...idsFor(part)]]));
  assert.equal(listOptions(at(3, { spells: all }), on).at(-1).reason, "spellsFull");
});
