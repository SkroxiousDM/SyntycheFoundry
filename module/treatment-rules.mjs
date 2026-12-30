// The rules for treatment and healing time (Core Rules §6.6). This file doesn't use Foundry, so the tests can check it on its own.
import { lowerTracked } from "./effect-rules.mjs";
import { levelOf, recoveryOf } from "./track-rules.mjs";

/** Full days of safe rest that remove 1 tier, by the injury's tier now. A full day includes a night, which is all tier 1 needs. */
const DAYS = { 1: 1, 2: 1, 3: 3, 4: 7, 5: 7 };
export const MAX_DAYS = 9999;
/** Ordinary treatment lowers an injury by this much, once. */
export const TREATMENT_TIERS = 1;

export const isInjury = status => recoveryOf(status) === "injury";
export const daysNeeded = ({ marks }) => DAYS[levelOf(marks)] ?? null;

/**
 * Say why a treatment can't lower a status, or return null.
 * @param {object} status
 * @param {number} tiers          How far it would lower it.
 * @param {boolean} [pastLimit]   Whether an ability or item says it heals more than ordinary treatment does.
 */
export function treatProblem(status, tiers, pastLimit = false) {
  const injury = isInjury(status);
  if (injury && levelOf(status.marks) === 6) return "six";
  if (pastLimit) return null;
  if (recoveryOf(status) === "depletion") return "depletion";
  if (injury && status.treated) return "treated";
  return injury && tiers > TREATMENT_TIERS ? "limit" : null;
}

/**
 * Lower a status through treatment. An injury counts as cared for, and ordinary treatment marks it treated. Days already spent healing
 * are kept. If they're enough for the new tier, they remove one more.
 * @returns {{entry: object|null, entries: object[], healed: boolean}}  "healed" is true if the days already spent removed a tier.
 */
export function treat(statuses, status, tiers, pastLimit = false) {
  const { entry, entries } = lowerTracked(statuses, status, tiers);
  if (!entry || !isInjury(entry)) return { entry, entries, healed: false };
  const cared = { ...entry, ready: true, treated: pastLimit ? Boolean(entry.treated) : true };
  const next = entries.map(other => (other === entry ? cared : other));
  return cared.days >= daysNeeded(cared) ? { ...finishInterval(next, cared), healed: true } : { entry: cared, entries: next, healed: false };
}

/** A finished interval removes 1 tier, clears the treated mark and starts the next one at 0. */
function finishInterval(statuses, status) {
  const fresh = { ...status, days: 0, treated: false };
  return lowerTracked(statuses.map(other => (other === status ? fresh : other)), fresh, 1);
}

/** Care without a lower tier. It only lets an injury start to heal. */
export function giveCare(statuses, status) {
  const entry = isInjury(status) ? { ...status, ready: true } : status;
  return { entry, entries: statuses.map(other => (other === status ? entry : other)) };
}

/**
 * Pass time in safe rest. Only injuries that are ready to heal change, and never at tier 6.
 * @param {object[]} statuses
 * @param {number} days   Full days, or 0 for a single night, which only counts at tier 1.
 * @returns {{statuses: object[], changes: {from: object, to: object|null}[]}}
 */
export function passTime(statuses, days) {
  const changes = [];
  let list = statuses;
  for (const from of statuses) {
    if (!isInjury(from) || !from.ready || !daysNeeded(from)) continue;
    let to = from;
    if (!days && levelOf(from.marks) === 1) ({ entry: to, entries: list } = finishInterval(list, from));
    for (let left = days; left > 0 && to;) {
      const spent = Math.min(left, Math.max(0, daysNeeded(to) - (to.days ?? 0)));
      const next = { ...to, days: (to.days ?? 0) + spent };
      list = list.map(other => (other === to ? next : other));
      to = next;
      left -= spent;
      if (to.days >= daysNeeded(to)) ({ entry: to, entries: list } = finishInterval(list, to));
      else break;
    }
    if (to !== from) changes.push({ from, to });
  }
  return { statuses: list, changes };
}

/* ---- The calendar ---- */

/** The seconds in one of the calendar's days. */
export function dayLength(calendar) {
  const { hoursPerDay = 24, minutesPerHour = 60, secondsPerMinute = 60 } = calendar?.days ?? {};
  return hoursPerDay * minutesPerHour * secondsPerMinute || 86400;
}

/** A night moves the calendar by 10 of a day's 24 hours, as long as a Fourth rest. */
export const secondsFor = (days, length) => (days ? days * length : Math.round(length * 10 / 24));

/**
 * Read how much rest the calendar suggests since the last New day.
 * @param {number|null} last   The time at the last New day, or null if there hasn't been one.
 * @returns {{state: "first"|"back"|"short"|"night"|"days", days: number}}  A third of a day or more counts as a night.
 */
export function readElapsed(last, now, length) {
  if (last === null || last === undefined) return { state: "first", days: 0 };
  const elapsed = now - last;
  if (elapsed < 0) return { state: "back", days: 0 };
  const days = Math.min(MAX_DAYS, Math.floor(elapsed / length));
  if (days) return { state: "days", days };
  return { state: elapsed >= length / 3 ? "night" : "short", days: 0 };
}
