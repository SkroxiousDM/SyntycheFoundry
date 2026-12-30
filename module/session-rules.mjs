// Works out the XP from the questions at the end of a session, and Tychē Points at the start of one (Core Rules §4.1, §12.1).
import { tycheCap } from "./roll-rules.mjs";

/** The five questions, in the book's order, and the most XP each can give. */
export const QUESTIONS = { trigger: 2, goal: 2, belief: 1, instinct: 1, compel: 1 };

/** The XP that buys one Advance (Core Rules §12.2). */
export const ADVANCE_COST = 6;

/** The three Beliefs, in the book's order (Core Rules §3.5). */
export const BELIEFS = ["world", "other", "self"];

/** The XP one question gives. An answer is a tick, or a number from a menu. */
function xpFor(question, answer) {
  return Math.min(QUESTIONS[question], Math.max(0, Math.trunc(Number(answer) || 0)));
}

/**
 * Read the End session window.
 * @param {object} answers     The window's boxes, such as { "playing-abc": true, "goal-abc": "2", mvp: "abc" }.
 * @param {string[]} ids       The characters in the window.
 * @returns {{players: {id: string, xp: number, goal: boolean}[], mvp: string}}  Only the characters who played. mvp is "" for nobody.
 */
export function readSession(answers, ids) {
  const players = ids.filter(id => answers[`playing-${id}`]).map(id => {
    const xp = Object.keys(QUESTIONS).map(question => xpFor(question, answers[`${question}-${id}`]));
    return { id, xp: xp.reduce((sum, points) => sum + points, 0), goal: xpFor("goal", answers[`goal-${id}`]) > 0 };
  });
  return { players, mvp: players.some(({ id }) => id === answers.mvp) ? answers.mvp : "" };
}

/** Tychē Points at the start of a session: up to Refresh, then 1 more for the last session's MVP, up to the most a character can hold. */
export function startingTyche({ value, refresh }, mvp) {
  const reset = Math.max(value, refresh);
  return mvp ? Math.max(reset, Math.min(tycheCap(refresh), reset + 1)) : reset;
}
