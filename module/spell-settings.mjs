// Spellcraft's switch and Magic Truth (Optional Module G), and the words that describe a spell. The rules are in spell-rules.mjs.
import { MAGIC_TRUTHS } from "./spell-rules.mjs";
import { say } from "./words.mjs";

const SYSTEM = "syntyche-2d12";
const SETTING = "spellcraft";
const TRUTH = "magicTruth";

export const spellcraftOn = () => game.settings.get(SYSTEM, SETTING) === true;

export function magicTruth() {
  const truth = game.settings.get(SYSTEM, TRUTH);
  return truth in MAGIC_TRUTHS ? truth : "wary";
}
export const magicRisk = () => MAGIC_TRUTHS[magicTruth()];

export function registerSpellcraft() {
  game.settings.register(SYSTEM, SETTING, {
    name: "SYNTYCHE.Spell.Setting", hint: "SYNTYCHE.Spell.SettingHint", scope: "world", config: true, type: Boolean, default: false, onChange: redraw
  });
  game.settings.register(SYSTEM, TRUTH, {
    name: "SYNTYCHE.Spell.TruthSetting", hint: "SYNTYCHE.Spell.TruthHint", scope: "world", config: true, type: String, default: "wary",
    choices: Object.fromEntries(Object.keys(MAGIC_TRUTHS).map(id => [id, `SYNTYCHE.Spell.Truth.${id}`])), onChange: redraw
  });
}

/** Show or hide the Spellbook button and the Cast a spell button on every screen, and close open Spellbooks when the module is off. */
function redraw() {
  for (const app of [...foundry.applications.instances.values()]) {
    if (app.isSpellbook && !spellcraftOn()) app.close();
    else if (app.isSpellbook || app.document?.type === "character" || app.id === "syntyche-conflict") app.render();
  }
}

/** A spell as the book writes it, such as "Fire-Warding Circle". A part that isn't chosen shows as dots. */
export function spellLine({ element, art, conduit, form }) {
  const word = (part, id) => (id ? say(`Spell.${part}.${id}`) : "…");
  const line = say("Spell.Line", { element: word("element", element), art: word("art", art), conduit: word("conduit", conduit) });
  return conduit === "link" && form ? say("Spell.WithForm", { line, form: say(`Spell.form.${form}`) }) : line;
}

/** A rote's own name, or the spell's three parts. */
export const spellName = spell => (spell.rote && spell.name) || spellLine(spell);

const dangerNames = ({ dangers }) => dangers.map(id => say(`Spell.danger.${id}`)).join(", ");

/** What the chat card says about a spell. */
export function spellLines(spell) {
  const { target, goal, duration, dangers, rote, name } = spell;
  const facts = { [spell.conduit === "binding" ? "TriggerNote" : "TargetNote"]: target, GoalNote: goal, DurationNote: duration };
  return [
    rote && name ? spellLine(spell) : "",
    ...Object.entries(facts).filter(([, text]) => text).map(([key, text]) => say(`Spell.${key}`, { text })),
    say(dangers.length > 1 ? "Spell.DangersNote" : "Spell.DangerNote", { text: dangerNames(spell) }),
    spell.usedUp && say("Spell.UsedUpNote", { name: say(spell.conduit === "link" && spell.form ? `Spell.form.${spell.form}` : `Spell.conduit.${spell.conduit}`) })
  ].filter(Boolean);
}

/** The book's examples of a backlash for each danger the spell named (Module G.6). */
export const backlashExamples = ({ dangers }) => dangers.map(id => say("Spell.Backlash", {
  danger: say(`Spell.danger.${id}`), ...Object.fromEntries(["minor", "moderate", "major"].map(severity => [severity, say(`Spell.Example.${id}.${severity}`)]))
}));
