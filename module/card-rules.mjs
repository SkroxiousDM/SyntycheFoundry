// The rules for spending after a roll (Core Rules §2.4, §2.6, §4.1, §9, §10.5). This file doesn't use Foundry, so the tests can
// check it on its own. A "card" is what a chat card saves about its roll.
import { hasEffects, hasWaiting, heldPower } from "./effect-rules.mjs";
import { MAX_WEAL, effortCost, resolveRoll } from "./roll-rules.mjs";

/** The Woe that buys off a complication, or that the GM pays to add one (Core Rules §2.6, §9.2). */
export const SEVERITIES = { minor: 1, moderate: 2, major: 3 };

const INVOKE_BONUS = 2;
const POWER_IN_WEAL = 2;

/** How severe a complication is now. Each Power spent on it lowers it by one, and so does Resist. At 0 it is gone (Core Rules §2.6). */
export function severityLeft({ severity, reduced = 0, resist }) {
  return SEVERITIES[severity] - reduced - (resist?.lowered ?? 0);
}

/** The conflict actions that spend Power on Disposition (Core Rules §10.7). */
const COMMITS = ["attack", "defend", "feint"];

const NO_POWER = { base: 0, margin: 0, tags: 0, critical: 0 };
const isAuto = card => Number.isInteger(card.auto);

/**
 * The outcome before anything is bought. Most cards compare their total with a Difficulty. In a versus, a card compares it with
 * "against", which holds the other side's total. An adversary's roll from its sheet can be a versus too. An automatic success has no dice (Core Rules §§2.5, 10.5 and 10.18).
 */
function findOutcome(card, { other, total }) {
  const none = outcome => ({ success: false, outcome, power: NO_POWER });
  const versus = card.versus || card.conflict?.result === "versus";
  const { against } = card;
  if (versus && against?.auto) return none(isAuto(card) ? "stalemate" : "beaten");
  if (isAuto(card)) return { success: true, outcome: "automaticSuccess", power: { listed: card.auto, tags: Math.min(card.tags, 2) } };
  if (versus && !against) return none("waiting");
  if (versus && total === against.total) return none("tie");
  // A versus winner must beat the other total. Its margin still counts from that total.
  const difficulty = !versus ? card.difficulty : total > against.total ? against.total : Infinity;
  const { success, outcome, power } = resolveRoll({ complication: card.dice.complication, other, total, difficulty, tags: card.tags });
  return { success, outcome, power };
}

/** Work out the card's outcome, its Power, and which complications the GM still has to state. */
export function resolveCard(card) {
  const { complication, others, risk } = card.dice;
  // A changed die keeps its place, even if a dropped die is now higher (Core Rules §2.8).
  const other = isAuto(card) ? null : card.dice.kept ?? Math.max(...others);
  const total = isAuto(card) ? null : complication + other + card.modifier + INVOKE_BONUS * card.invokes;
  const result = findOutcome(card, { other, total });
  // Weaknesses, abilities and traits add Power outside the limit of two tags.
  const outside = { weaknesses: card.weaknesses ?? 0, other: (card.otherPower ?? 0) + (card.heavy ?? 0) };
  const power = result.success && card.conflict ? { ...result.power, ...outside } : result.power;
  const bought = card.power.effort + card.power.weal + (card.power.burned ?? 0);
  const totalPower = Object.values(power).reduce((sum, value) => sum + value, 0) + bought;
  const unspent = totalPower - card.complications.reduce((sum, { reduced = 0 }) => sum + reduced, 0) - heldPower(card);
  const committed = result.success ? Math.min(card.committed ?? 0, Math.max(0, unspent)) : 0;

  const due = [];
  if (["successWithComplication", "failureWithComplication", "criticalFailure"].includes(result.outcome)) due.push("roll");
  if (risk && risk <= card.risky && result.outcome !== "waiting") due.push("risk");
  return {
    ...result, power, other, total, bought, totalPower, committed,
    powerLeft: unspent - committed,
    // The GM settles an adversary's complications without the card.
    unstated: card.adversary ? [] : due.filter(source => !card.complications.some(stated => stated.source === source))
  };
}

/** Once a card has a complication, bought Power, an Effect or committed Power, its versus result can't change. */
export function isSettled(card) {
  return Boolean(card.complications.length || hasEffects(card) || resolveCard(card).bought || (card.committed ?? null) !== null || card.banked !== null);
}

/** The severities the GM can choose. A Critical Failure's own complication is always major (Core Rules §2.5). */
export function severitiesFor(card, source) {
  return source === "roll" && resolveCard(card).outcome === "criticalFailure" ? ["major"] : Object.keys(SEVERITIES);
}

/**
 * Which steps are open now, in the order of Core Rules §2: Woe buyoffs, then extra Power (bought, or from burning a tag), then Power spent on
 * complications. Gaining Power or reducing any complication ends the buyoffs for the whole roll. Resist comes last: it closes the other steps for
 * its complication, and no more Power can be bought.
 */
export function openSteps(card) {
  const { success, outcome, unstated, bought, powerLeft } = resolveCard(card);
  const { conflict, over = false, adversary = false } = card;
  // "over" is "applied" once the volley is done, or "cleared" once the GM throws the roll out.
  const open = card.banked === null && over !== "cleared";
  const stated = unstated.length === 0;
  const choose = test => (open && stated ? card.complications.flatMap((complication, index) => (test(complication) ? [index] : [])) : []);
  const buyOffsOver = bought > 0 || card.complications.some(({ reduced }) => reduced);
  const resisting = card.complications.some(({ resist }) => resist);
  const answered = buyOffsOver || resisting || card.complications.some(({ boughtOff }) => boughtOff);
  // In a versus, the other side can lock the result too.
  const changeable = open && !isAuto(card) && !(conflict && (over || card.against?.settled || isSettled(card)));
  const spends = Boolean(conflict) && COMMITS.includes(conflict.action);
  return {
    help: card.bonus.help > card.helpers,
    invoke: changeable && !adversary && !card.complications.length && !bought && !hasEffects(card),
    changeDie: changeable && Boolean(conflict),
    commit: spends && !over && open && stated && success,
    // The GM types the other side's total for a versus rolled from an adversary's sheet.
    against: Boolean(card.versus) && open && !hasEffects(card),
    effect: open && stated && success && powerLeft > 0,
    state: open && !stated,
    add: open && !adversary && outcome !== "waiting" && !answered && !card.complications.some(complication => complication.source === "gm"),
    buyOff: choose(({ boughtOff, resist }) => !buyOffsOver && !boughtOff && !resist),
    reduce: choose(complication => powerLeft > 0 && !complication.boughtOff && !complication.resist && severityLeft(complication) > 0),
    power: open && !adversary && stated && success && !resisting,
    // Banking Power or finishing a volley doesn't stop a complication, so it can still be Resisted.
    resist: stated && over !== "cleared" ? card.complications.flatMap((complication, index) => (!complication.boughtOff && !complication.resist && severityLeft(complication) > 0 ? [index] : [])) : [],
    // Banking finishes the roll, so Disposition and any Effect waiting for the GM come first.
    bank: open && !adversary && stated && success && !hasWaiting(card) && (!spends || over || (card.committed ?? null) !== null)
  };
}

/** Whether to warn before Power goes to a complication or to Weal: nothing has been bought or committed yet (Core Rules §2.6). */
export function skipsEffects(card) {
  const { powerLeft, committed } = resolveCard(card);
  return powerLeft > 0 && !hasEffects(card) && !committed;
}

/**
 * Work out what a purchase costs and how it changes the card. The card that is passed in stays as it was.
 * @param {object} card
 * @param {object} request          What was clicked, with the choices made. Its step is a name from openSteps.
 * @param {object} purse            What can be spent: { effortLevel, edge, points, tyche, tags, weal, woe }. The Edge is the one that sets what Effort costs.
 * @returns {object} Either { problem, ... }, or { card, points, tyche, weal, woe } with the amounts to add to each.
 */
export function planPurchase(card, request, purse) {
  const steps = openSteps(card);
  const next = structuredClone(card);
  const plan = { card: next, points: 0, tyche: 0, weal: 0, woe: 0 };
  const closed = { problem: "closed" };

  switch (request.step) {
    case "help":
      if (!steps.help) return closed;
      if (purse.points < 1) return { problem: "points", cost: 1 };
      next.helpers++;
      return { ...plan, points: -1 };

    case "invoke":
      if (!steps.invoke) return closed;
      if (purse.tyche < 1) return { problem: "tyche" };
      // A reroll replaces the whole roll, so an earlier +2 goes with it.
      next.invokes = request.reroll ? 0 : next.invokes + 1;
      return { ...plan, tyche: -1, reroll: !!request.reroll };

    case "changeDie": {
      const { die, value } = request;
      if (!steps.changeDie || !["complication", "kept"].includes(die)) return closed;
      if (!Number.isInteger(value) || value < 1 || value > 12) return { problem: "die" };
      next.dice[die] = value;
      return plan;
    }

    case "against":
      if (!steps.against) return closed;
      if (!Number.isInteger(request.total)) return { problem: "total" };
      next.against = { total: request.total, auto: false, settled: false };
      return plan;

    case "commit": {
      const { amount } = request;
      const { powerLeft, committed } = resolveCard(card);
      if (!steps.commit) return closed;
      if (!Number.isInteger(amount) || amount < 0 || amount > powerLeft + committed) return { problem: "commit", most: powerLeft + committed };
      next.committed = amount;
      return plan;
    }

    case "state": {
      if (!steps.state) return closed;
      for (const source of resolveCard(card).unstated) {
        const { severity, text } = request.complications?.[source] ?? {};
        if (!severitiesFor(card, source).includes(severity)) return closed;
        next.complications.push({ source, severity, text: String(text ?? "").trim(), reduced: 0, boughtOff: false });
      }
      return plan;
    }

    case "add": {
      const cost = SEVERITIES[request.severity];
      if (!steps.add || !cost) return closed;
      if (purse.woe < cost) return { problem: "woe", cost };
      next.complications.push({ source: "gm", severity: request.severity, text: String(request.text ?? "").trim(), reduced: 0, boughtOff: false });
      return { ...plan, woe: -cost };
    }

    case "buyOff": {
      if (!steps.buyOff.includes(request.index)) return closed;
      next.complications[request.index].boughtOff = true;
      return { ...plan, woe: SEVERITIES[next.complications[request.index].severity] };
    }

    case "reduce":
      if (!steps.reduce.includes(request.index)) return closed;
      next.complications[request.index].reduced = (next.complications[request.index].reduced ?? 0) + 1;
      return plan;

    case "powerEffort": {
      if (!steps.power) return closed;
      if (card.bonus.effort + card.power.effort >= purse.effortLevel) return { problem: "effortLevel", level: purse.effortLevel };
      const cost = effortCost(purse.edge);
      if (purse.points < cost) return { problem: "points", cost };
      next.power.effort++;
      return { ...plan, points: -cost };
    }

    case "powerWeal":
      if (!steps.power) return closed;
      if (purse.weal < POWER_IN_WEAL) return { problem: "weal", cost: POWER_IN_WEAL };
      next.power.weal++;
      return { ...plan, weal: -POWER_IN_WEAL };

    case "burn": {
      // A tag that already adds its Power to this roll can't be burned for more.
      const tag = purse.tags[request.tag];
      if (!steps.power) return closed;
      if (!tag?.name || tag.burned || tag.suppressed || card.tagsUsed?.includes(request.tag)) return { problem: "tag" };
      next.power.burned = (next.power.burned ?? 0) + 1;
      return { ...plan, burn: request.tag };
    }

    case "bank": {
      const { amount } = request;
      const { powerLeft } = resolveCard(card);
      if (!steps.bank) return closed;
      if (!Number.isInteger(amount) || amount < 0 || amount > powerLeft) return { problem: "bank", most: powerLeft };
      next.banked = amount;
      return { ...plan, weal: Math.min(amount, MAX_WEAL - purse.weal) };
    }
  }
  return closed;
}
