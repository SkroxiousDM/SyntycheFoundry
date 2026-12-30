// Checks buying Effects with Power against the book: Core Rules §5 (prices), §10.7 (Maneuver) and §2.6 (order). Foundry isn't running
// here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-conflict", "en-effects", "en-recovery"].map(name => JSON.parse(readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at[part], words).replace(/{(\w+)}/g, (token, name) => data[name]);

const GM = { id: "gm", isGM: true };
const PLAYER = { id: "player", isGM: false };
let activeScene = null, user, saved, warnings, actors, messages, dice, answers, asked, count = 0;

class Field {}
globalThis.document = { createElement: () => ({}) };
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.Hooks = { on: () => 1, off: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.game = {
  i18n: { format, localize: format },
  get user() { return user; },
  get scenes() { return { active: activeScene && { id: activeScene } }; },
  users: { get activeGM() { return { isSelf: false, query: (name, request) => CONFIG.queries[name](structuredClone(request), { user }) }; } },
  messages: { get: id => messages[id] },
  settings: {
    register: () => {},
    get: (system, name) => structuredClone({ messageMode: "public", ...saved }[name] ?? { conditions: [], truths: [] }),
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
// Uses up the dice each test sets. The first is the Complication die, and the rest are the others.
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

const { openSteps, resolveCard, skipsEffects } = await import("../module/card-rules.mjs");
const { connectRolls, rollStep } = await import("../module/conflict-rolls.mjs");
const { EFFECTS, checkEffect, effectCost, effectsFor, giveMarker, readEffect } = await import("../module/effect-rules.mjs");
const { registerCards } = await import("../module/card.mjs");
const { getConflict, registerConflict, requestChange } = await import("../module/conflict-store.mjs");
const { ConflictWindow } = await import("../module/conflict.mjs");
const { SKILLS, TAGS, POOLS } = await import("../module/data-models.mjs");
const { registerSharedTotals } = await import("../module/shared-totals.mjs");
registerSharedTotals();
registerConflict();
registerCards();
connectRolls();

const character = name => ({
  uuid: name, name, type: "character",
  testUserPermission: who => who.isGM || who.id === "player",
  system: {
    effortLevel: 1, tyche: { value: 3 }, statuses: [],
    skills: Object.fromEntries(Object.keys(SKILLS).map(id => [id, 0])),
    tags: Object.fromEntries(TAGS.map(id => [id, { name: "" }])),
    pools: Object.fromEntries(POOLS.map(id => [id, { value: 9, edge: 0 }]))
  },
  async update(change) {
    for (const [path, value] of Object.entries(change)) {
      const keys = path.split(".");
      const last = keys.pop();
      keys.reduce((at, key) => at[key], this)[last] = value;
    }
  }
});
const adversary = (name, role = "") => ({
  uuid: name, name, type: "adversary", testUserPermission: who => who.isGM,
  system: { threat: 4, role, statuses: [], otherNote: "", ratings: { attack: 0, defend: 0, feint: 0, maneuver: 0, other: null },
    powerTags: Object.fromEntries(["tag1", "tag2", "tag3", "tag4"].map(id => [id, { name: "", suppressed: false }])) }
});

const as = async (who, job) => { user = who; try { return await job(); } finally { user = GM; } };
const gm = request => as(GM, () => requestChange(request));
const cardFor = side => messages[getConflict().volley.steps[side].roll.message].flags["syntyche-2d12"].card;
const step = side => getConflict().volley.steps[side];
const view = who => as(who, () => new ConflictWindow()._prepareContext());


/** A chat card with a Clean Success and this much Power, outside a conflict. */
function post(power, extra = {}) {
  messages.card = {
    flags: { "syntyche-2d12": { card: {
      actor: "Kade", adversary: false, heading: "", tagNames: [], modifiers: [], costs: [], dry: [], dice: { complication: 6, others: [12], risk: 0 }, modifier: 0,
      difficulty: 15, tags: 0, risky: 0, bonus: { effort: 0, weal: 0, woe: 0, help: 0, specialisation: 0 }, helpers: 0, invokes: 0,
      complications: [], power: { effort: 0, weal: power - 2 }, banked: null, ...extra
    } } },
    async update(change) { Object.assign(this, structuredClone(change)); }
  };
}
const card = () => messages.card.flags["syntyche-2d12"].card;
const left = () => resolveCard(card()).powerLeft;
const send = (who, request, message = "card") => as(who, () => CONFIG.queries["syntyche-2d12.spendOnCard"]({ ...request, message }, { user: who }));
const at = uuid => ({ uuid, name: uuid });
const buy = (who, details, message) => send(who, { step: "buyEffect", details }, message);
const last = () => card().effects.at(-1);
const status = (name, marks, helpful = false) => ({ id: name, name, helpful, marks, scope: "", ending: "", pool: "" });
const levels = uuid => Object.fromEntries(actors[uuid].system.statuses.map(({ name, marks }) => [name, Math.max(...marks)]));

beforeEach(() => {
  activeScene = null;
  user = GM; warnings = []; messages = {}; answers = null; asked = null;
  saved = { sharedTotals: { weal: 3, woe: 5 }, conflict: { now: null } };
  actors = Object.fromEntries([character("Kade"), adversary("Marshal")].map(actor => [actor.uuid, actor]));
  for (const actor of Object.values(actors)) {
    actor._source = { system: actor.system };
    actor.update = async change => {
      for (const [path, value] of Object.entries(change)) {
        const keys = path.split(".");
        const key = keys.pop();
        keys.reduce((object, part) => object[part], actor)[key] = value;
      }
    };
  }
});

test("prices follow the book, and a discount can't take one below 1", () => {
  assert.equal(effectCost({ effect: "attack", level: 3 }), 3);
  assert.equal(effectCost({ effect: "truth", lasting: true }), 3);
  assert.equal(effectCost({ effect: "condition", level: 2, lasting: true, discount: 1 }), 4);
  assert.equal(effectCost({ effect: "truth", discount: 9 }), 1);
});

test("each action buys only its own Effects, and a Maneuver buys some of them once", () => {
  const inConflict = (action, more = {}) => ({ conflict: { id: "c", action }, ...more });
  assert.ok(!effectsFor({}).some(id => EFFECTS[id].conflictOnly));
  assert.ok(!effectsFor(inConflict("attack")).includes("attack")); // Its Power removes Disposition instead.
  assert.ok(["impede", "position", "disarm", "truth"].every(id => effectsFor(inConflict("maneuver")).includes(id)));
  assert.ok(!effectsFor({ adversary: true }).includes("disruptWoe"));
  const bought = inConflict("maneuver", { effects: [{ id: "1", effect: "impede", status: "applied", cost: 1 }] });
  assert.equal(checkEffect(bought, readEffect({ effect: "impede" }), 5).problem, "once");
  assert.equal(checkEffect({ ...bought, effects: [{ ...bought.effects[0], status: "declined" }] }, readEffect({ effect: "impede" }), 5).cost, 1);
  assert.equal(checkEffect(inConflict("attack"), readEffect({ effect: "suppress", target: at("Marshal"), name: "Whip" }), 5).problem, "ability");
});

test("a player's Effect holds its Power until the GM applies or declines it", async () => {
  post(4);
  assert.equal(await buy(PLAYER, { effect: "attack", target: at("Marshal"), name: "wounded", level: 3 }), null);
  assert.equal(left(), 1);
  assert.equal(openSteps(card()).bank, false);
  assert.equal(openSteps(card()).invoke, false);
  assert.match(await buy(PLAYER, { effect: "attack", target: at("Marshal"), name: "dazed", level: 2 }), /2 Power, and this roll has 1/);
  assert.match(await send(PLAYER, { step: "applyEffect", id: last().id }), /./); // Only the GM can apply.
  assert.deepEqual(levels("Marshal"), {});
  await send(GM, { step: "declineEffect", id: last().id });
  assert.equal(left(), 4);
  assert.equal(last().status, "declined");
  assert.notEqual(await send(GM, { step: "applyEffect", id: last().id }), null);
});

test("Attack stacks on a status of the same name, and the GM can change it first", async () => {
  post(5);
  actors.Marshal.system.statuses = [status("Wounded", [2])];
  await buy(PLAYER, { effect: "attack", target: at("Marshal"), name: "hurt", level: 2 });
  assert.equal(await send(GM, { step: "applyEffect", id: last().id, details: { effect: "enhance", target: at("Marshal"), name: "wounded", level: 2 } }), null);
  assert.equal(last().effect, "attack"); // The GM can't turn it into another Effect.
  assert.deepEqual(levels("Marshal"), { Wounded: 3 }); // Box 2 is full, so the mark moves to box 3.
});

test("a player accepts harm to their character at its full tier", async () => {
  post(4, { actor: "Marshal", adversary: true });
  await buy(GM, { effect: "attack", target: at("Kade"), name: "bleeding", level: 3 });
  assert.equal(last().status, "offered");
  assert.deepEqual(levels("Kade"), {});
  assert.equal(await send(PLAYER, { step: "acceptEffect", id: last().id }), null);
  assert.deepEqual(levels("Kade"), { bleeding: 3 });
  assert.notEqual(await send(PLAYER, { step: "acceptEffect", id: last().id }), null);
  assert.deepEqual(levels("Kade"), { bleeding: 3 });
});

test("only the GM can cancel harm, and the Power stays spent", async () => {
  post(4, { actor: "Marshal", adversary: true });
  await buy(GM, { effect: "attack", target: at("Kade"), name: "bleeding", level: 3 });
  assert.notEqual(await send(PLAYER, { step: "cancelEffect", id: last().id }), null);
  assert.equal(await send(GM, { step: "cancelEffect", id: last().id }), null);
  assert.equal(last().status, "cancelled");
  assert.equal(left(), 1);
  assert.notEqual(await send(PLAYER, { step: "acceptEffect", id: last().id }), null);
  assert.deepEqual(levels("Kade"), {});
});

test("players can't buy with an adversary's Power", async () => {
  post(4, { actor: "Marshal", adversary: true });
  assert.notEqual(await buy(PLAYER, { effect: "discover", note: "?" }), null);
  assert.equal(card().effects, undefined);
});

test("Restore lowers only harmful statuses, and removes one at 0", async () => {
  post(4);
  actors.Kade.system.statuses = [status("steady", [2], true), status("tired", [1])];
  assert.match(await buy(GM, { effect: "restore", target: at("Kade"), name: "steady", level: 1 }), /no status called steady/);
  assert.equal(left(), 4); // Nothing is charged if it can't be applied.
  await buy(GM, { effect: "restore", target: at("Kade"), name: "Tired", level: 1 });
  assert.deepEqual(levels("Kade"), { steady: 2 });
});

test("Create and Weaken change the scene list", async () => {
  post(9);
  await buy(GM, { effect: "condition", name: "Smoke", level: 2 });
  await buy(GM, { effect: "condition", name: "smoke", level: 2 });
  assert.equal(saved.sceneList.conditions.length, 1);
  assert.match(last().result, /Smoke 3/);
  assert.equal(left(), 1);
  assert.match(await buy(GM, { effect: "truth", name: "The gate is open" }), /2 Power/);
});

test("Create links to the active scene, and stacks only on what applies there", async () => {
  post(12);
  activeScene = "cellar";
  await buy(GM, { effect: "condition", name: "Smoke", level: 1 });
  activeScene = "market";
  await buy(GM, { effect: "condition", name: "smoke", level: 1 });
  await buy(GM, { effect: "condition", name: "Smoke", level: 1 });
  await buy(GM, { effect: "truth", name: "The gate is open" });
  const { conditions, truths } = saved.sceneList;
  assert.deepEqual(conditions.map(({ marks, places }) => [marks, places]), [[[1], [{ scene: "cellar" }]], [[1, 2], [{ scene: "market" }]]]);
  assert.deepEqual(truths[0].places, [{ scene: "market" }]);
});

test("a purchase follows the scene that is active when the GM applies it", async () => {
  post(4);
  activeScene = "cellar";
  await buy(PLAYER, { effect: "condition", name: "Smoke", level: 1 });
  activeScene = "market";
  await send(GM, { step: "applyEffect", id: last().id });
  assert.deepEqual(saved.sceneList.conditions[0].places, [{ scene: "market" }]);
});

test("without an active scene, a purchase applies everywhere", async () => {
  post(4);
  await buy(GM, { effect: "condition", name: "Smoke", level: 1 });
  assert.equal(saved.sceneList.conditions[0].places, null);
});

test("Weaken reaches only what applies in the active scene, and leaves other scenes' entries alone", async () => {
  post(8);
  const entry = (id, name, places) => ({ id, name, marks: [2], scope: "", ending: "", places });
  saved.sceneList = { conditions: [entry("a", "Smoke", [{ scene: "cellar" }]), entry("b", "Rain", null), entry("c", "Smoke", [{ scene: "market" }, { scene: "square" }])], truths: [] };
  activeScene = "attic";
  assert.match(await buy(GM, { effect: "weakenCondition", name: "Smoke", level: 1 }), /no Condition called Smoke/);
  assert.equal(left(), 8);
  activeScene = "market";
  assert.equal(await buy(GM, { effect: "weakenCondition", name: "Smoke", level: 1 }), null);
  await buy(GM, { effect: "weakenCondition", name: "Rain", level: 2 });
  assert.deepEqual(saved.sceneList.conditions.map(({ id, marks }) => [id, marks]), [["a", [2]], ["c", [1]]]);
});

test("Disrupt takes 1 Woe, and stops if there is none", async () => {
  post(6);
  await buy(GM, { effect: "disruptWoe" });
  assert.equal(saved.sharedTotals.woe, 4);
  saved.sharedTotals.woe = 0;
  assert.match(await buy(GM, { effect: "disruptWoe" }), /no Woe/);
  assert.equal(left(), 3);
});

test("a target without a sheet is only noted", async () => {
  post(3);
  await buy(GM, { effect: "attack", target: { uuid: "", name: "Hound" }, name: "bitten", level: 1 });
  assert.equal(last().status, "applied");
  assert.match(last().result, /Hound by hand/);
});

test("the warning shows only while nothing has been bought", async () => {
  post(4);
  assert.equal(skipsEffects(card()), true);
  await buy(PLAYER, { effect: "discover", note: "Who paid you?" });
  assert.equal(skipsEffects(card()), false);
});

test("the GM types the other total for a versus from an adversary's sheet", async () => {
  post(2, { actor: "Marshal", adversary: true, versus: true, against: null, compare: ["win", "loss", "tie"], difficulty: null });
  assert.equal(openSteps(card()).effect, false);
  assert.match(await send(GM, { step: "against", total: 1.5 }), /whole number/);
  assert.equal(await send(GM, { step: "against", total: 12 }), null);
  assert.equal(resolveCard(card()).success, true);
  assert.equal(openSteps(card()).effect, true);
});

/* ---- In a conflict ---- */

async function begin(partyActions, gmActions) {
  const gm = request => as(GM, () => requestChange(request));
  await gm({ type: "begin", id: "c" });
  await gm({ type: "setType", value: "Fight" });
  await gm({ type: "addPerson", side: "party", person: { id: "k", uuid: "Kade", name: "Kade", character: true } });
  await gm({ type: "addPerson", side: "gm", person: { id: "v", uuid: "Marshal", name: "Marshal" } });
  for (const side of ["party", "gm"]) await gm({ type: "setSetup", side, field: "total", value: 12 });
  await gm({ type: "finishSetup" });
  const script = (actor, actions) => actions.map(action => ({ action, actor }));
  await as(PLAYER, () => requestChange({ type: "lock", conflict: "c", exchange: 1, script: script("k", partyActions) }));
  await gm({ type: "lock", conflict: "c", exchange: 1, script: script("v", gmActions) });
  await gm({ type: "reveal", revealed: 0 });
  return gm;
}
async function roll(side, faces, more = {}) {
  dice = faces;
  answers = { skill: "fight", rating: "maneuver", difficulty: "9", pool: "soma", risky: 0, ...more };
  await as(side === "party" ? PLAYER : GM, () => rollStep(side));
  return step(side).roll?.message;
}
const next = async gm => {
  await gm({ type: "applyVolley", exchange: 1, volley: getConflict().revealed });
  await gm({ type: "reveal", revealed: getConflict().revealed });
};

test("Impede and Gain Position change the next action's roll, then they are used up", async () => {
  const gm = await begin(["maneuver", "maneuver", "maneuver"], ["maneuver", "maneuver", "maneuver"]);
  const id = await roll("party", [8, 12]);
  await spendAll(id, "impede", "position");
  const { sides } = getConflict();
  assert.deepEqual([sides.gm.waiting, sides.party.waiting], [{ impede: true }, { position: true }]);
  assert.deepEqual((await view(PLAYER)).sides.map(side => side.markerNotes.length), [1, 1]);
  assert.equal((await view(PLAYER)).sides[0].markers, null);
  await next(gm);
  assert.deepEqual([step("gm").carried, step("party").carried], [{ impede: true }, { position: true }]);
  assert.deepEqual(getConflict().sides.gm.waiting, {});
  await roll("gm", [6, 10]);
  assert.equal(resolveCard(cardFor("gm")).total, 6 + 10 - 3);
  let formula;
  const Base = globalThis.Roll;
  globalThis.Roll = class extends Base { constructor(text) { super(); formula = text; } };
  await roll("party", [6, 10, 4]);
  globalThis.Roll = Base;
  assert.match(formula, /2d12kh1/);
  await next(gm);
  assert.deepEqual([step("gm").carried, step("party").carried], [{}, {}]);
});

async function spendAll(message, ...effects) {
  for (const effect of effects) {
    assert.equal(await buy(PLAYER, { effect }, message), null);
    const { id } = messages[message].flags["syntyche-2d12"].card.effects.at(-1);
    assert.equal(await send(GM, { step: "applyEffect", id }, message), null);
  }
}

test("approving late reaches the volley already revealed, unless it has been rolled", async () => {
  const gm = await begin(["maneuver", "maneuver", "maneuver"], ["maneuver", "maneuver", "maneuver"]);
  const id = await roll("party", [8, 12]);
  await buy(PLAYER, { effect: "impede" }, id);
  assert.deepEqual((await as(GM, () => import("../module/effects.mjs"))).sidesWaiting(getConflict()), ["party"]);
  await next(gm);
  await send(GM, { step: "applyEffect", id: messages[id].flags["syntyche-2d12"].card.effects[0].id }, id);
  assert.deepEqual(step("gm").carried, { impede: true });
  const place = { id: "c", side: "party", exchange: 1, volley: 1 };
  const conflict = structuredClone(getConflict());
  assert.equal(giveMarker(conflict, place, "impede").problem, "alreadyWaiting");
  assert.equal(giveMarker({ ...conflict, id: "other" }, place, "impede").problem, "conflictOver");
});

test("the GM can tick a marker by hand, and players can't", async () => {
  const gm = await begin(["maneuver", "maneuver", "maneuver"], ["maneuver", "maneuver", "maneuver"]);
  await as(PLAYER, () => requestChange({ type: "setMarker", side: "party", field: "impede", value: true }));
  assert.ok(!getConflict().sides.party.waiting?.impede);
  await gm({ type: "setMarker", side: "party", field: "impede", value: true });
  assert.equal(getConflict().sides.party.waiting.impede, true);
});

test("Disarm suppresses a tag until the conflict ends", async () => {
  actors.Marshal.system.powerTags.tag1.name = "Long rifle";
  const gm = await begin(["maneuver", "maneuver", "maneuver"], ["maneuver", "maneuver", "maneuver"]);
  const id = await roll("party", [8, 12]);
  messages[id].flags["syntyche-2d12"].card.power.weal = 5;
  assert.equal(await buy(GM, { effect: "disarm", target: at("Marshal"), name: "long rifle" }, id), null);
  assert.equal(actors.Marshal.system.powerTags.tag1.suppressed, true);
  await gm({ type: "end" });
  assert.equal(actors.Marshal.system.powerTags.tag1.suppressed, false);
});

test("clearing a roll declines what is waiting", async () => {
  const gm = await begin(["maneuver", "maneuver", "maneuver"], ["maneuver", "maneuver", "maneuver"]);
  const id = await roll("party", [8, 12]);
  await buy(PLAYER, { effect: "discover", note: "?" }, id);
  await gm({ type: "clearRoll", side: "party" });
  assert.equal(messages[id].flags["syntyche-2d12"].card.effects[0].status, "declined");
});
