// The rules for buying Effects with Power (Core Rules §5, §10.7). This file doesn't use Foundry, so the tests can check it on its own.
// A card keeps its Effects in a list. Each one is "waiting" for the GM, "offered" to the player it would harm, "resisting", "applied", "declined" or "cancelled".
import { LARGEST } from "./clock-rules.mjs";
import { artAllows } from "./spell-rules.mjs";
import { addMark, levelOf, markEntry, readRecovery, shiftMarks } from "./track-rules.mjs";

/**
 * Every Effect a card can buy.
 * price:   Power for each tier, rating or segment if "level" is one of its fields, or its whole price if not.
 * fields:  What the buyer fills in.
 * actions: The conflict actions that can buy it. An Effect with "conflictOnly" can't be bought anywhere else.
 * once:    Effects that share this word can be bought once between them on each conflict action.
 * ability: In a conflict, an ability has to allow it. For a spell, its Art does.
 */
export const EFFECTS = {
  attack: { price: 1, fields: ["target", "name", "level", "recovery", "scope", "ending"], actions: [] },
  enhance: { price: 1, fields: ["target", "name", "level", "scope", "ending"], actions: ["defend", "maneuver"] },
  restore: { price: 1, fields: ["target", "name", "level", "discount", "ability"], actions: ["defend"] },
  weakenStatus: { price: 1, fields: ["target", "name", "level", "ability"], actions: ["attack", "defend", "feint", "maneuver"], ability: true },
  weakenCondition: { price: 2, fields: ["name", "level", "ability"], actions: ["attack", "defend", "feint", "maneuver"], ability: true },
  suppress: { price: 1, fields: ["target", "name", "ability"], actions: ["attack", "defend", "feint", "maneuver"], ability: true },
  impede: { price: 1, fields: [], actions: ["maneuver"], conflictOnly: true, once: "impede" },
  position: { price: 1, fields: [], actions: ["maneuver"], conflictOnly: true, once: "position" },
  disarm: { price: 3, fields: ["target", "name"], actions: ["maneuver"], conflictOnly: true, once: "disarm" },
  truth: { price: 2, fields: ["name", "scope", "ending", "lasting", "discount", "ability"], actions: ["maneuver"] },
  condition: { price: 2, fields: ["name", "level", "scope", "ending", "lasting", "discount", "ability"], actions: ["maneuver"] },
  disruptWoe: { price: 3, fields: ["note"], actions: ["maneuver"], once: "disrupt", partyOnly: true },
  disruptAction: { price: 3, fields: ["note"], actions: ["maneuver"], once: "disrupt" },
  discover: { price: 1, fields: ["note"], actions: ["attack", "defend", "feint", "maneuver"] },
  extraFeat: { price: 1, fields: ["note"], actions: ["attack", "defend", "feint", "maneuver"], once: "extraFeat" },
  tick: { price: 1, fields: ["clock", "name", "level"], actions: ["attack", "maneuver"] }
};

/** What Impede takes from a roll, and the bonus dice Gain Position adds (Core Rules §10.7). */
export const IMPEDE = -3;
export const POSITION_DICE = 1;
export const MARKERS = ["impede", "position"];

/** The most tiers, ratings or segments one purchase can have. */
export const mostLevels = id => (id === "tick" ? LARGEST : 6);

const kept = card => (card.effects ?? []).filter(({ status }) => status !== "declined");

/** Power spent on Effects. An Effect that is waiting for the GM counts, so its Power can't be used twice. */
export const heldPower = card => kept(card).reduce((sum, { cost }) => sum + cost, 0);

export const hasEffects = card => kept(card).length > 0;
export const hasWaiting = card => kept(card).some(({ status }) => status === "waiting");

/** The Effects this card can buy, whether or not it has the Power. A spell buys only what both its Art and any conflict action allow. */
export function effectsFor(card) {
  const { conflict, adversary, spell } = card;
  return Object.keys(EFFECTS).filter(id => {
    const { actions, conflictOnly, partyOnly } = EFFECTS[id];
    if ((partyOnly && adversary) || (spell && !artAllows(spell.art, id))) return false;
    return conflict ? actions.includes(conflict.action) : !conflictOnly;
  });
}

/** Create costs 1 more to outlast the scene. A discount on Create or Restore can't take it below 1 (Core Rules §5). */
export function effectCost({ effect, level = 1, lasting, discount = 0 }) {
  const { price, fields } = EFFECTS[effect];
  const full = price * (fields.includes("level") ? level : 1) + (lasting ? 1 : 0);
  return Math.max(Math.min(1, full), full - discount);
}

const trimmed = text => String(text ?? "").trim();
const whole = value => Math.trunc(Number(value) || 0);

/** Keep only the answers this Effect uses, in the form a card saves. */
export function readEffect(answers) {
  const { effect } = answers;
  if (!Object.hasOwn(EFFECTS, effect)) return null;
  const { fields } = EFFECTS[effect];
  const read = {
    target: () => ({ uuid: trimmed(answers.target?.uuid), name: trimmed(answers.target?.name) }),
    level: () => whole(answers.level),
    discount: () => Math.max(0, whole(answers.discount)),
    lasting: () => Boolean(answers.lasting),
    recovery: () => readRecovery(answers.recovery)
  };
  return { effect, ...Object.fromEntries(fields.map(field => [field, read[field]?.() ?? trimmed(answers[field])])) };
}

/**
 * Check a purchase, or the GM's changes to one.
 * @param {object} card
 * @param {object} details     From readEffect.
 * @param {number} powerLeft   The Power this Effect can use, counting what it already holds.
 * @param {string} [ownId]     The id of the Effect being changed.
 * @returns {{problem: string}|{cost: number}}
 */
export function checkEffect(card, details, powerLeft, ownId) {
  if (!details || !effectsFor(card).includes(details.effect)) return { problem: "effect" };
  const { fields, once, ability } = EFFECTS[details.effect];
  if (card.conflict && once && kept(card).some(other => other.id !== ownId && EFFECTS[other.effect].once === once)) return { problem: "once" };
  if (fields.includes("target") && !details.target.name) return { problem: "target" };
  if (fields.includes("name") && !details.name) return { problem: "name" };
  if (fields.includes("level") && (details.level < 1 || details.level > mostLevels(details.effect))) return { problem: "level", most: mostLevels(details.effect) };
  if (((ability && card.conflict && !card.spell) || details.discount) && !details.ability) return { problem: "ability" };
  const cost = effectCost(details);
  return cost > powerLeft ? { problem: "power", cost, left: powerLeft } : { cost };
}

/* ---- What an Effect does to a list of statuses, Conditions or Truths ---- */

const sameName = (one, other) => trimmed(one).toLowerCase() === trimmed(other).toLowerCase();

/** Find an entry by its name, whatever its capital letters. */
export const findNamed = (entries, name, test = () => true) => entries.find(entry => sameName(entry.name, name) && test(entry));

/** Add a tracked entry, or mark the track of the one with the same name (Core Rules §5.1, §5.2). */
export function addTracked(entries, incoming, level, test) {
  const old = findNamed(entries, incoming.name, test);
  const entry = old ? markEntry(old, level) : { ...incoming, marks: addMark([], level) };
  // New harm can say how an old status recovers, but only if nothing has said so yet.
  if (old && incoming.recovery && !old.recovery && !old.pool) entry.recovery = incoming.recovery;
  return { entry, entries: old ? entries.map(other => (other === old ? entry : other)) : [...entries, entry] };
}

/** Lower a tracked entry, and remove it at 0. "entry" is null once it is gone. */
export function lowerTracked(entries, old, levels) {
  const marks = shiftMarks(old.marks, levels);
  const entry = levelOf(marks) ? { ...old, marks } : null;
  return { entry, entries: entry ? entries.map(other => (other === old ? entry : other)) : entries.filter(other => other !== old) };
}

/* ---- Impede and Gain Position ---- */

const otherSide = side => (side === "party" ? "gm" : "party");
/** Three volleys to an exchange. Later volleys have higher numbers. */
const order = ({ exchange, volley }) => exchange * 3 + volley;

/**
 * Give Impede to the other side, or Gain Position to this one. It waits for that side's next action. If the GM approves it after the
 * next volley is revealed, it goes straight to that volley's action, unless that action already has its result.
 * @param {object} conflict   Changed in place.
 * @param {object} place      Where the Maneuver was: { id, side, exchange, volley }.
 * @returns {{problem?: string}}
 */
export function giveMarker(conflict, place, marker) {
  if (conflict?.id !== place.id) return { problem: "conflictOver" };
  const side = marker === "impede" ? otherSide(place.side) : place.side;
  const { volley } = conflict;
  const step = volley && !volley.applied && order({ exchange: conflict.exchange, volley: conflict.revealed }) === order(place) + 1 ? volley.steps[side] : null;
  const box = step && !step.roll && step.typedTotal === null ? step.carried ??= {} : conflict.sides[side].waiting ??= {};
  if (box[marker]) return { problem: "alreadyWaiting" };
  box[marker] = true;
  return {};
}

/** Move what is waiting for each side to the actions just revealed. Whatever happens to those actions, it is used up. */
export function carryMarkers(conflict) {
  for (const [id, side] of Object.entries(conflict.sides)) {
    conflict.volley.steps[id].carried = side.waiting ?? {};
    side.waiting = {};
  }
}
