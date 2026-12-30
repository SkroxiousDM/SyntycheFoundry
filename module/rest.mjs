// The Rest button: the roll, the window that splits the recovered points, the Fourth rest, and the GM's New day.
import { getConflict } from "./conflict-store.mjs";
import { SIDES } from "./conflict-rules.mjs";
import { POOLS } from "./data-models.mjs";
import { statusName } from "./lists.mjs";
import { POINTS_PER_TIER, RESTS, isDry, missing, nextRest, planFourth, planSplit, restPoints, splitCost } from "./rest-rules.mjs";
import { warn } from "./shared-totals.mjs";
import { levelOf } from "./track-rules.mjs";
import { say } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const TEMPLATES = `systems/${SYSTEM}/templates`;
const { renderTemplate } = foundry.applications.handlebars;
const { DialogV2 } = foundry.applications.api;

/** Characters with a rest window open on this computer, so a double click can't roll twice. */
const busy = new Set();

/** Take the next rest, or go back to a roll whose points haven't been split yet. */
export async function takeRest(actor) {
  if (busy.has(actor.uuid)) return;
  busy.add(actor.uuid);
  try {
    if (actor.system.rest.points || await startRest(actor)) await splitPoints(actor);
  } finally {
    busy.delete(actor.uuid);
  }
}

/** The lines that remind the player of rules the system leaves to the table. */
function reminders(actor, rest) {
  const conflict = getConflict();
  const inConflict = conflict && SIDES.some(side => conflict.sides[side].participants.some(({ uuid }) => uuid === actor.uuid));
  return [
    rest === "first" && inConflict && say("Rest.ActionCost"),
    actor.system.statuses.some(({ helpful, marks }) => !helpful && levelOf(marks) === 6) && say("Rest.TierSix")
  ].filter(Boolean);
}

/** Ask, then roll. Returns true if there are points to split. */
async function startRest(actor) {
  const { taken } = actor.system.rest;
  const rest = nextRest(taken);
  const isFourth = rest === "fourth";
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/rest-window.hbs`, {
    text: say(`Rest.Text.${rest}`), isFourth, reminders: reminders(actor, rest),
    dry: isFourth ? actor.system.statuses.filter(isDry).map(status => ({ id: status.id, label: statusName(status) })) : []
  });
  const answers = await DialogV2.input({
    classes: ["syntyche"],
    window: { title: say("Rest.Title", { rest: say(`Rest.Name.${rest}`), name: actor.name }) },
    position: { width: 420 },
    content,
    ok: { label: say(isFourth ? "Rest.Finish" : "Rest.Roll") },
    rejectClose: false
  });
  if (!answers) return false;
  // A new day, or a rest taken on another computer, can change this while the window is open.
  if (actor.system.rest.taken !== taken || actor.system.rest.points) {
    warn(say("Rest.Changed"));
    return false;
  }
  if (isFourth) {
    await finishFourth(actor, actor.system.statuses.filter(({ id }) => answers[`ended-${id}`]).map(({ id }) => id));
    return false;
  }
  const roll = await new Roll("1d12").evaluate();
  const points = restPoints(roll.total, rest, Boolean(answers.quick));
  const card = { name: actor.name, rest, result: say(answers.quick ? "Rest.ResultQuick" : "Rest.Result", { die: roll.total, points }), lines: [], open: true };
  // Saved before anything else can go wrong, so closing the window can't give another roll.
  await actor.update({ "system.rest.points": points, "system.rest.message": "" });
  const message = await post(actor, card, { rolls: [roll], sound: CONFIG.sounds.dice });
  if (message) await actor.update({ "system.rest.message": message.id });
  return true;
}

async function cardFor(card) {
  const content = await renderTemplate(`${TEMPLATES}/rest-card.hbs`, { ...card, heading: say("Rest.Title", { rest: say(`Rest.Name.${card.rest}`), name: card.name }) });
  return { content, flags: { [SYSTEM]: { rest: card } } };
}

async function post(actor, card, extra = {}) {
  const ChatMessage = getDocumentClass("ChatMessage");
  const mode = game.settings.get("core", "messageMode");
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), ...await cardFor(card), ...extra }, { messageMode: mode === "ic" ? "public" : mode });
}

/* ---- Splitting the points ---- */

/** Turn the window's answers into a split. An empty box counts as 0. */
function readSplit(actor, values) {
  const read = name => Number(values[name] || 0);
  return {
    pools: Object.fromEntries(POOLS.map(id => [id, read(`pool-${id}`)])),
    tiers: Object.fromEntries(actor.system.statuses.filter(isDry).map(({ id }) => [id, read(`dry-${id}`)]))
  };
}

async function splitPoints(actor) {
  const { points, taken, message } = actor.system.rest;
  const rest = nextRest(taken);
  const { pools, statuses } = actor.system;
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/rest-split.hbs`, {
    points: say("Rest.Points", { points }),
    pools: POOLS.map(id => ({ id, label: say("Rest.PoolRow", { pool: say(`Pool.${id}`), value: pools[id].value, max: pools[id].max }), most: Math.min(points, missing(pools[id])) })),
    dry: statuses.filter(isDry).map(status => ({ id: status.id, label: statusName(status), most: Math.min(Math.floor(points / POINTS_PER_TIER), levelOf(status.marks)) }))
  });
  const answers = await DialogV2.input({
    classes: ["syntyche"],
    window: { title: say("Rest.SplitTitle", { rest: say(`Rest.Name.${rest}`), name: actor.name }) },
    position: { width: 420 },
    content,
    ok: { action: "ok", label: say("Rest.Confirm") },
    rejectClose: false,
    render: (event, { element }) => {
      const inputs = [...element.querySelectorAll("[name]")];
      const update = () => {
        const split = readSplit(actor, Object.fromEntries(inputs.map(input => [input.name, input.value])));
        const { problem } = planSplit(actor.system, split, points);
        const left = points - splitCost(split);
        element.querySelector(".cost").textContent = problem ? "" : say(left ? "Rest.Left" : "Rest.AllUsed", { points: left });
        const words = element.querySelector(".problem");
        words.hidden = !problem;
        words.textContent = problem ? say(`Rest.Problem.${problem}`, { points }) : "";
        element.querySelector("[data-action=ok]").disabled = Boolean(problem);
      };
      for (const input of inputs) input.addEventListener("input", update);
      update();
    }
  });
  if (!answers) return;
  const now = actor.system.rest;
  if (now.points !== points || now.taken !== taken || now.message !== message) return void warn(say("Rest.Changed"));
  const split = readSplit(actor, answers);
  const plan = planSplit(actor._source.system, split, points);
  if (plan.problem) return void warn(say(`Rest.Problem.${plan.problem}`, { points }));
  const lines = describeChanges(actor, plan);
  const left = points - splitCost(split);
  if (left) lines.push(say("Rest.Lost", { points: left }));
  await save(actor, plan, taken + 1);

  const old = game.messages.get(message);
  const card = old?.flags?.[SYSTEM]?.rest;
  if (card && old.canUserModify(game.user, "update")) await old.update(await cardFor({ ...card, lines, open: false }));
  else await post(actor, { name: actor.name, rest, result: "", lines, open: false });
}

/** Say what a plan changes, before it's saved. */
function describeChanges(actor, plan) {
  const { pools, statuses } = actor._source.system;
  return [
    ...Object.entries(plan.pools).map(([id, value]) => say("Rest.PoolNow", { pool: say(`Pool.${id}`), from: pools[id].value, to: value })),
    ...statuses.filter(isDry).flatMap(old => {
      const now = plan.statuses.find(({ id }) => id === old.id);
      if (!now) return [say("Rest.DryGone", { status: statusName(old) })];
      return levelOf(now.marks) === levelOf(old.marks) ? [] : [say("Rest.DryNow", { from: statusName(old), to: statusName(now) })];
    })
  ];
}

function save(actor, { pools, statuses }, taken) {
  return actor.update({
    ...Object.fromEntries(Object.entries(pools).map(([id, value]) => [`system.pools.${id}.value`, value])),
    "system.statuses": statuses, "system.rest.taken": taken, "system.rest.points": 0, "system.rest.message": ""
  });
}

async function finishFourth(actor, ended) {
  const plan = planFourth(actor._source.system, ended);
  const lines = [say("Rest.Full"), ...describeChanges(actor, { ...plan, pools: {} }), say("Rest.CycleOver")];
  await save(actor, plan, 0);
  await post(actor, { name: actor.name, rest: RESTS.at(-1), result: "", lines, open: false });
}

/* ---- New day ---- */

/** Start every character's rest cycle again. The GM decides when a new day begins. */
export async function newDay() {
  if (!game.user.isGM) return;
  const sure = await DialogV2.confirm({
    classes: ["syntyche"],
    window: { title: say("Tracker.NewDay") },
    content: `<p>${say("Rest.NewDayHint")}</p>`,
    rejectClose: false
  });
  if (!sure) return;
  for (const actor of game.actors.filter(({ type }) => type === "character")) {
    const { taken, points } = actor.system.rest;
    if (taken || points) await actor.update({ "system.rest.taken": 0, "system.rest.points": 0, "system.rest.message": "" });
  }
  ui.notifications.info(say("Rest.NewDayDone"));
}
