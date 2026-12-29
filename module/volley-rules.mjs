// The rules for a revealed volley: who won, and what each side loses or regains (Core Rules §§10.5–10.7, Running Syntyche §9.2). This file doesn't use Foundry, so the tests can check it on its own.
import { resolveCard, isSettled } from "./card-rules.mjs";
import { SIDES, canAct, dispositionOf, interact } from "./conflict-rules.mjs";

const INDEPENDENT_DIFFICULTY = 15;
const REMOVES = ["attack", "feint"];

export const otherSide = side => (side === "party" ? "gm" : "party");

/**
 * The volley being resolved.
 * applied: how much each side's Disposition changed, or null until the GM applies the volley.
 * first:   the escort who loses points first, or "".
 * A step's roll is a short copy of its chat card. typedTotal is for a participant who can't roll from a sheet.
 * carried is the Impede and Gain Position that apply to the action (effect-rules.mjs).
 */
export function newVolley(steps) {
  const step = ({ action, actor }) => ({ action, actor, lost: false, roll: null, typedTotal: null, carried: {}, adjust: 0, note: "" });
  return { applied: null, first: "", steps: Object.fromEntries(SIDES.map(side => [side, step(steps[side])])) };
}

/** How each action resolves: "independent", "versus", "trumped" or "lost". Without an opponent, the other side rolls against a Difficulty. */
export function resultsOf({ steps }) {
  const results = interact(...SIDES.map(side => steps[side].action));
  return Object.fromEntries(SIDES.map((side, place) => {
    if (steps[side].lost) return [side, "lost"];
    return [side, steps[otherSide(side)].lost ? "independent" : results[place]];
  }));
}

export const rolls = result => ["independent", "versus"].includes(result);

/** The sides that still need a roll. In a versus, nobody has to roll against an automatic success. */
export function unrolled(volley) {
  const results = resultsOf(volley);
  const { steps } = volley;
  return SIDES.filter(side => rolls(results[side]) && !steps[side].roll && steps[side].typedTotal === null
    && !(results[side] === "versus" && steps[otherSide(side)].roll?.auto));
}

/** The sides whose action worked, but whose player or GM hasn't said how much Power goes to Disposition. */
export function uncommitted({ steps }) {
  return SIDES.filter(side => steps[side].action !== "maneuver" && steps[side].roll?.success && steps[side].roll.committed === null);
}

/** What the other side's card needs to know about this step, or null if it has no total yet. */
function rivalOf({ roll, typedTotal }) {
  if (roll) return { total: roll.total, auto: roll.auto, settled: roll.settled };
  return typedTotal === null ? null : { total: typedTotal, auto: false, settled: false };
}

/**
 * Bring both cards and the conflict's copies of them up to date with each other.
 * @param {object} conflict
 * @param {object} cards     Each side's card. A side whose chat message was deleted has none, so its copy is kept.
 * @param {object} sheets    What each participant's sheet says, by participant id.
 * @returns {{conflict: object, cards: object}}  Changed copies.
 */
export function linkCards(conflict, cards, sheets) {
  const next = structuredClone(conflict);
  const linked = structuredClone(cards);
  const { steps } = next.volley;
  const results = resultsOf(next.volley);
  const roleOf = side => sheets[steps[side].actor]?.role;
  const used = SIDES.filter(side => steps[side].roll && linked[side]);
  for (const side of used) {
    const card = linked[side];
    const { action, actor } = steps[side];
    card.conflict.result = results[side];
    // Heavy Hitter: a Brute's first successful Attack each exchange.
    card.heavy = roleOf(side) === "brute" && action === "attack" && !next.hits?.includes(actor) ? 1 : 0;
    Object.assign(steps[side].roll, { total: resolveCard(card).total, auto: Number.isInteger(card.auto), settled: isSettled(card) });
  }
  for (const side of used) {
    const card = linked[side];
    card.against = results[side] === "versus" ? rivalOf(steps[otherSide(side)]) : null;
    const { success, outcome, committed } = resolveCard(card);
    // Hit and Run: a Skirmisher's successful Maneuver also removes 1.
    const extra = success && steps[side].action === "maneuver" && roleOf(side) === "skirmisher" ? 1 : 0;
    Object.assign(steps[side].roll, { success, outcome, extra, committed: (card.committed ?? null) === null ? null : committed });
  }
  return { conflict: next, cards: linked };
}

/** Whether an action worked, and the Power it spends on Disposition. A typed total spends all of its Power. */
function outcomeOf(volley, side) {
  const { roll, typedTotal } = volley.steps[side];
  const nothing = { success: false, committed: 0, extra: 0 };
  const result = resultsOf(volley)[side];
  if (!rolls(result)) return nothing;
  if (roll) return { success: Boolean(roll.success), committed: roll.committed ?? 0, extra: roll.extra ?? 0 };
  if (typedTotal === null) return nothing;
  const rival = rivalOf(volley.steps[otherSide(side)]);
  if (result === "versus" && (!rival || rival.auto || typedTotal <= rival.total)) return nothing;
  const margin = typedTotal - (result === "versus" ? rival.total : INDEPENDENT_DIFFICULTY);
  return margin < 0 ? nothing : { success: true, committed: 1 + Math.floor(margin / 3), extra: 0 };
}

/** Take a loss from the escorts, starting with the chosen one, then the boss. Returns each participant's new share, by id. */
export function splitLoss(participants, loss, first = "") {
  const standing = participants.filter(person => !person.out);
  const escorts = standing.filter(person => !person.boss);
  const order = [...escorts.filter(({ id }) => id === first), ...escorts.filter(({ id }) => id !== first), ...standing.filter(person => person.boss)];
  return shareOut(participants, order, loss, person => -person.share);
}

/** Restore whoever acted first, then the others in order, each up to its starting share. */
export function splitGain(participants, gain, actor) {
  const standing = participants.filter(person => !person.out);
  const order = [...standing.filter(({ id }) => id === actor), ...standing.filter(({ id }) => id !== actor)];
  return shareOut(participants, order, gain, person => Math.max(0, (person.start ?? person.share) - person.share));
}

function shareOut(participants, order, points, room) {
  const shares = Object.fromEntries(participants.map(({ id, share }) => [id, share]));
  let left = points;
  for (const person of order) {
    const most = room(person);
    const moved = Math.min(left, Math.abs(most));
    shares[person.id] += Math.sign(most) * moved;
    left -= moved;
  }
  return shares;
}

/**
 * Work out the change waiting for one side. Nothing is applied here.
 * loss is what an Attack or Feint removes, extra is what Hit and Run removes, and gain is what Defend restores.
 */
export function changeFor(conflict, id) {
  const side = conflict.sides[id];
  const { volley } = conflict;
  const mine = volley.steps[id];
  const theirs = volley.steps[otherSide(id)];
  const own = outcomeOf(volley, id);
  const other = outcomeOf(volley, otherSide(id));
  // Without any Power committed to it, an Attack or Feint removes nothing.
  const loss = other.success && REMOVES.includes(theirs.action) && other.committed > 0 ? other.committed + 1 : 0;
  const gain = own.success && mine.action === "defend" ? own.committed : 0;
  const wanted = gain - loss - other.extra + mine.adjust;
  const current = dispositionOf(side);
  const room = Math.max(0, side.start - current);
  const shares = !side.bossSide ? null : wanted < 0
    ? splitLoss(side.participants, -wanted, volley.first)
    : splitGain(side.participants, Math.min(wanted, room), mine.actor);
  const after = shares
    ? side.participants.reduce((sum, person) => sum + (person.out ? 0 : shares[person.id]), 0)
    : current + Math.max(-current, Math.min(wanted, room));
  return { loss, extra: other.extra, gain, adjust: mine.adjust, wanted, current, after, change: after - current, shares, fromAttack: loss > 0 && theirs.action === "attack" };
}

/** Whether moving on would throw away a change that hasn't been applied, or Power that hasn't been committed. */
export function hasWaiting(conflict) {
  const { volley } = conflict;
  return Boolean(volley) && !volley.applied && (uncommitted(volley).length > 0 || SIDES.some(id => changeFor(conflict, id).wanted !== 0));
}

/** Save both sides' changes together. */
export function applyChanges(conflict) {
  const changes = Object.fromEntries(SIDES.map(id => [id, changeFor(conflict, id)]));
  for (const id of SIDES) {
    const side = conflict.sides[id];
    const { shares, after } = changes[id];
    if (shares) for (const person of side.participants) person.share = shares[person.id];
    else side.current = after;
  }
  conflict.volley.applied = Object.fromEntries(SIDES.map(id => [id, changes[id].change]));
  conflict.defeated = SIDES.filter(id => dispositionOf(conflict.sides[id]) === 0);
}

/** Remember who has had a successful Attack this exchange, for Heavy Hitter. */
export function noteHits(conflict) {
  if (!conflict.volley) return;
  for (const { action, actor, roll } of Object.values(conflict.volley.steps)) {
    if (action === "attack" && roll?.success && !conflict.hits?.includes(actor)) (conflict.hits ??= []).push(actor);
  }
}

/** "party", "gm" or "mutual", or null. The answer goes away once a defeated side is above 0 again. */
export function winnerOf({ defeated = [], sides }) {
  const down = defeated.filter(id => dispositionOf(sides[id]) === 0);
  if (!down.length) return null;
  return down.length === 2 ? "mutual" : otherSide(down[0]);
}

/** Who could take over a cleared escort's action. Someone who is Taken Out loses theirs instead. */
export function replacementsFor(side, { actor }) {
  const person = side.participants.find(({ id }) => id === actor);
  if (!person || person.out || canAct(side, person)) return [];
  return side.participants.filter(other => canAct(side, other));
}
