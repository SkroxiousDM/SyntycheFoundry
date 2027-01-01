// Checks a revealed volley: its rolls, chat cards and changes to Disposition. Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-conflict", "en-effects", "en-recovery", "en-spells"].map(name => JSON.parse(readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at[part], words).replace(/{(\w+)}/g, (token, name) => data[name]);

const GM = { id: "gm", isGM: true };
const PLAYER = { id: "player", isGM: false };
const STRANGER = { id: "stranger", isGM: false };
let user, saved, warnings, actors, messages, dice, answers, asked;

class Field {}
globalThis.document = { createElement: () => ({}) };
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.Hooks = { on: () => 1, off: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.game = {
  i18n: { format, localize: format },
  get user() { return user; },
  users: { get activeGM() { return { isSelf: false, query: (name, request) => CONFIG.queries[name](structuredClone(request), { user }) }; } },
  messages: { get: id => messages[id] },
  settings: {
    register: () => {},
    get: (system, name) => structuredClone({ messageMode: "public", sceneList: { conditions: [], truths: [] }, ...saved }[name] ?? { conditions: [], truths: [] }),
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
  applications: {
    api: {
      ApplicationV2: class { async _prepareContext() { return {}; } },
      DialogV2: { input: async () => { await asked?.(); return answers; } },
      HandlebarsApplicationMixin: Base => class extends Base {}
    },
    handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) }
  }
};

const { resolveCard, openSteps } = await import("../module/card-rules.mjs");
const { registerCards } = await import("../module/card.mjs");
const { connectRolls, rollStep } = await import("../module/conflict-rolls.mjs");
const { skillsFor } = await import("../module/conflict-rules.mjs");
const { getConflict, registerConflict, requestChange } = await import("../module/conflict-store.mjs");
const { ConflictWindow } = await import("../module/conflict.mjs");
const { SKILLS, TAGS, POOLS } = await import("../module/data-models.mjs");
const { registerSharedTotals } = await import("../module/shared-totals.mjs");
const { changeFor, hasWaiting, replacementsFor, resultsOf, splitGain, splitLoss, unrolled, winnerOf } = await import("../module/volley-rules.mjs");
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

/** Start a conflict at 12 Disposition each, and reveal the first volley. */
async function begin(partyActions, gmActions, { role = "", more = [], boss = false } = {}) {
  actors = Object.fromEntries([character("Kade"), adversary("Marshal", role), ...more].map(actor => [actor.uuid, actor]));
  await gm({ type: "begin", id: "c" });
  await gm({ type: "setType", value: "Fight" });
  await gm({ type: "addPerson", side: "party", person: { id: "k", uuid: "Kade", name: "Kade", character: true } });
  await gm({ type: "addPerson", side: "gm", person: { id: "v", uuid: "Marshal", name: "Marshal", boss } });
  for (const { uuid, name, type } of more) await gm({ type: "addPerson", side: type === "character" ? "party" : "gm", person: { id: name, uuid, name } });
  for (const side of ["party", "gm"]) await gm({ type: "setSetup", side, field: "total", value: 12 });
  if (boss) await gm({ type: "setSide", side: "gm", field: "bossSide", value: true });
  assert.equal(await gm({ type: "finishSetup" }), true, warnings.join());
  const script = (id, actions) => [0, 1, 2].map(index => ({ action: actions[index] ?? "maneuver", actor: id }));
  await as(PLAYER, () => requestChange({ type: "lock", conflict: "c", exchange: 1, script: script("k", partyActions) }));
  await gm({ type: "lock", conflict: "c", exchange: 1, script: script("v", gmActions) });
  await reveal();
}
const reveal = () => gm({ type: "reveal", revealed: getConflict().revealed });
const apply = () => gm({ type: "applyVolley", exchange: getConflict().exchange, volley: getConflict().revealed });
const totals = () => ["party", "gm"].map(side => { const { sides } = getConflict(); return sides[side].bossSide ? sides[side].participants.reduce((sum, { share }) => sum + share, 0) : sides[side].current; });

async function roll(side, faces, more = {}, who = side === "party" ? PLAYER : GM) {
  dice = faces;
  answers = { skill: "fight", difficulty: "15", pool: "soma", risky: 0, ...more };
  await as(who, () => rollStep(side));
}
const spend = (side, request, who = side === "party" ? PLAYER : GM) => as(who, () =>
  CONFIG.queries["syntyche-2d12.spendOnCard"]({ ...request, message: step(side).roll.message }, { user: who }));
const commit = (side, amount, who) => spend(side, { step: "commit", amount }, who);

beforeEach(() => {
  user = GM;
  saved = { sharedTotals: { weal: 4, woe: 4 }, conflict: { now: null } };
  [warnings, messages, asked] = [[], {}, null];
});

test("the book's skills come first, with the highest at the front", () => {
  assert.deepEqual(skillsFor("fight", "attack", { fight: 1, brawl: 3, shoot: 2 }), ["brawl", "shoot", "fight"]);
  assert.deepEqual(skillsFor("Survive the Wild", "feint", {}), []);
  assert.deepEqual(skillsFor("Heist", "attack", {}), []);
});

test("a versus waits for both rolls, and the higher total wins with its margin", async () => {
  await begin(["attack"], ["defend"]);
  await roll("party", [6, 12]);
  assert.equal(resolveCard(cardFor("party")).outcome, "waiting");
  assert.equal(openSteps(cardFor("party")).commit, false);
  await roll("gm", [4, 7]);
  const won = resolveCard(cardFor("party"));
  assert.deepEqual([won.outcome, won.totalPower], ["cleanSuccess", 3]); // 18 against 11: 1, plus 2 for the margin of 7.
  assert.equal(resolveCard(cardFor("gm")).success, false);
  assert.equal(resolveCard(cardFor("gm")).totalPower, 0);
});

test("a tie gives nobody Power or a complication", async () => {
  await begin(["attack"], ["defend"]);
  await roll("party", [12, 4]);
  await roll("gm", [8, 8]);
  for (const side of ["party", "gm"]) {
    const { outcome, totalPower, unstated } = resolveCard(cardFor(side));
    assert.deepEqual([outcome, totalPower, unstated], ["tie", 0, []]);
  }
});

test("committed Power plus 1 comes off when the GM applies the volley, and only once", async () => {
  await begin(["attack"], ["maneuver"]);
  await roll("party", [6, 12]);
  await roll("gm", [4, 7]);
  assert.equal(await commit("party", 4), "You can commit from 0 to 3 Power.");
  assert.equal(await commit("party", 3), null);
  assert.deepEqual(totals(), [12, 12]);
  assert.equal(await commit("party", 2), null); // It can change until the volley is applied.
  await apply();
  assert.deepEqual(totals(), [12, 9]);
  assert.equal(await apply(), false);
  assert.deepEqual(totals(), [12, 9]);
  assert.equal(await commit("party", 3), "That step has passed for this roll.");
  assert.equal(await spend("party", { step: "bank", amount: 1 }), null); // Power that wasn't committed can still be banked.
  assert.equal(saved.sharedTotals.weal, 5);
});

test("an Attack with no Power committed removes nothing", async () => {
  await begin(["attack"], ["maneuver"]);
  await roll("party", [6, 12]);
  await roll("gm", [4, 7]);
  await commit("party", 0);
  await apply();
  assert.deepEqual(totals(), [12, 12]);
});

test("Power can't be banked before some is committed", async () => {
  await begin(["attack"], ["attack"]);
  await roll("party", [6, 12]);
  assert.equal(openSteps(cardFor("party")).bank, false);
  await commit("party", 1);
  assert.equal(openSteps(cardFor("party")).bank, true);
  assert.equal(resolveCard(cardFor("party")).powerLeft, 1);
});

test("two Attacks are independent, and both sides change together", async () => {
  await begin(["attack"], ["attack"]);
  await roll("party", [6, 12]); // 18 against 15: 2 Power.
  await roll("gm", [3, 12]); // 15: 1 Power.
  await commit("party", 2);
  await commit("gm", 1);
  await apply();
  assert.deepEqual(totals(), [10, 9]);
});

test("Defend restores its Power, but not past the start", async () => {
  await begin(["defend"], ["defend"]);
  await gm({ type: "setSide", side: "party", field: "current", value: 11 });
  await roll("party", [6, 12]);
  await commit("party", 2);
  await apply();
  assert.deepEqual(totals(), [12, 12]);
  await gm({ type: "setSide", side: "party", field: "current", value: 15 }); // A total above the start isn't cut.
  assert.equal(changeFor({ ...getConflict(), volley: { ...getConflict().volley, applied: null } }, "party").change, 0);
});

test("Invoke updates both cards, until either side settles", async () => {
  await begin(["attack"], ["defend"]);
  await roll("party", [5, 6]);
  await roll("gm", [4, 8]);
  assert.equal(resolveCard(cardFor("gm")).success, true);
  assert.equal(await spend("party", { step: "invoke" }), null);
  assert.equal(resolveCard(cardFor("party")).success, true); // 13 against 12.
  assert.equal(resolveCard(cardFor("gm")).success, false);
  assert.equal(cardFor("gm").against.total, 13);
  assert.equal(step("gm").roll.success, false);
  await gm({ type: "clearRoll", side: "gm" });
  await roll("gm", [4, 12]);
  await commit("gm", 1);
  assert.equal(await spend("party", { step: "invoke" }), "That step has passed for this roll.");
});

test("a changed die counts for the total and the comparison, and keeps its place", async () => {
  await begin(["attack"], ["defend"]);
  await roll("party", [5, 6, 4], { effort1: true });
  await roll("gm", [6, 6]);
  assert.equal(await spend("party", { step: "changeDie", die: "kept", value: 13 }), "A die shows a whole number from 1 to 12.");
  assert.equal(await spend("party", { step: "changeDie", die: "kept", value: 12 }), null);
  assert.deepEqual([resolveCard(cardFor("party")).total, resolveCard(cardFor("party")).outcome], [17, "cleanSuccess"]);
  await spend("party", { step: "changeDie", die: "kept", value: 1 });
  assert.equal(resolveCard(cardFor("party")).other, 1); // The dropped 4 doesn't take over.
  assert.equal(await spend("gm", { step: "changeDie", die: "complication", value: 1 }, PLAYER), "You can't pay for that with this character.");
});

test("weaknesses and other Power count only on a success, outside the limit of two tags", async () => {
  await begin(["attack"], ["attack"]);
  await roll("party", [6, 12], { otherTags: 2, weaknesses: 2, otherPower: 1 });
  assert.equal(resolveCard(cardFor("party")).totalPower, 7); // 1 success, 1 margin, 2 tags, 2 weaknesses, 1 other.
  await roll("gm", [2, 3], { otherPower: 3 });
  assert.equal(resolveCard(cardFor("gm")).totalPower, 0);
  await gm({ type: "clearRoll", side: "gm" });
  await roll("gm", [3, 12], { otherPower: 3, weaknesses: 5 });
  assert.equal(resolveCard(cardFor("gm")).totalPower, 4); // The GM's window has no weaknesses box.
});

test("one automatic success wins a versus, with no dice or bonus dice paid", async () => {
  await begin(["attack"], ["defend"]);
  await roll("gm", [12, 12]);
  await roll("party", [1, 1], { auto: true, listed: 3, otherTags: 1, weaknesses: 1, weal1: true, pool: undefined }); // The pool menu is locked, so it sends nothing.
  const { total, totalPower, outcome } = resolveCard(cardFor("party"));
  assert.deepEqual([total, totalPower, outcome], [null, 5, "automaticSuccess"]);
  assert.equal(saved.sharedTotals.weal, 4);
  assert.equal(openSteps(cardFor("party")).invoke, false);
  assert.equal(openSteps(cardFor("party")).changeDie, false);
  const beaten = resolveCard(cardFor("gm"));
  assert.deepEqual([beaten.outcome, beaten.unstated, beaten.totalPower], ["beaten", [], 0]);
});

test("an automatic success doesn't wait for the other side, and two of them make a stalemate", async () => {
  await begin(["attack"], ["defend"]);
  await roll("party", [], { auto: true, listed: 2 });
  assert.equal(resolveCard(cardFor("party")).success, true);
  assert.deepEqual(unrolled(getConflict().volley), []);
  await roll("gm", [], { auto: true, listed: 4 });
  for (const side of ["party", "gm"]) assert.equal(resolveCard(cardFor(side)).outcome, "stalemate");
  await apply();
  assert.deepEqual(totals(), [12, 12]);
});

test("players roll only for characters they own, and nobody rolls twice", async () => {
  await begin(["attack"], ["defend"]);
  await roll("party", [6, 12], {}, STRANGER);
  await roll("gm", [6, 12], {}, PLAYER);
  assert.deepEqual([step("party").roll, step("gm").roll], [null, null]);
  await roll("party", [6, 12]);
  await roll("party", [12, 12]);
  assert.equal(resolveCard(cardFor("party")).total, 18);
  assert.ok(warnings.includes("That action already has a roll. The GM can clear it."));
  // A message someone else posted can't be used.
  await gm({ type: "clearRoll", side: "party" });
  assert.equal(await as(STRANGER, () => requestChange({ type: "saveRoll", side: "party", message: "m1" })), false);
});

test("nothing is paid if the conflict moves on while the roll window is open", async () => {
  await begin(["attack"], ["defend"]);
  asked = async () => { await gm({ type: "end" }); };
  await roll("party", [6, 12], { effort1: true });
  assert.equal(actors.Kade.system.pools.soma.value, 9);
  assert.deepEqual(messages, {});
});

test("a cleared roll stops counting, and that side can roll again", async () => {
  await begin(["attack"], ["attack"]);
  await roll("party", [6, 12]);
  const { message } = step("party").roll;
  await commit("party", 2);
  await gm({ type: "clearRoll", side: "party" });
  const { card } = messages[message].flags["syntyche-2d12"];
  assert.equal(card.over, "cleared");
  assert.equal(openSteps(card).bank, false);
  assert.equal(changeFor(getConflict(), "gm").loss, 0);
  await roll("party", [3, 12]);
  await commit("party", 1);
  assert.equal(changeFor(getConflict(), "gm").loss, 2);
});

test("a deleted chat message keeps the result it had", async () => {
  await begin(["attack"], ["attack"]);
  await roll("party", [6, 12]);
  await commit("party", 2);
  delete messages[step("party").roll.message];
  await gm({ type: "setStep", side: "gm", field: "adjust", value: "1" });
  await apply();
  assert.deepEqual(totals(), [12, 10]);
});

test("a trumped action has no roll", async () => {
  await begin(["attack"], ["feint"]);
  const { volleys } = await view(GM);
  assert.deepEqual(volleys[0].actions.map(({ canRoll }) => canRoll), [true, false]);
  await roll("gm", [6, 12]);
  assert.equal(step("gm").roll, null);
});

test("a Brute's first successful Attack each exchange gets +1 Power, without naming the trait", async () => {
  await begin(["attack", "attack"], ["attack", "attack"], { role: "brute" });
  await roll("gm", [2, 3]);
  assert.equal(resolveCard(cardFor("gm")).totalPower, 0); // A miss doesn't use it up.
  await reveal();
  await roll("gm", [3, 12]);
  assert.equal(resolveCard(cardFor("gm")).totalPower, 2);
  assert.doesNotMatch(messages[step("gm").roll.message].content, /Heavy|Brute/i);
  await gm({ type: "clearRoll", side: "gm" });
  await roll("gm", [3, 12]);
  assert.equal(resolveCard(cardFor("gm")).totalPower, 2); // The cleared roll didn't use it up either.
});

test("a Brute's second successful Attack in an exchange gets nothing extra", async () => {
  await begin(["attack", "attack"], ["attack", "attack"], { role: "brute" });
  await roll("gm", [3, 12]);
  await reveal();
  await roll("gm", [3, 12]);
  assert.equal(resolveCard(cardFor("gm")).totalPower, 1);
});

test("a Skirmisher's successful Maneuver removes 1", async () => {
  await begin(["maneuver"], ["maneuver"], { role: "skirmisher" });
  await roll("gm", [6, 12]);
  assert.equal(openSteps(cardFor("gm")).commit, false);
  await apply();
  assert.deepEqual(totals(), [11, 12]);
});

test("Adjust changes the result, and its note is only for the GM", async () => {
  await begin(["attack"], ["attack"]);
  await roll("gm", [6, 12]);
  await commit("gm", 2);
  await gm({ type: "setStep", side: "party", field: "adjust", value: "2" });
  await gm({ type: "setStep", side: "party", field: "note", value: "secret" });
  assert.equal((await view(GM)).volleys[0].changes[0].note, "secret");
  assert.equal((await view(GM)).volleys[0].changes[0].injury, true);
  const forPlayer = await view(PLAYER);
  assert.doesNotMatch(JSON.stringify(forPlayer.volleys), /secret/);
  assert.equal(forPlayer.volleys[0].changes[0].text, "12 → 11 (−1), not applied yet");
  assert.equal(await as(PLAYER, () => requestChange({ type: "setStep", side: "party", field: "adjust", value: "9" })), false);
  await apply();
  assert.deepEqual(totals(), [11, 12]);
});

test("Hold the Line is mentioned only for an Attack against a Bulwark's side", async () => {
  for (const [action, reply, expected] of [["attack", "attack", true], ["feint", "feint", false]]) {
    await gm({ type: "end" });
    await begin([action], [reply], { role: "bulwark" });
    await roll("party", [6, 12]);
    if (action === "feint") await roll("gm", [2, 3]);
    await commit("party", 2);
    assert.equal((await view(GM)).volleys[0].changes[1].holdTheLine, expected);
  }
});

test("the GM is asked about Invoke before spending a versus win", async () => {
  await begin(["attack"], ["defend"]);
  await roll("party", [2, 3]);
  await roll("gm", [6, 12]);
  assert.equal((await view(GM)).volleys[0].askInvoke, true);
  assert.equal((await view(PLAYER)).volleys[0].askInvoke, false);
  await commit("gm", 1);
  assert.equal((await view(GM)).volleys[0].askInvoke, false);
});

const people = [{ id: "x", boss: true, share: 6, start: 6 }, { id: "y", share: 3, start: 3 }, { id: "z", share: 3, start: 3 }];

test("a boss side loses points from its escorts first, then the boss", () => {
  assert.deepEqual(splitLoss(people, 4), { x: 6, y: 0, z: 2 });
  assert.deepEqual(splitLoss(people, 4, "z"), { x: 6, y: 2, z: 0 });
  assert.deepEqual(splitLoss(people, 8), { x: 4, y: 0, z: 0 });
  assert.deepEqual(splitLoss(people, 99), { x: 0, y: 0, z: 0 });
  assert.deepEqual(splitLoss([people[0], { ...people[1], out: true }, people[2]], 4), { x: 5, y: 3, z: 0 });
});

test("recovery starts with whoever acted, up to each starting share", () => {
  const hurt = [{ ...people[0], share: 4 }, { ...people[1], share: 0 }, { ...people[2], share: 2 }];
  assert.deepEqual(splitGain(hurt, 3, "z"), { x: 6, y: 0, z: 3 });
  assert.deepEqual(splitGain(hurt, 9, "x"), { x: 6, y: 3, z: 3 });
});

test("a boss side's waiting split is hidden from players until it is applied", async () => {
  await begin(["attack"], ["attack"], { boss: true, more: [adversary("Hound"), adversary("Hawk")] });
  assert.deepEqual(getConflict().sides.gm.participants.map(({ share, start }) => [share, start]), [[8, 8], [2, 2], [2, 2]]);
  await roll("party", [6, 12]);
  await commit("party", 2);
  await gm({ type: "setFirst", value: "Hawk" });
  assert.equal((await view(GM)).volleys[0].changes[1].split, "Hound: 2 → 1, Hawk: 2 → 0");
  const { split, first } = (await view(PLAYER)).volleys[0].changes[1];
  assert.deepEqual([split, first], [undefined, undefined]);
  await apply();
  assert.deepEqual(getConflict().sides.gm.participants.map(({ share }) => share), [8, 1, 0]);
});

test("the GM replaces a cleared escort or marks its action lost", async () => {
  await begin(["attack"], ["defend"], { boss: true, more: [adversary("Hound")] });
  await gm({ type: "setPerson", side: "gm", id: "Hound", field: "share", value: 0 });
  const { volley } = getConflict();
  const side = getConflict().sides.gm;
  assert.deepEqual(replacementsFor(side, { actor: "v" }), []);
  assert.deepEqual(replacementsFor(side, { actor: "Hound" }).map(({ id }) => id), ["v"]);
  const out = { ...side, participants: side.participants.map(person => ({ ...person, out: person.id === "Hound" })) };
  assert.deepEqual(replacementsFor(out, { actor: "Hound" }), []); // Someone Taken Out loses their action.
  assert.deepEqual(resultsOf(volley), { party: "versus", gm: "versus" });
  await roll("party", [6, 12]);
  await gm({ type: "setStep", side: "gm", field: "lost", value: true });
  assert.deepEqual(resultsOf(getConflict().volley), { party: "independent", gm: "lost" });
  assert.equal(resolveCard(cardFor("party")).totalPower, 2); // Now against 15.
});

test("the GM can type a total for someone without a sheet", async () => {
  await begin(["attack"], ["attack"]);
  delete actors.Marshal;
  assert.equal((await view(GM)).volleys[0].actions[1].canType, true);
  await gm({ type: "setStep", side: "gm", field: "typedTotal", value: "18" });
  await roll("party", [2, 3]);
  await apply();
  assert.deepEqual(totals(), [9, 12]); // 2 Power, plus 1.
});

test("a typed total also settles a versus", async () => {
  await begin(["attack"], ["defend"]);
  delete actors.Marshal;
  await gm({ type: "setStep", side: "gm", field: "typedTotal", value: "12" });
  await roll("party", [6, 12]);
  assert.equal(resolveCard(cardFor("party")).totalPower, 3);
  await gm({ type: "setStep", side: "gm", field: "typedTotal", value: "" });
  assert.equal(resolveCard(cardFor("party")).outcome, "waiting");
});

test("the window names the winner once a volley is applied, and stops if a total rises", async () => {
  await begin(["attack"], ["attack"]);
  await gm({ type: "setSide", side: "gm", field: "current", value: 0 });
  assert.equal(winnerOf(getConflict()), null); // Typing 0 isn't enough by itself.
  await gm({ type: "setSide", side: "gm", field: "current", value: 2 });
  await roll("party", [6, 12]);
  await commit("party", 2);
  await apply();
  assert.equal((await view(PLAYER)).ending.title, "The party wins");
  await gm({ type: "setSide", side: "gm", field: "current", value: 1 });
  assert.equal((await view(PLAYER)).ending, null);
});

test("both sides at 0 is a mutual defeat", async () => {
  await begin(["attack"], ["attack"]);
  for (const side of ["party", "gm"]) await gm({ type: "setStep", side, field: "adjust", value: -12 });
  await apply();
  assert.equal(winnerOf(getConflict()), "mutual");
});

test("moving on asks first only if something would be lost", async () => {
  await begin(["attack"], ["attack"]);
  assert.equal(hasWaiting(getConflict()), false);
  await roll("party", [6, 12]);
  assert.equal(hasWaiting(getConflict()), true); // Power is still uncommitted.
  await commit("party", 2);
  assert.equal(hasWaiting(getConflict()), true);
  await apply();
  assert.equal(hasWaiting(getConflict()), false);
});

test("two players clicking at once can't undo each other", async () => {
  await begin(["attack"], ["attack"]);
  await roll("party", [6, 12]);
  await roll("gm", [6, 12]);
  await Promise.all([commit("party", 2), commit("gm", 1), gm({ type: "setStep", side: "gm", field: "adjust", value: -1 })]);
  assert.deepEqual([step("party").roll.committed, step("gm").roll.committed, step("gm").adjust], [2, 1, -1]);
});

test("a volley revealed by version 0.9.0 still shows", async () => {
  await begin(["attack"], ["defend"]);
  delete saved.conflict.now.volley;
  const { volleys } = await view(GM);
  assert.equal(volleys[0].changes, null);
  assert.equal(await reveal(), true);
});

test("a player casts a spell as an action: it uses Arcana, takes 1 Pneuma, uses up its Brew and joins the conflict", async () => {
  await begin(["maneuver"], ["attack"]);
  const kade = actors.Kade;
  kade.system.spells = {
    elements: ["fire"], arts: ["warding"], conduits: ["brew"], witch: false,
    rotes: [{ id: "r1", name: "Ember Draught", element: "fire", art: "warding", conduit: "brew", danger: "injury" }], prepared: [{ id: "p1", conduit: "brew", rote: "r1" }]
  };
  kade._source = { system: kade.system };
  const canCast = async who => (await view(who)).volleys[0].actions[0].canCast;
  assert.equal(await canCast(PLAYER), false);
  await as(PLAYER, () => rollStep("party", true)); // The switch is off, so nothing happens.
  assert.equal(step("party").roll, null);
  saved.spellcraft = true;
  assert.equal(await canCast(PLAYER), true);
  dice = [6, 9, 3];
  answers = { skill: "arcana", difficulty: "15", pool: "pneuma", risky: 1, effort1: true };
  await as(PLAYER, () => rollStep("party", true));
  const card = cardFor("party");
  assert.deepEqual([card.spell.name, card.spell.art, card.tags], ["Ember Draught", "warding", 1]);
  assert.equal(kade.system.pools.pneuma.value, 5); // 1 for the spell and 3 for Effort.
  assert.deepEqual(kade.system.spells.prepared, []);
  assert.notEqual(step("party").roll, null);
});

test("a spell that Pneuma can't pay for never rolls", async () => {
  await begin(["maneuver"], ["attack"]);
  const kade = actors.Kade;
  saved.spellcraft = true;
  kade.system.spells = { elements: ["fire"], arts: ["warding"], conduits: ["word"], rotes: [{ id: "r1", name: "Hush", element: "fire", art: "warding", conduit: "word", danger: "injury" }], prepared: [], witch: false };
  kade.system.pools.pneuma.value = 3;
  answers = { skill: "arcana", difficulty: "15", pool: "pneuma", risky: 0, effort1: true };
  await as(PLAYER, () => rollStep("party", true));
  assert.deepEqual([kade.system.pools.pneuma.value, step("party").roll], [3, null]);
  assert.match(warnings.at(-1), /there isn't enough left for this Effort/);
});
