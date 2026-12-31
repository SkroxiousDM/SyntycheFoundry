// The lists on the Gear and Notes tabs of the character sheet: items, Knowledge Skills, contacts and favours.
import { MAX_ITEM_LOAD } from "./gear-rules.mjs";
import { addTruth } from "./scene-list.mjs";
import { say } from "./words.mjs";

const { DialogV2 } = foundry.applications.api;
const trimmed = text => String(text ?? "").trim();
const whole = value => Math.min(MAX_ITEM_LOAD, Math.max(0, Math.trunc(Number(value) || 0)));

/** For each kind: where it's saved, what its window asks for, how to read the answers, and the notes below its name. */
const LISTS = {
  gear: {
    field: "gear", asks: { load: true, tags: true, signature: true },
    read: answers => ({ load: whole(answers.load), tags: trimmed(answers.tags), signature: Boolean(answers.signature) }),
    notes: ({ load, tags, signature }) => [say("Gear.ItemLoad", { load }), signature && say("Gear.Signature"), tags]
  },
  knowledge: { field: "knowledge", asks: {}, read: () => ({}), notes: () => [] },
  contact: { field: "contacts", asks: { note: true }, read: answers => ({ note: trimmed(answers.note) }), notes: ({ note }) => [note] },
  favour: {
    field: "favours", asks: { owing: true }, read: answers => ({ owing: answers.owing === "yes" }),
    notes: ({ owing }) => [say(owing ? "Notes.Owing" : "Notes.Owed")]
  }
};

export const isSheetList = kind => Object.hasOwn(LISTS, kind);
const nameOf = (kind, { name }) => name || say(`Notes.Unnamed.${kind}`);

/** What templates/list.hbs shows for one kind. "canAddTruth" gives each named contact its button. */
export const sheetListContext = (kind, list = [], editable = false, canAddTruth = false) => ({
  kind, editable, addLabel: say(`Notes.Add.${kind}`), empty: say(`Notes.None.${kind}`),
  rows: list.map(entry => ({
    id: entry.id, title: nameOf(kind, entry), notes: LISTS[kind].notes(entry).filter(Boolean), truth: kind === "contact" && canAddTruth && Boolean(entry.name)
  }))
});

/** Do what a list's button asks, then save the list. */
export async function changeSheetList(actor, { kind, change, id }) {
  const { field } = LISTS[kind];
  const read = () => actor._source.system[field] ?? [];
  const save = list => actor.update({ [`system.${field}`]: list });
  if (change === "add") {
    const entry = await askEntry(kind, say(`Notes.Add.${kind}`));
    return entry && save([...read(), entry]);
  }
  const entry = read().find(old => old.id === id);
  if (!entry) return;
  if (change === "edit") {
    const edited = await askEntry(kind, say("List.EditTitle", { name: nameOf(kind, entry) }), entry);
    return edited && save(read().map(old => (old.id === id ? edited : old)));
  }
  if (change !== "remove") return;
  const sure = await DialogV2.confirm({
    classes: ["syntyche"], window: { title: say("List.RemoveTitle", { name: nameOf(kind, entry) }) }, content: say("List.RemoveHint"), rejectClose: false
  });
  return sure && save(read().filter(old => old.id !== id));
}

/** An entry can be saved without a name, and then the sheet says it still needs one. */
async function askEntry(kind, title, entry) {
  const { asks, read } = LISTS[kind];
  const content = document.createElement("div");
  content.innerHTML = await foundry.applications.handlebars.renderTemplate("systems/syntyche-2d12/templates/sheet-list-window.hbs", {
    ...asks, hint: say(`Notes.Hint.${kind}`), label: say(`Notes.Label.${kind}`), maxLoad: MAX_ITEM_LOAD, entry: entry ?? (kind === "gear" ? { load: 1 } : {})
  });
  const answers = await DialogV2.input({
    classes: ["syntyche"], window: { title }, position: { width: 440 }, content, ok: { action: "ok", label: say("List.Save") }, rejectClose: false
  });
  return answers && { id: entry?.id ?? foundry.utils.randomID(), name: trimmed(answers.name), ...read(answers) };
}

/** Open the usual window for a Truth with the circle or a contact filled in. Nothing joins the list until the GM saves it. */
export function saveContactTruth(actor, id) {
  const { circle, contacts = [] } = actor.system;
  const contact = id && contacts.find(entry => entry.id === id);
  const name = id ? contact?.name : circle;
  if (!name) return;
  return addTruth({ name: say(id ? "Notes.ContactTruth" : "Notes.CircleTruth", { name, actor: actor.name }), scope: contact?.note ?? "" });
}
