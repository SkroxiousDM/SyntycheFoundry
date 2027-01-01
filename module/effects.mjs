// Buying Effects with Power: the window, the buttons and lines on the chat card, and what happens when the GM applies one.
import { resolveCard } from "./card-rules.mjs";
import { applyTick, nameClock, tickChoices, tickForecast, tickProblem } from "./clock-store.mjs";
import { SIDES, freeName } from "./conflict-rules.mjs";
import { getConflict, saveConflict } from "./conflict-store.mjs";
import { TAGS } from "./data-models.mjs";
import { EFFECTS, addTracked, checkEffect, effectCost, effectsFor, findNamed, giveMarker, hasWaiting, lowerTracked, mostLevels, readEffect } from "./effect-rules.mjs";
import { recoveryChoices, statusName } from "./lists.mjs";
import { openResist } from "./resist.mjs";
import { SCENE_CHANGED, activeConditions, appliesNow, getScene, placesNow, saveScene } from "./scene-list.mjs";
import { applyChange } from "./shared-totals.mjs";
import { levelOf, recoveryOf } from "./track-rules.mjs";
import { treat, treatProblem } from "./treatment-rules.mjs";
import { say, signed } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const { renderTemplate } = foundry.applications.handlebars;
const { DialogV2 } = foundry.applications.api;

/** The steps card.mjs sends here. */
export const EFFECT_STEPS = ["buyEffect", "applyEffect", "declineEffect", "acceptEffect", "cancelEffect"];

const owns = (user, actor) => !!actor && actor.testUserPermission(user, "OWNER");
const isHelpful = effect => effect === "enhance";
const conditionName = ({ name, marks }) => `${name} ${levelOf(marks)}`;
/** In a conflict, a card's Effects belong to the conflict it was rolled in. */
const conflictOf = card => {
  const conflict = getConflict();
  return card.conflict && conflict?.id === card.conflict.id ? conflict : null;
};

/** The sheet an Effect lands on, or null for someone who only has a name. */
function sheetOf(uuid) {
  const actor = uuid ? fromUuidSync(uuid) : null;
  return actor?.system?.statuses ? actor : null;
}

/** A character's tags or an adversary's power tags, as { name, suppressed, path }. */
function tagsOf(actor) {
  const [group, ids] = actor.type === "character" ? ["tags", TAGS] : ["powerTags", Object.keys(actor.system.powerTags)];
  return ids.map(id => ({ ...actor.system[group][id], path: `system.${group}.${id}.suppressed` })).filter(({ name }) => name);
}

/** Restore works on harmful statuses only. */
const canLower = effect => status => effect !== "restore" || !status.helpful;

/** Say why Restore can't lower this status that far, or return null. */
function restoreProblem({ effect, target, name, level }) {
  const status = effect === "restore" && findNamed(sheetOf(target.uuid)?.system.statuses ?? [], name, canLower(effect));
  const problem = status && treatProblem(status, level);
  return problem ? say(`Treat.Stop.${problem}`) : null;
}

/* ---- What the card shows ---- */

/** An Effect in a few words, such as "Attack: wounded −2 on Bandit". */
function describe(effect) {
  const { effect: id, name, level, target, note, lasting } = effect;
  const text = {
    attack: () => say("Buy.Line.status", { status: `${name} ${signed(-level)}`, target: target.name }),
    enhance: () => say("Buy.Line.status", { status: `${name} ${signed(level)}`, target: target.name }),
    restore: () => say("Buy.Line.lower", { name, level, target: target.name }),
    weakenStatus: () => say("Buy.Line.lower", { name, level, target: target.name }),
    weakenCondition: () => say("Buy.Line.lowerCondition", { name, level }),
    suppress: () => say("Buy.Line.tag", { name, target: target.name }),
    disarm: () => say("Buy.Line.tag", { name, target: target.name }),
    truth: () => name,
    condition: () => `${name} ${level}`,
    tick: () => say("Buy.Line.tick", { name, level })
  }[id]?.() ?? note ?? "";
  const parts = [text, lasting && say("Buy.Line.lasting"), effect.ability && say("Buy.Line.ability", { ability: effect.ability })].filter(Boolean).join(", ");
  return `${say(`Buy.Name.${id}`)}${parts ? `: ${parts}` : ""}`;
}

/** The card's Effects, each with its cost and where it has got to. */
export function effectLines(card) {
  return (card.effects ?? []).map(effect => ({
    text: say("Buy.Line.cost", { effect: describe(effect), cost: effect.cost }),
    note: effect.result || say(`Buy.Status.${effect.status}`),
    gone: ["declined", "cancelled"].includes(effect.status),
    waiting: ["waiting", "offered", "resisting"].includes(effect.status)
  }));
}

/** Tell the GM what Apply will do, before they click it. */
function forecast({ effect, target, name, level, clock }) {
  const actor = target && sheetOf(target.uuid);
  if (target && !actor) return say("Buy.Forecast.noSheet", { name: target.name });
  if (["attack", "enhance"].includes(effect)) {
    const old = findNamed(actor.system.statuses, name, status => status.helpful === isHelpful(effect));
    return old ? say("Buy.Forecast.stacks", { status: statusName(old) }) : say("Buy.Forecast.new", { name: target.name });
  }
  if (["restore", "weakenStatus"].includes(effect) && !findNamed(actor.system.statuses, name, canLower(effect))) return say("Buy.Stop.noStatus", { name, target: target.name });
  if (effect === "restore") return restoreProblem({ effect, target, name, level }) ?? (recoveryOf(findNamed(actor.system.statuses, name, canLower(effect))) ? "" : say("Kind.Unknown"));
  if (["suppress", "disarm"].includes(effect) && !findNamed(tagsOf(actor), name)) return say("Buy.Forecast.noTag", { name, target: target.name });
  if (effect === "tick") return tickForecast({ clock, name, level });
  if (effect === "weakenCondition" && !findNamed(activeConditions(), name)) return say("Buy.Stop.noCondition", { name });
  if (effect === "condition") {
    const old = findNamed(activeConditions(), name);
    return old ? say("Buy.Forecast.stacks", { status: conditionName(old) }) : "";
  }
  return "";
}

/** What these do depends on the active scene. */
const SCENE_EFFECTS = ["condition", "weakenCondition"];

/** A card isn't drawn again when the active scene changes, so correct what it says Apply will do. */
export function watchSceneHints() {
  Hooks.on(SCENE_CHANGED, () => {
    for (const line of document.querySelectorAll("[data-scene-hint]")) {
      const effect = game.messages.get(line.dataset.message)?.flags?.[SYSTEM]?.card?.effects?.find(({ id }) => id === line.dataset.sceneHint);
      if (!effect) continue;
      line.textContent = forecast(effect);
      line.hidden = !line.textContent;
    }
  });
}

/** The buttons for each Effect that still needs an answer. "button" and "note" add to the card in "message". */
export function effectButtons(card, roller, { button, note, message }) {
  const { isGM } = game.user;
  for (const effect of card.effects ?? []) {
    const { id, status } = effect;
    const label = describe(effect);
    if (status === "waiting") {
      if (isGM) {
        note(label);
        const hint = forecast(effect);
        if (hint || SCENE_EFFECTS.includes(effect.effect)) {
          const line = note(hint);
          line.hidden = !hint;
          if (SCENE_EFFECTS.includes(effect.effect)) Object.assign(line.dataset, { sceneHint: id, message: message.id });
        }
        button(say("Buy.Apply"), () => ({ step: "applyEffect", id }));
        button(say("Buy.Change"), () => askEffect(card, roller, effect));
        button(say("Buy.Decline"), () => ({ step: "declineEffect", id }));
      } else if (owns(game.user, roller)) button(say("Buy.TakeBack", { effect: label }), () => ({ step: "declineEffect", id }));
    }
    const harm = { status: `${effect.name} ${signed(-effect.level)}`, name: effect.target?.name };
    const actor = sheetOf(effect.target?.uuid);
    if (status === "offered" && owns(game.user, actor)) {
      button(say("Buy.Accept", harm), () => ({ step: "acceptEffect", id }));
      const { name, level: tier, recovery, scope, ending } = effect;
      button(say("Resist.This", { harm: `${harm.status} (${harm.name})` }), () => openResist(actor, { kind: "status", name, tier, recovery, scope, ending }, { message: message.id, effect: id }));
    }
    // Some abilities send the harm to someone else, or stop it.
    if (isGM && ["offered", "resisting"].includes(status)) button(say("Buy.Cancel", harm), () => ({ step: "cancelEffect", id }));
  }
}

/** Which sides have an Effect waiting for the GM on the last volley's cards. */
export function sidesWaiting(conflict) {
  return SIDES.filter(side => {
    const card = game.messages.get(conflict.volley?.steps[side].roll?.message)?.flags?.[SYSTEM]?.card;
    return Boolean(card) && hasWaiting(card);
  });
}

/* ---- The window ---- */

/**
 * Who an Effect can land on: everyone in the running conflict, or else the characters and the tokens this person can see. The GM can
 * also pick any adversary.
 */
function targetChoices(roller) {
  const { isGM } = game.user;
  const choices = [];
  const add = (uuid, name, side = "") => choices.push({ uuid, name: freeName(name, choices), side });
  const known = uuid => choices.some(choice => choice.uuid === uuid);
  const conflict = getConflict();
  if (conflict) for (const side of SIDES) for (const { uuid, name } of conflict.sides[side].participants) add(uuid, name, side);
  if (roller && !known(roller.uuid)) add(roller.uuid, roller.name);
  if (!conflict || isGM) {
    const scene = canvas?.ready ? canvas.scene : game.scenes?.viewed;
    for (const token of scene?.tokens ?? []) {
      const seen = isGM || (!token.hidden && (token.object?.visible ?? true));
      if (seen && token.actor?.system?.statuses && !known(token.actor.uuid)) add(token.actor.uuid, token.name);
    }
    for (const actor of game.actors) {
      if ((actor.type === "character" ? isGM || actor.hasPlayerOwner : isGM) && !known(actor.uuid)) add(actor.uuid, actor.name);
    }
  }
  return choices;
}

/** The token this person has targeted, as a place in the list. A token dragged into a conflict is listed by its actor. */
function targetedChoice(choices) {
  const [token] = game.user.targets ?? [];
  if (!token?.actor) return -1;
  const exact = choices.findIndex(({ uuid }) => uuid === token.actor.uuid);
  return exact >= 0 ? exact : choices.findIndex(({ uuid }) => uuid && uuid === `Actor.${token.document.actorId}`);
}

/** Names the buyer can pick from. Players get suggestions only from sheets they can read. */
function suggestions(effect, { uuid } = {}) {
  if (effect === "weakenCondition" || effect === "condition") return activeConditions().map(({ name }) => ({ name, label: "" }));
  const actor = sheetOf(uuid);
  if (!actor?.testUserPermission(game.user, actor.type === "character" ? "OBSERVER" : "OWNER")) return [];
  if (["suppress", "disarm"].includes(effect)) return tagsOf(actor).filter(({ suppressed }) => !suppressed).map(({ name }) => ({ name, label: "" }));
  const kinds = { restore: status => !status.helpful, weakenStatus: () => true, attack: status => !status.helpful, enhance: status => status.helpful };
  return kinds[effect] ? actor.system.statuses.filter(kinds[effect]).map(status => ({ name: status.name, label: statusName(status) })) : [];
}

/** These Effects need something that is already there, so the window fills in the first one. */
const NEEDS_OLD = ["restore", "weakenStatus", "weakenCondition"];

/**
 * Ask what to buy. With "old", the GM changes an Effect that is waiting, and applies it with the new details.
 * Returns the request, or null if the window is closed.
 */
export async function askEffect(card, roller, old = null) {
  const { powerLeft } = resolveCard(card);
  const most = powerLeft + (old?.cost ?? 0);
  const choices = targetChoices(roller);
  // After treatment, the window starts on Restore for that patient.
  const plan = !old && card.treat && effectsFor(card).includes("restore") ? { effect: "restore", target: { uuid: card.treat.patient, name: card.treat.patientName }, name: card.treat.name } : null;
  if (plan && !choices.some(({ uuid }) => uuid === plan.target.uuid)) choices.push({ ...plan.target, side: "" });
  const targeted = targetedChoice(choices);
  const planned = plan && choices.findIndex(({ uuid }) => uuid === plan.target.uuid);
  const oldTarget = old?.target ? choices.findIndex(({ uuid, name }) => (old.target.uuid ? uuid === old.target.uuid : name === old.target.name)) : -1;
  const clocks = tickChoices(old?.clock);
  const ids = old ? [old.effect] : effectsFor(card);
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`systems/${SYSTEM}/templates/effect-window.hbs`, {
    ...(old ?? plan), recoveries: recoveryChoices(old?.recovery), discount: old?.discount ?? 0, level: old?.level ?? 1,
    otherTarget: old?.target && oldTarget < 0 ? old.target.name : "",
    effects: ids.map(id => ({ id, label: say(EFFECTS[id].fields.includes("level") ? "Buy.PriceEach" : "Buy.Price", { name: say(`Buy.Name.${id}`), cost: EFFECTS[id].price }), selected: id === plan?.effect })),
    targets: choices.map(({ name }, index) => ({ index, name })),
    clocks: clocks.map(({ id, label }, index) => ({ id, label, selected: old ? id === old.clock : index === 0 }))
  });
  const readAnswers = values => {
    const target = choices[values.target] ?? { uuid: "", name: values.otherTarget };
    return nameClock(readEffect({ ...values, target: { uuid: target.uuid, name: target.name } }));
  };
  let refresh = () => {};
  const watching = Hooks.on(SCENE_CHANGED, () => refresh());
  const answers = await DialogV2.input({
    classes: ["syntyche"],
    window: { title: say(old ? "Buy.ChangeTitle" : "Buy.Button") },
    position: { width: 480 },
    content,
    ok: { action: "ok", label: say(old ? "Buy.ApplyChanged" : "Buy.Confirm") },
    rejectClose: false,
    render: (event, dialog) => { refresh = watchEffect(dialog.element, { card, choices, clocks, targeted: planned ?? targeted, plan, oldTarget, old, most, readAnswers }); }
  });
  Hooks.off(SCENE_CHANGED, watching);
  if (!answers) return null;
  // Foundry leaves hidden, locked boxes out of the answers.
  return { step: old ? "applyEffect" : "buyEffect", id: old?.id, details: readAnswers({ effect: old?.effect, ...answers }) };
}

/** Show only the boxes the chosen Effect uses, keep the price up to date, and lock the button while something is missing. Returns the function that checks again. */
function watchEffect(element, { card, choices, clocks, targeted, plan, oldTarget, old, most, readAnswers }) {
  const box = name => element.querySelector(`[name=${name}]`);
  const [effect, target, name] = ["effect", "target", "name"].map(box);
  const names = element.querySelector("datalist");
  const button = element.querySelector("[data-action=ok]");
  let picked = Boolean(old); // Once someone picks a target, changing the Effect leaves it alone.
  let filled = ""; // The name this window filled in, which it can replace.
  const values = () => Object.fromEntries([...element.querySelectorAll("[name]")].map(input => [input.name, input.type === "checkbox" ? input.checked : input.value]));

  const chooseTarget = () => {
    if (picked) return;
    const self = choices.findIndex(({ uuid }) => uuid && uuid === card.actor);
    const mine = card.conflict?.side;
    const rival = mine ? choices.findIndex(({ side }) => side && side !== mine) : -1;
    const best = targeted >= 0 ? targeted : ["enhance", "restore"].includes(effect.value) ? self : rival;
    target.value = best >= 0 ? String(best) : "";
  };
  const update = () => {
    const { fields, ability } = EFFECTS[effect.value];
    const { discount } = values();
    const shown = {
      ...Object.fromEntries(fields.map(field => [field, true])),
      ability: (ability && Boolean(card.conflict) && !card.spell) || (fields.includes("discount") && Number(discount) > 0),
      otherTarget: fields.includes("target") && target.value === ""
    };
    // A clock from the list already has a name.
    const clock = fields.includes("clock") && clocks.find(({ id }) => id === box("clock").value);
    if (clock) shown.name = false;
    for (const row of element.querySelectorAll("[data-field]")) {
      row.hidden = !shown[row.dataset.field];
      for (const input of row.querySelectorAll("input, select")) input.disabled = row.hidden;
    }
    const label = key => say(`Buy.Label.${key}`);
    element.querySelector("[data-label=name]").textContent = label({
      truth: "truth", condition: "condition", weakenCondition: "condition", suppress: "tag", disarm: "tag", tick: "clockName"
    }[effect.value] ?? "status");
    element.querySelector("[data-label=level]").textContent = label({ condition: "rating", weakenCondition: "ratingLower", restore: "tierLower", weakenStatus: "tierLower", tick: "segments" }[effect.value] ?? "tier");
    element.querySelector("[data-label=note]").textContent = label({ discover: "question", extraFeat: "goal", disruptAction: "action" }[effect.value] ?? "note");
    box("level").max = clock ? clock.room : mostLevels(effect.value);
    element.querySelector(".hint").textContent = say(`Buy.Hint.${effect.value}`);

    const known = suggestions(effect.value, choices[target.value]);
    names.replaceChildren(...known.map(({ name: value, label: text }) => Object.assign(document.createElement("option"), { value, label: text })));
    if (name.value === filled) name.value = filled = NEEDS_OLD.includes(effect.value) ? known[0]?.name ?? "" : "";

    const details = readAnswers(values());
    const { problem, ...facts } = checkEffect(card, details, most, old?.id);
    element.querySelector(".cost").textContent = say("Buy.Cost", { cost: effectCost(details), most });
    // Only people who can read the target's sheet see its limits here. The GM's computer checks them again.
    const text = problem ? say(`Buy.Stop.${problem}`, facts) : known.length ? restoreProblem(details) : details.effect === "tick" ? tickProblem(details, !old) : null;
    const words = element.querySelector(".problem");
    words.textContent = text ?? "";
    words.hidden = !text;
    if (button) button.disabled = Boolean(text);
  };
  target.value = oldTarget >= 0 ? String(oldTarget) : "";
  target.addEventListener("change", () => { picked = true; });
  effect.addEventListener("change", chooseTarget);
  for (const input of element.querySelectorAll("[name]")) input.addEventListener(input.type === "text" || input.type === "number" ? "input" : "change", update);
  chooseTarget();
  update();
  if (plan) filled = plan.name;
  return update;
}

/** Ask first if Power would go to a complication or to Weal before anything is bought. */
export function confirmSkip() {
  return DialogV2.confirm({
    classes: ["syntyche"],
    window: { title: say("Buy.SkipTitle") },
    content: `<p>${say("Buy.SkipHint")}</p>`,
    rejectClose: false
  });
}

/* ---- Everything below runs on the GM's computer, from inside the line. ---- */

const stop = (problem, data) => ({ problem: say(`Buy.Stop.${problem}`, data) });

/**
 * Buy, apply, decline or accept an Effect.
 * @returns {Promise<{problem?: string, card?: object}>}  Words that explain the problem, or the changed card.
 */
export async function changeEffects(card, request, user, roller) {
  const next = structuredClone(card);
  next.effects ??= [];
  if (request.step === "buyEffect") return buyEffect(next, request, user, roller);
  const effect = next.effects.find(({ id }) => id === request.id);
  if (request.step === "acceptEffect") return acceptEffect(next, effect, user);
  if (request.step === "cancelEffect") {
    if (!user.isGM) return { problem: say("Stop.notYours") };
    if (!["offered", "resisting"].includes(effect?.status)) return { problem: say("Stop.closed") };
    effect.status = "cancelled";
    return { card: next };
  }
  if (effect?.status !== "waiting") return { problem: say("Stop.closed") };
  if (request.step === "declineEffect") {
    if (!user.isGM && !owns(user, roller)) return { problem: say("Stop.notYours") };
    Object.assign(effect, { status: "declined", result: user.isGM ? "" : say("Buy.Status.takenBack") });
    return { card: next };
  }
  if (!user.isGM) return { problem: say("Stop.notYours") };
  if (next.over === "cleared") return { problem: say("Stop.closed") };
  if (request.details) {
    // The GM can change the details, but not which Effect it is.
    const details = nameClock(readEffect({ ...request.details, effect: effect.effect }));
    const { problem, ...facts } = checkEffect(card, details, resolveCard(card).powerLeft + effect.cost, effect.id);
    if (problem) return stop(problem, facts);
    Object.assign(effect, details, facts);
  }
  return applyTo(next, effect);
}

/** Take the Power. The GM's own purchases apply at once, and everyone else's wait. */
async function buyEffect(next, { details: answers }, user, roller) {
  if (next.adversary ? !user.isGM : !owns(user, roller)) return { problem: say("Stop.notYours") };
  const { success, unstated, powerLeft } = resolveCard(next);
  if (!success || unstated.length || next.banked !== null || next.over === "cleared") return { problem: say("Stop.closed") };
  const details = nameClock(readEffect(answers ?? {}));
  const { problem, ...facts } = checkEffect(next, details, powerLeft);
  if (problem) return stop(problem, facts);
  const limit = details.effect === "tick" ? tickProblem(details, true) : restoreProblem(details);
  if (limit) return { problem: limit };
  if (["impede", "position"].includes(details.effect)) {
    const check = giveMarker(structuredClone(getConflict()), next.conflict, details.effect);
    if (check.problem) return stop(check.problem);
  }
  const effect = { id: foundry.utils.randomID(), ...details, ...facts, status: "waiting", result: "" };
  next.effects.push(effect);
  return user.isGM ? applyTo(next, effect) : { card: next };
}

/** Carry out an Effect, and note on the card what it did. */
async function applyTo(next, effect) {
  const { problem, status = "applied", result = "" } = await APPLY[effect.effect](effect, next);
  if (problem) return { problem };
  Object.assign(effect, { status, result });
  return { card: next };
}

const noted = () => ({ result: say("Buy.Result.noted") });
const byHand = target => ({ result: say("Buy.Result.byHand", { name: target.name }) });
const saveStatuses = (actor, statuses) => actor.update({ "system.statuses": statuses });
const six = (kind, entry) => (levelOf(entry.marks) === 6 && !entry.helpful ? ` ${say(`List.six.${kind}`)}` : "");

async function giveStatus(actor, { effect, name, recovery = "", scope, ending }, tier) {
  const helpful = isHelpful(effect);
  const incoming = { id: foundry.utils.randomID(), name, helpful, recovery, scope, ending, pool: "" };
  const { entry, entries } = addTracked(actor._source.system.statuses, incoming, tier, status => status.helpful === helpful);
  await saveStatuses(actor, entries);
  return { result: say("Buy.Result.now", { name: statusName(entry) }) + six("status", entry) };
}

async function lowerStatus({ effect, target, name, level }) {
  const actor = sheetOf(target.uuid);
  if (!actor) return byHand(target);
  const statuses = actor._source.system.statuses;
  const old = findNamed(statuses, name, canLower(effect));
  if (!old) return stop("noStatus", { name, target: target.name });
  const limit = restoreProblem({ effect, target, name, level });
  if (limit) return { problem: limit };
  const { entry, entries, healed } = effect === "restore" ? treat(statuses, old, level) : lowerTracked(statuses, old, level);
  await saveStatuses(actor, entries);
  return { result: (entry ? say("Buy.Result.now", { name: statusName(entry) }) : say("Buy.Result.gone", { name })) + (healed ? ` ${say("Treat.Healed")}` : "") };
}

/** Suppress a tag. Disarm's ends with the conflict, and Weaken's is unticked on the sheet when the scene ends. */
async function suppressTag({ effect, target, name }, card) {
  const conflict = conflictOf(card);
  if (effect === "disarm" && !conflict) return stop("conflictOver");
  const actor = sheetOf(target.uuid);
  const tag = actor && findNamed(tagsOf(actor), name);
  if (!tag) return byHand(target);
  if (tag.suppressed) return stop("alreadySuppressed", { name });
  await actor.update({ [tag.path]: true });
  if (effect === "disarm") {
    const next = structuredClone(conflict);
    (next.disarmed ??= []).push({ uuid: actor.uuid, path: tag.path });
    await saveConflict(next);
  }
  // The book also takes 1 Disposition if the tag added to the start (Running Syntyche §2).
  const checkStart = conflict && actor.type === "adversary" ? ` ${say("Buy.Result.startTag")}` : "";
  return { result: say(effect === "disarm" ? "Buy.Result.disarmed" : "Buy.Result.suppressed", { name }) + checkStart };
}

async function addMarker({ effect }, card) {
  const next = structuredClone(getConflict());
  const { problem } = giveMarker(next, card.conflict, effect);
  if (problem) return stop(problem);
  await saveConflict(next);
  return {};
}

const endingFor = ({ ending, lasting }) => ending || say(lasting ? "Buy.EndingLasting" : "Buy.EndingScene");

const APPLY = {
  attack({ target, ...details }) {
    const actor = sheetOf(target.uuid);
    if (!actor) return byHand(target);
    // A player can Resist harm before it's recorded.
    return actor.type === "character" ? { status: "offered" } : giveStatus(actor, details, details.level);
  },
  enhance({ target, ...details }) {
    const actor = sheetOf(target.uuid);
    return actor ? giveStatus(actor, details, details.level) : byHand(target);
  },
  restore: lowerStatus,
  weakenStatus: lowerStatus,
  async weakenCondition({ name, level }) {
    const { conditions } = getScene();
    const old = findNamed(conditions, name, appliesNow);
    if (!old) return stop("noCondition", { name });
    const { entry, entries } = lowerTracked(conditions, old, level);
    await saveScene({ conditions: entries });
    return { result: entry ? say("Buy.Result.now", { name: conditionName(entry) }) : say("Buy.Result.gone", { name }) };
  },
  suppress: suppressTag,
  disarm: suppressTag,
  impede: addMarker,
  position: addMarker,
  async truth({ name, scope, ...details }) {
    const { truths } = getScene();
    await saveScene({ truths: [...truths, { id: foundry.utils.randomID(), name, scope, ending: endingFor(details), scale: "scene", places: placesNow() }] });
    return { result: say("Buy.Result.scene") };
  },
  async condition({ name, scope, level, ...details }) {
    const incoming = { id: foundry.utils.randomID(), name, scope, ending: endingFor(details), places: placesNow() };
    const { entry, entries } = addTracked(getScene().conditions, incoming, level, appliesNow);
    await saveScene({ conditions: entries });
    return { result: say("Buy.Result.now", { name: conditionName(entry) }) + six("condition", entry) };
  },
  async disruptWoe() {
    const problem = await applyChange({ add: { woe: -1 } }, true);
    return problem ? stop("noWoe") : { result: say("Buy.Result.woe") };
  },
  disruptAction: noted,
  discover: noted,
  extraFeat: noted,
  tick: applyTick
};

async function acceptEffect(next, effect, user) {
  if (effect?.status !== "offered") return { problem: say("Stop.closed") };
  const actor = sheetOf(effect.target.uuid);
  if (!owns(user, actor)) return { problem: say("Stop.notYours") };
  const { result } = await giveStatus(actor, effect, effect.level);
  Object.assign(effect, { status: "applied", result });
  return { card: next };
}
