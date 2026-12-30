// The rules for the four rests (Core Rules §6.5). This file doesn't use Foundry, so the tests can check it on its own.
import { lowerTracked } from "./effect-rules.mjs";
import { levelOf, recoveryOf } from "./track-rules.mjs";

/** The rests in a cycle, in order. The last one fills every pool. */
export const RESTS = ["first", "second", "third", "fourth"];
/** Recovered points that remove 1 tier of a running-dry status. */
export const POINTS_PER_TIER = 2;

/** The rest that comes next. "taken" is how many the character has had in this cycle. */
export const nextRest = taken => RESTS[taken] ?? RESTS[0];

/** Half the die, rounded up, then +1 for the Second rest and +2 for the Third. Edge never applies. Quick Recovery adds 1. */
export const restPoints = (die, rest, quick = false) => Math.ceil(die / 2) + RESTS.indexOf(rest) + (quick ? 1 : 0);

/** The points a pool can still recover. */
export const missing = ({ value, max }) => Math.max(0, max - value);

/** Rest only removes Depletion. Injuries and afflictions recover in other ways. */
export const isDry = status => recoveryOf(status) === "depletion";

/** What a split costs. Every number has to be whole, and 0 or more. */
export function splitCost({ pools = {}, tiers = {} }) {
  const sum = object => Object.values(object).reduce((total, value) => total + value, 0);
  return sum(pools) + POINTS_PER_TIER * sum(tiers);
}

/**
 * Split the recovered points among pools and running-dry statuses.
 * @param {object} system   The character: its pools and statuses.
 * @param {object} split    { pools: { soma: 2 }, tiers: { statusId: 1 } }.
 * @param {number} points   The points there are to split. Any left over are lost.
 * @returns {{problem: string}|{pools: object, statuses: object[]}}  New pool values and the new list of statuses.
 */
export function planSplit({ pools, statuses }, split, points) {
  const given = [...Object.values(split.pools), ...Object.values(split.tiers)];
  if (given.some(value => !Number.isInteger(value) || value < 0)) return { problem: "number" };
  if (Object.entries(split.pools).some(([id, value]) => value > missing(pools[id]))) return { problem: "full" };
  const chosen = Object.entries(split.tiers).filter(([, tiers]) => tiers).map(([id, tiers]) => ({ status: statuses.find(status => status.id === id), tiers }));
  if (chosen.some(({ status, tiers }) => !status || !isDry(status) || tiers > levelOf(status.marks))) return { problem: "tier" };
  if (splitCost(split) > points) return { problem: "points" };
  return {
    pools: Object.fromEntries(Object.entries(split.pools).filter(([, value]) => value).map(([id, value]) => [id, pools[id].value + value])),
    statuses: chosen.reduce((list, { status, tiers }) => lowerTracked(list, status, tiers).entries, statuses)
  };
}

/** The Fourth rest: every pool is full, and the running-dry statuses whose cause has ended are gone. */
export function planFourth({ pools, statuses }, ended) {
  return {
    pools: Object.fromEntries(Object.entries(pools).filter(([, pool]) => missing(pool)).map(([id, { max }]) => [id, max])),
    statuses: statuses.filter(status => !(isDry(status) && ended.includes(status.id)))
  };
}
