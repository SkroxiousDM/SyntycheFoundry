// Checks how a conflict is settled and recorded. Foundry isn't running here, so its parts are stand-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = ["en", "en-conflict", "en-effects", "en-recovery"].map(name => JSON.parse(readFileSync(new URL(`../lang/${name}.json`, import.meta.url), "utf8")).SYNTYCHE).reduce(merge);
const format = (key, data = {}) => key.replace("SYNTYCHE.", "").split(".").reduce((at, part) => at[part], words).replace(/{(\w+)}/g, (token, name) => data[name]);

let asGM, saved, warnings, journals, messages, asked;
const collection = () => Object.assign([], { get(id) { return this.find(entry => entry.id === id); } });

class Journal {
  constructor(data) { Object.assign(this, data, { id: `j${journals.length + 1}`, pages: collection() }); }
  async createEmbeddedDocuments(type, list) {
    return list.map(data => {
      const id = `p${this.pages.length + 1}`;
      const page = { ...data, id, uuid: `JournalEntry.${this.id}.JournalEntryPage.${id}`, parent: this, async update(change) { this.text.content = change["text.content"]; } };
      this.pages.push(page);
      return page;
    });
  }
}
const classes = {
  JournalEntry: { create: async data => { journals.push(new Journal(data)); return journals.at(-1); } },
  ChatMessage: { create: async (data, options) => {
    messages.push({ ...data, options, id: `m${messages.length + 1}`, async update(change) { Object.assign(this, change); } });
    return messages.at(-1);
  } }
};

globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OBSERVER: 2 }, JOURNAL_ENTRY_PAGE_FORMATS: { HTML: 1 }, SORT_INTEGER_DENSITY: 100000 };
globalThis.CONFIG = { queries: {}, sounds: {} };
globalThis.Hooks = { on: () => {}, callAll: () => {} };
globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
globalThis.getDocumentClass = name => classes[name];
globalThis.fromUuid = async () => null;
globalThis.game = {
  i18n: { format, localize: format },
  get user() { return { isGM: asGM }; },
  get journal() { return journals; },
  get messages() { return messages; },
  users: { get activeGM() { return { isSelf: false, query: (name, request) => CONFIG.queries[name](structuredClone(request), { user: { isGM: asGM } }) }; } },
  settings: { register: () => {}, get: (system, name) => structuredClone(saved[name]), set: async (system, name, value) => { saved[name] = structuredClone(value); } }
};
globalThis.foundry = { abstract: { TypeDataModel: class {} }, data: { fields: {} }, applications: {
  api: {
    ApplicationV2: class { async _prepareContext() { return {}; } },
    DialogV2: { confirm: async ({ content }) => { asked = content; return false; } },
    HandlebarsApplicationMixin: Base => class extends Base {}
  },
  handlebars: { renderTemplate: async (path, data) => JSON.stringify(data) }
} };

const { getConflict, registerConflict, requestChange } = await import("../module/conflict-store.mjs");
const { ConflictWindow } = await import("../module/conflict.mjs");
const { gradeFor, resultOf } = await import("../module/settle-rules.mjs");
const { recordResult } = await import("../module/settle.mjs");
registerConflict();

const gm = request => { asGM = true; return requestChange(request); };
const view = async isGM => { asGM = isGM; const context = await new ConflictWindow()._prepareContext(); asGM = true; return context; };
const settle = (field, value) => gm({ type: "setSettle", field, value });
const current = (side, value) => gm({ type: "setSide", side, field: "current", value });
const end = async () => { asked = null; await ConflictWindow.DEFAULT_OPTIONS.actions.end(); return asked; };
const pageOf = (index = 0) => JSON.parse(journals[0].pages[index].text.content);

/** Finish setup with typed totals. */
async function begin(party = 8, other = 8) {
  await gm({ type: "begin", id: "c" });
  await gm({ type: "setType", value: "Fight" });
  await gm({ type: "setSide", side: "party", field: "objective", value: "Get through the gate" });
  await gm({ type: "setSide", side: "gm", field: "objective", value: "Hold the gate" });
  for (const [side, total] of [["party", party], ["gm", other]]) await gm({ type: "setSetup", side, field: "total", value: total });
  await gm({ type: "finishSetup" });
}

/** The party wins with this much left. */
async function win(left = 4) {
  await begin();
  await current("party", left);
  await current("gm", 0);
  saved.conflict.now.defeated = ["gm"]; // As Apply volley leaves it.
}

beforeEach(() => { [asGM, saved, warnings, journals, messages, asked] = [true, { conflict: { now: null } }, [], collection(), collection(), null]; });

test("the grade uses exact proportions, and nothing is owed at or above the start", () => {
  const grades = start => Array.from({ length: start + 1 }, (_, left) => gradeFor(start, left)[0]).join("");
  assert.equal(grades(8), "mmmssmmmn"); // Major, major, major, significant, significant, minor, minor, minor, none.
  assert.deepEqual([[7, 4], [7, 3], [7, 2], [7, 1]].map(([start, left]) => gradeFor(start, left)), ["minor", "significant", "significant", "major"]);
  assert.equal(gradeFor(8, 9), "none");
  assert.equal(gradeFor(1, 1), "none");
});

test("nobody sees a grade until the GM settles, and only the GM can", async () => {
  await win();
  for (const isGM of [true, false]) {
    const { settle, ending } = await view(isGM);
    assert.equal(settle, null);
    assert.equal(ending.title, "The party wins");
  }
  asGM = false;
  assert.equal(await requestChange({ type: "openSettle" }), false);
  await gm({ type: "openSettle" });
  const { settle: shown, canSettle } = await view(false);
  assert.deepEqual([shown.outcome, shown.grade, shown.left], ["The party wins", "Compromise: Significant", "The winner has 4 of its 8 starting Disposition left."]);
  assert.match(shown.injury, /tier 3/);
  assert.equal(shown.outcomes, undefined);
  assert.equal(canSettle, false);
});

test("the grade follows the total, unless the GM chose one", async () => {
  await win();
  await gm({ type: "openSettle" });
  await current("party", 7);
  assert.equal(resultOf(getConflict()).grade, "minor");
  await settle("grade", "none");
  assert.deepEqual([resultOf(getConflict()).grade, resultOf(getConflict()).worked], ["none", "minor"]);
  assert.equal((await view(false)).settle.injury, null);
  await settle("grade", "nonsense");
  assert.equal(resultOf(getConflict()).grade, "minor");
});

test("a boss side counts the shares it has left", async () => {
  await gm({ type: "begin", id: "c" });
  for (const [id, boss] of [["v", true], ["h", false], ["k", false]]) await gm({ type: "addPerson", side: "gm", person: { id, name: id, boss } });
  await gm({ type: "setSide", side: "gm", field: "bossSide", value: true });
  for (const side of ["party", "gm"]) await gm({ type: "setSetup", side, field: "total", value: 14 });
  await gm({ type: "finishSetup" });
  for (const id of ["h", "k"]) await gm({ type: "setPerson", side: "gm", id, field: "out", value: true });
  await gm({ type: "openSettle" });
  await settle("outcome", "gm");
  const { left, start, grade } = resultOf(getConflict());
  assert.deepEqual([left, start, grade], [10, 14, "minor"]);
});

test("the GM can choose a winner while both sides have Disposition", async () => {
  await begin();
  assert.equal((await view(true)).canSettle, true);
  await gm({ type: "openSettle" });
  assert.equal((await view(false)).settle, null);
  await settle("outcome", "gm");
  const result = resultOf(getConflict());
  assert.deepEqual([result.grade, result.terms.achieves], ["none", "Hold the gate"]);
});

test("a concession, a mutual defeat and a win during setup have no grade", async () => {
  await win();
  await gm({ type: "openSettle" });
  for (const [outcome, achieves] of [["gmConcedes", "Get through the gate"], ["partyConcedes", "Hold the gate"], ["mutual", ""]]) {
    await settle("outcome", outcome);
    const { grade, terms } = resultOf(getConflict());
    assert.deepEqual([grade, terms.achieves], [null, achieves]);
  }
  await gm({ type: "end" });
  await begin(8, 0);
  await gm({ type: "openSettle" });
  const { settle: shown } = await view(false);
  assert.deepEqual([shown.outcome, shown.grade], ["The party wins", null]);
  assert.match(shown.meaning, /during setup/);
});

test("the objective never replaces words the GM typed", async () => {
  await win();
  await gm({ type: "openSettle" });
  await settle("achieves", "Two of them get through");
  await settle("outcome", "gm");
  assert.equal(resultOf(getConflict()).terms.achieves, "Two of them get through");
});

test("closing keeps everything, and opening again notices a new winner or none", async () => {
  await win();
  await gm({ type: "openSettle" });
  await settle("costs", "Kade pays");
  await gm({ type: "closeSettle" });
  assert.equal((await view(true)).settle, null);
  assert.equal((await view(true)).ending.title, "The party wins");
  await current("gm", 2);
  await gm({ type: "openSettle" });
  assert.equal(resultOf(getConflict()), null);
  await current("gm", 0);
  await current("party", 0);
  saved.conflict.now.defeated = ["party", "gm"];
  await gm({ type: "openSettle" });
  assert.deepEqual([resultOf(getConflict()).outcome, resultOf(getConflict()).terms.costs], ["mutual", "Kade pays"]);
  await settle("outcome", "gmConcedes");
  await gm({ type: "closeSettle" });
  await gm({ type: "openSettle" });
  assert.equal(resultOf(getConflict()).outcome, "gmConcedes");
});

test("Record makes one journal and one page, and a card that links to it", async () => {
  await win();
  await gm({ type: "openSettle" });
  await recordResult({ keeps: " The guards keep their posts\n\nand their pay ", costs: "" });
  const [journal] = journals;
  assert.deepEqual([journals.length, journal.name, journal.ownership.default, journal.pages.length], [1, "Conflict Results", 2, 1]);
  assert.match(journal.pages[0].name, /^Fight, \d{4}-\d\d-\d\d$/);
  const page = pageOf();
  assert.deepEqual(page.objectives.map(({ text }) => text), ["Get through the gate", "Hold the gate"]);
  assert.deepEqual(page.terms, [{ label: "Winner achieves", lines: ["Get through the gate"] }, { label: "Loser keeps or gains", lines: ["The guards keep their posts", "and their pay"] }]);
  const card = JSON.parse(messages[0].content);
  assert.deepEqual([card.grade, card.link], ["Compromise: Significant", "@UUID[JournalEntry.j1.JournalEntryPage.p1]"]);
  assert.equal(messages[0].options.messageMode, "public");
  assert.equal((await view(true)).settle.status, "Recorded.");
});

test("recording again updates the same page and card, and a deleted page is made again", async () => {
  await win();
  await gm({ type: "openSettle" });
  await recordResult({});
  await settle("grade", "major");
  assert.equal((await view(true)).settle.status, "This has changed since you recorded it.");
  await recordResult({});
  assert.deepEqual([journals[0].pages.length, messages.length, pageOf().grade], [1, 1, "Compromise: Major"]);
  assert.equal(JSON.parse(messages[0].content).grade, "Compromise: Major");
  journals[0].pages.length = 0;
  journals[0].name = "Renamed";
  await recordResult({});
  assert.deepEqual([journals.length, journals[0].pages.length], [1, 1]);
});

test("the next conflict adds a page, with its own name", async () => {
  for (let count = 0; count < 2; count++) {
    await win();
    await gm({ type: "openSettle" });
    await recordResult({});
    await gm({ type: "end" });
  }
  const [first, second] = journals[0].pages;
  assert.equal(second.name, `${first.name} (2)`);
  assert.ok(second.sort > first.sort);
  assert.equal(messages.length, 2);
});

test("two quick clicks record once, and nothing is recorded without an outcome", async () => {
  await begin();
  await gm({ type: "openSettle" });
  await recordResult({});
  assert.deepEqual([warnings.length, journals.length], [1, 0]);
  await settle("outcome", "party");
  await Promise.all([recordResult({}), recordResult({})]);
  assert.deepEqual([journals[0].pages.length, messages.length], [1, 1]);
});

test("ending warns if the result wasn't recorded or has changed", async () => {
  await gm({ type: "begin", id: "c" });
  assert.doesNotMatch(await end(), /recorded/);
  await gm({ type: "end" });
  await win();
  assert.match(await end(), /haven't recorded/);
  await gm({ type: "openSettle" });
  await recordResult({});
  assert.doesNotMatch(await end(), /recorded/);
  await settle("costs", "Kade pays");
  assert.match(await end(), /changed since/);
});

test("going back to setup clears the outcome", async () => {
  await begin(8, 0);
  await gm({ type: "openSettle" });
  await gm({ type: "backToSetup" });
  assert.equal((await view(true)).settle, false);
  assert.equal(resultOf(getConflict()), null);
  assert.equal(await gm({ type: "openSettle" }), false);
});

test("the layout doesn't indent the lines typed in the terms boxes", () => {
  // Handlebars indents a template that sits on a line of its own, and that would change the text.
  const layout = readFileSync(new URL("../templates/conflict.hbs", import.meta.url), "utf8");
  assert.match(layout, /\S\{\{> "[^"]+settle\.hbs" settle\}\}/);
});
