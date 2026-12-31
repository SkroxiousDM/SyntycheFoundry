// The lists of Situational Conditions and Truths. Players see what applies in the active scene, and the GM can change any scene's list.
import { LIST_TEMPLATE, changeList, listContext } from "./lists.mjs";
import { ALL, appliesIn, entriesFor, hasNoScene, isEverywhere, linkedScenes, placesFor, viewFor } from "./scene-rules.mjs";
import { say } from "./words.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const SYSTEM = "syntyche-2d12";
const SETTING = "sceneList";
const LISTS = { condition: "conditions", truth: "truths" };

/** Runs on every screen when an entry changes, or when the active scene does. */
export const SCENE_CHANGED = `${SYSTEM}.sceneChanged`;

export function registerSceneList() {
  const announce = () => Hooks.callAll(SCENE_CHANGED);
  game.settings.register(SYSTEM, SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: { conditions: [], truths: [] },
    onChange: announce
  });
  Hooks.on("updateScene", (scene, changed) => { if ("active" in changed || "name" in changed) announce(); });
  for (const hook of ["createScene", "deleteScene"]) Hooks.on(hook, announce);
  Hooks.on(SCENE_CHANGED, () => { if (sceneList?.rendered) sceneList.render(); });
}

/** Every entry, whichever scene it's for. To save a change, change this list and not a shorter one, or other scenes lose their entries. */
export function getScene() {
  const { conditions = [], truths = [] } = game.settings.get(SYSTEM, SETTING);
  return { conditions, truths };
}

/** Save the lists. Only for a GM's account. */
export function saveScene(changes) {
  return game.settings.set(SYSTEM, SETTING, { ...getScene(), ...changes });
}

/** The active scene is the same for everyone, whichever scene each person is looking at. */
const activeId = () => game.scenes?.active?.id ?? null;

/** Check whether an entry applies right now. */
export const appliesNow = entry => appliesIn(entry, activeId());

/** The Conditions that can count on a roll right now. */
export const activeConditions = () => getScene().conditions.filter(appliesNow);

/** Where something created right now applies. */
export const placesNow = () => placesFor(activeId());

/** Every scene's id and name, in order of name. */
const allScenes = () => (game.scenes?.contents ?? []).map(({ id, name }) => ({ id, name })).sort((one, other) => one.name.localeCompare(other.name));

/** Say where an entry applies. Only for the GM, because a scene's name could give something away. */
function placeNote(entry, scenes) {
  if (isEverywhere(entry)) return say("Scene.AppliesEverywhere");
  if (hasNoScene(entry, scenes)) return say("Scene.NoScene");
  return say("Scene.AppliesIn", { scenes: linkedScenes(entry, scenes).map(({ name }) => name).join(", ") });
}

export class SceneList extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "syntyche-scene",
    classes: ["syntyche"],
    position: { width: 420 },
    window: { title: "SYNTYCHE.Scene.Title", resizable: true },
    actions: { changeList: SceneList.#onChangeList }
  };

  static PARTS = {
    scene: { template: "systems/syntyche-2d12/templates/scene-list.hbs", templates: [LIST_TEMPLATE], scrollable: [""] }
  };

  /** The GM's choice from the menu. While it's null, the window follows the active scene. */
  chosen = null;

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { isGM } = game.user;
    const active = activeId();
    const scenes = isGM ? allScenes() : [];
    const view = isGM ? viewFor(this.chosen, scenes, active) : active;
    const lists = getScene();
    const list = kind => listContext(kind, entriesFor(lists[LISTS[kind]], view), isGM, isGM ? entry => placeNote(entry, scenes) : undefined);
    return Object.assign(context, {
      isGM,
      views: [
        ...scenes.map(({ id, name }) => ({ id, label: id === active ? say("Scene.Active", { name }) : name, selected: id === view })),
        { id: ALL, label: say("Scene.All"), selected: view === ALL }
      ],
      conditions: list("condition"),
      truths: list("truth")
    });
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.querySelector("[name=view]")?.addEventListener("change", ({ target }) => {
      this.chosen = target.value === activeId() ? null : target.value;
      this.render();
    });
  }

  static #onChangeList(event, target) {
    if (!game.user.isGM) return;
    const list = LISTS[target.dataset.kind];
    const scenes = allScenes();
    const view = viewFor(this.chosen, scenes, activeId());
    // No one scene is open under All entries, so a new entry starts on the active scene.
    const where = { scenes, open: view === ALL ? activeId() : view };
    return changeList(target.dataset, () => getScene()[list], entries => saveScene({ [list]: entries }), where);
  }
}

/** Ask the GM for a new Truth with some of it filled in. Returns whether it was saved. */
export async function addTruth(filled) {
  if (!game.user.isGM) return false;
  let saved = false;
  const save = async truths => {
    await saveScene({ truths });
    saved = true;
  };
  await changeList({ change: "add", kind: "truth", filled }, () => getScene().truths, save, { scenes: allScenes(), open: activeId() });
  return saved;
}

let sceneList;

/** Open the window on the active scene. If it's already open, keep the GM's choice. */
export function openSceneList() {
  sceneList ??= new SceneList();
  if (!sceneList.rendered) sceneList.chosen = null;
  return sceneList.render({ force: true });
}
