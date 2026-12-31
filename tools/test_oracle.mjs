// Checks the Oracle's rules, and what its window and card buttons do. Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { LIKELIHOODS, countOutcomes, openChoices, readAnswer, tidyClause, tidyQuestion } from "../module/oracle-rules.mjs";

let answers, during, dice, isGM, messages, oracle, rolled, truths, user, warned, windows, actors, contexts;
const PLAYER = { id: "p", name: "Pat" };
const GM = { id: "g", name: "Gail" };
const hooks = {};
class Element {
  children = [];
  listeners = {};
  append(child) { this.children.push(child); }
  get childElementCount() { return this.children.length; }
  addEventListener(name, run) { this.listeners[name] = run; }
}
let settings;
globalThis.Hooks = { on: (name, run) => { (hooks[name] ??= []).push(run); }, callAll: (name, ...args) => hooks[name]?.forEach(run => run(...args)) };
globalThis.document = { createElement: () => new Element(), querySelectorAll: () => [] };
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.ui = { notifications: { warn: text => warned.push(text) } };
globalThis.Roll = class {
  async evaluate() {
    const [complication, other] = dice.shift();
    this.dice = [{ total: complication }, { results: [{ result: other }] }];
    rolled++;
    return this;
  }
};
globalThis.fromUuid = async uuid => actors.find(actor => actor.uuid === uuid) ?? null;
globalThis.getDocumentClass = () => ({
  getSpeaker: speaker => speaker,
  create: async (data, options) => {
    const message = { id: `m${messages.length}`, author: game.user, isContentVisible: true, ...structuredClone({ ...data, speaker: null, rolls: null }), options, speaker: data.speaker };
    message.update = async changes => { Object.assign(message, structuredClone(changes)); };
    messages.push(message);
    return message;
  }
});
globalThis.game = {
  i18n: { format: (key, data) => [key, ...Object.values(data)].join("|") },
  get user() { return { ...user, isGM, character: actors[0] }; },
  get actors() { return actors; },
  messages: { get: id => messages.find(message => message.id === id) },
  scenes: { contents: [], active: null },
  settings: {
    register: (system, name, options) => { (settings ??= {})[name] = options; },
    get: (system, name) => (name === "oracle" ? oracle : { conditions: [], truths: structuredClone(truths) }),
    set: async (system, name, value) => { truths = value.truths; }
  }
};
globalThis.foundry = {
  data: { fields: {} }, abstract: { TypeDataModel: class {} }, utils: { randomID: () => "new" },
  applications: {
    api: {
      ApplicationV2: class {},
      DialogV2: { input: async options => { windows.push(options); await during?.(); return answers; } },
      HandlebarsApplicationMixin: Base => class extends Base {}
    },
    handlebars: { renderTemplate: async (path, context) => { contexts.push(context); return ""; } }
  }
};
const { openOracle, registerOracle } = await import("../module/oracle.mjs");
registerOracle();

const character = (id, tyche = 2, owner = "p") => ({
  id, uuid: `Actor.${id}`, name: id, type: "character", system: { tyche: { value: tyche } }, testUserPermission: ({ id: who }) => who === owner,
  async update(changes) { this.system.tyche.value = changes["system.tyche.value"]; }
});
const as = (person, gm = false) => { user = person; isGM = gm; };
const saved = () => messages[0].flags["syntyche-2d12"].oracle;
const card = (more = {}) => ({ question: "Open?", likelihood: "even", dice: { complication: 4, other: 6 }, bonus: 0, byGM: false, actor: "Actor.kade", invoke: "", clause: "", truth: false, ...more });

/** The buttons this person sees on the first card, by label. */
function buttons() {
  const place = new Element();
  hooks.renderChatMessageHTML.forEach(run => run(messages[0], { querySelector: () => place }));
  return Object.fromEntries((place.children[0]?.children ?? []).map(({ textContent, listeners }) => [textContent.replace("SYNTYCHE.", ""), listeners.click]));
}
async function askAs(person, gm, roll, more = {}) {
  as(person, gm);
  dice.push(roll);
  answers = { question: "Is it open", likelihood: "even", ...more };
  await openOracle();
}

beforeEach(() => {
  answers = null; during = null; dice = []; messages = []; oracle = true; rolled = 0; truths = []; warned = []; windows = []; contexts = [];
  actors = [character("kade"), character("mira", 2, "g")];
  as(PLAYER);
});

test("the switch starts off, and only world settings can hold it", () => {
  const { scope, config, default: start } = settings.oracle;
  assert.deepEqual([scope, config, start], ["world", true, false]);
});

test("every pair of dice gives one answer, and meeting the target is a yes", () => {
  for (const [likelihood, target] of Object.entries(LIKELIHOODS)) {
    assert.equal(Object.values(countOutcomes(likelihood)).reduce((sum, count) => sum + count), 144);
    assert.equal(readAnswer({ likelihood, dice: { complication: target - 12 > 0 ? target - 12 : 1, other: Math.min(12, target - 1) } }).success, true);
  }
  assert.equal(readAnswer(card({ dice: { complication: 6, other: 6 } })).outcome, "criticalFailure");
});

test("the book's two examples come out right", () => {
  assert.equal(readAnswer({ likelihood: "likely", dice: { complication: 4, other: 9 } }).outcome, "cleanSuccess");
  assert.equal(readAnswer({ likelihood: "unlikely", dice: { complication: 12, other: 5 } }).rider, "but");
});

test("+2 changes the total and never which die is higher", () => {
  const before = readAnswer(card({ dice: { complication: 7, other: 5 } }));
  const after = readAnswer(card({ dice: { complication: 7, other: 5 }, bonus: 2 }));
  assert.deepEqual([before.outcome, before.total, after.outcome, after.total], ["failureWithComplication", 12, "successWithComplication", 14]);
});

test("words are tidied", () => {
  assert.equal(tidyQuestion("  Is it   open?? "), "Is it open?");
  assert.equal(tidyQuestion(" ?! "), "");
  assert.equal(tidyClause("But he wants a favour", "but"), "he wants a favour");
  assert.equal(tidyClause("and, the gate falls", "and"), "the gate falls");
  assert.equal(tidyClause("butter runs out", "but"), "butter runs out");
  assert.equal(tidyClause("but", "but"), "");
});

test("each button is offered to the right person at the right time", () => {
  const asker = { isAsker: true, isGM: false };
  const gm = { isAsker: false, isGM: true };
  assert.deepEqual(openChoices(card(), asker), { invoke: true, clause: true, truth: false });
  assert.deepEqual(openChoices(card(), gm), { invoke: false, clause: true, truth: false });
  assert.deepEqual(openChoices(card(), { isAsker: false, isGM: false }), { invoke: false, clause: false, truth: false });
  assert.deepEqual(openChoices(card({ clause: "x" }), asker), { invoke: false, clause: true, truth: false });
  assert.equal(openChoices(card({ clause: "x" }), gm).truth, true);
  assert.equal(openChoices(card({ invoke: "paid" }), asker).invoke, false);
  assert.equal(openChoices(card({ actor: "" }), asker).invoke, false);
  assert.equal(openChoices(card({ byGM: true }), { isAsker: true, isGM: true }).invoke, false);
  assert.deepEqual(openChoices(card({ clause: "x", truth: true }), gm), { invoke: false, clause: false, truth: false });
  const plainYes = card({ dice: { complication: 4, other: 12 } });
  assert.deepEqual(openChoices(plainYes, gm), { invoke: false, clause: false, truth: true });
});

test("a player's question is public and belongs to their character", async () => {
  await askAs(PLAYER, false, [4, 6]);
  assert.deepEqual([saved().question, saved().actor, saved().byGM, messages[0].options.messageMode], ["Is it open?", "Actor.kade", false, "public"]);
  assert.equal(contexts[0].fields.length, 2); // One character, so there's nobody to choose.
});

test("a player with two characters chooses one, and a player with none can still ask", async () => {
  actors.push(character("ren"));
  await askAs(PLAYER, false, [4, 6], { actor: "ren" });
  assert.equal(saved().actor, "Actor.ren");
  messages = []; actors = [];
  await askAs(PLAYER, false, [4, 6]);
  assert.equal(saved().actor, "");
  assert.deepEqual(Object.keys(buttons()), ["Oracle.Write.but"]);
});

test("the GM's question has no character and no Invoke", async () => {
  await askAs(GM, true, [4, 6]);
  assert.deepEqual([saved().actor, saved().byGM], ["", true]);
  assert.deepEqual(Object.keys(buttons()), ["Oracle.Write.but"]);
});

test("nothing is rolled for a closed window, an empty question or a switch that is off", async () => {
  dice = [[1, 2]];
  await openOracle();
  answers = { question: " ? ", likelihood: "even" };
  await openOracle();
  answers = { question: "Open?", likelihood: "even" };
  during = () => { oracle = false; };
  await openOracle();
  assert.deepEqual([rolled, messages.length, warned.length], [0, 0, 1]);
  await openOracle();
  assert.equal(windows.length, 3);
});

test("a reroll costs 1 Tychē Point, replaces both dice and works once", async () => {
  await askAs(PLAYER, false, [4, 6]);
  const invoke = buttons()["Action.invoke"];
  dice.push([3, 11]);
  answers = { choice: "reroll", reason: "River Rat" };
  await invoke();
  assert.deepEqual(saved().dice, { complication: 3, other: 11 });
  assert.equal(actors[0].system.tyche.value, 1);
  assert.match(saved().invoke, /River Rat\|4\|6/);
  assert.equal(messages[0].rolls.length, 1);
  await invoke(); // The old button, clicked again.
  assert.equal(actors[0].system.tyche.value, 1);
});

test("+2 keeps the dice, and a double click pays once", async () => {
  await askAs(PLAYER, false, [5, 6]);
  const invoke = buttons()["Action.invoke"];
  answers = { choice: "bonus", reason: "River Rat" };
  await Promise.all([invoke(), invoke()]);
  assert.deepEqual([saved().bonus, saved().dice, actors[0].system.tyche.value, windows.length], [2, { complication: 5, other: 6 }, 1, 2]);
  assert.equal(readAnswer(saved()).outcome, "cleanSuccess");
});

test("an Invoke takes no point without a reason, without points, or once the \"but\" is written", async () => {
  await askAs(PLAYER, false, [4, 6]);
  const invoke = buttons()["Action.invoke"];
  answers = { choice: "bonus", reason: "  " };
  await invoke();
  answers = { choice: "bonus", reason: "River Rat" };
  during = () => { saved().clause = "the back door is"; };
  await invoke();
  assert.equal(actors[0].system.tyche.value, 2);
  saved().clause = ""; during = null; actors[0].system.tyche.value = 0;
  await invoke();
  assert.deepEqual([actors[0].system.tyche.value, saved().invoke, warned.length], [0, "", 2]);
});

test("the player writes the \"but\", the GM edits it, and other players can't", async () => {
  await askAs(PLAYER, false, [4, 6]);
  answers = { clause: "but the back door is" };
  await buttons()["Oracle.Write.but"]();
  assert.equal(saved().clause, "the back door is");
  as({ id: "x", name: "Xan" });
  assert.deepEqual(buttons(), {});
  as(GM, true);
  answers = { clause: "a window is" };
  await buttons()["Oracle.Edit.but"]();
  assert.equal(saved().clause, "a window is");
});

test("words written for an answer that changed meanwhile aren't saved", async () => {
  await askAs(PLAYER, false, [4, 6]);
  as(GM, true);
  answers = { clause: "a window is" };
  during = () => { saved().dice = { complication: 8, other: 1 }; };
  await buttons()["Oracle.Write.but"]();
  assert.deepEqual([saved().clause, warned.length], ["", 1]);
});

test("an answer becomes a Truth only when the GM saves the filled-in window", async () => {
  await askAs(PLAYER, false, [4, 6]);
  saved().clause = "a window is";
  truths = [{ id: "old", name: "Old" }];
  as(GM, true);
  answers = null;
  await buttons()["Oracle.SaveTruth"]();
  assert.deepEqual([truths.length, saved().truth], [1, false]);
  assert.match(contexts.findLast(({ hint }) => hint).name, /^Is it open\? .*failureWithBenefit a window is$/);
  answers = { name: "A window is open", scale: "scene", everywhere: true };
  await buttons()["Oracle.SaveTruth"]();
  assert.deepEqual([truths.map(({ name }) => name), saved().truth], [["Old", "A window is open"], true]);
  assert.deepEqual(buttons(), {});
});
