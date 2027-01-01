// Casting a spell (Optional Module G): choose the spell and its dangers, then make the usual roll with Arcana. The rules are in spell-rules.mjs.
import { getConflict } from "./conflict-store.mjs";
import { rollSkill } from "./roll.mjs";
import { dangerMenu, partName } from "./spell-lists.mjs";
import { CONDUITS, PARTS, SCOPES, SPELL_POOL, SPELL_PRICE, canCast, canImprovise, conflictWarning, isUsedUp, planSpell, preparedProblem, readSpells, roteOf, roteProblem, witchRote } from "./spell-rules.mjs";
import { spellLine, spellcraftOn } from "./spell-settings.mjs";
import { askSpell, checkField, menuField, textField } from "./spell-window.mjs";
import { say } from "./words.mjs";

const warn = key => void ui.notifications.warn(say(key));
const plain = choices => ({ label: "", choices });
const lineName = line => line.name || line.target || partName("conduit", line.conduit);

/** What the answers point at: the Prepared line and the rote they use, and the Conduit. */
function lookUp(spells, answers) {
  const [kind, id] = answers.source.split(".");
  const chosen = kind === "prepared" ? spells.prepared.find(line => line.id === id) : null;
  const rote = kind === "rote" ? spells.rotes.find(entry => entry.id === id) : chosen && roteOf(spells, chosen);
  const conduit = rote?.conduit ?? chosen?.conduit ?? answers.conduit;
  const line = chosen ?? spells.prepared.find(entry => entry.id === answers.through && entry.conduit === conduit) ?? null;
  return { chosen, rote, conduit, line };
}

/** The spells this character can cast now. */
function sources(spells) {
  const witch = witchRote(spells)?.id;
  const rotes = spells.rotes.filter(rote => !roteProblem(spells, rote)).map(rote => ({
    id: `rote.${rote.id}`, label: [`${rote.name || say("Spell.Unnamed.rote")} (${spellLine(rote)})`, rote.id === witch && say("Spell.Witch")].filter(Boolean).join(", ")
  }));
  const prepared = spells.prepared.filter(line => !preparedProblem(spells, line)).map(line => ({ id: `prepared.${line.id}`, label: `${lineName(line)} (${partName("conduit", line.conduit)})` }));
  return [
    { label: say("Spell.Rotes"), choices: rotes },
    { label: say("Spell.Prepared"), choices: prepared },
    { label: say("Spell.NewGroup"), choices: canImprovise(spells) ? [{ id: "new", label: say("Spell.New") }] : [] }
  ];
}

/** Fill in what the chosen rote or Prepared line already says. */
function fillFrom(spells, answers) {
  const [kind, id] = answers.source.split(".");
  answers.through = kind === "rote" ? spells.prepared.find(line => line.rote === id && roteOf(spells, line))?.id ?? "" : "";
  const { chosen, rote } = lookUp(spells, answers);
  Object.assign(answers, {
    asWritten: true, danger1: rote?.danger ?? "", danger2: "", scope: rote?.scope || "significant",
    target: chosen?.target || rote?.target || "", goal: "", duration: rote?.duration ?? ""
  });
  fillUsedUp(spells, answers);
}

function fillUsedUp(spells, answers) {
  const { line } = lookUp(spells, answers);
  answers.usedUp = Boolean(line && isUsedUp(line));
}

/** The casting window's fields for the present answers. */
function build(actor, turn, answers) {
  const spells = readSpells(actor.system);
  const { chosen, rote, conduit, line } = lookUp(spells, answers);
  const known = part => menuField(part, say(`Spell.Part.${part}`), [plain(spells[PARTS[part]].map(id => ({ id, label: partName(part, id) })))]);
  const missing = Object.keys(PARTS).filter(part => !rote?.[part] && !chosen?.[part]);
  const lines = chosen ? [] : spells.prepared.filter(entry => entry.conduit === conduit);
  const plan = planSpell(spells, answers);
  const { uuid } = actor;
  const inConflict = !turn && Object.values(getConflict()?.sides ?? {}).some(({ participants }) => participants.some(person => person.uuid === uuid));
  const warning = turn && conflictWarning(conduit, Boolean(line));
  return {
    hints: [say("Spell.Agree"), inConflict && say("Spell.InConflict")].filter(Boolean),
    fields: [
      menuField("source", say("Spell.What"), sources(spells)),
      ...missing.map(known),
      ...(rote ? [checkField("asWritten", say("Spell.AsWritten"), say("Spell.AsWrittenHint"))] : []),
      ...(lines.length ? [menuField("through", say("Spell.Through"), [plain([{ id: "", label: say("Spell.NothingReady") }, ...lines.map(entry => ({ id: entry.id, label: lineName(entry) }))])])] : []),
      ...(line ? [checkField("usedUp", say("Spell.UsedUp"), say("Spell.UsedUpHint"))] : []),
      textField("target", say(conduit === "binding" ? "Spell.TargetOrTrigger" : "Spell.Target")),
      textField("goal", say("Spell.Goal")),
      ...(turn ? [] : [menuField("scope", say("Spell.ScopeLabel"), [plain(Object.keys(SCOPES).map(id => ({ id, label: say(`Spell.Scope.${id}`) })))])]),
      textField("duration", say("Spell.Duration")),
      dangerMenu("danger1", say("Spell.Danger1"), conduit, say("Spell.NotChosen")),
      dangerMenu("danger2", say("Spell.Danger2"), conduit, say("Spell.NoDanger"))
    ],
    notes: conduit in CONDUITS ? [say("Spell.RequiresNote", { text: say(`Spell.Requires.${conduit}`) }), say("Spell.ReachesNote", { text: say(`Spell.Reaches.${conduit}`) })] : [],
    warning: warning ? say(`Spell.Warn.${warning}`) : "",
    problem: plan.problem ? say(`Spell.Stop.${plan.problem}`) : ""
  };
}

/**
 * Cast a spell: ask what it is, then make the roll.
 * @param {Actor} actor      The character.
 * @param {string} [source]  The rote or Prepared line to start with, such as "rote.<id>".
 * @param {object} [turn]    The character's action in a scripted conflict.
 * @returns {Promise<object|undefined>}  The chat message, if there was a roll.
 */
export async function castSpell(actor, source = "", turn = null) {
  if (!spellcraftOn()) return warn("Spell.Off");
  if (!canCast(actor.system)) return warn("Spell.NoneKnown");
  if (actor.system.pools[SPELL_POOL].value < SPELL_PRICE) return warn("Spell.NoPneuma");
  const read = () => readSpells(actor.system);
  const first = sources(read()).flatMap(({ choices }) => choices)[0]?.id ?? "new";
  const answers = { source: source || first, through: "", element: "", art: "", conduit: "" };
  fillFrom(read(), answers);
  const confirmed = await askSpell({
    title: say("Spell.CastTitle", { name: actor.name }), button: say("Spell.Next"), answers, actor,
    build: values => build(actor, turn, values),
    onChoice: (values, name) => {
      if (name === "source") fillFrom(read(), values);
      else if (name === "through" || name === "conduit") fillUsedUp(read(), values);
    }
  });
  if (!confirmed) return;
  const spell = planSpell(read(), answers);
  if (spell.problem) return warn(`Spell.Stop.${spell.problem}`);
  const message = await rollSkill(actor, turn ? null : "arcana", turn, null, spell);
  if (message && spell.usedUp) {
    const { prepared } = readSpells(actor._source.system);
    await actor.update({ "system.spells.prepared": prepared.filter(({ id }) => id !== spell.line) });
  }
  return message;
}
