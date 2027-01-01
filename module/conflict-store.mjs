// Saves the conflict. Only a GM's account can do that, so players' changes go through the active GM.
import { SIDES, changeConflict } from "./conflict-rules.mjs";
import { SKILLS } from "./data-models.mjs";
import { inLine } from "./line.mjs";
import { canCast } from "./spell-rules.mjs";
import { spellcraftOn } from "./spell-settings.mjs";
import { applyChange, askGM, warn } from "./shared-totals.mjs";

const SYSTEM = "syntyche-2d12";
const SETTING = "conflict";
const REQUEST = `${SYSTEM}.changeConflict`;

/** Runs on every screen when the conflict changes. */
export const CONFLICT_CHANGED = `${SYSTEM}.conflictChanged`;

export function registerConflict() {
  game.settings.register(SYSTEM, SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: { now: null },
    onChange: () => Hooks.callAll(CONFLICT_CHANGED)
  });
  CONFIG.queries[REQUEST] = (request, { user } = {}) => applyRequest(request, user);
}

/** The saved conflict, or null if there isn't one. */
export function getConflict() {
  return game.settings.get(SYSTEM, SETTING).now ?? null;
}

/** Save the conflict as it is. Only for a GM's account, from inside the line. */
export function saveConflict(conflict) {
  return game.settings.set(SYSTEM, SETTING, { now: conflict });
}

/** Set by conflict-rolls.mjs: reads a chat message's card, and brings the cards up to date after each change. */
let cards = { read: () => null, afterChange: async () => {} };
export function connectCards(functions) {
  cards = functions;
}

/** Set by dying.mjs: runs after an exchange ends, with the conflict as it was. It's still inside the line. */
let afterExchange = async () => {};
export function onNextExchange(run) {
  afterExchange = run;
}

/**
 * Read what setup and rolls need from the participants' sheets. A participant without a sheet is left out.
 * @param {object} conflict
 * @param {string[]} sides   Which sides to read.
 * @param {object} user      Whose characters to mark as "mine".
 */
export async function readSheets(conflict, sides, user) {
  const sheets = {};
  if (!conflict) return sheets;
  for (const { id, uuid } of sides.flatMap(side => conflict.sides[side].participants)) {
    const actor = uuid ? await fromUuid(uuid) : null;
    if (!actor) continue;
    const { system } = actor;
    if (actor.type === "character") {
      sheets[id] = {
        uuid,
        isCharacter: true,
        caster: spellcraftOn() && canCast(system),
        mine: Boolean(user && actor.testUserPermission(user, "OWNER")),
        skills: Object.fromEntries(Object.entries(SKILLS).map(([skill, pool]) => [skill, { rating: system.skills[skill], edge: system.pools[pool].edge, pool }]))
      };
    } else {
      const { threat, strong, strong2, poor, role, powerTags, ratings, rank, desperate, specials } = system;
      sheets[id] = {
        uuid, ratings, threat, strong, strong2, poor, role, rank, desperate,
        specials: (specials ?? []).map(({ id: special, name, phase }) => ({ id: special, name, phase })),
        tags: Object.entries(powerTags).map(([tag, { name, suppressed }]) => ({ id: tag, name, suppressed })).filter(tag => tag.name)
      };
    }
  }
  return sheets;
}

/** Ask for a change. Returns true once it is saved, or shows a warning and returns false. */
export async function requestChange(request) {
  const problem = await askGM(REQUEST, request);
  return problem ? warn(problem) : true;
}

/** Runs on the GM's computer. Takes any price first. Returns null, or the message that explains the problem. */
function applyRequest(request, user) {
  const fromGM = user?.isGM ?? false;
  // Changes wait in line, so two people can't overwrite each other.
  return inLine(async () => {
    const saved = getConflict();
    const card = request.type === "saveRoll" ? cards.read(request.message, user) : undefined;
    const { next, price, problem } = changeConflict(saved, { ...request, card }, fromGM, await readSheets(saved, SIDES, user));
    if (problem) return `SYNTYCHE.Conflict.${problem}`;
    const short = price && await applyChange({ add: price }, fromGM);
    if (short) return short;
    await saveConflict(next);
    await cards.afterChange(saved);
    if (request.type === "nextExchange") await afterExchange(saved);
    return null;
  });
}
