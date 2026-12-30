// The Clocks window. Everyone can see the clocks that are shown, and the GM can change them.
import { drawClock } from "./clock-face.mjs";
import { NAMED_SIZES, SIZES, TYPES, filledOf, groupClocks, isFull, openChoices, openerOf } from "./clock-rules.mjs";
import { CLOCKS_CHANGED, countOf, faceOf, getClocks, requestClocks } from "./clock-store.mjs";
import { clickDying, dyingClocks } from "./dying.mjs";
import { TOTALS_CHANGED, getTotals } from "./shared-totals.mjs";
import { say } from "./words.mjs";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = "systems/syntyche-2d12/templates";

export class ClocksWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "syntyche-clocks",
    classes: ["syntyche"],
    position: { width: 520 },
    window: { title: "SYNTYCHE.Clock.Title", resizable: true },
    actions: { addClock: () => askClock(), changeClock: ClocksWindow.#onChangeClock, changeDying: (event, target) => clickDying(target.dataset) }
  };

  static PARTS = {
    clocks: { template: `${TEMPLATES}/clocks.hbs`, scrollable: [""] }
  };

  async _prepareContext(options) {
    return Object.assign(await super._prepareContext(options), clocksContext(getClocks(), game.user.isGM, getTotals().woe), { dying: dyingClocks(game.actors, game.user.isGM) });
  }

  static async #onChangeClock(event, target) {
    if (!game.user.isGM) return;
    const { change, id } = target.dataset;
    const clock = getClocks().find(one => one.id === id);
    if (change === "edit") return clock && askClock(clock);
    if (change === "remove" && !await confirmDelete(clock)) return;
    await requestClocks({ type: change, id });
  }
}

/** What templates/clocks.hbs shows. Players get nothing about a hidden clock, and never see a note. */
export function clocksContext(clocks, isGM, woe) {
  const seen = id => clocks.find(clock => clock.id === id && (isGM || !clock.hidden));
  const show = clock => {
    const full = isFull(clock);
    const opener = clock.locked && openerOf(clocks, clock.id);
    const knownOpener = opener && seen(opener.id);
    const opens = seen(clock.opens);
    const button = (change, label = change, disabled = false) => ({ change, label: say(`Clock.Do.${label}`), disabled });
    const fills = clock.type === "danger" ? [button("woe", "woe", full || woe < 1), button("fill", "free", full)] : [button("fill", "fill", full)];
    return {
      id: clock.id, name: clock.name, face: drawClock(faceOf(clock)), count: countOf(clock), type: say(`Clock.Type.${clock.type}`),
      states: [clock.locked && say("Clock.Locked"), full && say("Clock.Full"), isGM && clock.hidden && say("Clock.Hidden")].filter(Boolean),
      notes: [knownOpener && say("Clock.OpenedBy", { name: knownOpener.name }), opens && say("Clock.Opens", { name: opens.name })].filter(Boolean),
      note: isGM ? clock.note : "",
      buttons: !isGM ? [] : [
        ...(clock.locked ? [button("open", "open", Boolean(opener) && !isFull(opener))] : [...fills, button("unfill", "unfill", !filledOf(clock))]),
        ...(full ? [button("reset")] : []),
        button(clock.hidden ? "show" : "hide"), button("edit"), button("remove")
      ]
    };
  };
  const groups = groupClocks(clocks, isGM).map(group => ({ race: group.length > 1, clocks: group.map(show) }));
  return { isGM, groups, empty: say(isGM ? "Clock.EmptyGM" : "Clock.Empty") };
}

function confirmDelete(clock) {
  return clock && DialogV2.confirm({
    classes: ["syntyche"],
    window: { title: say("Clock.DeleteTitle", { name: clock.name }) },
    content: `<p>${say("Clock.DeleteHint")}</p>`,
    rejectClose: false
  });
}

/** Ask for a new clock, or for changes to an old one. */
async function askClock(clock) {
  if (!game.user.isGM) return;
  const clocks = getClocks();
  const choices = (list, chosen) => [{ id: "", name: say("Clock.None") }, ...list].map(({ id, name }) => ({ id, name, selected: id === (chosen ?? "") }));
  const content = document.createElement("div");
  content.innerHTML = await foundry.applications.handlebars.renderTemplate(`${TEMPLATES}/clock-window.hbs`, {
    name: clock?.name, note: clock?.note,
    // A clock can't shrink below the segments it has filled.
    sizes: SIZES.filter(size => size >= (clock ? filledOf(clock) : 0))
      .map(size => ({ size, label: NAMED_SIZES[size] ? say(`Clock.Size.${NAMED_SIZES[size]}`, { size }) : size, selected: size === (clock?.size ?? 6) })),
    types: TYPES.map(id => ({ id, label: say(`Clock.TypeChoice.${id}`), selected: id === clock?.type })),
    races: choices(clocks.filter(({ id }) => id !== clock?.id), clock?.race),
    opens: choices(openChoices(clocks, clock?.id), clock?.opens)
  });
  const answers = await DialogV2.input({
    classes: ["syntyche"],
    window: { title: clock ? say("Clock.EditTitle", { name: clock.name }) : say("Clock.Add") },
    position: { width: 460 },
    content,
    ok: { action: "ok", label: say("List.Save") },
    rejectClose: false,
    render: (event, { element }) => {
      const name = element.querySelector("[name=name]");
      const update = () => { element.querySelector("[data-action=ok]").disabled = !name.value.trim(); };
      name.addEventListener("input", update);
      update();
    }
  });
  if (answers) await requestClocks({ type: clock ? "edit" : "add", id: clock?.id ?? foundry.utils.randomID(), details: answers });
}

let clocksWindow;

export function openClocks() {
  clocksWindow ??= new ClocksWindow();
  return clocksWindow.render({ force: true });
}

/** Keep the window up to date. The Woe matters too, because Spend 1 Woe is locked without any. */
export function watchClocks() {
  for (const hook of [CLOCKS_CHANGED, TOTALS_CHANGED]) Hooks.on(hook, () => { if (clocksWindow?.rendered) clocksWindow.render(); });
}
