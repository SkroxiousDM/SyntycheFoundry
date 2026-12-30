// Checks the four rests against the book (Core Rules §6.5). Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-conflict", "en-effects", "en-recovery"].map(name => JSON.parse(readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at[part], words).replace(/{(\w+)}/g, (token, name) => data[name]);

let kade, messages, answers, rolls, die, shown, warnings;
class Field {}
globalThis.document = { createElement: () => ({}) };
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.Hooks = { on: () => 1, off: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: text => warnings.push(text), info: () => {} } };
globalThis.game = {
  i18n: { format, localize: key => (key.startsWith("SYNTYCHE.") ? format(key) : key) }, user: { id: "gm", isGM: true },
  messages: { get: id => messages[id] },
  settings: { register: () => {}, get: (system, name) => (name === "messageMode" ? "public" : { now: null, time: null }), set: async () => {} },
  time: { worldTime: 0, calendar: null }
};
globalThis.getDocumentClass = () => ({ getSpeaker: () => ({}), create: async data => {
  const id = `m${Object.keys(messages).length + 1}`;
  return (messages[id] = { ...data, id, canUserModify: () => true, async update(change) { Object.assign(this, change); } });
} });
globalThis.Roll = class { async evaluate() { rolls++; this.total = die; return this; } };
globalThis.foundry = {
  data: { fields: Object.fromEntries(["Array", "Boolean", "HTML", "Number", "Object", "Schema", "String"].map(name => [`${name}Field`, Field])) },
  abstract: { TypeDataModel: class {} },
  utils: { randomID: () => "id" },
  applications: {
    api: { ApplicationV2: class {}, HandlebarsApplicationMixin: Base => class extends Base {},
      DialogV2: { input: async ({ window }) => { shown.push(window.title); const next = answers.shift(); return typeof next === "function" ? next() : next; }, confirm: async () => answers.shift() } },
    handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) }
  }
};

const { RESTS, nextRest, planFourth, planSplit, restPoints } = await import("../module/rest-rules.mjs");
const { takeRest } = await import("../module/rest.mjs");
const { newDay } = await import("../module/new-day.mjs");

const dry = (id, level, pool = "soma") => ({ id, name: id, helpful: false, marks: [level], scope: "", ending: "", pool });
beforeEach(() => {
  messages = {}; answers = []; rolls = 0; die = 7; shown = []; warnings = [];
  kade = {
    uuid: "Kade", name: "Kade", type: "character",
    system: {
      pools: Object.fromEntries(["soma", "metis", "psyche", "pneuma"].map(id => [id, { value: 5, max: 9, edge: 3 }])),
      statuses: [], rest: { taken: 0, points: 0, message: "" }
    },
    async update(changes) {
      for (const [path, value] of Object.entries(changes)) {
        const keys = path.split(".");
        const last = keys.pop();
        keys.reduce((at, key) => at[key], this)[last] = structuredClone(value);
      }
    }
  };
  kade._source = kade;
  game.actors = [kade];
});

test("each rest halves the die, rounds up, then adds its bonus", () => {
  assert.deepEqual([1, 2, 7, 12].map(roll => restPoints(roll, "first")), [1, 1, 4, 6]);
  assert.deepEqual(["first", "second", "third"].map(rest => restPoints(7, rest)), [4, 5, 6]);
  assert.equal(restPoints(7, "third", true), 7);
  assert.deepEqual([0, 1, 2, 3].map(nextRest), RESTS);
});

test("a split can't pass a pool's maximum, a status's tier or the points rolled", () => {
  const { system } = kade;
  system.statuses = [dry("spent", 2), { ...dry("injured", 1, ""), id: "injured" }];
  const plan = (pools, tiers = {}) => planSplit(system, { pools, tiers }, 6);
  assert.equal(plan({ soma: 5 }).problem, "full");
  assert.equal(plan({ soma: 4, metis: 3 }).problem, "points");
  for (const value of [-1, 0.5, NaN]) assert.equal(plan({ soma: value }).problem, "number");
  assert.equal(plan({}, { spent: 3 }).problem, "tier");
  assert.equal(plan({}, { injured: 1 }).problem, "tier"); // Injuries don't recover through rest.
  assert.deepEqual(plan({ soma: 2 }, { spent: 2 }), { pools: { soma: 7 }, statuses: [system.statuses[1]] });
});

test("only Depletion recovers through rest, whatever caused it", () => {
  const { system } = kade;
  system.statuses = [{ ...dry("worn", 1, ""), recovery: "depletion" }, { ...dry("torn", 1), recovery: "injury" }];
  assert.deepEqual(planFourth(system, ["worn", "torn"]).statuses.map(({ id }) => id), ["torn"]);
  assert.equal(planSplit(system, { pools: {}, tiers: { torn: 1 } }, 6).problem, "tier");
});

test("the Fourth rest fills pools without lowering any, and clears only the chosen running-dry statuses", () => {
  const { system } = kade;
  system.pools.metis.value = 11;
  system.statuses = [dry("spent", 6), dry("cursed", 2, "pneuma"), dry("injured", 1, "")];
  const plan = planFourth(system, ["spent", "injured"]);
  assert.deepEqual(plan.pools, { soma: 9, psyche: 9, pneuma: 9 });
  assert.deepEqual(plan.statuses.map(({ id }) => id), ["cursed", "injured"]);
});

test("closing the split window keeps the roll, and Rest goes back to it", async () => {
  answers = [{ quick: true }, null];
  await takeRest(kade);
  assert.deepEqual(kade.system.rest, { taken: 0, points: 5, message: "m1" });
  assert.equal(kade.system.pools.soma.value, 5);
  answers = [{ "pool-soma": 3, "pool-metis": 1 }];
  await takeRest(kade);
  assert.equal(rolls, 1);
  assert.deepEqual([kade.system.pools.soma.value, kade.system.pools.metis.value], [8, 6]);
  assert.deepEqual(kade.system.rest, { taken: 1, points: 0, message: "" });
  assert.equal(Object.keys(messages).length, 1); // The first card is updated.
  assert.match(messages.m1.content, /Points not used: 1/);
});

test("a full cycle offers all four rests, then starts again", async () => {
  answers = [{}, {}, {}, {}, {}, {}, {}, {}, null];
  for (let rest = 0; rest < 5; rest++) await takeRest(kade);
  assert.deepEqual(shown.filter(title => !title.startsWith("Recover")).map(title => title.split(" ")[0]), ["First", "Second", "Third", "Fourth", "First"]);
  assert.equal(kade.system.pools.soma.value, 9);
});

test("closing the first window rolls nothing", async () => {
  answers = [null];
  await takeRest(kade);
  assert.equal(rolls, 0);
  assert.equal(kade.system.rest.taken, 0);
});

test("a double click opens one window", async () => {
  answers = [{}, null, {}, null];
  await Promise.all([takeRest(kade), takeRest(kade)]);
  assert.equal(rolls, 1);
});

test("New day resets the cycle, and an old split window can't be confirmed", async () => {
  answers = [{}, async () => { answers = [{ time: "night" }]; await newDay(); return { "pool-soma": 4 }; }];
  await takeRest(kade);
  assert.equal(kade.system.pools.soma.value, 5);
  assert.deepEqual(kade.system.rest, { taken: 0, points: 0, message: "" });
  assert.equal(warnings.length, 1);
});
