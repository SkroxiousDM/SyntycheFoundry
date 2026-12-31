// The rules for load, gear and the anchor skill (Generic Playbooks §2.1 to §2.3; Core Rules §3.3). This file doesn't use Foundry, so
// the tests can check it on its own.
import { edgeOf } from "./resist-rules.mjs";

/** How much each load can carry. */
export const LOADS = { light: 3, normal: 5, heavy: 7 };
export const SHIELD_LOAD = 1;
export const MAX_ITEM_LOAD = 9;

/** A playbook's anchor skill starts at this rating or higher. */
export const ANCHOR_RATING = 3;

const isHeavy = load => load === "heavy";

/** What a character carries: the load of the items, the armour and the shield, their total, the limit and how far over it they are. */
export function loadOf({ load, gear = [], armour }) {
  const items = gear.reduce((total, item) => total + (item.load ?? 0), 0);
  // Light armour is Armour 1 and 1 load. Heavy armour is Armour 2 and 2 load.
  const worn = armour?.value ?? 0;
  const shield = armour?.shield ? SHIELD_LOAD : 0;
  const total = items + worn + shield;
  const limit = LOADS[load] ?? LOADS.normal;
  return { items, armour: worn, shield, total, limit, over: Math.max(0, total - limit) };
}

/**
 * The Edge that sets what Effort costs. A heavy load adds 1 to the cost of Mētis Effort, which is the same as 1 less Edge. Resist
 * doesn't use this, because a heavy load doesn't change what Resist costs.
 */
export const effortEdgeOf = (system, pool) => edgeOf(system, pool) - (pool === "metis" && isHeavy(system.load) ? 1 : 0);

/** Whether to remind the player that a heavy load makes Stealth one step harder. */
export const isStealthHarder = ({ load }, skill) => isHeavy(load) && skill === "stealth";

/** The skills the anchor menu offers: the trained ones, highest first, and the one already chosen. */
export const anchorChoices = ({ skills, anchor }) => Object.keys(skills).filter(id => skills[id] > 0 || id === anchor).sort((one, other) => skills[other] - skills[one]);

export const isAnchorLow = ({ skills, anchor }) => anchor in skills && skills[anchor] < ANCHOR_RATING;

/** The items that count as tags on a roll, up to the room that is left. */
export const usedGear = (gear = [], answers, room) => gear.filter(({ id, name }) => name && answers[`gear-${id}`]).slice(0, Math.max(0, room));
