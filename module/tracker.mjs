// The small window that shows everyone the party's Weal and the GM's Woe.
import { openClocks } from "./clocks.mjs";
import { openConflict } from "./conflict.mjs";
import { MAX_WEAL } from "./roll-rules.mjs";
import { newDay } from "./new-day.mjs";
import { ORACLE_CHANGED, openOracle, oracleOn } from "./oracle.mjs";
import { resetScarLimit } from "./scars.mjs";
import { openSceneList } from "./scene-list.mjs";
import { endSession, newSession } from "./session.mjs";
import { changeTotals, getTotals, TOTALS_CHANGED } from "./shared-totals.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class Tracker extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "syntyche-tracker",
    classes: ["syntyche"],
    position: { width: 260, top: 80, left: 120 },
    window: { title: "SYNTYCHE.Tracker.Title" },
    actions: { endScene, endSession, newSession, newDay, openClocks: () => openClocks(), openConflict: () => openConflict(), openOracle: () => openOracle(), openSceneList: () => openSceneList() }
  };

  static PARTS = {
    tracker: { template: "systems/syntyche-2d12/templates/tracker.hbs" }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    return Object.assign(context, getTotals(), { maxWeal: MAX_WEAL, isGM: game.user.isGM, oracle: oracleOn() });
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const input of this.element.querySelectorAll("input")) {
      input.addEventListener("change", async () => {
        await changeTotals({ set: { [input.name]: Number(input.value) } });
        this.render(); // Show the saved number, even if it isn't the one that was typed.
      });
    }
  }
}

let tracker;

export function openTracker() {
  tracker ??= new Tracker();
  return tracker.render({ force: true });
}

/** Start showing the tracker, and keep it up to date. */
export function startTracker() {
  for (const hook of [TOTALS_CHANGED, ORACLE_CHANGED]) Hooks.on(hook, () => { if (tracker?.rendered) tracker.render(); });
  openTracker();
}

/** The party loses 1 Weal at the end of each scene (Core Rules §9.1), and tier 6 can give each character a Scar again. */
export async function endScene() {
  if (!game.user.isGM) return;
  if (getTotals().weal > 0) await changeTotals({ add: { weal: -1 } });
  await resetScarLimit();
}
