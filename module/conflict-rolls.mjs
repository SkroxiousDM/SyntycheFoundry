// Rolls made from the conflict window. It keeps each side's chat card and the conflict in step with each other.
import { rollRating } from "./adversary-roll.mjs";
import { cardData, onConflictCard } from "./card.mjs";
import { SIDES, rollProblem } from "./conflict-rules.mjs";
import { connectCards, getConflict, readSheets, requestChange, saveConflict } from "./conflict-store.mjs";
import { DESPERATE_BONUS, desperateRating } from "./phase-rules.mjs";
import { rollSkill } from "./roll.mjs";
import { castSpell } from "./spell-cast.mjs";
import { linkCards, resultsOf } from "./volley-rules.mjs";
import { say, signed } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const cardOf = message => message?.flags?.[SYSTEM]?.card;
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);

export function connectRolls() {
  connectCards({ read: readCard, afterChange });
  onConflictCard(linkVolley);
}

/** Open the roll window for one side's action, then save the roll to the conflict. With "cast", the action is a spell. */
export async function rollStep(side, cast = false) {
  const conflict = getConflict();
  const problem = conflict ? rollProblem(conflict, side) : "TooLate";
  if (problem) return void ui.notifications.warn(say(`Conflict.${problem}`));
  // The roll can't be saved without a GM, so stop before anything is paid.
  if (!game.users.activeGM) return void ui.notifications.warn(say("Totals.NoGM"));
  const { action, actor: id, carried } = conflict.volley.steps[side];
  const { uuid } = conflict.sides[side].participants.find(person => person.id === id);
  const actor = uuid ? await fromUuid(uuid) : null;
  if (!actor) return;
  const place = { id: conflict.id, side, exchange: conflict.exchange, volley: conflict.revealed, action, result: resultsOf(conflict.volley)[side] };
  const isOpen = () => {
    const now = getConflict();
    return now?.id === place.id && now.exchange === place.exchange && now.revealed === place.volley
      && now.volley?.steps[side].actor === id && same(now.volley.steps[side].carried, carried) && resultsOf(now.volley)[side] === place.result && rollProblem(now, side) === null;
  };
  const rating = side === "gm" ? desperateRating(conflict, id, action, actor.system.ratings) : null;
  // Only the GM's roll window explains the number, because the players may not know about the phase yet.
  const note = rating === null ? "" : say(action === "defend" ? "Phase.WeakNote" : "Phase.BonusNote", { rating: signed(rating), bonus: signed(DESPERATE_BONUS) });
  const turn = { type: conflict.type, place, isOpen, rating, note, carried };
  const message = await (actor.type === "character" ? (cast ? castSpell(actor, "", turn) : rollSkill(actor, null, turn)) : rollRating(actor, action, turn));
  if (message) await requestChange({ type: "saveRoll", side, message: message.id });
}

/* ---- Everything below runs on the GM's computer, from inside the line. ---- */

/** The card in a chat message, if this person posted it. */
function readCard(id, user) {
  const message = game.messages.get(id);
  return message && message.author?.id === user?.id ? cardOf(message) ?? null : null;
}

/** Disarm lasts until the conflict ends, so give back every tag it suppressed. */
async function returnTags({ disarmed = [] }) {
  for (const { uuid, path } of disarmed) await (await fromUuid(uuid))?.update({ [path]: false });
}

/** After the conflict changes, close the cards that no longer count and update the ones that do. */
async function afterChange(before) {
  const now = getConflict();
  if (before && now?.id !== before.id) await returnTags(before);
  const sameVolley = Boolean(before?.volley && now?.volley) && ["id", "exchange", "revealed"].every(key => now[key] === before[key]);
  for (const side of SIDES) {
    const id = before?.volley?.steps[side].roll?.message;
    const message = id && game.messages.get(id);
    const card = cardOf(message);
    if (!card || card.over) continue;
    const kept = sameVolley && now.volley.steps[side].roll?.message === id;
    if (kept && !now.volley.applied) continue;
    const cleared = sameVolley && !kept;
    // Effects still waiting for the GM go with a cleared roll. Applied ones stay.
    const effects = cleared ? card.effects?.map(effect => (effect.status === "waiting" ? { ...effect, status: "declined" } : effect)) : card.effects;
    await message.update(await cardData({ ...card, effects, over: cleared ? "cleared" : "applied" }));
  }
  await linkVolley();
}

/** Work out both cards of the open volley again, then save whatever changed. */
async function linkVolley() {
  const conflict = getConflict();
  if (!conflict?.volley || conflict.volley.applied) return;
  const messages = Object.fromEntries(SIDES.map(side => [side, game.messages.get(conflict.volley.steps[side].roll?.message)]));
  const cards = Object.fromEntries(SIDES.map(side => [side, cardOf(messages[side])]));
  const { conflict: next, cards: linked } = linkCards(conflict, cards, await readSheets(conflict, SIDES, game.user));
  for (const side of SIDES) if (linked[side] && !same(cards[side], linked[side])) await messages[side].update(await cardData(linked[side]));
  if (!same(conflict, next)) await saveConflict(next);
}
