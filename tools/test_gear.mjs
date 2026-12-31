// Checks load, gear and the anchor skill, and the lists on the Gear and Notes tabs. Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { planPurchase } from "../module/card-rules.mjs";
import { anchorChoices, effortEdgeOf, isAnchorLow, isStealthHarder, loadOf, usedGear } from "../module/gear-rules.mjs";
import { edgeOf } from "../module/resist-rules.mjs";
import { effortCost } from "../module/roll-rules.mjs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const pools = { soma: { edge: 0 }, metis: { edge: 1 }, psyche: { edge: 0 }, pneuma: { edge: 0 } };
const item = (id, load, more) => ({ id, name: id, load, tags: "", signature: false, ...more });

test("items, armour and a shield share one load, and going over it only says so", () => {
  const gear = [item("rope", 1), item("ladder", 2), item("token", 0)];
  assert.deepEqual(loadOf({ load: "normal", gear, armour: { value: 0 } }), { items: 3, armour: 0, shield: 0, total: 3, limit: 5, over: 0 });
  assert.deepEqual(loadOf({ load: "normal", gear, armour: { value: 2, shield: true } }), { items: 3, armour: 2, shield: 1, total: 6, limit: 5, over: 1 });
  assert.equal(loadOf({ load: "light", gear, armour: { value: 0 } }).over, 0);
  assert.equal(loadOf({ load: "heavy", gear, armour: { value: 2, shield: true } }).over, 0);
  assert.equal(loadOf({ load: "normal", gear, armour: { value: 1, damaged: true } }).armour, 1);
});

test("a character from before this version carries only their armour, at a normal load", () => {
  assert.deepEqual(loadOf({ armour: { value: 1 } }), { items: 0, armour: 1, shield: 0, total: 1, limit: 5, over: 0 });
});

test("a heavy load adds 1 to Mētis Effort, on top of heavy armour, and leaves Resist alone", () => {
  const cost = (load, armour, pool = "metis", edges = pools) => effortCost(effortEdgeOf({ pools: edges, load, armour: { value: armour } }, pool));
  assert.deepEqual([cost("normal", 0), cost("heavy", 0), cost("normal", 2), cost("heavy", 2)], [2, 3, 3, 4]);
  assert.equal(cost("heavy", 2, "soma"), 3);
  assert.equal(cost("heavy", 0, "metis", { metis: { edge: 3 } }), 1);
  assert.equal(edgeOf({ pools, load: "heavy", armour: { value: 0 } }, "metis"), 1);
  assert.equal(effortEdgeOf({ pools }, "metis"), 1);
});

test("extra Power bought with Effort on the card costs the same", () => {
  const card = {
    dice: { complication: 6, others: [12], risk: 0 }, modifier: 0, difficulty: 15, tags: 0, risky: 0,
    bonus: { effort: 0, weal: 0, woe: 0, help: 0, specialisation: 0 },
    helpers: 0, invokes: 0, complications: [], power: { effort: 0, weal: 0 }, banked: null
  };
  const edge = effortEdgeOf({ pools, load: "heavy", armour: { value: 2 } }, "metis");
  const plan = planPurchase(card, { step: "powerEffort" }, { effortLevel: 1, edge, points: 3, tyche: 0, tags: {}, weal: 0, woe: 0 });
  assert.deepEqual([plan.problem, plan.cost], ["points", 4]);
  for (const name of ["card", "roll"]) assert.doesNotMatch(read(`module/${name}.mjs`), /\bedgeOf\(/);
});

test("the Stealth reminder needs a heavy load and the Stealth skill", () => {
  assert.equal(isStealthHarder({ load: "heavy" }, "stealth"), true);
  assert.equal(isStealthHarder({ load: "heavy" }, "drive"), false);
  assert.equal(isStealthHarder({ load: "normal" }, "stealth"), false);
});

test("the anchor menu lists trained skills, highest first, and keeps one that was chosen", () => {
  const skills = { athletics: 0, fight: 2, stealth: 4, lore: 0 };
  assert.deepEqual(anchorChoices({ skills, anchor: "" }), ["stealth", "fight"]);
  assert.deepEqual(anchorChoices({ skills, anchor: "lore" }), ["stealth", "fight", "lore"]);
  assert.deepEqual(["stealth", "fight", "lore", "", undefined].map(anchor => isAnchorLow({ skills, anchor })), [false, true, true, false, false]);
});

test("ticked items fill only the room that the tags leave", () => {
  const gear = [item("rope", 1), item("ladder", 2), item("blank", 1, { name: "" })];
  const answers = { "gear-rope": true, "gear-ladder": true, "gear-blank": true };
  assert.deepEqual([2, 1, 0].map(room => usedGear(gear, answers, room).map(({ id }) => id)), [["rope", "ladder"], ["rope"], []]);
  assert.deepEqual(usedGear(gear, {}, 2), []);
  assert.deepEqual(usedGear(undefined, answers, 2), []);
});

// The lists.
const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-gear"].map(name => JSON.parse(read(`lang/${name}.json`))).reduce(merge);
const format = (key, data = {}) => key.split(".").reduce((at, part) => at?.[part], words).replace(/{(\w+)}/g, (all, name) => data[name]);
let answer, saved;
globalThis.game = { i18n: { format }, user: { isGM: true }, scenes: [], settings: { get: () => ({ conditions: [], truths: saved }), set: async (system, name, value) => { saved = value.truths; } } };
globalThis.document = { createElement: () => ({}) };
globalThis.Hooks = { on: () => {}, callAll: () => {} };
globalThis.foundry = {
  data: { fields: {} }, utils: { randomID: () => "new" },
  applications: {
    api: { ApplicationV2: class {}, HandlebarsApplicationMixin: Base => class extends Base {}, DialogV2: { input: options => answer(options), confirm: options => answer(options) } },
    handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) }
  }
};
globalThis.foundry.data.fields = new Proxy({}, { get: () => class {} });
globalThis.foundry.abstract = { TypeDataModel: class {} };
const { changeSheetList, isSheetList, saveContactTruth, sheetListContext } = await import("../module/sheet-lists.mjs");

function makeActor(system) {
  const actor = { name: "Kade", system, _source: { system }, saves: [] };
  actor.update = async changes => { actor.saves.push(changes); for (const [path, value] of Object.entries(changes)) system[path.split(".")[1]] = value; };
  return actor;
}
beforeEach(() => { saved = []; });

test("an item can be added, edited and removed", async () => {
  const actor = makeActor({ gear: [] });
  answer = async () => ({ name: " Crowbar ", load: "1", tags: " heavy tool ", signature: true });
  await changeSheetList(actor, { kind: "gear", change: "add" });
  assert.deepEqual(actor.system.gear, [{ id: "new", name: "Crowbar", load: 1, tags: "heavy tool", signature: true }]);
  assert.deepEqual(sheetListContext("gear", actor.system.gear, true).rows, [{ id: "new", title: "Crowbar", notes: ["Load 1", "Signature item", "heavy tool"], truth: false }]);
  answer = async () => ({ name: "Crowbar", load: "-4", tags: "", signature: false });
  await changeSheetList(actor, { kind: "gear", change: "edit", id: "new" });
  assert.deepEqual(actor.system.gear, [{ id: "new", name: "Crowbar", load: 0, tags: "", signature: false }]);
  answer = async () => false;
  await changeSheetList(actor, { kind: "gear", change: "remove", id: "new" });
  assert.equal(actor.system.gear.length, 1);
  answer = async () => true;
  await changeSheetList(actor, { kind: "gear", change: "remove", id: "new" });
  assert.deepEqual(actor.system.gear, []);
});

test("closing the window saves nothing, and a missing entry is ignored", async () => {
  const actor = makeActor({ contacts: [{ id: "a", name: "Lena", note: "" }] });
  answer = async () => null;
  await changeSheetList(actor, { kind: "contact", change: "add" });
  await changeSheetList(actor, { kind: "contact", change: "edit", id: "a" });
  await changeSheetList(actor, { kind: "contact", change: "remove", id: "gone" });
  assert.deepEqual(actor.saves, []);
});

test("Knowledge Skills, contacts and favours each keep their own details", async () => {
  const actor = makeActor({ knowledge: [{ id: "knowledge1", name: "" }] });
  assert.equal(sheetListContext("knowledge", actor.system.knowledge).rows[0].title, "Knowledge Skill to be named");
  answer = async () => ({ name: "River Ecology" });
  await changeSheetList(actor, { kind: "knowledge", change: "edit", id: "knowledge1" });
  assert.deepEqual(actor.system.knowledge, [{ id: "knowledge1", name: "River Ecology" }]);
  answer = async () => ({ name: "Lena", note: "Gets people past the gate" });
  await changeSheetList(actor, { kind: "contact", change: "add" });
  assert.deepEqual(actor.system.contacts, [{ id: "new", name: "Lena", note: "Gets people past the gate" }]);
  answer = async () => ({ name: "A safe berth", owing: "yes" });
  await changeSheetList(actor, { kind: "favour", change: "add" });
  assert.deepEqual(sheetListContext("favour", actor.system.favours).rows[0].notes, ["You owe this"]);
  assert.deepEqual(sheetListContext("favour", [{ id: "b", name: "x", owing: false }]).rows[0].notes, ["Owed to you"]);
  assert.deepEqual(["gear", "favour", "status", "toString"].map(isSheetList), [true, true, false, false]);
});

test("only a named contact offers Add as a Truth, and only when asked to", () => {
  const contacts = [{ id: "a", name: "Lena", note: "" }, { id: "b", name: "", note: "" }];
  assert.deepEqual(sheetListContext("contact", contacts, true, true).rows.map(({ truth }) => truth), [true, false]);
  assert.deepEqual(sheetListContext("contact", contacts, true, false).rows.map(({ truth }) => truth), [false, false]);
});

test("Add as a Truth fills in the usual window, and the GM's Save adds it", async () => {
  const actor = makeActor({ circle: "Dock Workers", contacts: [{ id: "a", name: "Lena", note: "Gets people past the gate" }] });
  answer = async ({ content }) => { const { name, scope } = JSON.parse(content.innerHTML); return { name, scope, scale: "region", everywhere: true }; };
  await saveContactTruth(actor, "a");
  await saveContactTruth(actor);
  assert.deepEqual(saved.map(({ name, scope }) => [name, scope]), [["Contact of Kade: Lena", "Gets people past the gate"], ["Circle of Kade: Dock Workers", ""]]);
  answer = async () => null;
  await saveContactTruth(actor, "a");
  assert.equal(saved.length, 2);
  answer = () => assert.fail("the window opened");
  await saveContactTruth(actor, "gone");
  await saveContactTruth(makeActor({ circle: "" }));
  game.user.isGM = false;
  await saveContactTruth(actor, "a");
  game.user.isGM = true;
});
