// Checks boss phases, reserves and arrivals. Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-conflict", "en-effects", "en-recovery"].map(name => JSON.parse(readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at[part], words).replace(/{(\w+)}/g, (token, name) => data[name]);
let asGM, saved, warnings, messages, confirms, answer, answers, actors;
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.Hooks = { on: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.fromUuid = async uuid => actors[uuid] ?? null;
globalThis.getDocumentClass = () => ({ getSpeaker: () => ({}), create: async (data, options) => messages.push({ ...data, options }) });
globalThis.game = {
  i18n: { format, localize: format },
  get user() { return { isGM: asGM }; },
  users: { get activeGM() { return { isSelf: false, query: (name, request) => CONFIG.queries[name](structuredClone(request), { user: { isGM: asGM } }) }; } },
  settings: { register: () => {}, get: (system, name) => structuredClone(saved[name] ?? "public"), set: async (system, name, value) => { saved[name] = structuredClone(value); } }
};
globalThis.document = { createElement: () => ({}) };
globalThis.foundry = { abstract: { TypeDataModel: class {} }, data: { fields: {} }, applications: {
  api: {
    ApplicationV2: class { async _prepareContext() { return {}; } },
    DialogV2: { confirm: async ({ content }) => { confirms.push(content); return answer; }, input: async () => answers },
    HandlebarsApplicationMixin: Base => class extends Base {}
  },
  handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) }
} };

const { getConflict, registerConflict, requestChange } = await import("../module/conflict-store.mjs");
const { registerSharedTotals } = await import("../module/shared-totals.mjs");
const { ConflictWindow } = await import("../module/conflict.mjs");
const { desperateRating, lockOf, phaseState, thresholdsFor, weakRating } = await import("../module/phase-rules.mjs");
const { revealPhase } = await import("../module/phases.mjs");
const { askArrivals, askCall } = await import("../module/reserves.mjs");
const { useSpecial } = await import("../module/specials.mjs");
registerConflict();
registerSharedTotals();

const RATINGS = { attack: 3, defend: 6, feint: 1, maneuver: 3 };
const special = (id, name, phase, cost = 1) => ({ id, name, phase, cost, costNote: "", text: `${name} text`, links: [] });
const boss = (more = {}) => ({ uuid: "Actor.b", id: "b", name: "Marshal", type: "adversary", system: {
  rank: "great", role: "", threat: 3, ratings: RATINGS, powerTags: {}, desperate: "attack", specials: [special("s1", "Rally", "start"), special("s2", "Volley Fire", "cornered", 2), special("s3", "Last Stand", "")], ...more } });

const gm = request => { asGM = true; return requestChange(request); };
const view = async isGM => { asGM = isGM; return new ConflictWindow()._prepareContext(); };
const gmSide = () => getConflict().sides.gm;
const states = () => ["cornered", "desperate"].map(phase => phaseState(getConflict(), phase));
const share = (id, value) => gm({ type: "setPerson", side: "gm", id, field: "share", value });
const woe = () => saved.sharedTotals.woe;
const reserve = (id, name = "Hired Gun", uuid = "") => gm({ type: "addReserve", person: { id, name, uuid } });
const call = (id, cost = 1, caller = "v") => gm({ type: "callReserve", conflict: "c", reserve: id, caller, cost });
const lines = side => side.reserves.reserves.map(({ name, status }) => [name, status]);

beforeEach(() => {
  asGM = true;
  saved = { conflict: { now: null }, sharedTotals: { weal: 0, woe: 10 } };
  warnings = []; messages = []; confirms = []; answer = true; answers = null;
  actors = { "Actor.b": boss() };
});

/** Begin with a boss and two escorts, or whichever escorts are listed. */
async function prepare({ total = 14, escorts = ["Knife", "Hound Pack"], bossSide = true } = {}) {
  await gm({ type: "begin", id: "c" });
  await gm({ type: "addPerson", side: "party", person: { id: "k", name: "Kade" } });
  await gm({ type: "addPerson", side: "gm", person: { id: "v", uuid: "Actor.b", name: "Marshal", boss: bossSide } });
  for (const name of escorts) await gm({ type: "addPerson", side: "gm", person: { id: name, name } });
  if (bossSide) await gm({ type: "setSide", side: "gm", field: "bossSide", value: true });
  await gm({ type: "setSetup", side: "party", field: "total", value: 9 });
  await gm({ type: "setSetup", side: "gm", field: "total", value: total });
}
const finish = async () => assert.equal(await gm({ type: "finishSetup" }), true, warnings.join());
const start = async options => { await prepare(options); await finish(); };
async function lock() {
  const { exchange } = getConflict();
  const script = actor => ["attack", "defend", "feint"].map(action => ({ action, actor }));
  for (const [side, actor] of [["party", "k"], ["gm", "v"]]) assert.equal(await (side === "gm" ? gm : request => { asGM = false; return requestChange(request); })({ type: "lock", conflict: "c", exchange, script: script(actor) }), true, warnings.join());
}
const reveal = () => gm({ type: "reveal", revealed: getConflict().revealed });
const apply = () => gm({ type: "applyVolley", exchange: getConflict().exchange, volley: getConflict().revealed });
/** Run volleys until this many are applied. */
async function runTo(count) {
  if (!gmSide().script) await lock();
  while (getConflict().revealed < count) { await reveal(); await apply(); }
}

test("thresholds are half and a third of the start, rounded down", () => {
  for (const [from, cornered, desperate] of [[1, 0, 0], [2, 1, 0], [3, 1, 1], [14, 7, 4]]) assert.deepEqual(thresholdsFor(from), { cornered, desperate });
});

test("Weak is the lowest rating, or the Rank's if the card lacks an action", () => {
  assert.equal(weakRating(RATINGS, "great"), 1);
  assert.equal(weakRating({}, "great"), null);
  assert.ok(weakRating({ attack: 9 }, "established") < 9);
});

test("ticking Boss side copies the sheet's choices, and changes stay in this conflict", async () => {
  await prepare();
  let plan = (await view(true)).sides[1].phases;
  assert.deepEqual(plan.problems, []);
  assert.equal(plan.actions.find(({ selected }) => selected).id, "attack");
  assert.equal(plan.weak, 1);
  assert.deepEqual(plan.specials.map(({ fixed, choices }) => fixed || choices.find(({ selected }) => selected).id), ["start", "cornered", true]);
  assert.match(plan.thresholds, /7.*4/);
  await gm({ type: "setPlan", field: "action", value: "feint" });
  await gm({ type: "setPlan", field: "special", id: "s1", value: "cornered" });
  await gm({ type: "setPlan", field: "special", id: "s3", value: "start" });
  await gm({ type: "setPlan", field: "weak", value: "2" });
  await finish();
  const { phases } = gmSide();
  assert.deepEqual([phases.action, phases.weak, phases.cornered, phases.desperate], ["feint", 2, 7, 4]);
  assert.deepEqual(phases.specials.map(({ unlock }) => unlock), ["cornered", "cornered", "cornered"], "Last Stand always unlocks at Cornered");
  assert.equal(actors["Actor.b"].system.desperate, "attack");
  assert.equal(await gm({ type: "setPlan", field: "action", value: "attack" }), false, "fixed after setup");
});

test("setup warns about missing choices and a low Rank, but goes ahead", async () => {
  actors["Actor.b"] = boss({ rank: "minor", desperate: "", specials: [special("s1", "Rally", "")] });
  await prepare();
  assert.equal((await view(true)).sides[1].phases.problems.length, 3);
  await finish();
  assert.equal(gmSide().phases.specials[0].unlock, "start");
  actors["Actor.b"] = boss({ ratings: { ...RATINGS, attack: null } });
  await gm({ type: "backToSetup" });
  assert.deepEqual((await view(true)).sides[1].phases.problems, [words.Phase.Problem.NoRating]);
});

test("a side without a boss, or defeated in setup, has no phases", async () => {
  await start({ bossSide: false });
  assert.equal(gmSide().phases, undefined);
  await gm({ type: "end" });
  await start({ total: 0 });
  assert.equal(gmSide().phases, undefined);
});

test("a phase is met when the volley is applied, and starts the next volley", async () => {
  await start();
  await lock();
  await reveal();
  await share("v", 3);
  assert.deepEqual(states(), ["off", "off"], "typing a number doesn't start it");
  await apply();
  assert.deepEqual(states(), ["next", "off"], "3 and 2 and 2 make 7");
  assert.equal(lockOf(getConflict(), "s2"), "next");
  await share("v", 0);
  await reveal();
  assert.deepEqual(states(), ["on", "off"]);
  assert.equal(lockOf(getConflict(), "s2"), null);
  await share("v", 9);
  await apply();
  assert.deepEqual(states(), ["on", "off"], "it never reverses");
});

test("both can start at once, and volley 3 counts from the next exchange", async () => {
  await start();
  await runTo(2);
  await share("v", 1); await share("Knife", 1); await share("Hound Pack", 1);
  await runTo(3);
  assert.deepEqual(states(), ["next", "next"]);
  await gm({ type: "nextExchange", arrivals: [] });
  assert.deepEqual(states(), ["on", "on"]);
});

test("clearing every escort makes the boss Cornered, unless it began alone", async () => {
  await start();
  await share("Knife", 0); await share("Hound Pack", 0);
  await runTo(1);
  assert.equal(gmSide().participants.reduce((sum, person) => sum + person.share, 0), 10);
  assert.deepEqual(states(), ["next", "off"]);
  await gm({ type: "end" });
  await start({ escorts: [] });
  await runTo(1);
  assert.deepEqual(states(), ["off", "off"]);
});

test("nothing is checked when the conflict is over or the boss is out", async () => {
  await start();
  for (const id of ["v", "Knife", "Hound Pack"]) await share(id, 0);
  await runTo(1);
  assert.deepEqual(states(), ["off", "off"]);
  await gm({ type: "end" });
  await start();
  await gm({ type: "setPerson", side: "gm", id: "v", field: "out", value: true });
  for (const id of ["v", "Knife", "Hound Pack"]) await share(id, 1);
  const script = actor => ["attack", "defend", "feint"].map(action => ({ action, actor }));
  await gm({ type: "lock", conflict: "c", exchange: 1, script: script("Knife") });
  asGM = false;
  await requestChange({ type: "lock", conflict: "c", exchange: 1, script: script("k") });
  await runTo(1);
  assert.deepEqual(states(), ["off", "off"]);
});

test("Desperate adds 2 to the chosen action and uses Weak for Defend, while the boss can take part", async () => {
  await start();
  const ratings = () => ["attack", "defend", "feint", "maneuver"].map(action => desperateRating(getConflict(), "v", action, RATINGS) ?? RATINGS[action]);
  assert.deepEqual(ratings(), [3, 6, 1, 3]);
  await gm({ type: "setPhase", field: "desperate", value: true });
  assert.deepEqual(ratings(), [3, 6, 1, 3], "it starts next volley");
  await lock();
  await reveal();
  assert.deepEqual(ratings(), [5, 1, 1, 3]);
  assert.equal(desperateRating(getConflict(), "Knife", "attack", RATINGS), null);
  await gm({ type: "setPerson", side: "gm", id: "v", field: "out", value: true });
  assert.equal(states()[1], "paused");
  await gm({ type: "setPerson", side: "gm", id: "v", field: "out", value: false });
  assert.deepEqual(ratings(), [5, 1, 1, 3], "the same volley is a fixed mistake");
  await gm({ type: "setPhase", field: "desperate", value: false });
  assert.deepEqual(ratings(), [3, 6, 1, 3]);
});

test("players see a phase only after the GM reveals it, and never the reserves", async () => {
  await prepare();
  await reserve("r1", "Secret Rider");
  assert.ok(!/Secret Rider|Volley Fire|Last Stand/.test(JSON.stringify(await view(false))));
  await finish();
  await runTo(1);
  assert.equal(await revealPhase("cornered"), undefined);
  assert.equal(messages.length, 0, "it isn't reached yet");
  await gm({ type: "setPhase", field: "cornered", value: true });
  const hidden = JSON.stringify(await view(false));
  assert.ok(!/Cornered|Secret Rider|Volley Fire|Last Stand/.test(hidden));
  asGM = true;
  await revealPhase("cornered");
  await revealPhase("cornered");
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0].options, { messageMode: "public" });
  assert.match(messages[0].content, /Marshal is Cornered.*Last Stand text/);
  assert.ok(!/Volley Fire|Rally/.test(messages[0].content), "the other Specials stay hidden");
  assert.equal((await view(false)).sides[1].known, "Cornered");
  asGM = false;
  assert.equal(await requestChange({ type: "setPhase", field: "desperate", value: true }), false);
});

test("a locked Special warns before any Woe is spent", async () => {
  await start();
  const actor = actors["Actor.b"];
  const use = async (who, id) => { asGM = true; await useSpecial(who, id); return [confirms.length, woe()]; };
  assert.deepEqual(await use(actor, "s1"), [0, 9], "available from the start");
  answer = false;
  assert.deepEqual(await use(actor, "s2"), [1, 9]);
  answer = true;
  assert.deepEqual(await use(actor, "s2"), [2, 7]);
  assert.deepEqual(await use({ ...actor, uuid: "Scene.x.Token.y.Actor.b", isToken: true }, "s2"), [3, 5], "its token");
  assert.deepEqual(await use({ ...actor, uuid: "Actor.other", id: "other" }, "s2"), [3, 3], "someone else");
  await gm({ type: "end" });
  assert.deepEqual(await use(actor, "s2"), [3, 1], "no conflict");
});

test("reserves are listed in setup, one entry per copy, and fixed after", async () => {
  await prepare({ escorts: ["Hired Gun"] });
  await reserve("r1"); await reserve("r2"); await reserve("r3", "Rider");
  await gm({ type: "removeReserve", id: "r3" });
  assert.deepEqual(gmSide().reserves.map(({ name }) => name), ["Hired Gun 2", "Hired Gun 3"]);
  await finish();
  assert.equal(await reserve("r4"), false);
  assert.equal(await gm({ type: "removeReserve", id: "r1" }), false);
});

test("calls are open before volley 1 and between volleys", async () => {
  await prepare();
  for (const id of ["r1", "r2", "r3"]) await reserve(id);
  assert.equal(await call("r1"), false, "not in setup");
  await finish();
  assert.equal(await call("r1", 2), true);
  assert.equal(woe(), 8);
  assert.equal(await call("r1", 2), false, "only once");
  assert.equal(await call("r2", 9), false, "not enough Woe");
  assert.equal(await call("r2", 1, "nobody"), false);
  await lock();
  await reveal();
  assert.equal(await call("r2"), false, "the volley isn't applied");
  await apply();
  assert.equal(await call("r2"), true);
  await gm({ type: "cancelCall", id: "r2" });
  assert.equal(woe(), 8);
  await runTo(3);
  assert.equal(await call("r2"), false, "after volley 3");
  await gm({ type: "backToSetup" });
});

test("no calls once a side is at 0, and going back to setup refunds them", async () => {
  await prepare();
  await reserve("r1"); await reserve("r2");
  await finish();
  await call("r1", 3);
  assert.equal(woe(), 7);
  await gm({ type: "setSide", side: "party", field: "current", value: 0 });
  assert.equal(await call("r2"), false);
  await gm({ type: "backToSetup" });
  assert.equal(woe(), 10);
  assert.deepEqual(gmSide().reserves.map(({ status }) => status), ["ready", "ready"]);
});

test("the call window suggests the Rank's cost", async () => {
  actors["Actor.g"] = { system: { rank: "established" } };
  await prepare();
  await reserve("r1", "Guard", "Actor.g");
  await finish();
  await askCall("r1");
  assert.equal(woe(), 10, "closing the window costs nothing");
  answers = { caller: "v", cost: 2 };
  await askCall("r1");
  assert.equal(woe(), 8);
  assert.deepEqual(lines((await view(true)).sides[1]), [["Guard", "On the way. Marshal called, 2 Woe."]]);
});

test("ticked arrivals join a boss side as escorts, and the rest wait", async () => {
  await prepare();
  await reserve("r1"); await reserve("r2");
  await finish();
  await call("r1"); await call("r2");
  await runTo(3);
  assert.equal(await askArrivals(getConflict()), null, "closing the window stops the change");
  answers = { "arrive-r1": true, "arrive-r2": false };
  const arrivals = await askArrivals(getConflict());
  assert.deepEqual(arrivals, ["r1"]);
  await gm({ type: "nextExchange", arrivals });
  const { participants, start: from, phases, reserves } = gmSide();
  assert.deepEqual([participants.at(-1).name, participants.at(-1).share, participants.length], ["Hired Gun", 1, 4]);
  assert.deepEqual([from, phases.cornered, phases.desperate], [14, 7, 4]);
  assert.deepEqual(reserves.map(({ status }) => status), ["arrived", "called"]);
  assert.equal(woe(), 8, "waiting is free");
});

test("on a side without a boss an arrival adds 1, but not at 0", async () => {
  for (const [current, after] of [[5, 6], [0, 0]]) {
    await prepare({ bossSide: false });
    await reserve("r1");
    await finish();
    await call("r1");
    await runTo(3);
    await gm({ type: "setSide", side: "gm", field: "current", value: current });
    await gm({ type: "nextExchange", arrivals: ["r1"] });
    assert.deepEqual([gmSide().current, gmSide().start], [after, 14]);
    await gm({ type: "end" });
  }
});

test("a conflict saved by version 0.11.0 carries on without phases", async () => {
  await start();
  delete saved.conflict.now.sides.gm.phases;
  const [, side] = (await view(true)).sides;
  assert.deepEqual([side.phases, side.reserves, side.noPhases], [null, null, true]);
  await runTo(3);
  assert.equal(await gm({ type: "nextExchange" }), true);
  const actor = actors["Actor.b"];
  await useSpecial(actor, "s2");
  assert.equal(confirms.length, 0);
});
