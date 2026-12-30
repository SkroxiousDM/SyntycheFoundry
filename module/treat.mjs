// Treating a harmful status: the healer's window, the chat card that asks the GM, and the care a successful roll gives.
import { resolveCard } from "./card-rules.mjs";
import { cardData, onTreatmentCard } from "./card.mjs";
import { SIDES } from "./conflict-rules.mjs";
import { getConflict } from "./conflict-store.mjs";
import { SKILLS } from "./data-models.mjs";
import { atSix, isDying, isLastMoment, isMortal } from "./dying-rules.mjs";
import { applyDying } from "./dying.mjs";
import { inLine } from "./line.mjs";
import { recoveryChoices, statusName } from "./lists.mjs";
import { audience } from "./resist-pay.mjs";
import { rollSkill } from "./roll.mjs";
import { askGM, warn } from "./shared-totals.mjs";
import { levelOf, readRecovery, recoveryOf } from "./track-rules.mjs";
import { giveCare, treat, treatProblem } from "./treatment-rules.mjs";
import { say, signed } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const TEMPLATES = `systems/${SYSTEM}/templates`;
const REQUEST = `${SYSTEM}.treat`;
const MOST_TIERS = 5;
/** The ways that depend on an ability, an item, or a procedure the healer names. */
const NAMED = ["ability", "steady", "definitive"];
/** The ways that can lower a status by more than 1 tier. */
const TIERED = ["ability", "definitive"];
const { renderTemplate } = foundry.applications.handlebars;

export function registerTreat() {
  CONFIG.queries[REQUEST] = (request, { user } = {}) => inLine(() => STEPS[request.step]?.(request, user) ?? say("Stop.closed"));
  Hooks.on("renderChatMessageHTML", addTreatButtons);
  onTreatmentCard(careFromRoll);
}

const owns = (user, actor) => Boolean(user) && actor?.type === "character" && actor.testUserPermission(user, "OWNER");
const harmful = actor => actor.system.statuses.filter(({ helpful }) => !helpful);
const between = (value, least, most) => Math.min(most, Math.max(least, Math.trunc(Number(value) || 0)));

/** A status with the kind the healer gave it, if it didn't have one. */
const withKind = (status, kind) => (recoveryOf(status) ? status : { ...status, recovery: readRecovery(kind) });

/** The ways to treat a status. A Dying clock's injury has its own, and nobody who is Dying can Stabilise themselves (Core Rules §6.7). */
function waysFor(dying, status, isSelf) {
  if (!isMortal(dying, status)) return ["roll", "routine", "ability"];
  return isDying(dying) ? [...(isSelf ? [] : ["stabilise"]), "steady", "definitive"] : ["definitive"];
}

/** Say why this can't treat the status, or return null. Naming an ability is enough to lower Depletion. */
function problemFor(status, { way, tiers, pastLimit }, dying) {
  if (isMortal(dying, status)) {
    if (isLastMoment(dying)) return "last";
    if (!recoveryOf(status)) return "kind";
    return waysFor(dying, status, false).includes(way) ? null : "changed";
  }
  if (atSix(status)) return "six";
  if (["stabilise", "steady", "definitive"].includes(way)) return "changed";
  if (!recoveryOf(status)) return "kind";
  if (way === "roll") return null;
  return treatProblem(status, tiers, way === "ability" && (pastLimit || recoveryOf(status) === "depletion"));
}

/* ---- The window ---- */

/** The healer first, then every other character a player owns or this person can open. */
function patientsFor(healer) {
  const others = game.actors.filter(actor => actor.type === "character" && actor.uuid !== healer.uuid && (actor.hasPlayerOwner || actor.testUserPermission(game.user, "OBSERVER")));
  return [healer, ...others];
}

export async function openTreat(healer) {
  // Changes to the patient's sheet are saved by the GM's computer.
  if (!game.users.activeGM) return void warn("SYNTYCHE.Totals.NoGM");
  const patients = patientsFor(healer);
  if (!patients.some(actor => harmful(actor).length)) return void ui.notifications.info(say("Treat.Nobody"));
  const answers = await askTreat(healer, patients);
  if (!answers) return;
  if (["roll", "stabilise"].includes(answers.way)) return rollTreatment(healer, answers);
  const problem = await askGM(REQUEST, { ...answers, step: "ask", healer: healer.uuid, mode: game.settings.get("core", "messageMode") });
  if (problem) warn(problem);
}

/** Turn the window's answers into a request. */
function readAnswers(patients, values) {
  const patient = patients[values.patient] ?? patients[0];
  const status = harmful(patient).find(({ id }) => id === values.status);
  const { way } = values;
  return {
    patient: patient.uuid, status: status?.id ?? "", kind: readRecovery(values.kind), way, skill: way === "stabilise" ? "medicine" : values.skill,
    ability: String(values.ability ?? "").trim(), pastLimit: Boolean(values.pastLimit),
    tiers: TIERED.includes(way) ? between(values.tiers, 1, MOST_TIERS) : 1, careOnly: Boolean(values.careOnly)
  };
}

const inConflict = ({ uuid }) => {
  const conflict = getConflict();
  return Boolean(conflict) && SIDES.some(side => conflict.sides[side].participants.some(person => person.uuid === uuid));
};

async function askTreat(healer, patients) {
  const { skills } = healer.system;
  const inDanger = patients.findIndex(actor => actor !== healer && isDying(actor.system.dying));
  const start = inDanger > 0 ? inDanger : Math.max(0, patients.findIndex(actor => harmful(actor).length));
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/treat-window.hbs`, {
    conflict: inConflict(healer) && say("Treat.InConflict"),
    patients: patients.map(({ name }, index) => ({ value: index, label: index ? name : say("Treat.Self", { name }), selected: index === start })),
    kinds: recoveryChoices(),
    skills: Object.keys(SKILLS).sort((one, other) => (other === "medicine") - (one === "medicine")).map(id => ({ value: id, label: `${say(`Skill.${id}`)} ${signed(skills[id])}` })),
    most: MOST_TIERS
  });
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: say("Treat.Title", { name: healer.name }) },
    position: { width: 480 },
    content,
    ok: { action: "ok", label: say("Treat.Next") },
    rejectClose: false,
    render: (event, { element }) => watchTreat(element, healer, patients)
  });
  return answers && readAnswers(patients, answers);
}

/** List the patient's statuses, show only the boxes this way needs, and lock the button while something is missing. */
function watchTreat(element, healer, patients) {
  const box = name => element.querySelector(`[name=${name}]`);
  const list = (name, choices) => box(name).replaceChildren(...choices.map(([value, textContent]) => Object.assign(document.createElement("option"), { value, textContent })));
  let ways = "";
  const listWays = () => {
    const patient = patients[box("patient").value];
    const next = waysFor(patient.system.dying, harmful(patient).find(({ id }) => id === box("status").value), patient === healer);
    if (ways !== next.join()) list("way", next.map(id => [id, say(`Treat.Way.${id}`)]));
    ways = next.join();
  };
  const listStatuses = () => {
    const patient = patients[box("patient").value];
    const { dying } = patient.system;
    const statuses = harmful(patient);
    list("status", statuses.map(status => [status.id, statusName(status)]));
    // Start on the injury that is killing them.
    if (isDying(dying) && statuses.some(({ id }) => id === dying.status)) box("status").value = dying.status;
    listWays();
  };
  const update = () => {
    const values = Object.fromEntries([...element.querySelectorAll("[name]")].map(input => [input.name, input.type === "checkbox" ? input.checked : input.value]));
    const request = readAnswers(patients, values);
    const patient = patients[values.patient];
    const saved = harmful(patient).find(({ id }) => id === request.status);
    const status = saved && withKind(saved, request.kind);
    const kind = status && recoveryOf(status);
    const isAbility = request.way === "ability";
    const { dying } = patient.system;
    const isNamed = NAMED.includes(request.way);
    const shown = {
      kind: Boolean(saved) && !recoveryOf(saved), skill: ["roll", "routine"].includes(request.way), ability: isNamed, tiers: TIERED.includes(request.way),
      pastLimit: isAbility && kind === "injury", careOnly: request.way === "routine" && game.user.isGM
    };
    for (const row of element.querySelectorAll("[data-for]")) {
      row.hidden = !shown[row.dataset.for];
      for (const input of row.querySelectorAll("input, select")) input.disabled = row.hidden;
    }
    element.querySelector("[data-hint=kind]").textContent = saved && isMortal(dying, saved) ? say(`Treat.Mortal.${dying.state}`, { marks: dying.marks }) : kind ? say(`Treat.Hint.${kind}`) : "";
    element.querySelector("[data-hint=way]").textContent = say(`Treat.WayHint.${request.way === "routine" && game.user.isGM ? "routineGM" : request.way}`);

    let problem = !status ? "nothing" : problemFor(status, request, dying);
    // Routine care that can't lower the tier can still be given as care.
    const careOnly = request.way === "routine" && ["treated", "depletion"].includes(problem);
    if (careOnly) problem = null;
    if (!problem && isNamed && !request.ability) problem = "ability";
    element.querySelector(".cost").textContent = careOnly ? say("Treat.CareOnlyNote") : "";
    const words = element.querySelector(".problem");
    words.hidden = !problem;
    words.textContent = problem ? say(`Treat.Stop.${problem}`) : "";
    element.querySelector("[data-action=ok]").disabled = Boolean(problem);
  };
  box("patient").addEventListener("change", listStatuses);
  box("status").addEventListener("change", listWays);
  for (const input of element.querySelectorAll("[name]")) input.addEventListener(["text", "number"].includes(input.type) ? "input" : "change", update);
  listStatuses();
  update();
}

/** Open the normal roll window. The card remembers the patient, so it can give care and offer Restore. */
async function rollTreatment(healer, { patient, status: id, kind, skill, way }, from = null) {
  const actor = fromUuidSync(patient);
  const saved = actor && harmful(actor).find(status => status.id === id);
  if (!saved || !(skill in SKILLS)) return void warn(say("Treat.Gone"));
  const status = withKind(saved, kind);
  const stabilise = way === "stabilise";
  const about = {
    patient, patientName: actor.name, status: id, name: status.name, kind: recoveryOf(status), cared: false, stabilise,
    note: say(stabilise ? "Treat.Stabilising" : "Treat.Rolling", { patient: actor.name, status: statusName(status), kind: say(`Kind.${recoveryOf(status)}`) })
  };
  // Stabilise is Hard 18 (Core Rules §6.7). Restore can't lower the injury, so it doesn't start chosen.
  if (stabilise) Object.assign(about, { name: "", difficulty: "hard" });
  const message = await rollSkill(healer, skill, null, about);
  if (!message) return;
  const problem = await askGM(REQUEST, { step: "rolled", message: message.id, from });
  if (problem) warn(problem);
}

/* ---- The buttons on the card ---- */

function addTreatButtons(message, html) {
  const state = message?.flags?.[SYSTEM]?.treat;
  const place = html.querySelector(".syntyche-card");
  if (!state || !["open", "roll"].includes(state.status) || !place || !message.isContentVisible) return;
  const row = document.createElement("div");
  row.className = "actions";
  const button = (label, run) => {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.addEventListener("click", async () => {
      element.disabled = true;
      try {
        await run();
      } finally {
        element.disabled = false;
      }
    });
    row.append(element);
  };
  const answer = choice => async () => {
    const problem = await askGM(REQUEST, { step: "answer", message: message.id, choice });
    if (problem) warn(problem);
  };
  const healer = fromUuidSync(state.healer);
  if (state.status === "roll") {
    if (owns(game.user, healer)) button(say("Treat.RollNow", { skill: say(`Skill.${state.skill}`) }), () => rollTreatment(healer, { ...state, status: state.id }, message.id));
  } else if (game.user.isGM) {
    const patient = fromUuidSync(state.patient);
    const saved = patient && harmful(patient).find(({ id }) => id === state.id);
    const problem = saved ? problemFor(withKind(saved, state.kind), state, patient.system.dying) : "gone";
    if (problem) {
      const note = document.createElement("small");
      note.textContent = say(problem === "gone" ? "Treat.Gone" : `Treat.Stop.${problem}`);
      row.append(note);
    }
    if (state.way === "routine") {
      if (!problem) button(say("Treat.Lower"), answer("lower"));
      if (saved) button(say("Treat.CareOnly"), answer("care"));
      button(say("Treat.NeedsRoll"), answer("roll"));
    } else {
      if (!problem) button(say("Treat.Apply"), answer("lower"));
      button(say("Treat.Refuse"), answer("refuse"));
    }
  }
  if (row.childElementCount) place.append(row);
}

/* ---- Everything below runs on the GM's computer, one job at a time. ---- */

const STEPS = { ask, answer, rolled };

async function treatData(state) {
  const METHODS = { ability: "Treat.WithAbility", steady: "Treat.WithSteady", definitive: "Treat.WithDefinitive" };
  const { way, healerName, patientName, statusText, kind, skill, ability, tiers, status, lines } = state;
  const content = await renderTemplate(`${TEMPLATES}/treat-card.hbs`, {
    heading: say(state.healer === state.patient ? "Treat.CardSelf" : "Treat.CardTitle", { healer: healerName, patient: patientName }),
    about: `${statusText} (${say(`Kind.${kind}`)})`,
    method: METHODS[way] ? say(METHODS[way], { ability, tiers }) : say("Treat.WithSkill", { skill: say(`Skill.${skill}`) }),
    pastLimit: way === "ability" && state.pastLimit && kind === "injury" && say("Treat.PastLimit"),
    hint: kind === "affliction" && say("Treat.Hint.affliction"),
    waiting: status === "open" && say("Treat.Waiting"),
    lines
  });
  return { content, flags: { [SYSTEM]: { treat: state } } };
}

/** Post the healer's request. The GM's own treatment is applied at once. */
async function ask(request, user) {
  const [healer, patient] = [request.healer, request.patient].map(uuid => fromUuidSync(uuid));
  if (!owns(user, healer) || patient?.type !== "character") return say("Stop.notYours");
  const saved = harmful(patient).find(({ id }) => id === request.status);
  if (!saved) return say("Treat.Gone");
  const status = withKind(saved, request.kind);
  const isAbility = request.way === "ability";
  const isNamed = NAMED.includes(request.way);
  if (!isNamed && !(request.way === "routine" && request.skill in SKILLS)) return say("Stop.closed");
  const ability = String(request.ability ?? "").trim();
  if (isNamed && !ability) return say("Treat.Stop.ability");
  const state = {
    healer: healer.uuid, healerName: healer.name, patient: patient.uuid, patientName: patient.name, id: saved.id, statusText: statusName(status), kind: recoveryOf(status),
    way: request.way, skill: isNamed ? "" : request.skill, ability, tiers: TIERED.includes(request.way) ? between(request.tiers, 1, MOST_TIERS) : 1, pastLimit: isAbility && Boolean(request.pastLimit),
    status: "open", lines: []
  };
  const problem = problemFor(status, state, patient.system.dying);
  if (problem && (isNamed || ["six", "kind", "last", "changed"].includes(problem))) return say(`Treat.Stop.${problem}`);
  if (user.isGM) {
    const stopped = await carryOut(state, problem || request.careOnly ? "care" : "lower");
    if (stopped) return stopped;
  }
  const ChatMessage = getDocumentClass("ChatMessage");
  await ChatMessage.create({ author: user.id, speaker: ChatMessage.getSpeaker({ actor: healer }), whisper: audience(null, request.mode, user), ...await treatData(state) });
  return null;
}

/** The GM's answer to a request. */
async function answer({ message: id, choice }, user) {
  const message = game.messages.get(id);
  const saved = message?.flags?.[SYSTEM]?.treat;
  if (!user?.isGM) return say("Stop.notYours");
  if (saved?.status !== "open") return say("Stop.closed");
  const state = structuredClone(saved);
  const choices = state.way === "routine" ? ["lower", "care", "roll"] : ["lower", "refuse"];
  if (!choices.includes(choice)) return say("Stop.closed");
  if (choice === "roll") Object.assign(state, { status: "roll", lines: [say("Treat.RollAsked")] });
  else if (choice === "refuse") Object.assign(state, { status: "done", lines: [say("Treat.Refused")] });
  else {
    const problem = await carryOut(state, choice);
    if (problem) return problem;
  }
  await message.update(await treatData(state));
  return null;
}

/** Lower the status or give care, and close the request. Returns null, or the words that explain the problem. */
async function carryOut(state, choice) {
  const actor = fromUuidSync(state.patient);
  const { statuses, status } = findSaved(actor, state.id, state.kind);
  if (!status) return say("Treat.Gone");
  const isCare = choice === "care";
  const problem = problemFor(status, state, actor.system.dying);
  if (problem && !(isCare && ["treated", "depletion"].includes(problem))) return say(`Treat.Stop.${problem}`);
  if (state.way === "steady") {
    const stopped = await applyDying(actor, { type: "stabilise" });
    if (stopped) return stopped;
    Object.assign(state, { status: "done", lines: [say("Treat.Stable", { patient: actor.name })] });
    return null;
  }
  const definitive = state.way === "definitive";
  const { entry, entries, healed } = isCare ? giveCare(statuses, status) : treat(statuses, status, state.tiers, definitive || (state.way === "ability" && (state.pastLimit || recoveryOf(status) === "depletion")));
  if (definitive) {
    const stopped = await applyDying(actor, { type: "clear" }, { "system.statuses": entries });
    if (stopped) return stopped;
  } else await actor.update({ "system.statuses": entries });
  state.status = "done";
  state.lines = [
    isCare ? "" : entry ? say("Buy.Result.now", { name: statusName(entry) }) : say("Buy.Result.gone", { name: status.name }),
    healed && say("Treat.Healed"),
    isCare && say(careNote(status))
  ].filter(Boolean);
  return null;
}

/** The saved list, with the healer's kind filled in if the status had none, and the status itself. */
function findSaved(actor, id, kind) {
  const list = actor?._source.system.statuses ?? [];
  const old = list.find(status => status.id === id && !status.helpful);
  const status = old && withKind(old, kind);
  return { status, statuses: list.map(other => (other === old ? status : other)) };
}

const careNote = status => (recoveryOf(status) === "injury" ? "Treat.Cared" : "Treat.CaredOther");

/** A treatment roll has been posted. Give its care if it succeeded, and close the request that asked for it. */
async function rolled({ message: id, from }, user) {
  const message = game.messages.get(id);
  const saved = message?.flags?.[SYSTEM]?.card;
  if (!saved?.treat || !owns(user, fromUuidSync(saved.actor))) return say("Stop.closed");
  const card = structuredClone(saved);
  await careFromRoll(card);
  if (card.treat.cared) await message.update(await cardData(card));
  const asked = from && game.messages.get(from);
  const state = structuredClone(asked?.flags?.[SYSTEM]?.treat ?? null);
  if (state?.status === "roll" && state.healer === saved.actor) await asked.update(await treatData({ ...state, status: "done", lines: [say("Treat.Rolled")] }));
  return null;
}

/** Give care the first time a treatment roll's card is a success. Changes the card in place. */
async function careFromRoll(card) {
  const about = card.treat;
  if (about.cared || !resolveCard(card).success) return;
  const actor = fromUuidSync(about.patient);
  const { statuses, status } = findSaved(actor, about.status, about.kind);
  about.cared = true;
  if (about.stabilise) {
    const works = isMortal(actor?.system.dying, status) && !await applyDying(actor, { type: "stabilise" });
    about.note += ` ${works ? say("Treat.Stable", { patient: actor.name }) : say("Treat.Gone")}`;
  } else if (!status || levelOf(status.marks) === 6) about.note += ` ${say("Treat.Gone")}`;
  else {
    await actor.update({ "system.statuses": giveCare(statuses, status).entries });
    about.note += ` ${say(careNote(status))}`;
  }
}
