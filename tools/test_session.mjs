// Checks New session, End session and the Session log against the book (Core Rules §4.1 and §12.1). Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const { languages } = JSON.parse(readFileSync(new URL("../system.json", import.meta.url), "utf8"));
const words = languages.map(({ path }) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => {
  const text = key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at?.[part], words);
  assert.equal(typeof text, "string", key);
  return text.replace(/{(\w+)}/g, (token, name) => data[name]);
};

const SYSTEM = "syntyche-2d12";
let isGM, totals, people, journals, messages, warnings, answer, windows, shown, canMakeJournal;
const collection = () => Object.assign([], { get(id) { return this.find(entry => entry.id === id); } });

/** Save changes such as { "system.xp": 3 }. */
function save(target, changes) {
  for (const [path, value] of Object.entries(changes)) {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((at, key) => (at[key] ??= {}), target)[last] = value;
  }
}

/** A character from before version 0.19.0 has none of the new fields. */
function addCharacter(id, name, { system = {}, hasPlayerOwner = true, trigger } = {}) {
  const items = trigger ? [{ type: "playbook", system: { xpTrigger: trigger } }] : [];
  people.push({ id, name, type: "character", hasPlayerOwner, items, system: { tyche: { value: 3, refresh: 3 }, ...system }, async update(changes) { save(this, changes); } });
  return people.at(-1);
}

class Journal {
  constructor(data) { Object.assign(this, data, { id: `j${journals.length + 1}`, pages: [] }); }
  async createEmbeddedDocuments(type, list) {
    assert.equal(type, "JournalEntryPage");
    return list.map(data => {
      this.pages.push({ ...data, uuid: `JournalEntry.${this.id}.JournalEntryPage.p${this.pages.length + 1}` });
      return this.pages.at(-1);
    });
  }
}

const classes = {
  Actor: { updateDocuments: async updates => { for (const { _id, ...changes } of updates) save(people.get(_id), changes); } },
  JournalEntry: { create: async data => { if (canMakeJournal) journals.push(new Journal(data)); return canMakeJournal ? journals.at(-1) : undefined; } },
  ChatMessage: { getSpeaker: speaker => speaker, create: async (data, options) => { messages.push({ ...data, options }); return messages.at(-1); } }
};
globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OBSERVER: 2 }, JOURNAL_ENTRY_PAGE_FORMATS: { HTML: 1 }, SORT_INTEGER_DENSITY: 100000 };
globalThis.CONFIG = { queries: {} };
globalThis.Hooks = { on: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.document = { createElement: () => ({}) };
globalThis.getDocumentClass = name => classes[name];
globalThis.game = {
  i18n: { format, localize: format },
  get user() { return { isGM }; },
  get actors() { return people; },
  get journal() { return journals; },
  users: { activeGM: { isSelf: true, isGM: true } },
  settings: { register: () => {}, get: () => totals, set: async (system, name, value) => { totals = value; } }
};
globalThis.foundry = { applications: {
  api: { DialogV2: { input: async options => { windows.push(options); return typeof answer === "function" ? answer() : answer; } } },
  handlebars: { renderTemplate: async (path, data) => { shown[path.split("/").at(-1)] = data; return JSON.stringify(data); } }
} };

const { QUESTIONS, readSession, startingTyche } = await import("../module/session-rules.mjs");
const { endSession, newSession } = await import("../module/session.mjs");
const { registerSharedTotals } = await import("../module/shared-totals.mjs");
registerSharedTotals();

/** Every answer for one character, such as all("k", 2). */
const all = (id, menu = 1, tick = true) => ({ [`playing-${id}`]: true, [`trigger-${id}`]: `${menu}`, [`goal-${id}`]: `${menu}`, [`belief-${id}`]: tick, [`instinct-${id}`]: tick, [`compel-${id}`]: tick });
const end = answers => { answer = answers; return endSession(); };
const start = answers => { answer = answers; return newSession(); };
const page = (index = 0) => JSON.parse(journals[0].pages[index].text.content);
let kade, mira;

beforeEach(() => {
  [isGM, canMakeJournal, totals, answer, shown] = [true, true, { weal: 3, woe: 5 }, null, {}];
  [people, journals, messages, warnings, windows] = [collection(), collection(), [], [], []];
  kade = addCharacter("k", "Kade", { trigger: "Address a challenge with force or threats", system: { goal: "Get the ledger out. ", beliefs: { world: "I believe this.", other: "", self: "" }, instinct: "If cornered, I bluff.", xp: 4 } });
  mira = addCharacter("m", "Mira", { hasPlayerOwner: false });
});

test("each question gives 1 XP, and only the trigger and Goal can give 2", () => {
  assert.deepEqual(Object.values(QUESTIONS), [2, 2, 1, 1, 1]);
  const xp = answers => readSession({ "playing-k": true, ...answers }, ["k"]).players[0].xp;
  assert.equal(xp({}), 0);
  assert.equal(xp(all("k")), 5);
  assert.equal(xp(all("k", 2)), 7);
  for (const id of ["trigger", "goal"]) assert.equal(xp({ [`${id}-k`]: "2" }), 2);
  for (const id of ["belief", "instinct", "compel"]) assert.equal(xp({ [`${id}-k`]: 2 }), 1);
  assert.equal(xp({ "goal-k": "9", "trigger-k": "-3" }), 2);
});

test("only a character who played earns XP or is the MVP", () => {
  const answers = { ...all("k"), ...all("m"), "playing-m": false, mvp: "m" };
  assert.deepEqual(readSession(answers, ["k", "m"]), { players: [{ id: "k", xp: 5, goal: true }], mvp: "" });
  assert.equal(readSession({ ...answers, mvp: "k" }, ["k", "m"]).mvp, "k");
});

test("the window shows each character's trigger, Goal, Beliefs and Instinct", async () => {
  await end(null);
  const [first, second] = shown["end-session.hbs"].characters;
  assert.deepEqual([first.playing, second.playing], [true, false]);
  assert.deepEqual(first.questions.map(({ notes }) => notes), [
    ["Address a challenge with force or threats"], ["Get the ledger out."],
    ["World Belief: I believe this.", "Other Belief: Nothing written on the sheet", "Self Belief: Nothing written on the sheet"],
    ["If cornered, I bluff."], []
  ]);
  assert.deepEqual(second.questions[0].notes, ["No Playbook was dragged onto the sheet"]);
  assert.deepEqual(second.questions.map(({ menu }) => menu), [true, true, false, false, false]);
});

test("closing the window changes nothing", async () => {
  await end(null);
  assert.equal(kade.system.xp, 4);
  assert.deepEqual([journals.length, messages.length], [0, 0]);
});

test("confirming adds XP, clears the Goal, and records the session", async () => {
  await end({ ...all("k", 2), "playing-m": true, "belief-m": true, mvp: "m" });
  assert.deepEqual([kade.system.xp, kade.system.goal, kade.system.mvp], [11, "", undefined]);
  assert.deepEqual([mira.system.xp, mira.system.goal, mira.system.mvp], [1, undefined, true]);
  assert.equal(kade.system.instinct, "If cornered, I bluff.");
  assert.deepEqual(totals, { weal: 3, woe: 5 });

  const [journal] = journals;
  assert.equal(journal.name, "Session log");
  assert.deepEqual(journal.ownership, { default: 2 });
  assert.match(journal.pages[0].name, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual(page(), { players: [{ name: "Kade", xp: "7 XP" }, { name: "Mira", xp: "1 XP" }], goals: [{ name: "Kade", text: "Get the ledger out." }], mvp: "Mira" });

  const card = JSON.parse(messages[0].content);
  assert.equal(messages[0].options.messageMode, "public");
  assert.deepEqual(card.lines, [{ name: "Kade", text: "+7 XP, 11 saved.", ready: true }, { name: "Mira", text: "+1 XP, 1 saved.", ready: false }]);
  assert.match(card.mvp, /Mira/);
  assert.equal(card.link, `@UUID[${journal.pages[0].uuid}]`);
});

test("a session with no Goals and no MVP still gets a page", async () => {
  await end({ "playing-k": true, "goal-k": "0", mvp: "" });
  assert.deepEqual([kade.system.xp, kade.system.goal], [4, "Get the ledger out. "]);
  assert.deepEqual(page(), { players: [{ name: "Kade", xp: "0 XP" }], goals: [], mvp: "Nobody" });
});

test("an accomplished Goal with no words is still recorded", async () => {
  await end({ "playing-m": true, "goal-m": "1" });
  assert.equal(page().goals[0].text, "The Goal wasn't written on the sheet.");
  assert.equal(mira.system.xp, 1);
});

test("a Goal rewritten while the window is open stays on the sheet", async () => {
  await end(() => { kade.system.goal = "Find the buyer."; return all("k"); });
  assert.equal(kade.system.goal, "Find the buyer.");
  assert.equal(page().goals[0].text, "Get the ledger out.");
});

test("a second End session on the same day warns, then adds a page and leaves the first alone", async () => {
  await end(all("k"));
  assert.equal(shown["end-session.hbs"].again, false);
  const first = structuredClone(journals[0].pages[0]);
  journals[0].name = "What happened"; // The GM can rename it.
  await end({ "playing-k": true });
  assert.equal(shown["end-session.hbs"].again, true);
  assert.equal(journals.length, 1);
  const { pages } = journals[0];
  assert.deepEqual(pages[0], first);
  assert.equal(pages[1].name, `${first.name} (2)`);
  assert.ok(pages[1].sort > first.sort);
});

test("a deleted journal is made again, and earlier days don't warn", async () => {
  await end(all("k"));
  journals.length = 0;
  await end(all("k"));
  assert.equal(journals.length, 1);
  journals[0].pages[0].flags[SYSTEM].session = "2020-01-01";
  await end(null);
  assert.equal(shown["end-session.hbs"].again, false);
});

test("if the journal can't be made, no XP is given", async () => {
  canMakeJournal = false;
  await end(all("k"));
  assert.deepEqual([kade.system.xp, messages.length], [4, 0]);
});

test("a character deleted while the window is open is left out", async () => {
  await end(() => { people.splice(0, 1); return { ...all("k"), "playing-m": true, mvp: "k" }; });
  assert.deepEqual(page(), { players: [{ name: "Mira", xp: "0 XP" }], goals: [], mvp: "Nobody" });
  await end(() => { people.length = 0; return all("m"); });
  assert.equal(warnings.length, 1);
  assert.equal(journals[0].pages.length, 1);
});

test("only the GM can end a session, and only one window opens", async () => {
  isGM = false;
  await end(all("k"));
  assert.equal(windows.length, 0);
  isGM = true;
  let finish;
  const waiting = end(() => new Promise(done => { finish = done; }));
  await new Promise(setImmediate);
  await end(null);
  assert.equal(windows.length, 1);
  finish(null);
  await waiting;
  await end(null);
  assert.equal(windows.length, 2);
});

test("with no characters, End session explains why it does nothing", async () => {
  people.length = 0;
  await end(all("k"));
  assert.deepEqual([windows.length, warnings], [0, ["There are no characters yet."]]);
});

test("the MVP's point comes after the reset to Refresh, up to Refresh + 3", () => {
  assert.equal(startingTyche({ value: 0, refresh: 3 }, false), 3);
  assert.equal(startingTyche({ value: 0, refresh: 3 }, true), 4);
  assert.equal(startingTyche({ value: 5, refresh: 3 }, true), 6);
  assert.equal(startingTyche({ value: 6, refresh: 3 }, true), 6);
  assert.equal(startingTyche({ value: 1, refresh: 1 }, true), 2);
  assert.equal(startingTyche({ value: 5, refresh: 3 }, undefined), 5);
});

test("New session gives the MVP one point once, and waits if they aren't playing", async () => {
  await end({ "playing-k": true, "playing-m": true, mvp: "k" });
  await start({ "playing-m": true });
  assert.deepEqual([kade.system.tyche.value, kade.system.mvp, totals.woe], [3, true, 2]);
  await start({ "playing-k": true, "playing-m": true });
  assert.deepEqual([kade.system.tyche.value, kade.system.mvp, totals.woe], [4, false, 4]);
  assert.equal(shown["new-session.hbs"].characters[0].mvp, true);
  kade.system.tyche.value = 1;
  await start({ "playing-k": true });
  assert.equal(kade.system.tyche.value, 3);
});
