// Rolls a Resist, takes its payment and records what is left of the harm. This all runs on the GM's computer, one job at a time.
import { SEVERITIES, openSteps, severityLeft } from "./card-rules.mjs";
import { cardData } from "./card.mjs";
import { POOLS } from "./data-models.mjs";
import { addTracked } from "./effect-rules.mjs";
import { inLine } from "./line.mjs";
import { addRunningDry, statusName } from "./lists.mjs";
import { armourTiers, breaksArmour, clearable, edgeOf, harmLeft, payCost, readHarm, readResist, resistDice } from "./resist-rules.mjs";
import { PAY, START, addPayButtons, changeName, harmName } from "./resist.mjs";
import { levelOf } from "./track-rules.mjs";
import { say, signed } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const { renderTemplate } = foundry.applications.handlebars;

export function registerResist() {
  CONFIG.queries[START] = (request, { user } = {}) => inLine(() => start(request, user));
  CONFIG.queries[PAY] = (request, { user } = {}) => inLine(() => pay(request, user));
  Hooks.on("renderChatMessageHTML", addPayButtons);
}

const owns = (user, actor) => Boolean(user) && actor?.type === "character" && actor.testUserPermission(user, "OWNER");
const between = (value, least, most) => Math.min(most, Math.max(least, Math.trunc(Number(value) || 0)));
const idFor = left => Object.keys(SEVERITIES).find(id => SEVERITIES[id] === left);

/** Find the harm a request is about, and the place on the card to mark. "part" is an Effect or a complication on a copy of the card. */
function findHarm({ source, harm }, actor) {
  if (!source) return { harm: readHarm(harm ?? {}) ?? readSaved(harm) };
  const message = game.messages.get(source.message);
  const saved = message?.flags?.[SYSTEM]?.card;
  if (!saved) return {};
  const card = structuredClone(saved);
  if (source.effect) {
    const part = card.effects?.find(({ id }) => id === source.effect);
    if (part?.status !== "offered" || part.target.uuid !== actor.uuid) return {};
    return { message, card, part, harm: { kind: "status", name: part.name, tier: part.level, recovery: part.recovery ?? "", scope: part.scope, ending: part.ending } };
  }
  const part = card.complications[source.index];
  if (card.actor !== actor.uuid || !openSteps(card).resist.includes(source.index)) return {};
  // If the complication gives a status, the status rule applies instead.
  const isStatus = harm?.kind === "status";
  return { message, card, part, harm: isStatus ? readHarm(harm) : { kind: "complication", severity: idFor(severityLeft(part)), text: part.text } };
}

/** The window has already turned a complication typed on the sheet into its saved form. */
const readSaved = harm => (harm?.kind === "complication" ? readHarm({ kind: harm.severity, name: harm.text }) : null);

/** Who can see the Resist card. It is as private as the card the harm came from. The Treat card uses this too. */
export function audience(message, mode, user) {
  if (message) return message.whisper?.length ? [...new Set([...message.whisper, message.author?.id, user.id].filter(Boolean))] : [];
  if (mode === "self") return [user.id];
  return ["gm", "blind"].includes(mode) ? [...new Set([...game.users.filter(({ isGM }) => isGM).map(({ id }) => id), user.id])] : [];
}

async function resistData(state) {
  const pool = say(`Pool.${state.pool}`);
  const { highest } = readResist(state.dice, state.edge);
  const kept = state.dice.indexOf(highest);
  const lowered = [["LessResist", 2], ["LessArmour", state.armour], ["LessAbility", state.extra]].filter(([, tiers]) => tiers).map(([key, tiers]) => say(`Resist.${key}`, { tiers }));
  const content = await renderTemplate(`systems/${SYSTEM}/templates/resist-card.hbs`, {
    heading: say("Resist.CardTitle", { name: state.name, pool }),
    harm: say("Resist.Against", { harm: harmName(state.harm) }),
    dice: state.dice.map((die, index) => ({ die, kept: index === kept || (state.clears && die === 12) })),
    edge: say("Resist.Edge", { edge: signed(state.edge) }),
    cost: say(state.clears ? "Resist.Double" : "Resist.Cost", { highest, cost: state.cost, pool }),
    change: changeName(state.harm, state.left),
    lowered: state.harm.kind === "status" ? lowered.join(", ") : "",
    open: state.status === "open",
    lines: state.lines
  });
  return { content, flags: { [SYSTEM]: { resist: state } } };
}

/** Check the harm, mark it on its card, then roll. Returns null, or the words that explain the problem. */
async function start(request, user) {
  const actor = fromUuidSync(request.actor);
  if (!owns(user, actor)) return say("Stop.notYours");
  if (!POOLS.includes(request.pool)) return say("Stop.closed");
  const { message, card, part, harm } = findHarm(request, actor);
  if (!harm) return say("Stop.closed");

  const { system } = actor;
  const isStatus = harm.kind === "status";
  const edge = edgeOf(system, request.pool) + between(request.edgeChange, -9, 9);
  const armour = isStatus && request.armour ? armourTiers(system.armour) : 0;
  const extra = isStatus ? between(request.extra, 0, 6) : 0;
  const roll = await new Roll(`${resistDice(edge)}d12kh1[${say("Resist.Button")}]`).evaluate({ allowInteractive: false });
  const dice = roll.dice[0].results.map(({ result }) => result);
  const { cost, clears } = readResist(dice, edge);
  const state = {
    actor: actor.uuid, name: actor.name, source: request.source ?? null, harm, pool: request.pool, edge, armour, extra, dice, cost, clears,
    left: harmLeft(harm, armour, extra), status: "open", lines: []
  };
  if (part) {
    // From here on, no more Power or Woe can be spent on this harm.
    if (request.source.effect) part.status = "resisting";
    else part.resist = { status: "started", lowered: 0 };
    await message.update(await cardData(card));
  }
  // A double 12 with nothing to clear leaves no choice to make.
  if (clears && !clearable(system.statuses).length) await settle(state, actor, { method: "free" });
  const ChatMessage = getDocumentClass("ChatMessage");
  const whisper = audience(message, request.mode, user);
  await ChatMessage.create({
    author: user.id, speaker: ChatMessage.getSpeaker({ actor }), whisper, ...await resistData(state), rolls: [roll], sound: CONFIG.sounds.dice
  }); // No messageMode: this is the GM's computer, so it would hide or show the card by the GM's setting, not the player's.
  return null;
}

/** Take the payment, and finish the Resist. */
async function pay(request, user) {
  const message = game.messages.get(request.message);
  const saved = message?.flags?.[SYSTEM]?.resist;
  const actor = saved && fromUuidSync(saved.actor);
  if (saved?.status !== "open" || !actor) return say("Stop.closed");
  if (!owns(user, actor)) return say("Stop.notYours");
  const state = structuredClone(saved);
  if (wasCancelled(state)) Object.assign(state, { status: "done", lines: [say("Resist.Cancelled")] });
  else {
    const problem = await settle(state, actor, request);
    if (problem) return problem;
  }
  await message.update(await resistData(state));
  return null;
}

const sourceCard = ({ source }) => source && game.messages.get(source.message)?.flags?.[SYSTEM]?.card;

/** The GM can cancel an Effect's harm while its player is still deciding how to pay. */
function wasCancelled(state) {
  const effect = state.source?.effect && sourceCard(state)?.effects?.find(({ id }) => id === state.source.effect);
  return Boolean(effect) && effect.status !== "resisting";
}

/**
 * Pay, record a running-dry status, clear a status for a double 12, then record what is left of the harm, in the book's order (Core
 * Rules §6.1). The sheet is saved once, so a mistake can't leave it half changed.
 * @returns {Promise<string|null>} The words that explain a problem.
 */
async function settle(state, actor, { method, ability, dry, clear }) {
  const system = actor._source.system;
  const { pool, harm, left } = state;
  const poolName = say(`Pool.${pool}`);
  const changes = {};
  const lines = [];
  let { statuses } = system;
  const six = status => (levelOf(status.marks) === 6 ? ` ${say("List.six.status")}` : "");

  if (state.clears !== (method === "free")) return say("Stop.closed");
  if (method === "pool") {
    const paid = payCost(system.pools[pool].value, state.cost);
    changes[`system.pools.${pool}.value`] = paid.left;
    lines.push(say("Resist.Paid", { points: system.pools[pool].value - paid.left, cost: state.cost, pool: poolName }));
    if (paid.dry) {
      const result = addRunningDry(statuses, pool, { name: say(`DryStatus.${pool}`), ending: say("Ask.DryEnding"), ...dry }, paid.dry);
      statuses = result.statuses;
      lines.push(say("Resist.NowDry", { pool: poolName, status: statusName(result.status) }) + six(result.status));
    }
  } else if (method === "tyche") {
    if (system.tyche.value < 1) return say("Stop.tyche");
    changes["system.tyche.value"] = system.tyche.value - 1;
    lines.push(say("Resist.PaidTyche"));
  } else if (method === "ability") {
    const name = String(ability ?? "").trim();
    if (!name) return say("Buy.Stop.ability");
    lines.push(say("Resist.PaidAbility", { ability: name }));
  } else if (method === "free") {
    const old = clear && clearable(statuses).find(({ id }) => id === clear);
    if (clear && !old) return say("Stop.closed");
    if (old) {
      statuses = statuses.filter(status => status !== old);
      lines.push(say("Resist.Cleared", { status: statusName(old) }));
    }
  } else return say("Stop.closed");

  let outcome;
  if (harm.kind === "complication") outcome = changeName(harm, left);
  else if (!left.tier) outcome = say("Buy.Result.noHarm");
  else {
    const incoming = { id: foundry.utils.randomID(), name: harm.name, helpful: false, recovery: harm.recovery ?? "", scope: harm.scope, ending: harm.ending, pool: "" };
    const result = addTracked(statuses, incoming, left.tier, status => !status.helpful);
    statuses = result.entries;
    outcome = say("Buy.Result.now", { name: statusName(result.entry) }) + six(result.entry);
  }
  if (harm.kind === "status") lines.push(outcome); // The card already says what a complication drops to.
  if (breaksArmour(harm, state.armour) && !system.armour.damaged) {
    changes["system.armour.damaged"] = true;
    lines.push(say("Resist.ArmourDamaged"));
  }
  if (statuses !== system.statuses) changes["system.statuses"] = statuses;
  if (Object.keys(changes).length) await actor.update(changes);
  Object.assign(state, { status: "done", lines });
  await finishSource(state, outcome);
  return null;
}

/** Show the result on the card the harm came from, if it's still in the chat log. */
async function finishSource({ source, harm, left, pool }, outcome) {
  const saved = sourceCard({ source });
  if (!saved) return;
  const card = structuredClone(saved);
  const note = say("Resist.Result", { pool: say(`Pool.${pool}`) });
  if (source.effect) {
    const effect = card.effects.find(({ id }) => id === source.effect);
    Object.assign(effect, { status: "applied", result: `${note} ${outcome}` });
  } else {
    // A complication that gave a status is over once the status is recorded.
    const lowered = harm.kind === "complication" ? 1 : 0;
    const complication = card.complications[source.index];
    complication.resist = { status: "done", lowered, pool, note: lowered ? "" : outcome };
  }
  await game.messages.get(source.message).update(await cardData(card));
}
