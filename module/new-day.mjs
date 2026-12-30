// The GM's New day: restarts everyone's rests, and heals the injuries of characters who rested safely. It reads the world clock, which
// calendar modules share, but only the GM's confirmation changes a character.
import { inLine } from "./line.mjs";
import { healingNote, statusName } from "./lists.mjs";
import { MAX_DAYS, dayLength, daysNeeded, isInjury, passTime, readElapsed, secondsFor } from "./treatment-rules.mjs";
import { say } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const SETTING = "lastNewDay";
const TEMPLATES = `systems/${SYSTEM}/templates`;
const { renderTemplate } = foundry.applications.handlebars;

export function registerNewDay() {
  // The world clock when the GM last confirmed New day, or null before the first one.
  game.settings.register(SYSTEM, SETTING, { scope: "world", config: false, type: Object, default: { time: null } });
}

/** Say what the world clock shows since the last New day. */
function clockNote({ state }, elapsed, length) {
  if (state === "first" || state === "back") return say(`NewDay.Clock.${state}`);
  const hours = Math.floor((elapsed % length) * 24 / length);
  return say("NewDay.Clock.passed", { days: Math.floor(elapsed / length), hours });
}

/** Ask how long it has been and who rested safely. Nothing changes if the window is closed. */
export async function newDay() {
  if (!game.user.isGM) return;
  const characters = game.actors.filter(({ type }) => type === "character");
  const { time: last } = game.settings.get(SYSTEM, SETTING);
  const opened = game.time.worldTime;
  const length = dayLength(game.time.calendar);
  const read = readElapsed(last, opened, length);
  // The clock already shows the time, so there's nothing to move.
  const canMove = !["night", "days"].includes(read.state);
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/new-day.hbs`, {
    clock: clockNote(read, opened - last, length), isDays: read.state === "days", days: Math.max(1, read.days), most: MAX_DAYS,
    canMove, move: read.state === "short",
    characters: characters.map(actor => ({ id: actor.id, name: actor.name, safe: actor.hasPlayerOwner, injuries: actor.system.statuses.filter(isInjury).map(statusName).join(", ") }))
  });
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: say("Tracker.NewDay") },
    position: { width: 440 },
    content,
    ok: { label: say("NewDay.Confirm") },
    rejectClose: false,
    render: (event, { element }) => {
      const time = element.querySelector("[name=time]");
      const update = () => {
        element.querySelector("[name=days]").disabled = element.querySelector("[data-for=days]").hidden = time.value !== "days";
      };
      time.addEventListener("change", update);
      update();
    }
  });
  if (!answers) return;
  const days = answers.time === "days" ? Math.min(MAX_DAYS, Math.max(1, Math.trunc(Number(answers.days) || 1))) : 0;
  const lines = await inLine(() => passForEveryone(characters, days, answers));
  if (canMove && answers.move) {
    const elapsed = read.state === "short" ? opened - last : 0;
    await game.time.advance(Math.max(0, secondsFor(days, length) - elapsed));
  }
  await game.settings.set(SYSTEM, SETTING, { time: game.time.worldTime });
  await postSummary(days, lines);
}

/** Restart every character's rests, and pass the time for those who rested safely. Returns the lines for the card. */
async function passForEveryone(characters, days, answers) {
  const lines = [];
  for (const actor of characters) {
    const { rest, statuses } = actor._source.system;
    const update = rest.taken || rest.points ? { "system.rest.taken": 0, "system.rest.points": 0, "system.rest.message": "" } : {};
    const healing = statuses.filter(status => isInjury(status) && daysNeeded(status));
    if (answers[`safe-${actor.id}`]) {
      const { statuses: next, changes } = passTime(statuses, days);
      if (changes.length) update["system.statuses"] = next;
      for (const { from, to } of changes) lines.push(describe(actor, from, to));
      for (const status of healing.filter(({ ready }) => !ready)) lines.push(say("NewDay.NeedsCare", { name: actor.name, status: statusName(status) }));
    } else if (healing.length) lines.push(say("NewDay.NotSafe", { name: actor.name }));
    if (Object.keys(update).length) await actor.update(update);
  }
  return lines;
}

function describe({ name }, from, to) {
  const status = statusName(from);
  if (!to) return say("NewDay.Healed", { name, status });
  if (statusName(to) === status && to.treated === from.treated) return say("NewDay.Progress", { name, status, note: healingNote(to) });
  return say("NewDay.Lower", { name, status, to: statusName(to), note: healingNote(to) });
}

async function postSummary(days, lines) {
  const content = await renderTemplate(`${TEMPLATES}/rest-card.hbs`, {
    heading: say("Tracker.NewDay"), result: days ? say(days === 1 ? "NewDay.OneDay" : "NewDay.Days", { days }) : say("NewDay.Night"),
    lines: [...lines, say("NewDay.Rests")]
  });
  const ChatMessage = getDocumentClass("ChatMessage");
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ alias: say("Tracker.NewDay") }), content }, { messageMode: "public" });
}
