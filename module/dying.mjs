// The Dying clock: saving it on the character, moving it when an exchange ends, and its buttons in the Clocks window and on the sheet.
import { drawClock } from "./clock-face.mjs";
import { CLOCKS_CHANGED } from "./clock-store.mjs";
import { CONFLICT_CHANGED, getConflict, onNextExchange } from "./conflict-store.mjs";
import { DYING_SIZE, atSix, changeDying, exchangeNow, fightsIn, isDying, isLastMoment } from "./dying-rules.mjs";
import { inLine } from "./line.mjs";
import { statusName } from "./lists.mjs";
import { askGM, warn } from "./shared-totals.mjs";
import { isInjury } from "./treatment-rules.mjs";
import { say } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const REQUEST = `${SYSTEM}.changeDying`;
const TEMPLATES = `systems/${SYSTEM}/templates`;
export const DYING_TEMPLATE = `${TEMPLATES}/dying.hbs`;

export function registerDying() {
  CONFIG.queries[REQUEST] = (request, { user } = {}) => (user?.isGM ? inLine(() => applyDying(fromUuidSync(request.actor), request)) : say("Stop.notYours"));
  onNextExchange(endExchange);
  // The Clocks window shows these clocks too.
  const redraw = () => Hooks.callAll(CLOCKS_CHANGED);
  Hooks.on("updateActor", (actor, changes) => { if (actor.type === "character" && (changes.name || changes.system?.dying || changes.system?.statuses)) redraw(); });
  Hooks.on(CONFLICT_CHANGED, redraw);
  Hooks.on("deleteActor", actor => { if (actor.system?.dying?.state) redraw(); });
}

/** Ask for a change to a character's clock. Returns true once it's saved, or shows a warning and returns false. */
async function requestDying(actor, request) {
  const problem = await askGM(REQUEST, { ...request, actor: actor.uuid });
  return problem ? warn(problem) : true;
}

/**
 * Runs on the GM's computer, from inside the line. Returns null, or the words that explain the problem.
 * @param {object} actor
 * @param {object} request    See changeDying.
 * @param {object} [others]   Changes to the sheet to save at the same time.
 */
export async function applyDying(actor, request, others = {}) {
  if (actor?.type !== "character") return say("Dying.Stop.notDying");
  const { problem, dying, news } = changeDying(actor.system.dying, { began: exchangeNow(getConflict()), ...request });
  if (problem) return say(`Dying.Stop.${problem}`);
  await actor.update({ ...others, "system.dying": dying });
  if (news) await postNews(actor, dying, news);
  return null;
}

/** An exchange has ended, so each Dying character in it moves one segment closer. Runs from inside the line. */
async function endExchange(conflict) {
  const people = Object.values(conflict.sides).flatMap(side => side.participants).map(({ uuid }) => uuid).filter(Boolean);
  for (const uuid of new Set(people)) {
    const actor = fromUuidSync(uuid);
    if (isDying(actor?.system?.dying)) await applyDying(actor, { type: "exchange", began: exchangeNow(conflict) });
  }
}

/* ---- Words and drawing ---- */

const faceOf = ({ marks, state }) => ({ size: DYING_SIZE, filled: marks, look: state === "stable" ? "locked" : "danger" });
const countOf = ({ marks }) => say("Clock.Count", { filled: marks, size: DYING_SIZE });

async function postNews(actor, dying, news) {
  const face = faceOf(dying);
  const content = await foundry.applications.handlebars.renderTemplate(`${TEMPLATES}/clock-card.hbs`, {
    name: actor.name, type: say("Dying.Clock"), count: news === "cleared" ? "" : countOf(dying), state: "",
    news: say(`Dying.News.${news}`, { name: actor.name }), warning: isLastMoment(dying) && say("Dying.Last")
  });
  const ChatMessage = getDocumentClass("ChatMessage");
  // clock-store.mjs draws the clock each time the card is shown.
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: say("Dying.Clock") }), content, flags: { [SYSTEM]: news === "cleared" ? {} : { clock: face } }
  }, { messageMode: "public" });
}

/** The clock and its words, for the sheet and the Clocks window. Returns null without one. */
export function showDying(actor) {
  const { dying, statuses } = actor.system;
  if (!dying?.state) return null;
  const status = statuses.find(({ id }) => id === dying.status);
  const fighting = isDying(dying) && fightsIn(getConflict(), actor.uuid);
  return {
    status: dying.status, face: drawClock(faceOf(dying)), count: countOf(dying), state: say(`Dying.State.${isLastMoment(dying) ? "last" : dying.state}`),
    injury: status ? statusName(status) : "",
    pace: !isDying(dying) ? "" : isLastMoment(dying) ? say("Dying.Last") : fighting ? say("Dying.EachExchange") : dying.interval ? say("Dying.Every", { interval: dying.interval }) : say("Dying.NoInterval"),
    fighting,
    // The GM can change a sheet by hand, so the clock may outlast its injury.
    healed: !status || !atSix(status)
  };
}

/** What templates/clocks.hbs shows above the other clocks. Everyone sees it. */
export function dyingClocks(actors, isGM) {
  return actors.filter(({ type, system }) => type === "character" && system.dying?.state).map(actor => {
    const { dying } = actor.system;
    const shown = showDying(actor);
    const button = (change, label = change, disabled = false) => ({ change, label: say(`Dying.Do.${label}`), disabled });
    const undo = button("undo", dying.state === "dead" ? "undoDeath" : "undo", !dying.marks);
    const buttons = {
      dying: () => [
        ...(isLastMoment(dying) ? [button("death")] : [...(shown.fighting ? [] : [button("time")]), button("harm")]),
        undo, ...(isLastMoment(dying) ? [] : [button("stabilise"), button("interval")]), button("clear")
      ],
      stable: () => [button("again"), undo, button("clear")],
      dead: () => [undo, button("clear")]
    }[dying.state]();
    return { ...shown, id: actor.id, name: actor.name, healed: isGM && shown.healed && say("Dying.Healed"), buttons: isGM ? buttons : [] };
  });
}

/* ---- The GM's buttons ---- */

export async function clickDying({ change, id }) {
  const actor = game.actors.get(id);
  if (!game.user.isGM || !actor) return;
  if (change === "death") return confirmDeath(actor);
  if (change === "interval") {
    const answers = await askInterval(say("Dying.IntervalTitle", { name: actor.name }), { interval: actor.system.dying.interval });
    return answers && requestDying(actor, { type: "interval", interval: answers.interval });
  }
  if (change === "clear" && !await confirm("Clear", actor)) return;
  if (await requestDying(actor, { type: change }) && isLastMoment(actor.system.dying)) return confirmDeath(actor);
}

const confirm = (what, { name }) => foundry.applications.api.DialogV2.confirm({
  classes: ["syntyche"],
  window: { title: say(`Dying.${what}Title`, { name }) },
  content: `<p>${say(`Dying.${what}Hint`)}</p>`,
  rejectClose: false
});

/** The system never decides that a character has died. The GM can say no and undo the segment. */
async function confirmDeath(actor) {
  if (await confirm("Death", actor)) await requestDying(actor, { type: "death" });
}

/** After an exchange ends, ask about everyone in the conflict whose last segment is marked. */
export async function askDeaths(conflict) {
  for (const actor of game.actors.filter(({ type, uuid }) => type === "character" && fightsIn(conflict, uuid))) {
    if (isLastMoment(actor.system.dying)) await confirmDeath(actor);
  }
}

async function askInterval(title, { interval = "", injuries = null } = {}) {
  const content = document.createElement("div");
  content.innerHTML = await foundry.applications.handlebars.renderTemplate(`${TEMPLATES}/dying-window.hbs`, { interval, injuries });
  return foundry.applications.api.DialogV2.input({
    classes: ["syntyche"], window: { title }, position: { width: 440 }, content, ok: { action: "ok", label: say("List.Save") }, rejectClose: false
  });
}

/** The injuries that can start a Dying clock by hand. */
export const mortalInjuries = ({ statuses }) => statuses.filter(status => atSix(status) && isInjury(status));

/** Start the clock from the sheet, without a tier 6 card. */
export async function startDying(actor) {
  const injuries = mortalInjuries(actor.system);
  if (!game.user.isGM || !injuries.length) return;
  const answers = await askInterval(say("Dying.StartTitle", { name: actor.name }), { injuries: injuries.map(status => ({ id: status.id, label: statusName(status) })) });
  if (answers) await requestDying(actor, { type: "start", status: answers.status, interval: answers.interval });
}
