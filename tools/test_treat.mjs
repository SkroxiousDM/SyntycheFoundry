// Checks treatment, healing time and New day against the book (Core Rules §6.5 and §6.6). Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-conflict", "en-effects", "en-recovery"].map(name => JSON.parse(readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at[part], words).replace(/{(\w+)}/g, (token, name) => data[name]);

const DAY = 86400;
const GM = { id: "gm", isGM: true };
const PLAYER = { id: "player", isGM: false };
let kade, mira, messages, saved, answers, dice, user, shown;

class Field {}
globalThis.document = { createElement: () => ({}) };
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.Hooks = { on: () => 1, off: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: () => {}, info: () => {} } };
globalThis.game = {
  i18n: { format, localize: format },
  get user() { return user; },
  users: Object.assign([GM, PLAYER], { activeGM: { isSelf: false, query: (name, request) => CONFIG.queries[name](structuredClone(request), { user }) } }),
  messages: { get: id => messages[id] },
  settings: { register: () => {}, get: (system, name) => structuredClone(saved[name]), set: async (system, name, value) => { saved[name] = structuredClone(value); } },
  time: { worldTime: 0, calendar: null, async advance(seconds) { this.worldTime += seconds; } }
};
globalThis.fromUuidSync = uuid => ({ Kade: kade, Mira: mira })[uuid] ?? null;
globalThis.getDocumentClass = () => ({ getSpeaker: () => ({}), create: async data => {
  const id = `m${Object.keys(messages).length + 1}`;
  return (messages[id] = { ...structuredClone({ ...data, rolls: [] }), id, async update(change) { Object.assign(this, structuredClone(change)); } });
} });
globalThis.Roll = class {
  async evaluate() {
    const [complication, ...others] = dice;
    this.dice = [{ total: complication }, { results: others.map(result => ({ result })) }];
    this.total = complication;
    return this;
  }
};
globalThis.foundry = {
  data: { fields: Object.fromEntries(["Array", "Boolean", "HTML", "Number", "Object", "Schema", "String"].map(name => [`${name}Field`, Field])) },
  abstract: { TypeDataModel: class {} },
  utils: { randomID: () => `id${Math.random()}` },
  applications: {
    api: { ApplicationV2: class {}, DialogV2: { input: async () => answers.shift() ?? null }, HandlebarsApplicationMixin: Base => class extends Base {} },
    handlebars: { renderTemplate: async (path, data) => { shown = data; return JSON.stringify(data); } }
  }
};

const { giveCare, passTime, readElapsed, secondsFor, dayLength, treat, treatProblem } = await import("../module/treatment-rules.mjs");
const { addTracked, checkEffect, effectCost } = await import("../module/effect-rules.mjs");
const { SKILLS, TAGS } = await import("../module/data-models.mjs");
const { addRunningDry, listContext, readEntry } = await import("../module/lists.mjs");
const { registerCards } = await import("../module/card.mjs");
const { registerTreat, openTreat } = await import("../module/treat.mjs");
const { newDay } = await import("../module/new-day.mjs");
registerCards();
registerTreat();

const injury = (tier, more = {}) => ({ id: "arm", name: "broken arm", helpful: false, marks: [tier], scope: "", ending: "", pool: "", recovery: "injury", treated: false, ready: false, days: 0, ...more });
const level = status => Math.max(...status.marks);
const pass = (tier, days, more) => passTime([injury(tier, { ready: true, ...more })], days).statuses[0] ?? null;

function makeActor(name, owner) {
  const actor = {
    uuid: name, id: name, name, type: "character", hasPlayerOwner: true, testUserPermission: who => who.isGM || who === owner,
    system: {
      effortLevel: 1, tyche: { value: 3 }, statuses: [], armour: { value: 0, note: "", damaged: false }, rest: { taken: 2, points: 0, message: "" },
      skills: Object.fromEntries(Object.keys(SKILLS).map(id => [id, 0])), tags: Object.fromEntries(TAGS.map(id => [id, { name: "" }])),
      pools: Object.fromEntries(["soma", "metis", "psyche", "pneuma"].map(id => [id, { value: 9, max: 9, edge: 0 }]))
    },
    async update(changes) {
      for (const [path, value] of Object.entries(changes)) {
        const keys = path.split(".");
        const last = keys.pop();
        keys.reduce((at, key) => at[key], this)[last] = structuredClone(value);
      }
    }
  };
  return Object.assign(actor, { _source: actor });
}

beforeEach(() => {
  messages = {}; shown = null; answers = []; dice = [8, 10]; user = PLAYER;
  saved = { messageMode: "public", sharedTotals: { weal: 3, woe: 5 }, conflict: { now: null }, sceneList: { conditions: [], truths: [] }, lastNewDay: { time: null } };
  kade = makeActor("Kade", PLAYER);
  mira = makeActor("Mira", null); // Kade's player can't change Mira's sheet.
  mira.system.statuses = [injury(3)];
  game.actors = [kade, mira];
  game.time.worldTime = 0;
});

const arm = () => mira.system.statuses[0];
const last = () => Object.values(messages).at(-1);
const state = () => last().flags["syntyche-2d12"].treat;
const card = () => last().flags["syntyche-2d12"].card;
const send = (request, who = PLAYER) => CONFIG.queries["syntyche-2d12.treat"](structuredClone(request), { user: who });
const askFor = (more = {}, who = PLAYER) => send({ step: "ask", healer: "Kade", patient: "Mira", status: "arm", way: "routine", skill: "medicine", mode: "public", ...more }, who);
const reply = (choice, who = GM) => send({ step: "answer", message: last().id, choice }, who);

/* ---- The rules ---- */

test("each tier needs its own healing interval", () => {
  assert.equal(pass(1, 0), null); // One night.
  assert.equal(level(pass(2, 0)), 2);
  for (const [tier, days] of [[2, 1], [3, 3], [4, 7], [5, 7]]) {
    assert.equal(level(pass(tier, days)), tier - 1, `tier ${tier}`);
    assert.equal(level(pass(tier, days - 1) ?? injury(tier)), tier);
  }
  assert.equal(level(pass(6, 100)), 6);
});

test("a long rest runs through several intervals and keeps the days left over", () => {
  assert.deepEqual([level(pass(4, 9)), pass(4, 9).days], [3, 2]);
  assert.equal(pass(3, 5), null); // 3 days, then 1, then 1.
  assert.equal(level(pass(3, 1, { days: 2 })), 2);
});

test("only an injury that has had care heals, and a finished interval clears the treated mark", () => {
  assert.equal(passTime([injury(1)], 5).changes.length, 0);
  assert.equal(passTime([{ ...injury(1, { ready: true }), recovery: "affliction" }], 5).changes.length, 0);
  assert.equal(pass(3, 2, { treated: true }).treated, true);
  assert.equal(pass(3, 3, { treated: true }).treated, false);
});

test("ordinary treatment lowers an injury once, by 1 tier", () => {
  const status = injury(4);
  assert.equal(treatProblem(status, 2), "limit");
  const { entry } = treat([status], status, 1);
  assert.deepEqual([level(entry), entry.treated, entry.ready], [3, true, true]);
  assert.equal(treatProblem(entry, 1), "treated");
  assert.equal(treatProblem(injury(6), 1, true), "six");
  assert.equal(treatProblem({ ...status, recovery: "temporary" }, 4), null);
  assert.equal(treatProblem({ ...status, recovery: "", pool: "soma" }, 1), "depletion");
});

test("an ability that heals past the limit leaves the treated mark alone", () => {
  const marked = injury(5, { treated: true });
  assert.equal(treatProblem(marked, 3, true), null);
  assert.equal(treat([marked], marked, 3, true).entry.treated, true);
  const fresh = injury(5);
  assert.equal(treat([fresh], fresh, 3, true).entry.treated, false);
});

test("treatment keeps the days already spent, and they can finish only one interval", () => {
  const four = injury(4, { ready: true, days: 6 });
  const { entry, healed } = treat([four], four, 1);
  assert.deepEqual([level(entry), entry.days, entry.treated, healed], [2, 0, false, true]);
  const early = injury(4, { ready: true, days: 2 });
  assert.deepEqual([level(treat([early], early, 1).entry), treat([early], early, 1).entry.days], [3, 2]);
});

test("new harm that raises the tier restarts healing but keeps the treated mark", () => {
  const old = injury(3, { ready: true, treated: true, days: 2 });
  const worse = addTracked([old], { name: "Broken arm" }, 4).entry;
  assert.deepEqual([level(worse), worse.days, worse.treated], [4, 0, true]);
  assert.equal(addTracked([old], { name: "broken arm" }, 1).entry.days, 2);
});

test("care only lets an injury start to heal", () => {
  const status = injury(3);
  assert.deepEqual(giveCare([status], status).entry, { ...status, ready: true });
});

test("a discount on Restore never takes it below 1 and needs an ability's name", () => {
  assert.deepEqual([[3, 1], [1, 1], [4, 2]].map(([tiers, discount]) => effectCost({ effect: "restore", level: tiers, discount })), [2, 1, 2]);
  const details = { effect: "restore", target: { name: "Mira" }, name: "arm", level: 3, discount: 1, ability: "" };
  assert.equal(checkEffect({}, details, 9).problem, "ability");
});

test("the calendar suggests a night or full days", () => {
  const read = elapsed => { const { state: name, days } = readElapsed(100, 100 + elapsed, DAY); return [name, days]; };
  assert.equal(readElapsed(null, 5, DAY).state, "first");
  assert.deepEqual([-1, 0, DAY / 3 - 1, DAY / 3, DAY - 1, DAY, 7.9 * DAY].map(read), [["back", 0], ["short", 0], ["short", 0], ["night", 0], ["night", 0], ["days", 1], ["days", 7]]);
  assert.equal(dayLength({ days: { hoursPerDay: 20, minutesPerHour: 50, secondsPerMinute: 10 } }), 10000);
  assert.deepEqual([secondsFor(0, DAY), secondsFor(3, DAY)], [36000, 3 * DAY]);
});

/* ---- Statuses ---- */

test("a status saves its kind, and only an injury saves healing", () => {
  const values = { name: "x", level: 2, effect: "harmful", recovery: "injury", ready: true, treated: true, days: 2 };
  const read = more => { const { recovery, ready, treated, days } = readEntry("status", { ...values, ...more }); return [recovery, ready, treated, days]; };
  assert.deepEqual(read(), ["injury", true, true, 2]);
  assert.deepEqual(read({ recovery: "affliction" }), ["affliction", false, false, 0]);
  assert.deepEqual(read({ effect: "helpful" }), ["", false, false, 0]);
  assert.deepEqual(read({ recovery: "nonsense" })[0], "");
});

test("the list shows the kind, and statuses from older versions still work", () => {
  const notes = status => listContext("status", [status], true).rows[0].notes;
  const old = { id: "a", name: "spent", helpful: false, marks: [2], scope: "", ending: "", pool: "" };
  assert.deepEqual(notes(old), ["Kind: Not set"]);
  assert.ok(notes({ ...old, pool: "soma" }).includes("Kind: Depletion"));
  assert.deepEqual(notes({ ...old, helpful: true }), []);
  assert.deepEqual(notes(injury(3, { ready: true, treated: true, days: 1 })), ["Kind: Injury", "Treated. Ready to heal: 1 of 3 full days."]);
  assert.equal(addRunningDry([], "soma", { name: "torn", recovery: "injury" }).status.recovery, "injury");
});

/* ---- The patient list ---- */

test("a player can treat a character nobody plays if they can open its sheet", async () => {
  mira.hasPlayerOwner = false;
  mira.testUserPermission = (who, level) => who.isGM || level === "OBSERVER";
  await openTreat(kade);
  assert.deepEqual(shown?.patients.map(({ label }) => label), ["Kade (yourself)", "Mira"]);
  assert.equal(shown.patients[1].selected, true);
});

test("a character the player can't open stays out of the list", async () => {
  mira.hasPlayerOwner = false;
  await openTreat(kade);
  assert.equal(shown, null);
  user = GM;
  await openTreat(kade);
  assert.equal(shown.patients.length, 2);
});

/* ---- Routine care and abilities ---- */

test("a player asks, only the GM can answer, and an answer counts once", async () => {
  assert.equal(await askFor(), null);
  assert.equal(level(arm()), 3);
  assert.equal(await reply("lower", PLAYER), format("Stop.notYours"));
  assert.equal(await reply("lower"), null);
  assert.deepEqual([level(arm()), arm().treated, arm().ready], [2, true, true]);
  assert.equal(await reply("lower"), format("Stop.closed"));
  assert.deepEqual(saved.sharedTotals, { weal: 3, woe: 5 });
});

test("nobody can send a request for someone else's healer", async () => {
  assert.equal(await askFor({ healer: "Mira" }), format("Stop.notYours"));
  assert.deepEqual(messages, {});
});

test("Care only makes the injury ready without lowering it", async () => {
  await askFor();
  await reply("care");
  assert.deepEqual([level(arm()), arm().treated, arm().ready], [3, false, true]);
});

test("two requests can't lower one injury twice", async () => {
  await askFor();
  await askFor();
  await reply("lower");
  assert.equal(await send({ step: "answer", message: "m1", choice: "lower" }, GM), format("Treat.Stop.treated"));
  assert.equal(level(arm()), 2);
});

test("the GM's own routine care applies at once", async () => {
  await askFor({}, GM);
  assert.equal(level(arm()), 2);
  await askFor({}, GM); // Already treated, so this is only care.
  assert.equal(level(arm()), 2);
  assert.equal(state().status, "done");
});

test("a kind the healer chooses is saved only once the GM answers", async () => {
  arm().recovery = "";
  assert.equal(await askFor(), format("Treat.Stop.kind"));
  await askFor({ kind: "injury" });
  assert.equal(arm().recovery, "");
  await reply("lower");
  assert.equal(arm().recovery, "injury");
});

test("an ability follows its own text once the GM applies it", async () => {
  assert.equal(await askFor({ way: "ability", ability: "", tiers: 2 }), format("Treat.Stop.ability"));
  assert.equal(await askFor({ way: "ability", ability: "Healing gel", tiers: 2 }), format("Treat.Stop.limit"));
  arm().treated = true;
  await askFor({ way: "ability", ability: "Healing gel", tiers: 2, pastLimit: true });
  await reply("lower");
  assert.deepEqual([level(arm()), arm().treated], [1, true]);
  await askFor({ way: "ability", ability: "Healing gel", tiers: 2, pastLimit: true });
  await reply("refuse");
  assert.equal(level(arm()), 1);
});

test("only an ability lowers Depletion, and tier 6 is left alone", async () => {
  Object.assign(arm(), { recovery: "depletion" });
  await askFor();
  assert.equal(await reply("lower"), format("Treat.Stop.depletion"));
  await askFor({ way: "ability", ability: "Second Wind", tiers: 1 });
  assert.equal(await reply("lower"), null);
  assert.equal(level(arm()), 2);
  Object.assign(arm(), { recovery: "injury", marks: [6] });
  assert.equal(await askFor({ way: "ability", ability: "Miracle", tiers: 2, pastLimit: true }), format("Treat.Stop.six"));
});

/* ---- Rolling ---- */

const rollAnswers = { difficulty: 15 };
const window = { patient: "1", status: "arm", way: "roll", skill: "medicine" };

test("a successful roll gives care, and its Power buys Restore once", async () => {
  answers = [window, rollAnswers];
  await openTreat(kade);
  assert.deepEqual([level(arm()), arm().ready, card().treat.cared], [3, true, true]);
  const buy = levels => CONFIG.queries["syntyche-2d12.spendOnCard"]({ step: "buyEffect", message: last().id, details: { effect: "restore", target: { uuid: "Mira", name: "Mira" }, name: "broken arm", level: levels } }, { user: GM });
  assert.equal(await buy(2), format("Treat.Stop.limit"));
  assert.equal(await buy(1), null);
  assert.deepEqual([level(arm()), arm().treated], [2, true]);
  assert.equal(await buy(1), format("Treat.Stop.treated"));
});

test("a failed roll gives no care until a purchase makes it a success", async () => {
  dice = [6, 7];
  answers = [window, rollAnswers];
  await openTreat(kade);
  assert.equal(arm().ready, false);
  assert.equal(await CONFIG.queries["syntyche-2d12.spendOnCard"]({ step: "invoke", message: last().id, reason: "" }, { user: PLAYER }), null);
  assert.equal(arm().ready, true);
});

test("a request that needs a roll closes once it's rolled", async () => {
  await askFor();
  await reply("roll");
  assert.equal(state().status, "roll");
  answers = [window, rollAnswers];
  await openTreat(kade);
  await send({ step: "rolled", message: "m2", from: "m1" });
  assert.equal(messages.m1.flags["syntyche-2d12"].treat.status, "done");
});

/* ---- New day ---- */

test("New day restarts everyone's rests, but heals only those who rested safely", async () => {
  user = GM;
  Object.assign(arm(), { marks: [1], ready: true });
  kade.system.statuses = [injury(1, { ready: true })];
  answers = [{ time: "night", "safe-Mira": true }];
  await newDay();
  assert.equal(mira.system.statuses.length, 0);
  assert.equal(kade.system.statuses.length, 1);
  assert.deepEqual([kade, mira].map(({ system }) => system.rest.taken), [0, 0]);
});

test("closing New day changes nothing, and players can't open it", async () => {
  answers = [{ time: "days", days: 9, "safe-Mira": true }];
  await newDay();
  user = GM;
  answers = [null];
  await newDay();
  assert.equal(kade.system.rest.taken, 2);
  assert.deepEqual(saved.lastNewDay, { time: null });
});

test("New day reads the world clock, or moves it if the GM asks", async () => {
  user = GM;
  game.time.worldTime = 500;
  answers = [{ time: "night" }];
  await newDay();
  assert.deepEqual([saved.lastNewDay.time, game.time.worldTime], [500, 500]);
  game.time.worldTime += 3 * DAY;
  answers = [null];
  await newDay();
  assert.deepEqual([shown.isDays, shown.days, shown.canMove], [true, 3, false]);
  game.time.worldTime = 500 + 3600;
  answers = [{ time: "days", days: 2, move: true }];
  await newDay();
  assert.equal(game.time.worldTime, 500 + 2 * DAY); // The hour already shown counts.
  assert.equal(saved.lastNewDay.time, game.time.worldTime);
});
