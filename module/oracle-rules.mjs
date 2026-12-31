// The rules for the Oracle (Optional Module I). This file doesn't use Foundry, so the tests can check it on its own.
import { resolveRoll } from "./roll-rules.mjs";

/** The total that means yes, for each likelihood (Module I.2). */
export const LIKELIHOODS = { veryLikely: 7, likely: 10, even: 13, unlikely: 16, veryUnlikely: 19 };

/** The word that follows each answer (Module I.4). A Clean Success is a plain yes, so it has none. */
export const RIDERS = {
  criticalSuccess: "and",
  cleanSuccess: "",
  successWithComplication: "but",
  failureWithBenefit: "but",
  failureWithComplication: "and",
  criticalFailure: "and"
};

/** What an Invoke can add to the total. It never changes a die (Module I.3). */
export const INVOKE_BONUS = 2;

export const MAX_TEXT = 200;

/** Read the dice. Nothing is added to them except an Invoke's +2. */
export function readAnswer({ likelihood, dice: { complication, other }, bonus = 0 }) {
  const target = LIKELIHOODS[likelihood];
  const total = complication + other + bonus;
  const { success, outcome } = resolveRoll({ complication, other, total, difficulty: target, tags: 0 });
  return { target, total, success, outcome, rider: RIDERS[outcome] };
}

/** How many of the 144 pairs of dice give each outcome. */
export function countOutcomes(likelihood) {
  const counts = Object.fromEntries(Object.keys(RIDERS).map(id => [id, 0]));
  for (let complication = 1; complication <= 12; complication++) {
    for (let other = 1; other <= 12; other++) counts[readAnswer({ likelihood, dice: { complication, other } }).outcome]++;
  }
  return counts;
}

/** The chance of any yes, from 0 to 1. */
export function chanceOfYes(likelihood) {
  const { criticalSuccess, cleanSuccess, successWithComplication } = countOutcomes(likelihood);
  return (criticalSuccess + cleanSuccess + successWithComplication) / 144;
}

const tidy = text => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT).trim();

/** A question always ends in one question mark. Returns "" if there is no question. */
export function tidyQuestion(text) {
  const question = tidy(text).replace(/[\s.?!]+$/, "");
  return question && `${question}?`;
}

export const tidyReason = tidy;

/** The words after "and" or "but". The card already shows that word, so typing it again doesn't repeat it. */
export function tidyClause(text, rider) {
  const clause = tidy(text).replace(/^[\s.…,]+/, "");
  const [first, ...rest] = clause.split(" ");
  return first.toLowerCase().replace(/,$/, "") === rider ? rest.join(" ") : clause;
}

/**
 * Work out what can still be done with an answer.
 * @param {object} card        What the chat card saves.
 * @param {boolean} isAsker    Whether this person asked the question.
 * @param {boolean} isGM
 */
export function openChoices(card, { isAsker, isGM }) {
  const { rider } = readAnswer(card);
  const complete = !rider || Boolean(card.clause);
  return {
    // Once per question, and only before anyone builds on the answer. Nobody can Invoke on the GM's question.
    invoke: isAsker && !card.byGM && Boolean(card.actor) && !card.invoke && !card.clause && !card.truth,
    clause: Boolean(rider) && !card.truth && (isAsker || isGM),
    truth: isGM && complete && !card.truth
  };
}
