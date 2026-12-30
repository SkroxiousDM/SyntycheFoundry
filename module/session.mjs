// The GM's New session and End session windows, and the Session log journal. The layouts are in templates/*session*.hbs.
import { heldEntries } from "./abilities.mjs";
import { addPage, findJournal, today } from "./journal.mjs";
import { ADVANCE_COST, BELIEFS, QUESTIONS, readSession, startingTyche } from "./session-rules.mjs";
import { changeTotals, warn } from "./shared-totals.mjs";
import { say } from "./words.mjs";

const { renderTemplate } = foundry.applications.handlebars;
const SYSTEM = "syntyche-2d12";
const TEMPLATES = `systems/${SYSTEM}/templates`;
const JOURNAL = "sessions";

/** The Woe each player character adds at the start of a session (Core Rules §9.2). */
const WOE_PER_CHARACTER = 2;

const allCharacters = () => game.actors.filter(({ type }) => type === "character");

/** Set starting Woe, raise Tychē Points to Refresh for the characters who are playing, and give the last MVP their extra point (Core Rules §4.1, §9.2, §12.1). */
export async function newSession() {
  if (!game.user.isGM) return;
  const characters = allCharacters();
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/new-session.hbs`, {
    characters: characters.map(actor => ({ id: actor.id, name: actor.name, playing: actor.hasPlayerOwner, mvp: actor.system.mvp }))
  });
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: say("Session.Title") },
    position: { width: 360 },
    content,
    ok: { label: say("Session.Button") },
    rejectClose: false
  });
  if (!answers) return;

  const playing = characters.filter(actor => answers[`playing-${actor.id}`]);
  if (!await changeTotals({ set: { woe: WOE_PER_CHARACTER * playing.length } })) return;
  for (const actor of playing) {
    const { tyche, mvp } = actor.system;
    const value = startingTyche(tyche, mvp);
    const update = { ...(value !== tyche.value && { "system.tyche.value": value }), ...(mvp && { "system.mvp": false }) };
    if (Object.keys(update).length) await actor.update(update);
  }
}

/** What the window shows for one character. */
function characterContext(actor) {
  const { beliefs, goal, instinct } = actor.system;
  const written = text => text?.trim() || say("Session.NotWritten");
  const notes = {
    trigger: [heldEntries(actor).playbook?.system.xpTrigger || say("Session.NoTrigger")],
    goal: [written(goal)],
    belief: BELIEFS.map(id => say("Session.Note", { label: say(`Belief.${id}`), text: written(beliefs?.[id]) })),
    instinct: [written(instinct)]
  };
  return {
    id: actor.id, name: actor.name, playing: actor.hasPlayerOwner, goal: goal?.trim() ?? "",
    questions: Object.entries(QUESTIONS).map(([id, most]) => ({ id, label: say(`Session.Question.${id}`), notes: notes[id] ?? [], menu: most > 1 }))
  };
}

let open = false;

/** Ask the five questions about everyone who played, then add their XP (Core Rules §12.1). Nothing changes if the window is closed. */
export async function endSession() {
  if (!game.user.isGM || open) return;
  open = true;
  try {
    const characters = allCharacters().map(characterContext);
    if (!characters.length) return void warn("SYNTYCHE.Session.NobodyYet");
    const answers = await askSession(characters);
    if (answers) await saveSession(characters, answers);
  } finally {
    open = false;
  }
}

async function askSession(characters) {
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/end-session.hbs`, {
    characters, again: [...(findJournal(JOURNAL)?.pages ?? [])].some(({ flags }) => flags?.[SYSTEM]?.session === today())
  });
  return foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: say("Session.EndTitle") },
    position: { width: 600 },
    content,
    ok: { action: "ok", label: say("Session.Confirm") },
    rejectClose: false,
    render: (event, { element }) => watchWindow(element, characters)
  });
}

/** Show the questions only for characters who played, keep the XP up to date, and offer only those characters as the MVP. */
function watchWindow(element, characters) {
  const update = () => {
    const boxes = [...element.querySelectorAll("[name]")];
    const { players } = readSession(Object.fromEntries(boxes.map(box => [box.name, box.type === "checkbox" ? box.checked : box.value])), characters.map(({ id }) => id));
    const mvp = element.querySelector("[name=mvp]");
    for (const { id } of characters) {
      const player = players.find(entry => entry.id === id);
      element.querySelector(`[data-questions="${id}"]`).hidden = !player;
      element.querySelector(`[data-xp="${id}"]`).textContent = player ? say("Session.XP", { xp: player.xp }) : "";
      mvp.querySelector(`[value="${id}"]`).disabled = !player;
      if (!player && mvp.value === id) mvp.value = "";
    }
    element.querySelector("button[data-action=ok]").disabled = !players.length;
  };
  element.addEventListener("change", update);
  update();
}

/** Save the page, then the characters, then post the card that everyone can see. */
async function saveSession(characters, answers) {
  const session = readSession(answers, characters.map(({ id }) => id));
  // Someone may have deleted a character while the window was open.
  const players = session.players.map(player => ({ ...player, actor: game.actors.get(player.id), text: characters.find(({ id }) => id === player.id).goal })).filter(({ actor }) => actor);
  if (!players.length) return void warn("SYNTYCHE.Session.Gone");
  const mvp = players.find(({ id }) => id === session.mvp);

  const page = await addPage(JOURNAL, say("Session.Journal"), {
    name: today(),
    flags: { session: today() },
    content: await renderTemplate(`${TEMPLATES}/session-page.hbs`, {
      players: players.map(({ actor, xp }) => ({ name: actor.name, xp: say("Session.XP", { xp }) })),
      goals: players.filter(({ goal }) => goal).map(({ actor, text }) => ({ name: actor.name, text: text || say("Session.GoalNotWritten") })),
      mvp: mvp?.actor.name ?? say("Session.Nobody")
    })
  });
  if (!page) return;

  const lines = players.map(({ actor, xp }) => {
    const total = (actor.system.xp ?? 0) + xp;
    return { name: actor.name, text: say("Session.Earned", { xp, total }), ready: total >= ADVANCE_COST };
  });
  await getDocumentClass("Actor").updateDocuments(players.map(({ id, actor, xp, goal, text }) => ({
    _id: id,
    "system.xp": (actor.system.xp ?? 0) + xp,
    // A Goal the player rewrote while the window was open is a new one, so it stays.
    ...(goal && (actor.system.goal ?? "").trim() === text && { "system.goal": "" }),
    ...(id === mvp?.id && { "system.mvp": true })
  })));

  const ChatMessage = getDocumentClass("ChatMessage");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: say("Session.EndTitle") }),
    content: await renderTemplate(`${TEMPLATES}/session-card.hbs`, { lines, mvp: mvp && say("Session.MVPCard", { name: mvp.actor.name }), link: `@UUID[${page.uuid}]` })
  }, { messageMode: "public" });
}
