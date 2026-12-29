// The reserves part of the conflict window, and the windows for calls and arrivals. The layouts are in templates/conflict-reserves.hbs, call-window.hbs and arrivals-window.hbs.
import { canAct, dispositionOf, stageOf } from "./conflict-rules.mjs";
import { getConflict, requestChange } from "./conflict-store.mjs";
import { lockOf } from "./phase-rules.mjs";
import { CALL_COST, canCall, onTheWay, reservesOf } from "./reserve-rules.mjs";
import { say } from "./words.mjs";

const TEMPLATES = "systems/syntyche-2d12/templates";
const { renderTemplate } = foundry.applications.handlebars;

/** What the GM sees. After setup it is null if there are no reserves. */
export function reserveContext(conflict) {
  const settingUp = stageOf(conflict) === "setup";
  const reserves = reservesOf(conflict);
  if (!settingUp && !reserves.length) return null;
  const open = canCall(conflict);
  return {
    settingUp,
    closed: !settingUp && !open && reserves.some(({ status }) => status === "ready"),
    reserves: reserves.map(({ id, name, status, caller, paid }) => ({
      id, name, settingUp, open,
      ready: !settingUp && status === "ready",
      called: status === "called",
      status: settingUp || status === "ready" ? "" : say(`Reserve.Status.${status}`, { caller, paid })
    }))
  };
}

async function ask(template, data, title, button) {
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/${template}.hbs`, data);
  return foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title },
    position: { width: 460 },
    content,
    ok: { action: "ok", label: button },
    rejectClose: false
  });
}

/** Ask who calls and what it costs, then take the Woe. */
export async function askCall(id) {
  const conflict = getConflict();
  const reserve = conflict && reservesOf(conflict).find(entry => entry.id === id);
  if (!reserve || !canCall(conflict)) return void ui.notifications.warn(say("Conflict.CannotCall"));
  const { gm } = conflict.sides;
  const callers = gm.participants.filter(person => canAct(gm, person));
  if (!callers.length) return void ui.notifications.warn(say("Conflict.NoCaller"));
  const actor = reserve.uuid ? await fromUuid(reserve.uuid) : null;
  const locked = gm.phases?.specials.filter(special => lockOf(conflict, special.id)) ?? [];
  const boss = gm.participants.find(person => person.id === gm.phases?.boss);
  const answers = await ask("call-window", {
    callers: callers.map(({ id: caller, name }) => ({ id: caller, name })),
    cost: CALL_COST[actor?.system.rank] ?? 1,
    locked: locked.length && boss ? say("Reserve.BossLocked", { name: boss.name, names: locked.map(({ name }) => name).join(", ") }) : ""
  }, say("Reserve.CallTitle", { name: reserve.name }), say("Reserve.Call"));
  if (answers) await requestChange({ type: "callReserve", conflict: conflict.id, reserve: id, caller: answers.caller, cost: answers.cost });
}

/** Ask who arrives. Returns their ids, or null if the GM closes the window. Nothing is asked when nobody is on the way. */
export async function askArrivals(conflict) {
  const coming = onTheWay(conflict);
  if (!coming.length) return [];
  const { gm } = conflict.sides;
  const answers = await ask("arrivals-window", {
    coming: coming.map(({ id, name, caller }) => ({ id, name, caller: say("Reserve.CalledBy", { caller }) })),
    hint: say(dispositionOf(gm) === 0 ? "Reserve.AddsNothing" : gm.bossSide ? "Reserve.AddsShare" : "Reserve.AddsOne")
  }, say("Reserve.ArrivalsTitle"), say("Conflict.Next"));
  return answers ? coming.map(({ id }) => id).filter(id => answers[`arrive-${id}`]) : null;
}
