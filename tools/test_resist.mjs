// Checks Resist, armour and running dry against the book: Core Rules §2.6 (order), §6 (Resist), §6.1 (running dry) and Generic Playbooks
// §2.3 (armour). Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-conflict", "en-effects", "en-recovery"].map(name => JSON.parse(readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at[part], words).replace(/{(\w+)}/g, (token, name) => data[name]);

const GM = { id: "gm", isGM: true };
const PLAYER = { id: "player", isGM: false };
const OTHER = { id: "other", isGM: false };
let kade, messages, dice, formula, saved, updates;

globalThis.document = { createElement: () => ({}) };
globalThis.CONFIG = { queries: {}, sounds: { dice: "dice" } };
globalThis.Hooks = { on: () => 1, off: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: () => {} } };
globalThis.game = {
  i18n: { format, localize: format }, user: GM, users: [GM, PLAYER, OTHER],
  messages: { get: id => messages[id] },
  settings: { register: () => {}, get: (system, name) => structuredClone(saved[name]), set: async (system, name, value) => { saved[name] = value; } }
};
globalThis.fromUuidSync = uuid => (uuid === "Kade" ? kade : null);
const makeMessage = (id, data) => ({ ...structuredClone(data), id, async update(change) { Object.assign(this, structuredClone(change)); } });
globalThis.getDocumentClass = () => ({ getSpeaker: () => ({}), create: async (data, options) => {
  const id = `m${Object.keys(messages).length + 1}`;
  return (messages[id] = { ...makeMessage(id, { ...data, rolls: [] }), options });
} });
globalThis.Roll = class {
  constructor(text) { formula = text; }
  async evaluate() { this.dice = [{ results: dice.map(result => ({ result })) }]; return this; }
};
class Field {}
globalThis.foundry = {
  data: { fields: Object.fromEntries(["Array", "Boolean", "HTML", "Number", "Object", "Schema", "String"].map(name => [`${name}Field`, Field])) },
  abstract: { TypeDataModel: class {} },
  utils: { randomID: () => `id${Math.random()}` },
  applications: {
    api: { ApplicationV2: class {}, DialogV2: {}, HandlebarsApplicationMixin: Base => class extends Base {} },
    handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) }
  }
};

const { openSteps, severityLeft } = await import("../module/card-rules.mjs");
const { breaksArmour, armourTiers, edgeOf, harmLeft, payCost, readResist, resistDice } = await import("../module/resist-rules.mjs");
const { registerResist } = await import("../module/resist-pay.mjs");
const { registerCards } = await import("../module/card.mjs");
registerResist();
registerCards();

const status = (name, marks, more = {}) => ({ id: name, name, helpful: false, marks, scope: "", ending: "", pool: "", ...more });
beforeEach(() => {
  messages = {}; dice = [10, 3]; updates = 0;
  saved = { sharedTotals: { weal: 3, woe: 5 }, conflict: { now: null }, sceneList: { conditions: [], truths: [] } };
  kade = {
    uuid: "Kade", name: "Kade", type: "character", testUserPermission: who => who.isGM || who.id === "player",
    system: {
      effortLevel: 1, tyche: { value: 1 }, statuses: [], armour: { value: 0, note: "", damaged: false },
      pools: Object.fromEntries(["soma", "metis", "psyche", "pneuma"].map(id => [id, { value: 9, max: 9, edge: 0 }]))
    },
    async update(changes) {
      updates++;
      for (const [path, value] of Object.entries(changes)) {
        const keys = path.split(".");
        const last = keys.pop();
        keys.reduce((at, key) => at[key], this)[last] = structuredClone(value);
      }
    }
  };
  kade._source = kade;
});

const makeCard = extra => ({
  actor: "Kade", adversary: false, heading: "", tagNames: [], modifiers: [], costs: [], dry: [], dice: { complication: 6, others: [12], risk: 0 }, modifier: 0,
  difficulty: 15, tags: 0, risky: 0, bonus: { effort: 0, weal: 0, woe: 0, help: 0, specialisation: 0 }, helpers: 0, invokes: 0,
  complications: [], power: { effort: 0, weal: 2 }, banked: null, ...extra
});
const post = (extra, more = {}) => { messages.card = makeMessage("card", { flags: { "syntyche-2d12": { card: makeCard(extra) } }, author: GM, whisper: [], ...more }); };
const offer = (level, extra) => post({ effects: [{ id: "e", effect: "attack", name: "wounded", level, target: { uuid: "Kade", name: "Kade" }, scope: "", ending: "", cost: level, status: "offered", result: "" }] }, extra);
const card = () => messages.card.flags["syntyche-2d12"].card;
const resistCard = () => Object.values(messages).at(-1).flags["syntyche-2d12"].resist;
const start = (request = {}, who = PLAYER) => CONFIG.queries["syntyche-2d12.startResist"]({ actor: "Kade", pool: "soma", source: { message: "card", effect: "e" }, harm: null, mode: "public", ...request }, { user: who });
const pay = (request, who = PLAYER) => CONFIG.queries["syntyche-2d12.payResist"]({ message: Object.keys(messages).at(-1), ...request }, { user: who });
const levels = () => Object.fromEntries(kade.system.statuses.map(({ name, marks }) => [name, Math.max(...marks)]));
const byHand = tier => ({ source: null, harm: { kind: "status", name: "wounded", tier } });

test("the highest die sets the cost, and Edge only changes the number of dice", () => {
  for (const [die, cost] of [[12, 1], [9, 1], [8, 2], [5, 2], [4, 3], [1, 3]]) assert.equal(readResist([die, 1], 0).cost, cost);
  assert.deepEqual([3, 1, 0, -1, -4].map(resistDice), [5, 3, 2, 1, 1]);
  assert.equal(readResist([9], -1).cost, 1);
  assert.equal(readResist([9], -2).cost, 2);
  assert.equal(readResist([2], -2).cost, 3);
});

test("two 12s cost nothing, but never below Edge 0", () => {
  assert.deepEqual(readResist([12, 12, 4], 1), { highest: 12, clears: true, cost: 0 });
  assert.equal(readResist([12], -1).clears, false);
});

test("emptying or exceeding a pool runs it dry at tier 1 plus the overrun", () => {
  assert.deepEqual(payCost(3, 2), { left: 1, dry: 0 });
  assert.deepEqual(payCost(2, 2), { left: 0, dry: 1 });
  assert.deepEqual(payCost(0, 3), { left: 0, dry: 4 });
  assert.deepEqual(payCost(0, 0), { left: 0, dry: 0 });
});

test("armour, damage and heavy armour's Edge", () => {
  assert.deepEqual([[0], [1], [2], [2, true], [1, true], [0, true]].map(([value, damaged]) => armourTiers({ value, damaged })), [0, 1, 2, 1, 0, 0]);
  assert.deepEqual(harmLeft({ kind: "status", tier: 5 }, 2), { tier: 1 });
  assert.deepEqual(harmLeft({ kind: "status", tier: 2 }, 2), { tier: 0 });
  assert.equal(breaksArmour({ kind: "status", tier: 4 }, 1), true);
  assert.equal(breaksArmour({ kind: "status", tier: 3 }, 1), false);
  assert.equal(breaksArmour({ kind: "status", tier: 6 }, 0), false);
  const { pools } = kade.system;
  assert.equal(edgeOf({ pools, armour: { value: 2 } }, "metis"), -1);
  assert.equal(edgeOf({ pools, armour: { value: 2, damaged: true } }, "metis"), -1);
  assert.equal(edgeOf({ pools, armour: { value: 2 } }, "soma"), 0);
  assert.equal(edgeOf({ pools }, "metis"), 0);
});

test("Resisting an Effect: nothing is paid until the player chooses, then the rest is recorded once", async () => {
  offer(4);
  kade.system.armour.value = 1;
  assert.equal(await start({ armour: true }), null);
  assert.match(formula, /^2d12kh1/);
  assert.equal(card().effects[0].status, "resisting");
  assert.equal(updates, 0);
  assert.notEqual(await start(), null); // One Resist for each harm.
  assert.notEqual(await pay({ method: "pool" }, OTHER), null);
  assert.notEqual(await pay({ method: "free" }), null);
  assert.equal(await pay({ method: "pool" }), null);
  assert.equal(updates, 1);
  assert.equal(kade.system.pools.soma.value, 8);
  assert.deepEqual(levels(), { wounded: 1 }); // 4, less 2 for Resist and 1 for armour.
  assert.equal(kade.system.armour.damaged, true); // The tier before Resist was 4.
  assert.equal(card().effects[0].status, "applied");
  assert.notEqual(await pay({ method: "pool" }), null);
});

test("armour that was turned off isn't damaged, and what's left stacks", async () => {
  offer(4);
  kade.system.armour.value = 2;
  kade.system.statuses = [status("wounded", [2])];
  await start({ armour: false });
  await pay({ method: "pool" });
  assert.deepEqual(levels(), { wounded: 3 });
  assert.equal(kade.system.armour.damaged, false);
});

test("harm that is fully stopped isn't recorded", async () => {
  offer(2);
  await start();
  await pay({ method: "pool" });
  assert.deepEqual(kade.system.statuses, []);
});

test("overrunning records the running-dry status before the harm", async () => {
  dice = [2, 1];
  kade.system.pools.soma.value = 1;
  await start(byHand(3));
  await pay({ method: "pool", dry: { name: "spent", scope: "", ending: "" } });
  assert.equal(kade.system.pools.soma.value, 0);
  assert.deepEqual(kade.system.statuses.map(({ name, pool, marks }) => [name, pool, Math.max(...marks)]), [["spent", "soma", 3], ["wounded", "", 1]]);
});

test("Resist harder spends 1 Tychē Point and clears nothing", async () => {
  kade.system.statuses = [status("tired", [1])];
  await start(byHand(3));
  assert.equal(await pay({ method: "tyche", clear: "tired" }), null);
  assert.equal(kade.system.tyche.value, 0);
  assert.equal(kade.system.pools.soma.value, 9);
  assert.deepEqual(levels(), { tired: 1, wounded: 1 });
  await start(byHand(3));
  assert.notEqual(await pay({ method: "tyche" }), null);
});

test("an ability can make it free, but has to be named", async () => {
  await start(byHand(3));
  assert.notEqual(await pay({ method: "ability", ability: " " }), null);
  assert.equal(await pay({ method: "ability", ability: "Iron Will" }), null);
  assert.equal(kade.system.pools.soma.value, 9);
});

test("a double 12 clears a tier 1 status, but not one from running dry", async () => {
  dice = [12, 12];
  kade.system.statuses = [status("tired", [1]), status("spent", [1], { pool: "soma" }), status("hurt", [2])];
  await start(byHand(2));
  assert.notEqual(await pay({ method: "free", clear: "spent" }), null);
  assert.notEqual(await pay({ method: "free", clear: "hurt" }), null);
  assert.notEqual(await pay({ method: "pool" }), null);
  assert.equal(await pay({ method: "free", clear: "tired" }), null);
  assert.deepEqual(levels(), { spent: 1, hurt: 2 });
});

test("a double 12 with nothing to clear finishes at once", async () => {
  dice = [12, 12];
  offer(3);
  await start();
  assert.equal(resistCard().status, "done");
  assert.equal(card().effects[0].status, "applied");
  assert.deepEqual(levels(), { wounded: 1 });
});

test("cancelled harm costs nothing, and a deleted card doesn't stop the payment", async () => {
  offer(4);
  await start();
  card().effects[0].status = "cancelled";
  assert.equal(await pay({ method: "pool" }), null);
  assert.equal(kade.system.pools.soma.value, 9);
  assert.equal(resistCard().status, "done");
  offer(4);
  await start();
  const id = Object.keys(messages).at(-1);
  delete messages.card;
  assert.equal(await pay({ message: id, method: "pool" }), null);
  assert.deepEqual(levels(), { wounded: 2 });
});

test("Resist lowers a complication by one severity, and ends buyoffs and extra Power", async () => {
  post({ power: { effort: 0, weal: 0 }, complications: [{ source: "roll", severity: "major", text: "fire" }, { source: "gm", severity: "minor", text: "" }] });
  assert.deepEqual(openSteps(card()).resist, [0, 1]);
  assert.equal(await start({ source: { message: "card", index: 0 } }), null);
  const steps = openSteps(card());
  assert.deepEqual([steps.resist, steps.buyOff, steps.reduce, steps.power, steps.add, steps.invoke], [[1], [1], [1], false, false, false]);
  await pay({ method: "pool" });
  assert.equal(severityLeft(card().complications[0]), 2);
  assert.notEqual(await start({ source: { message: "card", index: 0 } }), null);
  assert.deepEqual(kade.system.statuses, []);
});

test("a complication that gives a status uses the status rule", async () => {
  post({ complications: [{ source: "roll", severity: "moderate", text: "burns" }] });
  await start({ source: { message: "card", index: 0 }, harm: { kind: "status", name: "burned", tier: 3 } });
  await pay({ method: "pool" });
  assert.deepEqual(levels(), { burned: 1 });
});

test("a banked card's complication can still be Resisted, but not a bought-off one", () => {
  const complications = [{ source: "roll", severity: "minor", text: "" }];
  assert.deepEqual(openSteps(makeCard({ complications, banked: 0 })).resist, [0]);
  assert.deepEqual(openSteps(makeCard({ complications: [{ ...complications[0], boughtOff: true }] })).resist, []);
  assert.deepEqual(openSteps(makeCard({ complications, over: "cleared" })).resist, []);
});

test("other people can't Resist for a character, and wrong harm is refused", async () => {
  offer(3);
  assert.notEqual(await start({}, OTHER), null);
  assert.notEqual(await start({ pool: "luck" }), null);
  for (const tier of [0, 7, "x"]) assert.notEqual(await start(byHand(tier)), null);
  assert.equal(Object.keys(messages).length, 1);
});

test("a Resist card is as private as the harm, or as the player's own setting", async () => {
  offer(3, { whisper: ["gm"] });
  await start();
  assert.deepEqual(Object.values(messages).at(-1).whisper.sort(), ["gm", "player"]);
  for (const [mode, seen] of [["public", []], ["self", ["player"]], ["gm", ["gm", "player"]], ["blind", ["gm", "player"]]]) {
    await start({ ...byHand(3), mode });
    assert.deepEqual(Object.values(messages).at(-1).whisper, seen, mode);
    assert.equal(Object.values(messages).at(-1).author, "player");
  }
});
