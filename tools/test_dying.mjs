// Checks tier 6, Scars and Dying against the book (Core Rules §6.3 and §6.7). Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const { languages } = JSON.parse(readFileSync(new URL("../system.json", import.meta.url), "utf8"));
const words = languages.map(({ path }) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const missing = [];
const format = (key, data = {}) => {
  const text = key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at?.[part], words);
  if (typeof text !== "string") missing.push(key);
  return String(text).replace(/{(\w+)}/g, (token, name) => data[name]);
};

const SYSTEM = "syntyche-2d12";
const GM = { id: "gm", isGM: true };
const PLAYER = { id: "player", isGM: false };
let user, saved, messages, answers, confirms, warnings, dice, people;

class Field {}
const hooks = {};
const fire = (name, ...args) => Promise.all((hooks[name] ?? []).map(run => run(...args)));
globalThis.document = { createElement: () => ({}) };
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.Hooks = { on: (name, run) => (hooks[name] ??= []).push(run), off: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: text => warnings.push(text), info: () => {} } };
globalThis.game = {
  i18n: { format, localize: text => (text.startsWith("SYNTYCHE.") ? format(text) : text) },
  get user() { return user; },
  users: Object.assign([GM, PLAYER], { activeGM: { ...GM, isSelf: true } }),
  messages: { get: id => messages[id] },
  settings: {
    register: () => {},
    get: (system, name) => structuredClone(saved[name]),
    set: async (system, name, value) => { saved[name] = structuredClone(value); }
  }
};
globalThis.fromUuidSync = uuid => people[uuid] ?? null;
globalThis.fromUuid = async uuid => people[uuid] ?? null;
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
    api: {
      ApplicationV2: class { async _prepareContext() { return {}; } },
      DialogV2: { input: async () => answers.shift() ?? null, confirm: async () => confirms.shift() ?? false },
      HandlebarsApplicationMixin: Base => class extends Base {}
    },
    handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) }
  }
};

const { DYING_SIZE, changeDying, newSixes, reachesLastScar } = await import("../module/dying-rules.mjs");
const { SKILLS, TAGS } = await import("../module/data-models.mjs");
const { registerConflict, requestChange } = await import("../module/conflict-store.mjs");
const { registerSharedTotals } = await import("../module/shared-totals.mjs");
const { askDeaths, clickDying, dyingClocks, registerDying, showDying, startDying } = await import("../module/dying.mjs");
const { registerTierSix } = await import("../module/tier-six.mjs");
const { changeScars, scarContext } = await import("../module/scars.mjs");
const { endScene } = await import("../module/tracker.mjs");
const { openTreat, registerTreat } = await import("../module/treat.mjs");
const { registerCards } = await import("../module/card.mjs");
for (const register of [registerSharedTotals, registerConflict, registerCards, registerDying, registerTierSix, registerTreat]) register();

const injury = (tier, more = {}) => ({ id: "cut", name: "stabbed", helpful: false, marks: [tier], scope: "", ending: "", pool: "", recovery: "injury", treated: false, ready: false, days: 0, ...more });
const CLEAR = { state: "", marks: 0, status: "", interval: "", began: "" };

/** An actor that calls the same hooks Foundry does. Its clock has no words yet, because Foundry leaves an optional text field undefined. */
function makeActor(name, owner) {
  const actor = {
    uuid: name, id: name, name, type: "character", hasPlayerOwner: true, testUserPermission: who => who.isGM || who === owner,
    system: {
      effortLevel: 1, tyche: { value: 3 }, statuses: [], scars: [], scarred: false, dying: { marks: 0 },
      armour: { value: 0, note: "", damaged: false }, rest: { taken: 2, points: 0, message: "" },
      skills: Object.fromEntries(Object.keys(SKILLS).map(id => [id, 0])), tags: Object.fromEntries(TAGS.map(id => [id, { name: "" }])),
      pools: Object.fromEntries(["soma", "metis", "psyche", "pneuma"].map(id => [id, { value: 9, max: 9, edge: 0 }]))
    },
    async update(flat) {
      const changes = {};
      const options = {};
      const set = (target, path, value) => {
        const keys = path.split(".");
        const last = keys.pop();
        keys.reduce((at, key) => (at[key] ??= {}), target)[last] = structuredClone(value);
      };
      for (const [path, value] of Object.entries(flat)) set(changes, path, value);
      await fire("preUpdateActor", this, changes, options);
      for (const [path, value] of Object.entries(flat)) set(this, path, value);
      await fire("updateActor", this, changes, options);
    }
  };
  return Object.assign(actor, { _source: actor });
}

let kade, mira;
beforeEach(() => {
  user = GM; messages = {}; answers = []; confirms = []; warnings = []; dice = [8, 10];
  saved = { messageMode: "public", sharedTotals: { weal: 3, woe: 5 }, conflict: { now: null }, sceneList: { conditions: [], truths: [] }, clocks: { list: [] } };
  kade = makeActor("Kade", PLAYER);
  mira = makeActor("Mira", null);
  people = { Kade: kade, Mira: mira };
  game.actors = Object.assign([kade, mira], { get: id => people[id] });
});

const list = () => Object.values(messages);
const flag = name => list().filter(message => message.flags?.[SYSTEM]?.[name]);
const sixes = () => flag("six");
const settle = (more = {}, who = GM) => CONFIG.queries[`${SYSTEM}.settleSix`](structuredClone({ message: sixes().at(-1).id, out: true, ...more }), { user: who });
const hurt = (tier = 6, more) => mira.update({ "system.statuses": [injury(tier, more)] });
const click = change => clickDying({ change, id: "Mira" });
const begin = async interval => { await hurt(); assert.equal(await settle({ dying: { interval } }), null); };
const clock = () => mira.system.dying;
const buttons = () => dyingClocks(game.actors, true)[0].buttons.map(({ change }) => change);

async function startConflict() {
  assert.equal(await requestChange({ type: "begin", id: "fight" }), true);
  assert.equal(await requestChange({ type: "addPerson", side: "party", person: { id: "mira", uuid: "Mira", name: "Mira", character: true } }), true);
  saved.conflict.now.stage = "scripts";
}
async function endExchange() {
  saved.conflict.now.revealed = 3;
  assert.equal(await requestChange({ type: "nextExchange", arrivals: [] }), true, warnings.join());
}

/* ---- The rules ---- */

test("only a harmful status that newly reaches tier 6 counts", () => {
  assert.deepEqual(newSixes([injury(5)], [injury(6)]), ["cut"]);
  assert.deepEqual(newSixes([], [injury(6)]), ["cut"]);
  assert.deepEqual(newSixes([injury(6)], [injury(6, { name: "renamed" })]), []);
  assert.deepEqual(newSixes([], [injury(6, { helpful: true })]), []);
});

test("the fourth Scar is the last, and is announced once", () => {
  assert.equal(reachesLastScar([1, 2, 3], [1, 2, 3, 4]), true);
  assert.equal(reachesLastScar([1, 2], [1, 2, 3]), false);
  assert.equal(reachesLastScar([1, 2, 3, 4], [1, 2, 3, 4, 5]), false);
});

test("a Dying clock has 3 segments, and stops at the last", () => {
  assert.equal(DYING_SIZE, 3);
  let { dying } = changeDying(CLEAR, { type: "start", status: "cut", began: "" });
  for (const marks of [1, 2, 3]) {
    ({ dying } = changeDying(dying, { type: "time" }));
    assert.equal(dying.marks, marks);
  }
  assert.equal(changeDying(dying, { type: "harm" }).problem, "full");
  assert.equal(changeDying(dying, { type: "stabilise" }).problem, "full");
  assert.equal(changeDying(dying, { type: "death" }).dying.state, "dead");
});

/* ---- The tier 6 card ---- */

test("tier 6 posts one private card, whoever makes the change", async () => {
  await hurt(5);
  assert.equal(sixes().length, 0);
  user = PLAYER;
  await hurt(6);
  assert.equal(sixes().length, 1);
  assert.deepEqual(sixes()[0].whisper, ["gm"]);
  await hurt(6, { scope: "arm" });
  assert.equal(sixes().length, 1);
  await hurt(5);
  await hurt(6);
  assert.equal(sixes().length, 2);
  assert.deepEqual([mira.system.scars, clock().state], [[], undefined]);
});

test("only a GM can settle the card, and only once", async () => {
  await hurt();
  assert.equal(await settle({}, PLAYER), format("Stop.notYours"));
  assert.equal(await settle({ scar: { name: "", pool: "soma" } }), null);
  assert.equal(await settle({ scar: { name: "", pool: "soma" } }), format("Stop.closed"));
  assert.equal(mira.system.scars.length, 1);
  assert.equal(mira.system.scarred, true);
});

test("Dismiss changes nothing", async () => {
  await hurt();
  assert.equal(await settle({ dismiss: true }), null);
  assert.deepEqual([mira.system.scars, clock().state, sixes()[0].flags[SYSTEM].six.open], [[], undefined, false]);
});

test("a status that has dropped below tier 6 can't be settled", async () => {
  await hurt();
  await hurt(5);
  assert.equal(await settle({ scar: { name: "", pool: "soma" } }), format("Six.Gone"));
  assert.equal(mira.system.scars.length, 0);
});

test("only an injury can start Dying, and a status without a kind becomes one", async () => {
  await hurt(6, { recovery: "affliction" });
  assert.equal(await settle({ dying: { interval: "" }, scar: { name: "", pool: "soma" } }), format("Dying.Stop.kind"));
  assert.equal(mira.system.scars.length, 0);
  await hurt(5);
  await hurt(6, { recovery: "" });
  assert.equal(await settle({ dying: { interval: " 10 minutes " } }), null);
  assert.equal(mira.system.statuses[0].recovery, "injury");
  assert.deepEqual([clock().state, clock().interval, clock().marks], ["dying", "10 minutes", 0]);
});

test("the Settle window offers Dying to a character who has never had a clock, or is stable", async () => {
  const canDie = async () => {
    const buttons = [];
    const made = [];
    const make = document.createElement;
    document.createElement = () => {
      const element = { append: () => {}, addEventListener: (name, run) => buttons.push(run) };
      made.push(element);
      return element;
    };
    try {
      await fire("renderChatMessageHTML", sixes().at(-1), { querySelector: name => (name === ".syntyche-card" ? { append: () => {} } : null), querySelectorAll: () => [] });
      await buttons[0]();
    } finally {
      document.createElement = make;
    }
    // The stand-in template is the window's data as text.
    return JSON.parse(made.at(-1).innerHTML).canDie;
  };
  await hurt();
  assert.equal(await canDie(), true);
  mira.system.dying = { ...CLEAR, state: "stable", status: "cut" };
  assert.equal(await canDie(), true);
  mira.system.dying.state = "dying";
  assert.equal(await canDie(), false);
});

test("the window ticks Out in the conflict without getting stuck in line", async () => {
  await startConflict();
  await hurt();
  const made = [];
  globalThis.document = { createElement: tag => { const one = { tag, addEventListener: (name, run) => { one.run = run; }, append: (...parts) => made.push(...parts) }; return one; } };
  try {
    await fire("renderChatMessageHTML", sixes()[0], { querySelector: name => (name === ".syntyche-card" ? { append: () => {} } : null) });
    answers = [{ outcome: "out", scar: true, pool: "metis", name: "A bad limp", dying: false }];
    await made.find(({ textContent }) => textContent === "Settle").run();
  } finally {
    globalThis.document = { createElement: () => ({}) };
  }
  assert.equal(saved.conflict.now.sides.party.participants[0].out, true);
  assert.deepEqual([mira.system.scars[0].name, mira.system.scars[0].pool], ["A bad limp", "metis"]);
});

/* ---- Scars ---- */

test("End scene lets tier 6 give a Scar again, even without Weal, and leaves the Scars alone", async () => {
  await hurt();
  await settle({ scar: { name: "", pool: "pneuma" } });
  saved.sharedTotals.weal = 0;
  user = PLAYER;
  await endScene();
  assert.equal(mira.system.scarred, true);
  user = GM;
  await endScene();
  assert.deepEqual([mira.system.scarred, mira.system.scars.length, saved.sharedTotals.weal], [false, 1, 0]);
});

test("a Scar can be added, named and removed by hand, without using the limit", async () => {
  answers = [{ name: " ", pool: "psyche" }];
  await changeScars(mira, { change: "add" });
  const { id } = mira.system.scars[0];
  assert.equal(scarContext(mira.system.scars, true).rows[0].title, "Scar to be named");
  assert.equal(mira.system.scarred, false);
  answers = [{ name: "Night terrors", pool: "psyche" }];
  await changeScars(mira, { change: "edit", id });
  assert.deepEqual(mira.system.scars, [{ id, name: "Night terrors", pool: "psyche" }]);
  await changeScars(mira, { change: "remove", id });
  assert.equal(mira.system.scars.length, 1);
  confirms = [true];
  await changeScars(mira, { change: "remove", id });
  assert.equal(mira.system.scars.length, 0);
});

test("the fourth Scar posts a notice, and unnamed ones count", async () => {
  mira.system.scars = [1, 2, 3].map(id => ({ id: `${id}`, name: "", pool: "soma" }));
  answers = [{ name: "", pool: "soma" }];
  await changeScars(mira, { change: "add" });
  assert.equal(list().length, 1);
  assert.match(list()[0].content, /4 Scars/);
});

/* ---- The Dying clock ---- */

test("exchanges move the clock, except the one Dying began in", async () => {
  await startConflict();
  await begin("");
  await endExchange();
  assert.equal(clock().marks, 0);
  for (const marks of [1, 2, 3]) {
    await endExchange();
    assert.equal(clock().marks, marks);
  }
  await endExchange();
  assert.deepEqual([clock().marks, clock().state], [3, "dying"]);
  // One card when it begins, then one for each segment.
  assert.equal(flag("clock").length, 4);
  confirms = [true];
  await askDeaths(saved.conflict.now);
  assert.equal(clock().state, "dead");
});

test("a clock that began before the conflict moves from its first exchange", async () => {
  await begin("1 hour");
  await click("time");
  await startConflict();
  await endExchange();
  assert.equal(clock().marks, 2);
});

test("a stable character, or one outside the conflict, isn't moved by an exchange", async () => {
  await begin("");
  await startConflict();
  await click("stabilise");
  await endExchange();
  assert.equal(clock().marks, 0);
  await kade.update({ "system.statuses": [injury(6)] });
  await settle({ dying: { interval: "" } });
  await endExchange();
  await endExchange();
  assert.equal(kade.system.dying.marks, 0);
});

test("Interval passes is only offered outside a conflict", async () => {
  await begin("");
  assert.ok(buttons().includes("time"));
  await startConflict();
  assert.ok(!buttons().includes("time"));
  assert.ok(buttons().includes("harm"));
});

test("the third segment asks about the death, and No changes nothing", async () => {
  await begin("");
  await click("harm");
  await click("time");
  await click("time");
  assert.deepEqual([clock().marks, clock().state], [3, "dying"]);
  assert.deepEqual(buttons(), ["death", "undo", "clear"]);
  await click("undo");
  assert.equal(clock().marks, 2);
  confirms = [true];
  await click("harm");
  assert.equal(clock().state, "dead");
  await click("undo");
  assert.deepEqual([clock().marks, clock().state], [2, "dying"]);
});

test("a stable character keeps their segments, and the clock can resume", async () => {
  await begin("1 hour");
  await click("time");
  await click("stabilise");
  assert.deepEqual([clock().marks, clock().state], [1, "stable"]);
  await click("time");
  assert.equal(clock().marks, 1);
  await click("again");
  assert.deepEqual([clock().marks, clock().state, clock().interval], [1, "dying", "1 hour"]);
});

test("everyone sees the clock, but only the GM gets buttons and can change it", async () => {
  await begin("1 hour");
  const [seen] = dyingClocks(game.actors, false);
  assert.deepEqual([seen.name, seen.count, seen.buttons, seen.healed], ["Mira", "0 of 3", [], false]);
  user = PLAYER;
  await click("harm");
  assert.equal(await CONFIG.queries[`${SYSTEM}.changeDying`]({ actor: "Mira", type: "harm" }, { user: PLAYER }), format("Stop.notYours"));
  assert.equal(clock().marks, 0);
});

test("changing the injury by hand leaves the clock, and tells the GM", async () => {
  await begin("");
  await hurt(5);
  assert.equal(clock().state, "dying");
  assert.equal(dyingClocks(game.actors, true)[0].healed, format("Dying.Healed"));
  confirms = [true];
  await click("clear");
  assert.deepEqual(clock(), CLEAR);
  assert.equal(showDying(mira), null);
});

test("a character who was already at tier 6 can start Dying from the sheet", async () => {
  mira.system.statuses = [injury(6)];
  answers = [{ status: "cut", interval: "1 minute" }];
  await startDying(mira);
  assert.deepEqual([clock().state, clock().interval], ["dying", "1 minute"]);
});

/* ---- Treat ---- */

const askFor = (more = {}, who = PLAYER) => CONFIG.queries[`${SYSTEM}.treat`]({ step: "ask", healer: "Kade", patient: "Mira", status: "cut", ability: "Miracle Worker", mode: "public", ...more }, { user: who });
const reply = choice => CONFIG.queries[`${SYSTEM}.treat`]({ step: "answer", message: flag("treat").at(-1).id, choice }, { user: GM });
async function stabilise(total) {
  dice = total;
  user = PLAYER;
  answers = [{ patient: "1", status: "cut", kind: "", way: "stabilise" }, { pool: "psyche", difficulty: "18", secondDie: "weal" }];
  await openTreat(kade);
  user = GM;
}

test("Stabilise starts at Hard 18 with Medicine, and a success stops the clock", async () => {
  await begin("");
  await click("time");
  kade.system.skills.medicine = 2;
  await stabilise([8, 10]);
  const { card } = flag("card").at(-1).flags[SYSTEM];
  assert.equal(card.treat.difficulty, "hard");
  assert.match(card.heading, /Medicine/);
  assert.deepEqual([clock().state, clock().marks, mira.system.statuses[0].marks], ["stable", 1, [6]], card.treat.note);
  assert.equal(mira.system.statuses[0].ready, false);
});

test("a failed Stabilise never marks a segment", async () => {
  await begin("");
  await stabilise([1, 1]);
  assert.deepEqual([clock().state, clock().marks], ["dying", 0]);
  assert.match(flag("card").at(-1).content, /never marks a segment/);
});

test("an ability that stabilises waits for the GM", async () => {
  await begin("");
  assert.equal(await askFor({ way: "steady", ability: " " }), format("Treat.Stop.ability"));
  assert.equal(await askFor({ way: "steady" }), null);
  assert.equal(clock().state, "dying");
  assert.equal(await reply("lower"), null);
  assert.deepEqual([clock().state, mira.system.statuses[0].marks], ["stable", [6]]);
});

test("definitive care lowers the injury and clears the clock once the GM agrees", async () => {
  await begin("");
  await askFor({ way: "definitive", tiers: 2 });
  await reply("refuse");
  assert.equal(clock().state, "dying");
  await click("stabilise");
  await askFor({ way: "definitive", tiers: 2 });
  assert.equal(await reply("lower"), null);
  assert.deepEqual(clock(), CLEAR);
  const [status] = mira.system.statuses;
  assert.deepEqual([Math.max(...status.marks), status.ready, status.treated], [4, true, false]);
});

test("other treatment can't touch a mortal injury, and a tier 6 without a clock stays by hand", async () => {
  await begin("");
  assert.equal(await askFor({ way: "ability", tiers: 1 }), format("Treat.Stop.changed"));
  assert.equal(await askFor({ way: "routine", skill: "medicine" }), format("Treat.Stop.changed"));
  confirms = [true];
  await click("clear");
  assert.equal(await askFor({ way: "definitive", tiers: 1 }), format("Treat.Stop.six"));
});

test("nobody can be saved by Treat once the last segment is marked", async () => {
  await begin("");
  for (let count = 0; count < 3; count++) await click("time");
  assert.equal(await askFor({ way: "steady" }), format("Treat.Stop.last"));
});

test("every word these screens ask for exists", () => {
  for (const type of ["roll", "routine", "ability", "stabilise", "steady", "definitive"]) {
    format(`Treat.Way.${type}`);
    format(`Treat.WayHint.${type}`);
  }
  for (const state of ["dying", "stable", "dead", "last"]) format(`Dying.State.${state}`);
  for (const state of ["dying", "stable"]) format(`Treat.Mortal.${state}`);
  for (const news of ["begins", "time", "harm", "exchange", "stable", "dead", "cleared"]) format(`Dying.News.${news}`);
  for (const stop of ["already", "notDying", "notStable", "full", "empty", "notFull", "kind"]) format(`Dying.Stop.${stop}`);
  for (const button of ["time", "harm", "undo", "undoDeath", "stabilise", "interval", "clear", "again", "death"]) format(`Dying.Do.${button}`);
  assert.deepEqual(missing, []);
});
