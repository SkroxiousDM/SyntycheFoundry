// The Specialisations, the Advances history and the Veteran abilities on the character sheet, and the buttons that change them by hand.
import { SKILLS } from "./data-models.mjs";
import { say } from "./words.mjs";

const { DialogV2 } = foundry.applications.api;

/** Where each kind is saved, and what its Remove window says. */
const RECORDS = {
  specialisation: { field: "specialisations", hint: "List.RemoveHint" },
  advance: { field: "advances.history", hint: "Advance.RemoveHint" },
  veteran: { field: "veterans", hint: "Advance.RemoveVeteran" }
};

const skillName = id => (id in SKILLS ? say(`Skill.${id}`) : id);

/** A Specialisation as the book writes it, such as "Medicine (Trauma Care)". */
export const specialisationName = ({ skill, name }) => say("Specialisation.Name", { skill: skillName(skill), name: name || say("List.Unnamed") });

/** What templates/list.hbs shows for the Specialisations. */
export const specialisationContext = (list = [], editable = false) => ({
  kind: "specialisation", editable, addLabel: say("Specialisation.Add"), empty: say("Specialisation.None"),
  rows: list.map(entry => ({ id: entry.id, title: specialisationName(entry) }))
});

const historyLine = ({ number, text }) => say("Advance.Line", { number, text });

/** The history, oldest first, as the sheet shows it. */
export const historyRows = (history = []) => history.map(entry => ({ id: entry.id, text: historyLine(entry), label: say("List.RemoveTitle", { name: historyLine(entry) }) }));

const nameOf = (kind, entry) => ({ specialisation: specialisationName, advance: historyLine, veteran: ({ name }) => name })[kind](entry);

/** Add, edit or remove one entry by hand. Only a Specialisation can be added or edited here. */
export async function changeRecords(actor, { kind, change, id }) {
  if (!Object.hasOwn(RECORDS, kind)) return;
  const { field, hint } = RECORDS[kind];
  const read = () => foundry.utils.getProperty(actor._source.system, field) ?? [];
  const save = list => actor.update({ [`system.${field}`]: list });
  if (change === "add") {
    const entry = await askSpecialisation(say("Specialisation.Add"));
    return entry && save([...read(), entry]);
  }
  const entry = read().find(old => old.id === id);
  if (!entry) return;
  if (change === "edit") {
    const edited = await askSpecialisation(say("List.EditTitle", { name: nameOf(kind, entry) }), entry);
    return edited && save(read().map(old => (old.id === id ? edited : old)));
  }
  const sure = await DialogV2.confirm({
    classes: ["syntyche"], window: { title: say("List.RemoveTitle", { name: nameOf(kind, entry) }) }, content: say(hint), rejectClose: false
  });
  return sure && save(read().filter(old => old.id !== id));
}

/** Any skill can be chosen here, so a character can be filled in before their ratings are. */
async function askSpecialisation(title, entry) {
  const content = document.createElement("div");
  content.innerHTML = await foundry.applications.handlebars.renderTemplate("systems/syntyche-2d12/templates/specialisation-window.hbs", {
    name: entry?.name, skills: Object.keys(SKILLS).map(id => ({ id, label: skillName(id), selected: id === entry?.skill }))
  });
  const answers = await DialogV2.input({
    classes: ["syntyche"], window: { title }, position: { width: 440 }, content, ok: { action: "ok", label: say("List.Save") }, rejectClose: false
  });
  return answers && { id: entry?.id ?? foundry.utils.randomID(), skill: answers.skill in SKILLS ? answers.skill : Object.keys(SKILLS)[0], name: String(answers.name ?? "").trim() };
}
