// Checks where Conditions and Truths apply, and that saving one scene's list never loses another's. Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { ALL, appliesIn, entriesFor, hasNoScene, linkedScenes, readPlaces, startsEverywhere, viewFor } from "../module/scene-rules.mjs";

let answers, active, confirmed, hint, isGM, saved, scenes;
const hooks = {};
globalThis.Hooks = { on: (name, run) => { (hooks[name] ??= []).push(run); }, off: () => {}, callAll: (name, ...args) => hooks[name]?.forEach(run => run(...args)) };
globalThis.document = { createElement: () => ({}) };
globalThis.game = {
  i18n: { format: (key, data) => (data?.scenes ? `${key} ${data.scenes}` : key) },
  user: { get isGM() { return isGM; } },
  scenes: { get contents() { return scenes; }, get active() { return scenes.find(({ id }) => id === active); } },
  settings: { register: () => {}, get: () => structuredClone(saved), set: async (system, name, value) => { saved = structuredClone(value); } }
};
globalThis.foundry = {
  data: { fields: {} },
  abstract: { TypeDataModel: class {} },
  utils: { randomID: () => "new" },
  applications: {
    api: {
      ApplicationV2: class { async _prepareContext() { return {}; } },
      DialogV2: { input: async () => answers, confirm: async ({ content }) => { hint = content; return confirmed; } },
      HandlebarsApplicationMixin: Base => class extends Base {}
    },
    handlebars: { renderTemplate: async () => "" }
  }
};
const { SCENE_CHANGED, SceneList, activeConditions, registerSceneList } = await import("../module/scene-list.mjs");
const { countModifiers } = await import("../module/roll.mjs");
registerSceneList();

const CELLAR = { id: "cellar", name: "Cellar" };
const MARKET = { id: "market", name: "Market" };
const at = (...ids) => ids.map(scene => ({ scene }));
const entry = (id, places, more = {}) => ({ id, name: id, marks: [2], scope: "", ending: "", ...(places !== undefined && { places }), ...more });
const ids = entries => entries.map(({ id }) => id);
const click = (view, data) => SceneList.DEFAULT_OPTIONS.actions.changeList.call({ chosen: view }, null, { dataset: { kind: "condition", ...data } });
const show = async (chosen = null) => Object.assign(new SceneList(), { chosen })._prepareContext();
const titles = ({ rows }) => rows.map(({ id }) => id);

beforeEach(() => {
  answers = null; active = "cellar"; confirmed = true; isGM = true; scenes = [MARKET, CELLAR];
  saved = { conditions: [entry("dark", at("cellar")), entry("crowd", at("market")), entry("rain"), entry("smoke", at("cellar", "market")), entry("lost", at("gone"))], truths: [] };
});

test("an entry applies in its own scenes, or everywhere if no scenes were saved", () => {
  assert.equal(appliesIn(entry("old"), "cellar"), true); // Saved before 0.17.0.
  assert.equal(appliesIn(entry("old"), null), true);
  assert.equal(appliesIn(entry("one", at("cellar")), "market"), false);
  assert.equal(appliesIn(entry("one", at("cellar")), null), false);
  assert.equal(appliesIn(entry("two", at("cellar", "market")), "market"), true);
  assert.equal(appliesIn(entry("none", []), "market"), false);
});

test("an entry whose scenes were all deleted shows only under All entries", () => {
  const { conditions } = saved;
  assert.equal(hasNoScene(conditions[4], scenes), true);
  assert.equal(hasNoScene(conditions[2], scenes), false);
  assert.deepEqual(ids(entriesFor(conditions, "cellar")), ["dark", "rain", "smoke"]);
  assert.deepEqual(ids(entriesFor(conditions, ALL)), ids(conditions));
  assert.deepEqual(linkedScenes(entry("part", at("gone", "market")), scenes), [MARKET]);
});

test("the window starts on the active scene, or on every entry if there isn't one", () => {
  assert.equal(viewFor(null, scenes, "cellar"), "cellar");
  assert.equal(viewFor(null, scenes, null), ALL);
  assert.equal(viewFor("market", scenes, "cellar"), "market");
  assert.equal(viewFor("gone", scenes, "cellar"), "cellar");
});

test("a new entry's link follows its scale", () => {
  assert.deepEqual(["scene", "site", "region", "campaign"].map(scale => startsEverywhere(scale, "cellar")), [false, false, true, true]);
  assert.equal(startsEverywhere("scene", null), true);
});

test("the window's answers become places, and a place that stays ticked keeps what was saved", () => {
  assert.equal(readPlaces({ everywhere: true, "place-cellar": true }, scenes, at("cellar")), null);
  assert.deepEqual(readPlaces({ "place-cellar": true, "place-gone": true }, scenes, null), at("cellar"));
  const area = [{ scene: "cellar", area: "stairs" }];
  assert.deepEqual(readPlaces({ "place-cellar": true, "place-market": true }, scenes, area), [{ scene: "market" }, ...area]);
  assert.deepEqual(readPlaces({}, scenes, at("gone")), at("gone"));
});

test("the GM sees any scene's list and where each entry applies, and players see only what applies now", async () => {
  const gm = await show();
  assert.deepEqual(titles(gm.conditions), ["dark", "rain", "smoke"]);
  assert.deepEqual(gm.views.map(({ id, selected }) => [id, selected]), [["cellar", true], ["market", false], [ALL, false]]);
  assert.deepEqual(gm.conditions.rows.map(({ notes }) => notes.at(-1)), ["SYNTYCHE.Scene.AppliesIn Cellar", "SYNTYCHE.Scene.AppliesEverywhere", "SYNTYCHE.Scene.AppliesIn Cellar, Market"]);
  assert.equal((await show(ALL)).conditions.rows.at(-1).notes.at(-1), "SYNTYCHE.Scene.NoScene");
  isGM = false;
  const player = await show("market"); // A player can't choose another scene.
  assert.deepEqual(titles(player.conditions), ["dark", "rain", "smoke"]);
  assert.doesNotMatch(JSON.stringify(player), /Cellar|Market|AppliesIn/);
  active = null;
  assert.deepEqual(titles((await show()).conditions), ["rain"]);
});

test("changing one scene's list leaves every other scene's entries in place", async () => {
  const all = ids(saved.conditions);
  await click("market", { change: "mark", id: "crowd", box: "2" });
  await click(null, { change: "reduce", id: "smoke" });
  assert.deepEqual(ids(saved.conditions), all);
  assert.deepEqual(saved.conditions.map(({ marks }) => marks), [[2], [2, 3], [2], [1], [2]]);
  answers = { name: "Fog", level: "1", "place-market": true };
  await click("market", { change: "add" });
  assert.deepEqual(ids(saved.conditions), [...all, "new"]);
  assert.deepEqual(saved.conditions.at(-1).places, at("market"));
  await click("market", { change: "remove", id: "new" });
  assert.equal(hint, "SYNTYCHE.List.RemoveHint");
  assert.deepEqual(ids(saved.conditions), all);
  await click("market", { change: "remove", id: "smoke" });
  assert.equal(hint, "SYNTYCHE.Scene.RemoveAll"); // It's in the cellar too.
});

test("an edit keeps the link unless the GM changes it, whatever the scale", async () => {
  saved.truths = [{ id: "gate", name: "Barred gate", scope: "", ending: "", scale: "scene", places: at("market") }];
  answers = { name: "Barred gate", scale: "campaign", "place-market": true };
  await click(ALL, { kind: "truth", change: "edit", id: "gate" });
  assert.deepEqual([saved.truths[0].scale, saved.truths[0].places], ["campaign", at("market")]);
  answers = { name: "Lost lamp", box2: true };
  await click(ALL, { change: "edit", id: "lost" });
  assert.deepEqual([saved.conditions.at(-1).name, saved.conditions.at(-1).places], ["Lost lamp", at("gone")]);
});

test("only Conditions that apply in the active scene count on a roll", () => {
  const actor = { system: { statuses: [] } };
  const chosen = { "condition-crowd": "hinders", "condition-dark": "helps" };
  assert.deepEqual(ids(activeConditions()), ["dark", "rain", "smoke"]);
  assert.deepEqual(countModifiers(actor, chosen), [{ name: "dark", value: 2 }]);
  active = "market";
  assert.deepEqual(countModifiers(actor, chosen), [{ name: "crowd", value: -2 }]);
});

test("open windows hear about a new active scene, but not about other changes to a scene", () => {
  let heard = 0;
  Hooks.on(SCENE_CHANGED, () => heard++);
  Hooks.callAll("updateScene", MARKET, { active: true });
  Hooks.callAll("updateScene", MARKET, { darkness: 1 });
  assert.equal(heard, 1);
  Hooks.callAll("updateScene", MARKET, { name: "Square" });
  Hooks.callAll("deleteScene", MARKET);
  assert.equal(heard, 3);
});
