// The Settle part of the conflict window, and the journal page and chat card it makes. The layouts are in templates/settle*.hbs.
import { SIDES } from "./conflict-rules.mjs";
import { getConflict, requestChange } from "./conflict-store.mjs";
import { GRADES, OUTCOMES, TERMS, recordState, resultOf, withTerms } from "./settle-rules.mjs";
import { hasWaiting } from "./volley-rules.mjs";
import { say } from "./words.mjs";

const { renderTemplate } = foundry.applications.handlebars;
const SYSTEM = "syntyche-2d12";
const folder = `systems/${SYSTEM}/templates`;

/** The words for a result. The window, the journal page and the chat card share them. */
function describe({ outcome, kind, duringSetup, start, left, grade, tier, terms }) {
  return {
    outcome: say(`Settle.Outcome.${outcome}`),
    grade: grade && say("Settle.Compromise", { grade: say(`Settle.Grade.${grade}`) }),
    meaning: grade ? say(`Settle.Meaning.${grade}`) : say(`Settle.NoGrade.${duringSetup && kind === "win" ? "setup" : kind}`),
    left: grade && say("Settle.Left", { left, start }),
    injury: tier && say("Settle.Injury", { tier }),
    terms: TERMS.map(id => ({ id, label: say(`Settle.Terms.${kind}.${id}`), text: terms[id] }))
  };
}

/** What the window shows, or null. Players see nothing until the GM has opened it and chosen an outcome. */
export function settleContext(conflict, isGM, typed) {
  const { settle } = conflict;
  if (!settle?.open) return null;
  const result = resultOf(conflict);
  if (!isGM) return result && { ...describe(result), isGM };
  const state = recordState(conflict);
  return {
    ...(result && describe({ ...result, terms: { ...result.terms, ...typed } })),
    isGM,
    outcomes: Object.keys(OUTCOMES).map(id => ({ id, label: say(`Settle.Outcome.${id}`), selected: id === settle.outcome })),
    grades: result?.worked && [
      { id: "", label: say("Settle.Worked", { grade: say(`Settle.Grade.${result.worked}`) }), selected: !settle.grade },
      ...Object.keys(GRADES).map(id => ({ id, label: say(`Settle.Grade.${id}`), selected: id === settle.grade }))
    ],
    waiting: hasWaiting(conflict),
    status: state !== "none" && say(`Settle.Recorded.${state}`),
    recordLabel: say(state === "none" ? "Settle.Record" : "Settle.RecordAgain")
  };
}

/** The date on the GM's computer, such as 2026-12-28. */
function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-");
}

/** The journal that holds every result. A flag marks it, so the GM can rename it. */
async function findJournal() {
  return game.journal.find(({ flags }) => flags?.[SYSTEM]?.results) ?? getDocumentClass("JournalEntry").create({
    name: say("Settle.Journal"),
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    flags: { [SYSTEM]: { results: true } }
  });
}

/** Update the page from last time, or add one. A page the GM deleted is made again. */
async function savePage(conflict, content) {
  const { page: last } = conflict.settle;
  const old = last && game.journal.get(last.journal)?.pages.get(last.page);
  if (old) {
    await old.update({ "text.content": content });
    return old;
  }
  const journal = await findJournal();
  if (!journal) return null;
  const pages = [...journal.pages];
  const base = `${conflict.type.trim() || say("Conflict.Title")}, ${today()}`;
  let name = base;
  for (let copy = 2; pages.some(page => page.name === name); copy++) name = `${base} (${copy})`;
  const [page] = await journal.createEmbeddedDocuments("JournalEntryPage", [{
    name, type: "text",
    text: { content, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML },
    sort: Math.max(0, ...pages.map(({ sort }) => sort)) + CONST.SORT_INTEGER_DENSITY
  }]);
  return page;
}

/** Update the card from last time, or post one that everyone can see. */
async function saveCard(conflict, content) {
  const old = game.messages.get(conflict.settle.page?.message);
  if (old) {
    await old.update({ content });
    return old;
  }
  return getDocumentClass("ChatMessage").create({ content }, { messageMode: "public" });
}

let recording = false;

/** Save the result to the journal, then post the card that links to it. A second click waits for the first. */
export async function recordResult(typed) {
  const conflict = getConflict();
  if (recording || !conflict?.settle?.open) return;
  if (!resultOf(conflict)) return void ui.notifications.warn(say("Settle.ChooseFirst"));
  // The conflict can't be saved without a GM's answer, so check before making anything.
  if (!game.users.activeGM) return void ui.notifications.warn(say("Totals.NoGM"));
  recording = true;
  try {
    for (const [field, value] of Object.entries(typed)) if (!await requestChange({ type: "setSettle", field, value })) return;
    const { next, recorded } = withTerms(conflict, typed);
    const result = describe(resultOf(next));
    const page = await savePage(next, await renderTemplate(`${folder}/settle-page.hbs`, {
      ...result,
      type: next.type.trim(),
      objectives: SIDES.map(id => ({ label: say(`Conflict.Side.${id}`), text: next.sides[id].objective.trim() })).filter(({ text }) => text),
      terms: result.terms.filter(({ text }) => text).map(({ label, text }) => ({ label, lines: text.split("\n").filter(line => line.trim()) }))
    }));
    if (!page) return;
    const card = await saveCard(next, await renderTemplate(`${folder}/settle-card.hbs`, { ...result, link: `@UUID[${page.uuid}]` }));
    await requestChange({ type: "recordSettle", conflict: next.id, recorded, page: { journal: page.parent.id, page: page.id, message: card?.id ?? "" } });
  } finally {
    recording = false;
  }
}
