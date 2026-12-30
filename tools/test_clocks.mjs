// Checks progress clocks against the book (Core Rules §5, §7). Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-conflict", "en-effects", "en-recovery", "en-clocks"].map(name => JSON.parse(readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at[part], words).replace(/{(\w+)}/g, (token, name) => data[name]);

const GM = { id: "gm", isGM: true };
const PLAYER = { id: "player", isGM: false };
let user, saved, warnings, actors, messages, answers, asked, count = 0;

class Field {}
globalThis.document = { createElement: () => ({}) };
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.Hooks = { on: () => 1, off: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.game = {
  i18n: { format, localize: text => (text.startsWith("SYNTYCHE.") ? format(text) : text) },
  get user() { return user; },
  users: { get activeGM() { return { isSelf: false, query: (name, request) => CONFIG.queries[name](structuredClone(request), { user }) }; } },
  messages: { get: id => messages[id] },
  settings: {
    register: () => {},
    get: (system, name) => structuredClone({ messageMode: "public", ...saved }[name] ?? { conditions: [], truths: [], list: [] }),
    set: async (system, name, value) => { saved[name] = structuredClone(value); }
  }
};
globalThis.fromUuid = async uuid => actors[uuid] ?? null;
globalThis.fromUuidSync = uuid => actors[uuid] ?? null;
globalThis.getDocumentClass = () => ({ getSpeaker: () => ({}), create: async data => {
  const id = `m${Object.keys(messages).length + 1}`;
  messages[id] = { ...structuredClone(data), id, author: user, async update(change) { Object.assign(this, structuredClone(change)); } };
  return messages[id];
} });
globalThis.foundry = {
  data: { fields: Object.fromEntries(["Array", "Boolean", "HTML", "Number", "Object", "Schema", "String"].map(name => [`${name}Field`, Field])) },
  abstract: { TypeDataModel: class {} },
  utils: { randomID: () => `id${++count}` },
  applications: {
    api: {
      ApplicationV2: class { async _prepareContext() { return {}; } },
      DialogV2: { input: async () => { await asked?.(); return answers; } },
      HandlebarsApplicationMixin: Base => class extends Base {}
    },
    handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) }
  }
};

const { drawClock } = await import("../module/clock-face.mjs");
const { SIZES, changeClocks, groupClocks, openChoices } = await import("../module/clock-rules.mjs");
const { applyTick, getClocks, registerClocks, requestClocks, tickChoices } = await import("../module/clock-store.mjs");
const { clocksContext } = await import("../module/clocks.mjs");
const { registerCards } = await import("../module/card.mjs");
const { registerSharedTotals } = await import("../module/shared-totals.mjs");
registerSharedTotals();
registerClocks();
registerCards();

const as = async (who, job) => { user = who; try { return await job(); } finally { user = GM; } };
const gm = request => as(GM, () => requestClocks(request));
const get = id => getClocks().find(clock => clock.id === id);
const add = (id, details = {}) => gm({ type: "add", id, details: { name: id, size: "4", type: "player", ...details } });
const times = async (number, request) => { for (let done = 0; done < number; done++) await gm(request); };
const cards = () => Object.values(messages).filter(message => message.flags?.["syntyche-2d12"]?.clock);

beforeEach(() => {
  user = GM;
  saved = { sharedTotals: { weal: 3, woe: 2 }, clocks: { list: [] }, conflict: { now: null } };
  warnings = [];
  messages = {};
  actors = {
    Kade: { uuid: "Kade", name: "Kade", type: "character", testUserPermission: who => who.isGM || who.id === "player", system: { effortLevel: 1, statuses: [], tyche: { value: 3 } } }
  };
});

test("a clock has 2 to 16 segments, and a new one starts hidden, open and empty", async () => {
  assert.deepEqual([SIZES[0], SIZES.at(-1), SIZES.length], [2, 16, 15]);
  await add("Vault", { size: "16", note: " It opens " });
  assert.deepEqual(get("Vault"), { id: "Vault", marks: [], hidden: true, locked: false, race: "", opens: "", name: "Vault", size: 16, type: "player", note: "It opens" });
  for (const size of ["1", "17", "4.5", ""]) assert.equal(await add("Bad", { size }), false);
  assert.equal(await add("Blank", { name: " " }), false);
  assert.equal(getClocks().length, 1);
});

test("players can't change clocks", async () => {
  await add("Vault");
  assert.equal(await as(PLAYER, () => requestClocks({ type: "fill", id: "Vault" })), false);
  assert.equal(get("Vault").marks.length, 0);
});

test("Spend 1 Woe takes a Woe, and removing that segment gives it back", async () => {
  await add("Guards", { type: "danger" });
  await gm({ type: "fill", id: "Guards" });
  await gm({ type: "woe", id: "Guards" });
  assert.equal(saved.sharedTotals.woe, 1);
  await gm({ type: "unfill", id: "Guards" });
  assert.equal(saved.sharedTotals.woe, 2);
  await gm({ type: "unfill", id: "Guards" }); // This one was free.
  assert.equal(saved.sharedTotals.woe, 2);
  assert.equal(await gm({ type: "unfill", id: "Guards" }), false);
});

test("Woe can't fill a Danger clock without Woe, past its last segment, or a Player clock", async () => {
  await add("Guards", { type: "danger", size: "2" });
  await add("Vault");
  assert.equal(await gm({ type: "woe", id: "Vault" }), false);
  saved.sharedTotals.woe = 0;
  assert.equal(await gm({ type: "woe", id: "Guards" }), false);
  assert.equal(get("Guards").marks.length, 0);
  saved.sharedTotals.woe = 3;
  await times(3, { type: "woe", id: "Guards" });
  assert.equal(get("Guards").marks.length, 2);
  assert.equal(saved.sharedTotals.woe, 1);
});

test("a full clock stays until it's reset, and a clock can't shrink below its filled segments", async () => {
  await add("Vault");
  await times(4, { type: "fill", id: "Vault" });
  assert.equal(await gm({ type: "fill", id: "Vault" }), false);
  assert.equal(await gm({ type: "edit", id: "Vault", details: { name: "Vault", size: "3", type: "player" } }), false);
  await gm({ type: "reset", id: "Vault" });
  assert.equal(get("Vault").marks.length, 0);
});

test("chat hears only about visible clocks, and never gets the note", async () => {
  await add("Vault", { size: "2", note: "SECRET" });
  await times(2, { type: "fill", id: "Vault" });
  assert.equal(cards().length, 0);
  await gm({ type: "reset", id: "Vault" });
  await gm({ type: "show", id: "Vault" });
  await gm({ type: "fill", id: "Vault" });
  assert.equal(cards().length, 1);
  await gm({ type: "fill", id: "Vault" });
  assert.equal(cards().length, 2);
  await gm({ type: "hide", id: "Vault" });
  assert.equal(cards().length, 2);
  assert.deepEqual(cards()[1].flags["syntyche-2d12"].clock, { size: 2, filled: 2, look: "player" });
  assert.doesNotMatch(JSON.stringify(messages), /SECRET/);
});

test("players see nothing of a hidden clock, a note, or a rival or link that is hidden", async () => {
  await add("Vault", { note: "SECRET" });
  await add("Guards", { type: "danger", race: "Vault" });
  await add("Alarm", { type: "danger" });
  await gm({ type: "edit", id: "Vault", details: { name: "Vault", size: 4, type: "player", note: "SECRET", race: "Guards", opens: "Alarm" } });
  assert.equal(clocksContext(getClocks(), true, 2).groups[0].race, true);
  assert.deepEqual(clocksContext(getClocks(), false, 2).groups, []);
  await gm({ type: "show", id: "Vault" });
  const { groups } = clocksContext(getClocks(), false, 2);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].race, false);
  assert.deepEqual(groups[0].clocks[0].buttons, []);
  assert.doesNotMatch(JSON.stringify(groups), /SECRET|Guards|Alarm/);
});

test("a clock is in one race at a time", async () => {
  await add("One");
  await add("Two", { race: "One" });
  await add("Three", { race: "One" });
  assert.deepEqual(["One", "Two", "Three"].map(id => get(id).race), ["Three", "", "One"]);
  assert.deepEqual(groupClocks(getClocks(), true).map(group => group.map(({ id }) => id)), [["One", "Three"], ["Two"]]);
  await gm({ type: "remove", id: "Three" });
  assert.equal(get("One").race, "");
});

test("a linked clock is locked until its opener is full and the GM opens it, which also shows it", async () => {
  await add("Second", { type: "danger" });
  await add("First", { size: "2", opens: "Second" });
  assert.equal(get("Second").locked, true);
  for (const type of ["woe", "fill", "open"]) assert.equal(await gm({ type, id: "Second" }), false, type);
  assert.equal(saved.sharedTotals.woe, 2);
  await times(2, { type: "fill", id: "First" });
  assert.equal(get("Second").locked, true);
  await gm({ type: "open", id: "Second" });
  assert.deepEqual([get("Second").locked, get("Second").hidden, get("First").opens], [false, false, ""]);
  assert.equal(cards().length, 1);
});

test("links can't go in a circle, and taking one away unlocks the clock", async () => {
  await add("C");
  await add("B", { opens: "C" });
  await add("A", { opens: "B" });
  assert.deepEqual(openChoices(getClocks(), "C"), []);
  assert.equal(await gm({ type: "edit", id: "C", details: { name: "C", size: 4, type: "player", opens: "A" } }), false);
  await gm({ type: "edit", id: "A", details: { name: "A", size: 4, type: "player", opens: "C" } });
  assert.deepEqual(["B", "C"].map(id => get(id).locked), [false, true]);
  assert.equal(get("B").opens, "");
  await gm({ type: "remove", id: "A" });
  assert.equal(get("C").locked, false);
});

test("a change that fails leaves the list alone", () => {
  const clocks = [{ id: "A", name: "A", size: 4, type: "player", marks: [], hidden: true, locked: false, race: "", opens: "" }];
  const before = structuredClone(clocks);
  changeClocks(clocks, { type: "fill", id: "A", count: 3 });
  assert.deepEqual(clocks, before);
  for (const count of [0, -1, 1.5, 5]) assert.equal(changeClocks(clocks, { type: "fill", id: "A", count }).problem, "full");
});

test("every size is drawn with that many segments, and the right number filled", () => {
  for (const size of SIZES) {
    const svg = drawClock({ size, filled: size - 1, look: "danger" });
    assert.equal(svg.match(/<path/g).length, size);
    assert.equal(svg.match(/class="filled"/g).length, size - 1);
    assert.doesNotMatch(svg, /NaN|undefined/);
  }
  assert.doesNotMatch(drawClock({ size: "<b>", filled: 0, look: "<script>" }), /script|<b>/);
});

/* ---- Buying Tick ---- */

function post(power) {
  messages.card = {
    flags: { "syntyche-2d12": { card: {
      actor: "Kade", adversary: false, heading: "", tagNames: [], modifiers: [], costs: [], dry: [], dice: { complication: 6, others: [12], risk: 0 }, modifier: 0,
      difficulty: 15, tags: 0, risky: 0, bonus: { effort: 0, weal: 0, woe: 0, help: 0, specialisation: 0 }, helpers: 0, invokes: 0,
      complications: [], power: { effort: 0, weal: power - 2 }, banked: null
    } } },
    async update(change) { Object.assign(this, structuredClone(change)); }
  };
}
const spend = (who, request) => as(who, () => CONFIG.queries["syntyche-2d12.spendOnCard"]({ message: "card", ...request }, { user: who }));
const buy = (who, clock, level, name = "") => spend(who, { step: "buyEffect", details: { effect: "tick", clock, name, level } });
const effects = () => messages.card.flags["syntyche-2d12"].card.effects ?? [];

test("a player's Tick waits for the GM, then fills the clock", async () => {
  await add("Vault");
  await gm({ type: "show", id: "Vault" });
  post(6);
  assert.equal(await buy(PLAYER, "Vault", 3, "A false name"), null);
  assert.deepEqual([effects()[0].name, effects()[0].cost, effects()[0].status], ["Vault", 3, "waiting"]);
  assert.equal(get("Vault").marks.length, 0);
  assert.equal(await spend(GM, { step: "applyEffect", id: effects()[0].id }), null);
  assert.equal(get("Vault").marks.length, 3);
  assert.equal(effects()[0].result, "Now 3 of 4.");
});

test("the GM's own Tick fills the clock at once, and a full visible clock is announced", async () => {
  await add("Vault");
  await gm({ type: "show", id: "Vault" });
  post(6);
  assert.equal(await buy(GM, "Vault", 4), null);
  assert.equal(get("Vault").marks.length, 4);
  assert.equal(cards().length, 2);
});

test("Tick can't be bought for a clock that is hidden, locked, full, dangerous or too small", async () => {
  await add("Hidden");
  await add("Guards", { type: "danger" });
  await add("Locked");
  await add("Vault", { opens: "Locked" });
  for (const id of ["Guards", "Locked", "Vault"]) await gm({ type: "show", id });
  assert.deepEqual(tickChoices().map(({ id }) => id), ["Vault"]);
  post(8);
  for (const id of ["Hidden", "Guards", "Locked", "Missing"]) assert.equal(typeof await buy(PLAYER, id, 1, "x"), "string", id);
  assert.equal(await buy(PLAYER, "Vault", 5), "Vault only has room for 4 more.");
  assert.equal(effects().length, 0);
});

test("Apply stops if there's too little room, and Change can lower the segments", async () => {
  await add("Vault");
  await gm({ type: "show", id: "Vault" });
  post(6);
  await buy(PLAYER, "Vault", 3);
  await times(2, { type: "fill", id: "Vault" });
  const { id } = effects()[0];
  assert.equal(await spend(GM, { step: "applyEffect", id }), "Vault only has room for 2 more.");
  assert.equal(effects()[0].status, "waiting");
  assert.equal(await spend(GM, { step: "applyEffect", id, details: { effect: "tick", clock: "Vault", level: 2 } }), null);
  assert.deepEqual([get("Vault").marks.length, effects()[0].cost], [4, 2]);
});

test("a typed name, or a Tick bought before version 0.16.0, is only noted", async () => {
  post(6);
  assert.equal(await buy(GM, "", 2, "Old clock"), null);
  assert.equal(effects()[0].result, "Noted.");
  assert.deepEqual(await applyTick({ name: "Old", level: 2 }), { result: "Noted." });
});

test("a clock hidden after the purchase can be filled without showing its count", async () => {
  await add("Vault");
  await gm({ type: "show", id: "Vault" });
  post(6);
  await buy(PLAYER, "Vault", 1);
  await gm({ type: "hide", id: "Vault" });
  await spend(GM, { step: "applyEffect", id: effects()[0].id });
  assert.equal(get("Vault").marks.length, 1);
  assert.deepEqual([effects()[0].status, effects()[0].result], ["applied", ""]);
});

test("one Tick can fill all 16 segments", async () => {
  await add("Region", { size: "16" });
  await gm({ type: "show", id: "Region" });
  post(17);
  assert.equal(await buy(GM, "Region", 16), null);
  assert.equal(get("Region").marks.length, 16);
});
