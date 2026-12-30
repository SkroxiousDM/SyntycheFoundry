// Adds pages to the journals the system keeps: Conflict Results and Session log.
const SYSTEM = "syntyche-2d12";

/** The date on the GM's computer, such as 2026-12-28. */
export function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-");
}

/** Find one of the system's journals. A flag marks it, so the GM can rename it. */
export const findJournal = flag => game.journal.find(({ flags }) => flags?.[SYSTEM]?.[flag]);

/**
 * Add a page at the end of a journal that everyone can read. The journal is made first if it's missing.
 * @param {string} flag            Marks the journal, such as "results".
 * @param {string} journalName     The journal's name when it's made.
 * @param {object} page
 * @param {string} page.name       The page's title. A number is added if another page has it.
 * @param {string} page.content
 * @param {object} [page.flags]    What the system remembers about the page.
 * @returns {Promise<object|null>}  The page, or null if the journal couldn't be made.
 */
export async function addPage(flag, journalName, { name: base, content, flags = {} }) {
  const journal = findJournal(flag) ?? await getDocumentClass("JournalEntry").create({
    name: journalName,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    flags: { [SYSTEM]: { [flag]: true } }
  });
  if (!journal) return null;
  const pages = [...journal.pages];
  let name = base;
  for (let copy = 2; pages.some(page => page.name === name); copy++) name = `${base} (${copy})`;
  const [page] = await journal.createEmbeddedDocuments("JournalEntryPage", [{
    name, type: "text",
    text: { content, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML },
    sort: Math.max(0, ...pages.map(({ sort }) => sort)) + CONST.SORT_INTEGER_DENSITY,
    flags: { [SYSTEM]: flags }
  }]);
  return page ?? null;
}
