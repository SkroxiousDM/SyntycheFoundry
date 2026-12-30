// When a character's status reaches tier 6, this posts a private card, so the GM can settle what it does (Core Rules §6.3 and §6.7).
import { getConflict, requestChange } from "./conflict-store.mjs";
import { atSix, canBegin, changeDying, exchangeNow, isDying, newSixes, reachesLastScar } from "./dying-rules.mjs";
import { applyDying } from "./dying.mjs";
import { inLine } from "./line.mjs";
import { statusName } from "./lists.mjs";
import { poolChoices, postLastScar, readScar, scarName } from "./scars.mjs";
import { askGM, warn } from "./shared-totals.mjs";
import { recoveryOf } from "./track-rules.mjs";
import { say } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const REQUEST = `${SYSTEM}.settleSix`;
const TEMPLATES = `systems/${SYSTEM}/templates`;
const { renderTemplate } = foundry.applications.handlebars;

export function registerTierSix() {
  CONFIG.queries[REQUEST] = (request, { user } = {}) => (user?.isGM ? inLine(() => settle(request)) : say("Stop.notYours"));
  Hooks.on("preUpdateActor", noteChanges);
  Hooks.on("updateActor", readChanges);
  Hooks.on("renderChatMessageHTML", addButtons);
}

/** Runs on the computer that makes a change, which is the only one that still knows the old sheet. Foundry sends the options to everyone. */
function noteChanges(actor, changes, options) {
  if (actor.type !== "character") return;
  const { statuses, scars } = changes.system ?? {};
  const old = actor._source.system;
  options.syntyche = {
    sixes: Array.isArray(statuses) ? newSixes(old.statuses, statuses) : [],
    lastScar: Array.isArray(scars) && reachesLastScar(old.scars, scars)
  };
}

/** Runs on every computer, but only the active GM's posts the cards. */
async function readChanges(actor, changes, { syntyche } = {}) {
  if (!syntyche || !game.users.activeGM?.isSelf) return;
  for (const id of syntyche.sixes) {
    const status = actor.system.statuses.find(entry => entry.id === id);
    if (status) await postSix(actor, status);
  }
  if (syntyche.lastScar) await postLastScar(actor);
}

async function sixData(state) {
  const content = await renderTemplate(`${TEMPLATES}/six-card.hbs`, {
    heading: say("Six.Heading", { name: state.name }), about: state.statusText, open: state.open && say("Six.Open"), lines: state.lines
  });
  return { content, flags: { [SYSTEM]: { six: state } } };
}

async function postSix(actor, status) {
  const ChatMessage = getDocumentClass("ChatMessage");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: say("Six.Title") }), whisper: game.users.filter(({ isGM }) => isGM).map(({ id }) => id),
    ...await sixData({ actor: actor.uuid, name: actor.name, status: status.id, statusText: statusName(status), open: true, lines: [] })
  });
}

function addButtons(message, html) {
  const state = message?.flags?.[SYSTEM]?.six;
  const place = html.querySelector(".syntyche-card");
  if (!state?.open || !place || !game.user.isGM) return;
  const row = document.createElement("div");
  row.className = "actions";
  for (const [label, run] of [["Six.Settle", () => openSix(message.id, state)], ["Six.Dismiss", () => send({ message: message.id, dismiss: true })]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = say(label);
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await run();
      } finally {
        button.disabled = false;
      }
    });
    row.append(button);
  }
  place.append(row);
}

async function send(request) {
  const problem = await askGM(REQUEST, request);
  return problem ? warn(problem) : true;
}

const findStatus = (actor, id) => actor?.system.statuses.find(status => status.id === id && atSix(status));
/** Dying is for injuries. A status without a kind becomes one if the GM says it's life-threatening. */
const canKill = status => ["", "injury"].includes(recoveryOf(status));

/* ---- The window ---- */

async function openSix(message, { actor: uuid, status: id }) {
  const actor = fromUuidSync(uuid);
  const status = findStatus(actor, id);
  if (!status) return warn(say("Six.Gone"));
  const { dying, scarred } = actor.system;
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/six-window.hbs`, {
    about: statusName(status), scope: status.scope && say("Six.Scope", { scope: status.scope }),
    pools: poolChoices(status.pool || "soma"),
    scar: !scarred, scarred: scarred && say("Six.Scarred", { name: actor.name }),
    canDie: canKill(status) && canBegin(dying),
    unset: !recoveryOf(status) && say("Six.MakesInjury"),
    resumes: dying.state === "stable" && dying.marks > 0 && say("Six.Resumes", { marks: dying.marks }),
    already: isDying(dying) && say("Six.Already")
  });
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"], window: { title: say("Six.WindowTitle", { name: actor.name }) }, position: { width: 460 }, content,
    ok: { action: "ok", label: say("Six.Confirm") }, rejectClose: false,
    render: (event, { element }) => watchSix(element)
  });
  if (!answers) return;
  const out = answers.outcome !== "scope" || Boolean(answers.dying);
  if (await send({ message, out, scar: answers.scar && { name: answers.name, pool: answers.pool }, dying: answers.dying && { interval: answers.interval } }) && out) await takeOut(uuid);
}

/** Show only the boxes that matter. Someone who is Dying can't take ordinary actions, so they are Taken Out. */
function watchSix(element) {
  const box = name => element.querySelector(`[name=${name}]`);
  const update = () => {
    const ticked = { scar: box("scar").checked, dying: Boolean(box("dying")?.checked) };
    for (const row of element.querySelectorAll("[data-for]")) {
      row.hidden = !ticked[row.dataset.for];
      for (const input of row.querySelectorAll("input, select")) input.disabled = row.hidden;
    }
    if (ticked.dying) box("outcome").value = "out";
    box("outcome").disabled = ticked.dying;
  };
  for (const name of ["scar", "dying"]) box(name)?.addEventListener("change", update);
  update();
}

/** Tick Out in the conflict. This has its own place in line, so it can't run from inside settle. */
async function takeOut(uuid) {
  const conflict = getConflict();
  for (const [side, { participants }] of Object.entries(conflict?.sides ?? {})) {
    for (const { id, out } of participants.filter(person => person.uuid === uuid)) {
      if (!out) await requestChange({ type: "setPerson", side, id, field: "out", value: true });
    }
  }
}

/* ---- This runs on the GM's computer, one job at a time. ---- */

async function settle({ message: id, dismiss, out, scar, dying }) {
  const message = game.messages.get(id);
  const saved = message?.flags?.[SYSTEM]?.six;
  if (!saved?.open) return say("Stop.closed");
  const close = async lines => {
    await message.update(await sixData({ ...saved, open: false, lines }));
    return null;
  };
  if (dismiss) return close([say("Six.Dismissed")]);
  const actor = fromUuidSync(saved.actor);
  const status = findStatus(actor, saved.status);
  if (!status) return say("Six.Gone");
  if (dying && !canKill(status)) return say("Dying.Stop.kind");

  const { system } = actor._source;
  const changes = {};
  const lines = [say(out ? "Six.Out" : "Six.ScopeOnly")];
  if (scar) {
    const added = readScar(scar);
    changes["system.scars"] = [...system.scars, added];
    changes["system.scarred"] = true;
    lines.push(say("Six.GainsScar", { pool: say(`Pool.${added.pool}`), name: scarName(added) }));
  } else lines.push(say("Six.NoScar"));
  if (dying) {
    if (!recoveryOf(status)) changes["system.statuses"] = system.statuses.map(entry => (entry.id === status.id ? { ...entry, recovery: "injury" } : entry));
    const request = { type: "start", status: status.id, interval: dying.interval };
    const { problem } = changeDying(system.dying, { ...request, began: exchangeNow(getConflict()) });
    if (problem) return say(`Dying.Stop.${problem}`);
    await applyDying(actor, request, changes);
    lines.push(say("Six.IsDying"));
  } else if (scar) await actor.update(changes);
  return close(lines);
}
