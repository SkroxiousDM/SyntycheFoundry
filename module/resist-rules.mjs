// The rules for Resist, armour and running dry (Core Rules §6, §6.1; Generic Playbooks §2.3). This file doesn't use Foundry, so the
// tests can check it on its own.
import { SEVERITIES } from "./card-rules.mjs";
import { levelOf, readRecovery } from "./track-rules.mjs";

/** How far one Resist lowers a status. It lowers a complication by one severity. */
export const RESIST_TIERS = 2;
export const MAX_ARMOUR = 2;
/** Armour that absorbs a hit of this tier or higher is damaged. */
const BREAKING_TIER = 4;
const MAX_TIER = 6;
const MAX_COST = 3;

/** Heavy armour takes 1 from Mētis Edge for Effort and Resist, but not for starting Disposition. Damaged armour is still worn. */
export function edgeOf({ pools, armour }, pool) {
  return pools[pool].edge - (pool === "metis" && armour?.value === MAX_ARMOUR ? 1 : 0);
}

/** How much armour lowers physical harm now. */
export const armourTiers = armour => Math.max(0, (armour?.value ?? 0) - (armour?.damaged ? 1 : 0));

/** The d12s to roll. Below Edge 0, it's always one. */
export const resistDice = edge => (edge < 0 ? 1 : 2 + edge);

/** Read a Resist roll: the highest die, its cost, and whether two or more 12s clear a tier 1 status. */
export function readResist(dice, edge) {
  const highest = Math.max(...dice);
  const clears = edge >= 0 && dice.filter(die => die === 12).length >= 2;
  const listed = highest >= 9 ? 1 : highest >= 5 ? 2 : 3;
  return { highest, clears, cost: clears ? 0 : Math.min(MAX_COST, listed + (edge <= -2 ? 1 : 0)) };
}

/** Take a cost that can overrun. "dry" is the tier of the running-dry status it causes, or 0. */
export function payCost(points, cost) {
  return { left: Math.max(0, points - cost), dry: cost > 0 && cost >= points ? Math.min(MAX_TIER, 1 + cost - points) : 0 };
}

/**
 * What is left of the harm after a Resist.
 * @param {object} harm      { kind: "status", tier } or { kind: "complication", severity }.
 * @param {number} armour    Tiers that armour takes off a status.
 * @param {number} extra     Tiers that an ability takes off a status.
 * @returns {{tier: number}|{severity: string|null}}
 */
export function harmLeft({ kind, tier, severity }, armour = 0, extra = 0) {
  if (kind === "status") return { tier: Math.max(0, tier - RESIST_TIERS - armour - extra) };
  return { severity: Object.keys(SEVERITIES).find(id => SEVERITIES[id] === SEVERITIES[severity] - 1) ?? null };
}

/** The tier before Resist lowers it decides whether armour that was used is damaged. */
export const breaksArmour = ({ kind, tier }, armour) => kind === "status" && armour > 0 && tier >= BREAKING_TIER;

/** The statuses a double 12 can clear. A running-dry status is a protected payment. */
export const clearable = statuses => statuses.filter(({ helpful, marks, pool }) => !helpful && !pool && levelOf(marks) === 1);

const trimmed = text => String(text ?? "").trim();
const whole = value => Math.trunc(Number(value) || 0);

/** Turn the window's answers into harm, or return null if something is missing. */
export function readHarm({ kind, name, tier, recovery, scope, ending }) {
  if (kind in SEVERITIES) return { kind: "complication", severity: kind, text: trimmed(name) };
  if (kind !== "status" || !trimmed(name) || whole(tier) < 1 || whole(tier) > MAX_TIER) return null;
  return { kind, name: trimmed(name), tier: whole(tier), recovery: readRecovery(recovery), scope: trimmed(scope), ending: trimmed(ending) };
}
