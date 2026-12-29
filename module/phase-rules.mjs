// The rules for a boss's phases (Running Syntyche §9). This file doesn't use Foundry, so the tests can check it on its own.
import { ACTIONS, RANKS } from "./adversary-rules.mjs";
import { canAct, dispositionOf, startingDisposition } from "./conflict-rules.mjs";
import { winnerOf } from "./volley-rules.mjs";

export const PHASES = ["cornered", "desperate"];

/** When a Special can first be used. An empty choice hasn't been made yet. */
export const UNLOCKS = ["start", "cornered"];

/** The actions that can get Desperate's bonus. Defend never does. */
export const DESPERATE_ACTIONS = ACTIONS.filter(id => id !== "defend");
export const DESPERATE_BONUS = 2;
const BOSS_RANKS = ["established", "great", "paramount"];

/** Last Stand and Fail-safe work when their side is defeated, so they always unlock at Cornered. */
export const isDefeatSpecial = name => ["laststand", "failsafe"].includes(String(name).toLowerCase().replace(/[^a-z]/g, ""));

export const thresholdsFor = start => ({ cornered: Math.floor(start / 2), desperate: Math.floor(start / 3) });

/** The card's Weak rating is its lowest. A card without all four actions may have none, so its Rank's Weak rating counts too. */
export function weakRating(ratings = {}, rank = "") {
  const known = ACTIONS.map(id => ratings[id]).filter(Number.isInteger);
  if (!known.length) return null;
  const lowest = Math.min(...known);
  return known.length === ACTIONS.length ? lowest : Math.min(lowest, RANKS[rank]?.weak ?? lowest);
}

/* ---- Setup. The choices come from the boss's sheet, and the GM can change them for this conflict only. ---- */

function onlyBoss({ bossSide, participants }) {
  const bosses = participants.filter(person => person.boss);
  return bossSide && bosses.length === 1 ? bosses[0] : null;
}

/** The choices that would be used if setup finished now, and what to warn the GM about. Null without exactly one boss. */
export function planFor(conflict, sheets = {}) {
  const side = conflict.sides.gm;
  const boss = onlyBoss(side);
  if (!boss) return null;
  const sheet = sheets[boss.id];
  // Changes made for a different boss don't count.
  const changed = side.plan?.boss === boss.id ? side.plan : {};
  const action = changed.action ?? sheet?.desperate ?? "";
  const specials = (sheet?.specials ?? []).map(({ id, name, phase }) => {
    const fixed = isDefeatSpecial(name);
    return { id, name, fixed, unlock: fixed ? "cornered" : changed.specials?.[id] ?? phase ?? "" };
  });
  const problems = [
    sheet && !BOSS_RANKS.includes(sheet.rank) && "LowRank",
    !action && "NoAction",
    action && sheet?.ratings && !Number.isInteger(sheet.ratings[action]) && "NoRating",
    specials.some(({ unlock }) => !unlock) && "NoUnlock"
  ].filter(Boolean);
  const { total, problem } = startingDisposition(conflict, "gm", sheets);
  return { boss: boss.id, action, weak: changed.weak ?? weakRating(sheet?.ratings, sheet?.rank), specials, problems, thresholds: problem ? null : thresholdsFor(total) };
}

/** Fix the choices and thresholds as setup finishes. Nobody has phases if setup ended in a defeat. */
export function startPhases(conflict, plan) {
  const { gm, party } = conflict.sides;
  delete gm.phases;
  if (!plan || !gm.start || !party.start) return;
  gm.phases = {
    boss: plan.boss,
    escorts: gm.participants.length > 1, // Without escorts at the start, only the threshold counts.
    ...thresholdsFor(gm.start),
    action: plan.action,
    weak: plan.weak,
    specials: plan.specials.map(({ id, name, unlock }) => ({ id, name, unlock: unlock || "start" })),
    reached: { cornered: null, desperate: null }, // The last volley before each phase starts to count.
    shown: { cornered: false, desperate: false }, // Whether the players know.
    out: null, // When the boss was last Taken Out.
    back: null // When it last came back.
  };
}

// Changes the GM can make during setup.
export const PLAN_CHANGES = {
  setPlan(conflict, { field, id, value }, sheets) {
    const side = conflict.sides.gm;
    const boss = onlyBoss(side);
    if (!boss) return { problem: "OneBoss" };
    if (side.plan?.boss !== boss.id) side.plan = { boss: boss.id, specials: {} };
    const { plan } = side;
    if (field === "action") plan.action = DESPERATE_ACTIONS.includes(value) ? value : "";
    if (field === "weak") {
      if (String(value ?? "").trim() === "") delete plan.weak;
      else plan.weak = Math.trunc(Number(value) || 0);
    }
    if (field === "special" && sheets[boss.id]?.specials?.some(special => special.id === id)) plan.specials[id] = UNLOCKS.includes(value) ? value : "";
  }
};

/* ---- During the conflict. ---- */

/** A number for each volley, so a later one is always higher. Before an exchange's first reveal, it ends in 0. */
const volleyNow = ({ exchange, revealed }) => exchange * 10 + revealed;

const bossOf = ({ participants, phases }) => participants.find(({ id }) => id === phases.boss);

/** "off", "next" if it starts next volley, "paused" while the boss is out, or "on". */
export function phaseState(conflict, phase) {
  const { gm } = conflict.sides;
  const reached = gm.phases?.reached[phase] ?? null;
  if (reached === null) return "off";
  const boss = bossOf(gm);
  if (!boss || boss.out) return "paused";
  const now = volleyNow(conflict);
  return now > reached && (gm.phases.back === null || now > gm.phases.back) ? "on" : "next";
}

/** Check for new phases once a volley is applied. The conflict has to go on, and the boss has to be able to take part. */
export function checkPhases(conflict) {
  const { gm } = conflict.sides;
  const { phases } = gm;
  const boss = phases && bossOf(gm);
  if (!boss || boss.out || winnerOf(conflict)) return;
  const total = dispositionOf(gm);
  const cleared = phases.escorts && !gm.participants.some(person => person !== boss && canAct(gm, person));
  const met = { cornered: total <= phases.cornered || cleared, desperate: total <= phases.desperate };
  for (const phase of PHASES) if (met[phase]) phases.reached[phase] ??= volleyNow(conflict);
}

/** Rating benefits stop while the boss is out, and start again the volley after it returns. Unticking in the same volley just fixes a mistake. */
export function noteOut(conflict, id, out) {
  const { phases, participants } = conflict.sides.gm;
  if (phases?.boss !== id || participants.find(person => person.id === id).out === out) return;
  const now = volleyNow(conflict);
  if (out) phases.out = now;
  else if (phases.out !== now) phases.back = now;
}

/** Desperate's rating for one action, or null if the sheet's own rating counts. */
export function desperateRating(conflict, id, action, ratings) {
  const { phases } = conflict.sides.gm;
  if (phases?.boss !== id || !Number.isInteger(ratings?.[action]) || phaseState(conflict, "desperate") !== "on") return null;
  if (action === "defend") return phases.weak;
  return action === phases.action ? ratings[action] + DESPERATE_BONUS : null;
}

/** "locked", "next" if it can be used from the next volley, or null if it can be used now. */
export function lockOf(conflict, special) {
  const { phases } = conflict.sides.gm;
  if (phases?.specials.find(({ id }) => id === special)?.unlock !== "cornered") return null;
  const { cornered } = phases.reached;
  if (cornered === null) return "locked";
  return volleyNow(conflict) > cornered ? null : "next";
}

// Changes the GM can make once setup is finished.
export const PHASE_CHANGES = {
  /** Fix a mistake by hand. In a volley that isn't applied yet, the phase counts straight away. */
  setPhase(conflict, { field, value }) {
    const { phases } = conflict.sides.gm;
    if (!phases || !PHASES.includes(field)) return { problem: "TooLate" };
    const open = conflict.volley && !conflict.volley.applied ? 1 : 0;
    if (value) phases.reached[field] ??= volleyNow(conflict) - open;
    else Object.assign(phases, { reached: { ...phases.reached, [field]: null }, shown: { ...phases.shown, [field]: false } });
  },
  /** Let the players know. Two GMs can't post it twice. */
  revealPhase(conflict, { phase }) {
    const { phases } = conflict.sides.gm;
    if ((phases?.reached[phase] ?? null) === null || phases.shown[phase]) return { problem: "TooLate" };
    phases.shown[phase] = true;
  }
};
