// The Oracle (Optional Module I): its switch, the window for asking, and the chat card. The rules are in oracle-rules.mjs.
// The asking player's own computer rolls, pays and changes the card, so none of this needs a GM to be logged in.
import { rollDice } from "./card.mjs";
import { INVOKE_BONUS, LIKELIHOODS, MAX_TEXT, chanceOfYes, openChoices, readAnswer, tidyClause, tidyQuestion, tidyReason } from "./oracle-rules.mjs";
import { addTruth } from "./scene-list.mjs";
import { say, signed } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const SETTING = "oracle";
const TEMPLATES = `systems/${SYSTEM}/templates`;
const { renderTemplate } = foundry.applications.handlebars;

/** Runs on every screen when the GM turns the Oracle on or off. */
export const ORACLE_CHANGED = `${SYSTEM}.oracleChanged`;

export const oracleOn = () => game.settings.get(SYSTEM, SETTING) === true;

export function registerOracle() {
  game.settings.register(SYSTEM, SETTING, {
    name: "SYNTYCHE.Oracle.Setting",
    hint: "SYNTYCHE.Oracle.SettingHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      // Cards already in chat stay, but their buttons come and go with the switch.
      for (const row of document.querySelectorAll(".oracle-actions")) row.hidden = !oracleOn();
      Hooks.callAll(ORACLE_CHANGED);
    }
  });
  Hooks.on("renderChatMessageHTML", addButtons);
}

const warn = key => void ui.notifications.warn(say(key));
const isMine = actor => actor?.type === "character" && actor.testUserPermission(game.user, "OWNER");

/** Open a small window. Its button stays locked until the named box has something in it. */
async function ask({ title, button, required, ...context }) {
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/oracle-window.hbs`, { ...context, max: MAX_TEXT });
  return foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title },
    position: { width: 440 },
    content,
    ok: { action: "ok", label: button },
    rejectClose: false,
    render: (event, { element }) => {
      const input = element.querySelector(`[name=${required}]`);
      const ok = element.querySelector("[data-action=ok]");
      const update = () => { if (ok) ok.disabled = !input.value.trim(); };
      input.addEventListener("input", update);
      update();
    }
  });
}

/* ---- Asking ---- */

let asking = false;

export async function openOracle() {
  if (asking || !oracleOn()) return;
  asking = true; // A second click can't open a second window.
  try {
    // The GM asks on the world's behalf, so the GM's question belongs to no character.
    const { isGM } = game.user;
    const characters = isGM ? [] : game.actors.filter(isMine);
    const answers = await ask({
      title: say("Oracle.Title"), button: say("Oracle.Roll"), required: "question",
      hints: [say("Oracle.When"), say("Oracle.Limits"), say("Oracle.Judge")],
      fields: [
        { name: "question", label: say("Oracle.Question"), text: true },
        { name: "likelihood", label: say("Oracle.Likelihood"), options: Object.entries(LIKELIHOODS).map(([id, target]) => ({
          value: id, selected: id === "even", label: say("Oracle.Choice", { name: say(`Oracle.Likelihoods.${id}`), target, chance: Math.round(chanceOfYes(id) * 100) })
        })) },
        ...(characters.length > 1 ? [{ name: "actor", label: say("Oracle.Asker"), options: characters.map(({ id, name }) => ({ value: id, label: name, selected: id === game.user.character?.id })) }] : [])
      ]
    });
    const question = answers && tidyQuestion(answers.question);
    if (!question) return;
    if (!oracleOn()) return warn("Oracle.Off");
    const actor = characters.length > 1 ? characters.find(({ id }) => id === answers.actor) : characters[0];
    await postQuestion(question, answers.likelihood in LIKELIHOODS ? answers.likelihood : "even", actor);
  } finally {
    asking = false;
  }
}

/** Roll 2d12 with nothing added. */
async function rollOracle(options) {
  const { rolls, dice } = await rollDice({ bonusDice: 0, modifier: 0, risky: 0 }, options);
  return { rolls, dice: { complication: dice.complication, other: dice.others[0] } };
}

async function postQuestion(question, likelihood, actor) {
  const { rolls, dice } = await rollOracle();
  const { isGM, name } = game.user;
  const card = {
    question, likelihood, dice,
    bonus: 0, // An Invoke can make this 2.
    byGM: isGM,
    actor: actor?.uuid ?? "", // The character who can pay for an Invoke.
    invoke: "", // What the Invoke did, in words.
    clause: "", // The words after "and" or "but".
    truth: false // Whether the GM has saved it as a Truth.
  };
  const ChatMessage = getDocumentClass("ChatMessage");
  const speaker = ChatMessage.getSpeaker(actor ? { actor } : { alias: isGM ? say("Oracle.GM") : name });
  return ChatMessage.create({ speaker, ...await cardData(card), rolls, sound: CONFIG.sounds.dice }, { messageMode: "public" });
}

/* ---- The card ---- */

/** What the chat message saves: the card's HTML, and the facts it was made from. */
async function cardData(card) {
  const { target, total, success, outcome, rider } = readAnswer(card);
  const answer = say(`Oracle.Answer.${outcome}`);
  const content = await renderTemplate(`${TEMPLATES}/oracle-card.hbs`, {
    ...card, total, success, answer,
    needs: say("Oracle.Needs", { name: say(`Oracle.Likelihoods.${card.likelihood}`), target }),
    bonus: card.bonus ? `${say("Card.Invoke")} ${signed(card.bonus)}` : "",
    meaning: say(`Oracle.Meaning.${outcome}`),
    clause: card.clause && fullAnswer(card),
    waiting: rider && !card.clause ? say(`Oracle.Waiting.${rider}`) : ""
  });
  return { content, flags: { [SYSTEM]: { oracle: card } } };
}

/** The answer in full, such as "Yes, but he wants a favour later". */
function fullAnswer(card) {
  const answer = say(`Oracle.Answer.${readAnswer(card).outcome}`);
  return card.clause ? `${answer} ${card.clause}` : answer;
}

const getCard = message => message?.flags?.[SYSTEM]?.oracle;
const choicesFor = message => openChoices(getCard(message), { isAsker: message.author?.id === game.user.id, isGM: game.user.isGM });

function addButtons(message, html) {
  const card = getCard(message);
  const place = html.querySelector(".syntyche-card");
  if (!card || !place || !message.isContentVisible) return;
  const choices = choicesFor(message);
  const { rider } = readAnswer(card);
  const row = document.createElement("div");
  row.className = "actions oracle-actions";
  row.hidden = !oracleOn();
  const button = (choice, label, run) => {
    if (!choices[choice]) return;
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.addEventListener("click", () => change(message.id, choice, run));
    row.append(element);
  };
  button("invoke", say("Action.invoke"), invoke);
  button("clause", say(`Oracle.${card.clause ? "Edit" : "Write"}.${rider || "and"}`), writeClause);
  button("truth", say("Oracle.SaveTruth"), saveTruth);
  if (row.childElementCount) place.append(row);
}

/** Cards with a window open on this computer, so a double click can't pay twice. */
const busy = new Set();

/** Run one button. "stillOpen" returns the card as it is now, or null with a warning if someone closed that choice meanwhile. */
async function change(id, choice, run) {
  if (busy.has(id)) return;
  const stillOpen = () => {
    const message = game.messages.get(id);
    if (oracleOn() && getCard(message) && choicesFor(message)[choice]) return structuredClone(getCard(message));
    warn(oracleOn() ? "Oracle.Closed" : "Oracle.Off");
    return null;
  };
  busy.add(id);
  try {
    const card = stillOpen();
    if (card) await run(card, stillOpen, async (next, more = {}) => game.messages.get(id).update({ ...more, ...await cardData(next) }));
  } finally {
    busy.delete(id);
  }
}

/** Pay 1 Tychē Point to reroll both dice or add +2 (Module I.3). */
async function invoke(card, stillOpen, save) {
  const actor = await fromUuid(card.actor);
  if (!isMine(actor)) return warn("Stop.notYours");
  const poor = () => actor.system.tyche.value < 1;
  if (poor()) return warn("Stop.tyche");
  const raised = { ...card, bonus: INVOKE_BONUS };
  const { total, outcome } = readAnswer(raised);
  const answers = await ask({
    title: say("Action.invoke"), button: say("AskButton.invoke"), required: "reason",
    hints: [say("Oracle.InvokeHint", { name: actor.name, points: actor.system.tyche.value })],
    fields: [
      { name: "choice", label: say("Ask.Choice"), options: [
        { value: "reroll", label: say("Oracle.Reroll") },
        // Say what +2 would do, so nobody pays for no change by accident.
        { value: "bonus", label: say("Oracle.Bonus", { total, answer: say(`Oracle.Answer.${outcome}`) }) }
      ] },
      { name: "reason", label: say("Oracle.Reason"), text: true }
    ]
  });
  const reason = answers && tidyReason(answers.reason);
  if (!reason) return;
  const now = stillOpen();
  if (!now) return;
  if (poor()) return warn("Stop.tyche");
  const reroll = answers.choice === "reroll";
  const old = readAnswer(now);
  const { rolls, dice } = reroll ? await rollOracle() : {};
  await actor.update({ "system.tyche.value": actor.system.tyche.value - 1 });
  const note = say(reroll ? "Oracle.PaidReroll" : "Oracle.PaidBonus", { name: actor.name, reason, ...now.dice, answer: say(`Oracle.Answer.${old.outcome}`) });
  const next = { ...now, invoke: note, ...(reroll ? { dice } : { bonus: INVOKE_BONUS }) };
  await save(next, reroll ? { rolls: rolls.map(roll => JSON.stringify(roll)) } : {});
}

/** Write or edit the words after "and" or "but". */
async function writeClause(card, stillOpen, save) {
  const { outcome, rider } = readAnswer(card);
  const answers = await ask({
    title: say(`Oracle.${card.clause ? "Edit" : "Write"}.${rider}`), button: say("List.Save"), required: "clause",
    hints: [
      `${card.question} ${say(`Oracle.Answer.${outcome}`)}…`, say(`Oracle.Meaning.${outcome}`), say("Oracle.ClauseHint"),
      ...(outcome === "criticalFailure" ? [say("Oracle.SeriousHint")] : []),
      ...(openChoices(card, { isAsker: true }).invoke ? [say("Oracle.ClosesInvoke")] : [])
    ],
    fields: [{ name: "clause", label: say(`Oracle.Clause.${rider}`), text: true, value: card.clause }]
  });
  const clause = answers && tidyClause(answers.clause, rider);
  if (!clause) return;
  const now = stillOpen();
  if (!now) return;
  // The player may have Invoked while the GM was typing. The words were for the old answer.
  if (readAnswer(now).outcome !== outcome) return warn("Oracle.Closed");
  await save({ ...now, clause });
}

/** Open the usual window for a Truth with the answer filled in. Nothing joins the list until the GM saves it. */
async function saveTruth(card, stillOpen, save) {
  if (!await addTruth({ name: `${card.question} ${fullAnswer(card)}` })) return;
  const now = stillOpen();
  if (now) await save({ ...now, truth: true });
}
