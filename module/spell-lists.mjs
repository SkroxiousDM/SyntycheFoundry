// The Rotes and Prepared lists in the Spellbook. The rules are in spell-rules.mjs.
import { ARTS, CONDUITS, DANGERS, FORMS, PARTS, READY, SCOPES, idsFor, knows, preparedProblem, readSpells, roteOf, roteProblem, witchRote } from "./spell-rules.mjs";
import { spellLine } from "./spell-settings.mjs";
import { askSpell, menuField, textField } from "./spell-window.mjs";
import { say } from "./words.mjs";

const FIELDS = { rote: "rotes", prepared: "prepared" };
const ROTE = { name: "", element: "", art: "", conduit: "", target: "", effect: "", scope: "", duration: "", danger: "" };
const PREPARED = { name: "", conduit: "", form: "", target: "", rote: "", element: "", art: "" };

export const partName = (part, id) => say(`Spell.${part}.${id}`);
export const effectName = id => say(`Buy.Name.${id}`);
const chosen = ids => ids.map(([id, label]) => ({ id, label }));
const notChosen = () => ({ label: "", choices: [{ id: "", label: say("Spell.NotChosen") }] });

/** A menu of one part, with the ones the character knows first. */
function partMenu(spells, part, ids = idsFor(part)) {
  const group = (label, known) => ({ label: say(label), choices: chosen(ids.filter(id => knows(spells, part, id) === known).map(id => [id, partName(part, id)])) });
  return menuField(part, say(`Spell.Part.${part}`), [notChosen(), group("Spell.Known", true), group("Spell.NotKnown", false)]);
}

/** A menu of dangers, with the Conduit's usual ones first (Module G.6). */
export function dangerMenu(name, label, conduit, first) {
  const usual = CONDUITS[conduit]?.dangers ?? [];
  const group = (key, ids) => ({ label: usual.length ? say(key) : "", choices: chosen(ids.map(id => [id, say(`Spell.danger.${id}`)])) });
  return menuField(name, label, [{ label: "", choices: [{ id: "", label: first }] }, group("Spell.Usual", usual), group("Spell.Others", DANGERS.filter(id => !usual.includes(id)))]);
}

const buildRote = spells => answers => {
  const { art, conduit } = answers;
  const effects = [...(ARTS[art] ?? []), "extraFeat"];
  return {
    hints: [say("Spell.Hint.rote")],
    fields: [
      textField("name", say("Spell.Name")),
      ...Object.keys(PARTS).map(part => partMenu(spells, part)),
      textField("target", say("Spell.Target")),
      menuField("effect", say("Spell.Effect"), [notChosen(), { label: "", choices: art ? chosen(effects.map(id => [id, effectName(id)])) : [] }]),
      menuField("scope", say("Spell.ScopeLabel"), [notChosen(), { label: "", choices: chosen(Object.keys(SCOPES).map(id => [id, say(`Spell.Scope.${id}`)])) }]),
      textField("duration", say("Spell.Duration")),
      dangerMenu("danger", say("Spell.UsualDanger"), conduit, say("Spell.NotChosen"))
    ]
  };
};

const buildPrepared = spells => answers => {
  const { conduit, rote } = answers;
  const rotes = spells.rotes.filter(entry => entry.conduit === conduit);
  const hasRote = rotes.some(({ id }) => id === rote);
  return {
    hints: [say("Spell.Hint.prepared")],
    fields: [
      partMenu(spells, "conduit", READY),
      ...(conduit === "link" ? [menuField("form", say("Spell.Form"), [{ label: "", choices: chosen(FORMS.map(id => [id, say(`Spell.form.${id}`)])) }])] : []),
      textField("name", say("Spell.Name")),
      textField("target", say(conduit === "binding" ? "Spell.TargetOrTrigger" : "Spell.Target")),
      menuField("rote", say("Spell.RoteChoice"), [{ label: "", choices: [{ id: "", label: say("Spell.NoRote") }, ...rotes.map(entry => ({ id: entry.id, label: titleOf("rote", entry) }))] }]),
      ...(hasRote ? [] : ["element", "art"].map(part => partMenu(spells, part)))
    ],
    problem: conduit ? "" : say("Spell.ChooseConduit")
  };
};

const BUILD = { rote: buildRote, prepared: buildPrepared };

const titleOf = (kind, { name }) => name || say(`Spell.Unnamed.${kind}`);
const targetNote = ({ conduit, target }) => target && say(conduit === "binding" ? "Spell.TriggerNote" : "Spell.TargetNote", { text: target });

function roteRow(spells, rote) {
  const problem = roteProblem(spells, rote);
  const { id, effect, scope, duration, danger } = rote;
  const reach = [effect && effectName(effect), scope && say(`Spell.Scope.${scope}`)].filter(Boolean).join(", ");
  return {
    cast: problem ? "" : `rote.${id}`,
    notes: [
      spellLine(rote), rote.target && say("Spell.TargetNote", { text: rote.target }), reach,
      duration && say("Spell.DurationNote", { text: duration }), danger && say("Spell.DangerNote", { text: say(`Spell.danger.${danger}`) }),
      witchRote(spells)?.id === id && say("Spell.WitchNow"), problem && say(`Spell.Problem.${problem}`)
    ]
  };
}

function preparedRow(spells, line) {
  const problem = preparedProblem(spells, line);
  const rote = roteOf(spells, line);
  const kind = line.form && line.conduit === "link" ? say(`Spell.form.${line.form}`) : partName("conduit", line.conduit);
  const spell = rote ? `${titleOf("rote", rote)} (${spellLine(rote)})` : line.element || line.art ? spellLine({ ...line, form: "" }) : "";
  return { cast: problem ? "" : `prepared.${line.id}`, notes: [spell ? `${kind}: ${spell}` : kind, targetNote(line), problem && say(`Spell.Problem.${problem}`)] };
}
const ROWS = { rote: roteRow, prepared: preparedRow };

/** What templates/list.hbs shows for one of the two lists. */
export const spellListContext = (kind, spells, editable) => ({
  kind, editable, addLabel: say(`Spell.Add.${kind}`), empty: say(`Spell.None.${kind}`),
  rows: spells[FIELDS[kind]].map(entry => {
    const { cast, notes } = ROWS[kind](spells, entry);
    return { id: entry.id, title: titleOf(kind, entry), cast, notes: notes.filter(Boolean) };
  })
});

/** Do what a list's button asks, then save the list. */
export async function changeSpellList(actor, { kind, change, id }) {
  const field = FIELDS[kind];
  if (!field) return;
  const read = () => readSpells(actor._source.system);
  const save = list => actor.update({ [`system.spells.${field}`]: list });
  const entry = id && read()[field].find(old => old.id === id);
  if (change !== "add" && !entry) return;
  if (change === "remove") {
    const sure = await foundry.applications.api.DialogV2.confirm({
      classes: ["syntyche"], window: { title: say("List.RemoveTitle", { name: titleOf(kind, entry) }) }, content: say("List.RemoveHint"), rejectClose: false
    });
    return sure && save(read()[field].filter(old => old.id !== id));
  }
  const title = entry ? say("List.EditTitle", { name: titleOf(kind, entry) }) : say(`Spell.Add.${kind}`);
  const answers = await askSpell({
    title, button: say("List.Save"), answers: { ...(kind === "rote" ? ROTE : PREPARED), ...entry }, build: values => BUILD[kind](read())(values), actor
  });
  if (!answers) return;
  const tidy = Object.fromEntries(Object.keys(kind === "rote" ? ROTE : PREPARED).map(key => [key, String(answers[key] ?? "").trim()]));
  if (kind === "prepared") {
    if (tidy.conduit !== "link") tidy.form = "";
    if (tidy.rote) Object.assign(tidy, { element: "", art: "" });
  }
  const saved = { ...tidy, id: entry?.id ?? foundry.utils.randomID() };
  const list = read()[field];
  return save(entry ? list.map(old => (old.id === id ? saved : old)) : [...list, saved]);
}
