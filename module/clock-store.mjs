// Saves the progress clocks, tells the players about them in chat, and fills them when someone buys Tick.
import { drawClock } from "./clock-face.mjs";
import { canTick, changeClocks, filledOf, isFull, roomIn } from "./clock-rules.mjs";
import { inLine } from "./line.mjs";
import { applyChange, askGM } from "./shared-totals.mjs";
import { say } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const SETTING = "clocks";
const REQUEST = `${SYSTEM}.changeClocks`;

/** Runs on every screen when a clock changes. */
export const CLOCKS_CHANGED = `${SYSTEM}.clocksChanged`;

export function registerClocks() {
  game.settings.register(SYSTEM, SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: { list: [] },
    onChange: () => Hooks.callAll(CLOCKS_CHANGED)
  });
  CONFIG.queries[REQUEST] = (request, { user } = {}) => (user?.isGM ? inLine(() => applyClocks(request)) : say("Stop.notYours"));
  // Foundry can remove drawings from a saved message, so the card is drawn each time it's shown.
  Hooks.on("renderChatMessageHTML", (message, element) => {
    const face = message.flags?.[SYSTEM]?.clock;
    const place = face && element.querySelector(".syntyche-clock-card .face");
    if (place) place.innerHTML = drawClock(face);
  });
}

export const getClocks = () => game.settings.get(SYSTEM, SETTING).list ?? [];

/** Ask for a change to the clocks. Returns true once it's saved, or shows a warning and returns false. */
export async function requestClocks(request) {
  const problem = await askGM(REQUEST, request);
  if (!problem) return true;
  ui.notifications.warn(game.i18n.localize(problem));
  return false;
}

/** Runs on the GM's computer, from inside the line. Returns null, or the message that explains the problem. */
export async function applyClocks(request) {
  const { problem, clocks, woe, news } = changeClocks(getClocks(), request);
  if (problem) return say(`Clock.Stop.${problem}`);
  if (woe < 0) {
    const short = await applyChange({ add: { woe } }, true);
    if (short) return short;
  }
  await game.settings.set(SYSTEM, SETTING, { list: clocks });
  if (woe > 0) await applyChange({ add: { woe } }, true);
  if (news) await postNews(clocks.find(({ id }) => id === request.id), news);
  return null;
}

/** A clock's words and drawing, the same in the window and in chat. */
export const faceOf = clock => ({ size: clock.size, filled: filledOf(clock), look: clock.locked ? "locked" : clock.type });
export const countOf = clock => say("Clock.Count", { filled: filledOf(clock), size: clock.size });

async function postNews(clock, news) {
  const content = await foundry.applications.handlebars.renderTemplate(`systems/${SYSTEM}/templates/clock-card.hbs`, {
    name: clock.name, type: say(`Clock.Type.${clock.type}`), count: countOf(clock),
    state: clock.locked ? say("Clock.Locked") : isFull(clock) ? say("Clock.Full") : "",
    news: say(`Clock.News.${news}`)
  });
  const ChatMessage = getDocumentClass("ChatMessage");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: say("Clock.Title") }), content, flags: { [SYSTEM]: { clock: faceOf(clock) } }
  }, { messageMode: "public" });
}

/* ---- Buying Tick ---- */

const findClock = id => getClocks().find(clock => clock.id === id);

/** The clocks Tick can fill. Hidden ones are left out, even for the GM, because the chat card would name them. */
export const tickChoices = ownId => getClocks().filter(clock => canTick(clock) && (!clock.hidden || clock.id === ownId))
  .map(clock => ({ id: clock.id, name: clock.name, room: roomIn(clock), label: `${clock.name} (${countOf(clock)})` }));

/** Use the clock's own name, whatever the request says. */
export const nameClock = details => (details?.clock ? { ...details, name: findClock(details.clock)?.name ?? details.name } : details);

/** Say why Tick can't fill this clock, or return null. A clock that is hidden after someone buys Tick can still be filled. */
export function tickProblem({ clock: id, name, level }, buying = false) {
  if (!id) return null;
  const clock = findClock(id);
  if (!canTick(clock) || (buying && clock.hidden)) return say("Buy.Stop.clockShut", { name });
  return level > roomIn(clock) ? say("Buy.Stop.clockRoom", { name, left: roomIn(clock) }) : null;
}

/** Tell the GM what Apply will do. */
export function tickForecast(details) {
  if (!details.clock) return say("Buy.Forecast.noClock");
  const clock = findClock(details.clock);
  return tickProblem(details) ?? say("Buy.Forecast.clock", { from: filledOf(clock), to: filledOf(clock) + details.level, size: clock.size });
}

/** Fill the clock. Runs on the GM's computer, from inside the line. */
export async function applyTick(details) {
  if (!details.clock) return { result: say("Buy.Result.noted") };
  const problem = tickProblem(details) ?? await applyClocks({ type: "fill", id: details.clock, count: details.level });
  if (problem) return { problem };
  const clock = findClock(details.clock);
  // Everyone can read the chat card, so it doesn't count a hidden clock's segments.
  return { result: clock.hidden ? "" : say("Buy.Result.now", { name: countOf(clock) }) };
}
