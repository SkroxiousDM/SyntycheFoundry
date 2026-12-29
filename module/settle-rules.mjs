// The rules for settling a conflict: its outcome, the compromise grade and the agreed terms (Core Rules §§10.13–10.14). This file doesn't use Foundry, so the tests can run it.
import { dispositionOf, setupWinner, stageOf } from "./conflict-rules.mjs";
import { winnerOf } from "./volley-rules.mjs";

/** How a conflict can end, and who gets what they wanted. Neither side wins a mutual defeat. */
export const OUTCOMES = {
  party: { kind: "win", winner: "party" },
  gm: { kind: "win", winner: "gm" },
  partyConcedes: { kind: "concession", winner: "gm" },
  gmConcedes: { kind: "concession", winner: "party" },
  mutual: { kind: "mutual", winner: null }
};

/** Each grade, with the tier the book suggests if the terms include an injury. */
export const GRADES = { none: null, minor: 2, significant: 3, major: 4 };

export const TERMS = ["achieves", "keeps", "costs"];

/**
 * open:     whether everyone sees the settlement.
 * detected: who the totals said had won when it was last opened.
 * grade:    a grade the GM chose instead of the one worked out, or "".
 * filled:   the objective copied into "achieves", so it can follow a change of winner.
 * page:     the journal page it was recorded on, as { journal, page, message } ids, or null.
 * recorded: what was recorded, to tell whether anything has changed since.
 */
const emptySettlement = () => ({ open: true, detected: "", outcome: "", grade: "", filled: "", terms: { achieves: "", keeps: "", costs: "" }, page: null, recorded: "" });

/** Compare what is left with the start, without rounding. */
export function gradeFor(start, left) {
  const lost = start - left;
  if (lost <= 0) return "none";
  if (lost * 2 < start) return "minor";
  return lost * 4 < start * 3 ? "significant" : "major";
}

/** Work out the result as it stands, or null if no outcome is chosen. A win during setup has no grade. */
export function resultOf(conflict) {
  const { outcome, grade, terms } = conflict.settle ?? {};
  if (!Object.hasOwn(OUTCOMES, outcome ?? "")) return null;
  const { kind, winner } = OUTCOMES[outcome];
  const result = { outcome, kind, winner, duringSetup: stageOf(conflict) === "defeat", terms, start: null, left: null, worked: null, grade: null, tier: null };
  if (kind !== "win" || result.duringSetup) return result;
  const side = conflict.sides[winner];
  const [start, left] = [side.start, dispositionOf(side)];
  const worked = gradeFor(start, left);
  const chosen = grade || worked;
  return { ...result, start, left, worked, grade: chosen, tier: GRADES[chosen] };
}

/** Everything a record holds, as text, so two of them can be compared. */
const recordOf = conflict => JSON.stringify([conflict.type, conflict.sides.party.objective, conflict.sides.gm.objective, resultOf(conflict)]);

/** "none", "current" or "changed". */
export function recordState(conflict) {
  if (!conflict.settle?.recorded) return "none";
  return conflict.settle.recorded === recordOf(conflict) ? "current" : "changed";
}

/** Choose the outcome, and go back to the grade worked out. The winner's objective fills the first box, unless someone has typed there. */
function choose(conflict, outcome) {
  const { settle, sides } = conflict;
  Object.assign(settle, { outcome, grade: "" });
  if (settle.terms.achieves !== settle.filled) return;
  const winner = OUTCOMES[outcome]?.winner;
  settle.filled = winner ? sides[winner].objective.trim() : "";
  settle.terms.achieves = settle.filled;
}

// Changes only the GM can make, once setup is finished.
export const SETTLE_CHANGES = {
  openSettle(conflict) {
    const detected = (stageOf(conflict) === "defeat" ? setupWinner(conflict) : winnerOf(conflict)) ?? "";
    conflict.settle ??= emptySettlement();
    const { settle } = conflict;
    settle.open = true;
    // Keep the GM's choice, unless the totals now say something new or no longer support the old answer.
    if (detected !== settle.detected && (detected || settle.outcome === settle.detected)) choose(conflict, detected);
    settle.detected = detected;
  },
  closeSettle(conflict) {
    if (conflict.settle) conflict.settle.open = false;
  },
  setSettle(conflict, { field, value }) {
    const { settle } = conflict;
    if (!settle) return { problem: "TooLate" };
    if (field === "outcome") choose(conflict, Object.hasOwn(OUTCOMES, value) ? value : "");
    if (field === "grade") settle.grade = Object.hasOwn(GRADES, value) ? value : "";
    if (TERMS.includes(field)) settle.terms[field] = String(value).trim();
  },
  /** Remember where the result was saved. The page itself is made in settle.mjs. */
  recordSettle(conflict, { conflict: id, page, recorded }) {
    if (!conflict.settle || conflict.id !== id) return { problem: "TooLate" };
    Object.assign(conflict.settle, { page, recorded });
  }
};

/** The result with the terms still being typed, as Record will save it. */
export function withTerms(conflict, typed) {
  const next = structuredClone(conflict);
  for (const [field, value] of Object.entries(typed)) next.settle.terms[field] = value.trim();
  return { next, recorded: recordOf(next) };
}
