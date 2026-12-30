// The Resist window, and the buttons on a Resist chat card that pay for it.
import { SEVERITIES } from "./card-rules.mjs";
import { POOLS } from "./data-models.mjs";
import { findRunningDry, recoveryChoices, statusName } from "./lists.mjs";
import { armourTiers, clearable, edgeOf, harmLeft, payCost, readHarm, resistDice } from "./resist-rules.mjs";
import { askGM, warn } from "./shared-totals.mjs";
import { say, signed } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const TEMPLATES = `systems/${SYSTEM}/templates`;
export const START = `${SYSTEM}.startResist`;
export const PAY = `${SYSTEM}.payResist`;
const { renderTemplate } = foundry.applications.handlebars;

/* ---- Words the window and the card share ---- */

/** Harm in a few words, such as "wounded −3" or "Major complication: the bridge falls". */
export function harmName({ kind, name, tier, severity, text }) {
  if (kind === "status") return `${name} ${signed(-tier)}`;
  return say(`Severity.${severity}`) + (text ? `: ${text}` : "");
}

/** What a Resist does to the harm, whatever it rolls. */
export function changeName(harm, left) {
  if (harm.kind === "status") return left.tier ? say("Resist.StatusLeft", { status: harmName(harm), tier: signed(-left.tier) }) : say("Resist.StatusGone", { status: harmName(harm) });
  return left.severity ? say("Resist.ComplicationLeft", { severity: say(`Severity.${left.severity}`) }) : say("Resist.ComplicationGone");
}

/** The rows that name a running-dry status. If the pool already has one, only its track needs a mark. */
export function dryRows(actor, pool, tier = 1) {
  const old = findRunningDry(actor.system.statuses, pool);
  return old ? [{ name: "old", label: say("Resist.Worsens", { tier, status: statusName(old) }) }] : [
    { name: "name", label: say("Ask.Status"), text: true, value: say(`DryStatus.${pool}`) },
    { name: "recovery", label: say("Kind.Label"), options: recoveryChoices("depletion") },
    { name: "scope", label: say("List.Scope"), text: true },
    { name: "ending", label: say("List.Ending"), text: true, value: say("Ask.DryEnding") }
  ];
}

/* ---- The window ---- */

/**
 * Ask how to Resist, then roll. Nothing happens if the window is closed.
 * @param {object} actor
 * @param {object} [harm]     What the chat card says is coming. Leave it out for harm the GM imposes by hand.
 * @param {object} [source]   Where it is on that card: { message, effect } or { message, index }.
 */
export async function openResist(actor, harm = null, source = null) {
  // The roll and its card are made on the GM's computer.
  if (!game.users.activeGM) return void warn("SYNTYCHE.Totals.NoGM");
  const answers = await askResist(actor, harm, source);
  if (!answers) return;
  const mode = game.settings.get("core", "messageMode");
  const problem = await askGM(START, { ...answers, actor: actor.uuid, source, mode });
  if (problem) warn(problem);
}

function kindChoices(harm) {
  if (harm?.kind === "status") return null;
  const status = { value: "status", label: say("Resist.KindStatus") };
  if (harm) return [{ value: harm.severity, label: say(`Severity.${harm.severity}`) }, status];
  return [status, ...Object.keys(SEVERITIES).map(id => ({ value: id, label: say(`Severity.${id}`) }))];
}

/** Turn the window's answers into a request. A fixed status from a card has no boxes of its own. */
function readAnswers(harm, values) {
  return {
    pool: values.pool, edgeChange: Math.trunc(Number(values.edgeChange) || 0), extra: Math.max(0, Math.trunc(Number(values.extra) || 0)), armour: Boolean(values.armour),
    harm: harm?.kind === "status" ? harm : readHarm(values)
  };
}

async function askResist(actor, harm, source) {
  const { pools } = actor.system;
  const armour = armourTiers(actor.system.armour);
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/resist-window.hbs`, {
    harm: harm && harmName(harm),
    kinds: kindChoices(harm),
    recoveries: recoveryChoices(),
    pools: POOLS.map(id => ({ id, label: say("Resist.PoolChoice", { pool: say(`Pool.${id}`), use: say(`Resist.Use.${id}`) }) })),
    armour: armour && say("Resist.Armour", { armour })
  });
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: say("Resist.Title", { name: actor.name }) },
    position: { width: 480 },
    content,
    ok: { action: "ok", label: say("Resist.Roll"), icon: "fa-solid fa-dice" },
    rejectClose: false,
    render: (event, dialog) => {
      const { element } = dialog;
      const update = () => {
        const values = Object.fromEntries([...element.querySelectorAll("[name]")].map(input => [input.name, input.type === "checkbox" ? input.checked : input.value]));
        const request = readAnswers(harm, values);
        const isStatus = harm?.kind === "status" || values.kind === "status";
        for (const row of element.querySelectorAll("[data-for=status]")) {
          row.hidden = !isStatus;
          for (const input of row.querySelectorAll("input, select")) input.disabled = row.hidden;
        }
        const edge = edgeOf(actor.system, request.pool) + request.edgeChange;
        const heavy = edgeOf(actor.system, request.pool) !== pools[request.pool].edge;
        element.querySelector(".counted").textContent = [
          say("Resist.Dice", { dice: resistDice(edge), edge: signed(edge), points: pools[request.pool].value, pool: say(`Pool.${request.pool}`) }), heavy && say("Resist.Heavy")
        ].filter(Boolean).join(" ");
        element.querySelector(".cost").textContent = request.harm ? changeName(request.harm, harmLeft(request.harm, request.armour ? armour : 0, request.extra)) : "";
        const problem = element.querySelector(".problem");
        problem.hidden = Boolean(request.harm);
        problem.textContent = request.harm ? "" : say("Resist.NeedsHarm");
        element.querySelector("[data-action=ok]").disabled = !request.harm;
      };
      for (const input of element.querySelectorAll("[name]")) input.addEventListener(["text", "number"].includes(input.type) ? "input" : "change", update);
      update();
    }
  });
  return answers && readAnswers(harm, answers);
}

/* ---- The buttons on the card ---- */

async function ask(title, hint, rows, label) {
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/card-window.hbs`, { hint, rows });
  return foundry.applications.api.DialogV2.input({ classes: ["syntyche"], window: { title }, position: { width: 400 }, content, ok: { label }, rejectClose: false });
}

/** Ask for the running-dry status first, if paying from the pool causes one. */
async function askPool(actor, { pool, cost }) {
  const { dry } = payCost(actor.system.pools[pool].value, cost);
  if (!dry) return { method: "pool" };
  const name = say(`Pool.${pool}`);
  const answers = await ask(say("Resist.DryTitle", { pool: name }), say("Resist.DryHint", { pool: name, tier: dry }), dryRows(actor, pool, dry), say("Resist.DryButton"));
  return answers && { method: "pool", dry: { name: answers.name, recovery: answers.recovery, scope: answers.scope, ending: answers.ending } };
}

async function askAbility() {
  const answers = await ask(say("Resist.AbilityTitle"), say("Resist.AbilityHint"), [{ name: "ability", label: say("Resist.Ability"), text: true }], say("Resist.AbilityButton"));
  return answers && { method: "ability", ability: answers.ability };
}

async function askClear(actor) {
  const options = clearable(actor.system.statuses).map(status => ({ value: status.id, label: statusName(status) }));
  const answers = await ask(say("Resist.ClearTitle"), say("Resist.ClearHint"), [{ name: "clear", label: say("Ask.Status"), options }], say("Resist.ClearButton"));
  return answers && { method: "free", clear: answers.clear };
}

/** Add the ways to pay to a Resist card that is still open. Only the character's owners and the GM see them. */
export function addPayButtons(message, html) {
  const state = message?.flags?.[SYSTEM]?.resist;
  const place = html.querySelector(".syntyche-card");
  if (state?.status !== "open" || !place || !message.isContentVisible) return;
  const actor = fromUuidSync(state.actor);
  if (!actor?.testUserPermission(game.user, "OWNER")) return;
  const row = document.createElement("div");
  row.className = "actions";
  const button = (label, makeRequest) => {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.addEventListener("click", async () => {
      element.disabled = true;
      try {
        const request = await makeRequest();
        const problem = request && await askGM(PAY, { ...request, message: message.id });
        if (problem) warn(problem);
      } finally {
        element.disabled = false;
      }
    });
    row.append(element);
  };
  if (state.clears) {
    if (clearable(actor.system.statuses).length) button(say("Resist.Clear"), () => askClear(actor));
    button(say("Resist.ClearNone"), () => ({ method: "free" }));
  } else {
    const { dry } = payCost(actor.system.pools[state.pool].value, state.cost);
    button(say(dry ? "Resist.PayDry" : "Resist.Pay", { cost: state.cost, pool: say(`Pool.${state.pool}`), tier: dry }), () => askPool(actor, state));
    if (actor.system.tyche.value > 0) button(say("Resist.Harder"), () => ({ method: "tyche" }));
    button(say("Resist.FreeAbility"), askAbility);
  }
  place.append(row);
}
