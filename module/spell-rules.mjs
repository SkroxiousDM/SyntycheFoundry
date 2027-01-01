// The rules for Spellcraft (Optional Module G). This file doesn't use Foundry, so the tests can check it on its own.

/** The three parts of a spell, and the field each is saved in (Module G.2). */
export const PARTS = { element: "elements", art: "arts", conduit: "conduits" };

export const ELEMENTS = ["air", "beast", "blood", "dream", "earth", "fire", "hearth", "name", "plant", "shade", "water", "wyrd"];

const WEAKEN = ["weakenStatus", "weakenCondition", "suppress"];
/** The Effects each Art can buy, by their names in effect-rules.mjs. Create is a Truth or a Condition. */
export const ARTS = {
  conjuring: ["truth", "condition", "attack"],
  banishing: [...WEAKEN, "restore", "disruptWoe", "disruptAction"],
  divining: ["discover"],
  dominating: ["truth", "condition", ...WEAKEN, "tick"],
  infusing: ["enhance", "attack"],
  warding: ["enhance", "truth", "condition", ...WEAKEN]
};
/** Any spell can buy this for a second goal within the same Element. */
const ANY_ART = "extraFeat";

/** Each Conduit's usual dangers (Module G.6). "ready" marks the ones that can be prepared before a scripted conflict. */
export const CONDUITS = {
  binding: { dangers: ["delay", "displacement", "peril"], ready: true },
  brew: { dangers: ["affliction", "expense", "injury"], ready: true },
  circle: { dangers: ["peril", "strangeness", "weariness"], ready: true },
  link: { dangers: ["affliction", "displacement", "helplessness"], ready: true },
  offering: { dangers: ["expense", "peril", "strangeness"] },
  rite: { dangers: ["peril", "strangeness", "weariness"] },
  tool: { dangers: ["displacement", "expense", "injury"], quick: true },
  word: { dangers: ["helplessness", "strangeness", "weariness"], quick: true }
};
export const READY = Object.keys(CONDUITS).filter(id => CONDUITS[id].ready);
export const FORMS = ["effigy", "keepsake"];

export const DANGERS = ["affliction", "delay", "displacement", "expense", "helplessness", "injury", "peril", "strangeness", "weariness"];

/** The Magic Truth, and how Risky it makes every spell (Module G.3). */
export const MAGIC_TRUTHS = { quiet: 0, wary: 1, hungry: 2, wild: 3 };

/** A spell's scope, and the Difficulty it sets (Generic Playbooks, the Adept's working table). */
export const SCOPES = { minor: "easy", significant: "standard", dramatic: "hard", spectacular: "formidable", world: "heroic" };

export const SPELL_PRICE = 1;
export const SPELL_POOL = "pneuma";
export const ROTE_DICE = 1;

const LISTS = { element: ELEMENTS, art: Object.keys(ARTS), conduit: Object.keys(CONDUITS) };
export const idsFor = part => LISTS[part];
const isPart = (part, id) => LISTS[part].includes(id);

/** A character from before version 0.24.0 may have no Spellbook. */
export const readSpells = system => ({ elements: [], arts: [], conduits: [], rotes: [], prepared: [], witch: false, ...system.spells });

export const knows = (spells, part, id) => spells[PARTS[part]].includes(id);
const parts = Object.keys(PARTS);
const isComplete = spell => parts.every(part => isPart(part, spell[part]));

/** The parts of a finished spell that the character doesn't know. */
export const unknownParts = (spells, spell) => parts.filter(part => isPart(part, spell[part]) && !knows(spells, part, spell[part]));

/** Witch Talent casts one rote without its components: the first one in the list that needs it (Module G.1). */
export const witchRote = spells => (spells.witch ? spells.rotes.find(rote => isComplete(rote) && unknownParts(spells, rote).length) : null) ?? null;

/** Why a rote can't be cast: "unfinished", "unknown" or "". */
export function roteProblem(spells, rote) {
  if (!isComplete(rote)) return "unfinished";
  return unknownParts(spells, rote).length && witchRote(spells)?.id !== rote.id ? "unknown" : "";
}

/** The rote a Prepared line was made for, if it's still in the list and uses the same Conduit. */
export const roteOf = (spells, line) => spells.rotes.find(({ id, conduit }) => id === line.rote && conduit === line.conduit) ?? null;

/** Why a Prepared line can't be cast, or "". */
export function preparedProblem(spells, line) {
  const rote = roteOf(spells, line);
  if (rote) return roteProblem(spells, rote);
  const unknown = unknownParts(spells, line).length || !knows(spells, "conduit", line.conduit);
  return unknown || !spells.elements.length || !spells.arts.length ? "unknown" : "";
}

/** Whether the character knows enough to put a new spell together. */
export const canImprovise = spells => Object.values(PARTS).every(field => spells[field].length > 0);
export const canCast = system => {
  const spells = readSpells(system);
  return canImprovise(spells) || spells.rotes.some(rote => !roteProblem(spells, rote));
};

/** What the book says is used up: the one dose of a Brew, a Binding that fires, and a Keepsake (Module G.2). */
export const isUsedUp = ({ conduit, form }) => conduit === "brew" || conduit === "binding" || (conduit === "link" && form === "keepsake");

/** What to warn about in a scripted conflict, or "". Only a Tool and a Word work there without preparation. */
export function conflictWarning(conduit, isReady) {
  const { quick, ready } = CONDUITS[conduit] ?? { quick: true }; // Nothing is chosen yet.
  if (quick || (ready && isReady)) return "";
  if (conduit === "link") return "link"; // A Keepsake can be used as soon as the character holds it.
  return ready ? "unprepared" : "tooSlow";
}

/** The Effects a spell can buy. */
export const artAllows = (art, effect) => effect === ANY_ART || (Object.hasOwn(ARTS, art ?? "") && ARTS[art].includes(effect));

const text = value => String(value ?? "").trim();

/**
 * Work out the spell from the casting window's answers.
 * @param {object} spells    From readSpells.
 * @param {object} answers   "source" is "new", "rote.<id>" or "prepared.<id>". "through" is the Prepared line that a rote or new spell uses.
 * @returns {{problem: string}|object}  The spell as a chat card saves it. "line" is the id of the Prepared line, or "".
 */
export function planSpell(spells, answers) {
  const [kind, id] = text(answers.source).split(".");
  const chosen = kind === "prepared" ? spells.prepared.find(line => line.id === id) : null;
  const rote = kind === "rote" ? spells.rotes.find(entry => entry.id === id) : chosen && roteOf(spells, chosen);
  if ((kind === "rote" && !rote) || (kind === "prepared" && !chosen) || !["new", "rote", "prepared"].includes(kind)) return { problem: "gone" };
  const pick = part => rote?.[part] || chosen?.[part] || text(answers[part]);
  const { element, art, conduit } = Object.fromEntries(parts.map(part => [part, pick(part)]));
  const spell = { element, art, conduit };
  if (!isComplete(spell)) return { problem: "parts" };
  if (rote ? roteProblem(spells, rote) : unknownParts(spells, spell).length) return { problem: "unknown" };
  const line = chosen ?? spells.prepared.find(entry => entry.id === answers.through && entry.conduit === conduit) ?? null;
  const dangers = [answers.danger1, answers.danger2].filter((danger, index, all) => DANGERS.includes(danger) && all.indexOf(danger) === index);
  if (!dangers.length) return { problem: "danger" };
  return {
    ...spell, dangers,
    form: line?.form ?? "",
    name: rote?.name || "",
    rote: Boolean(rote && answers.asWritten),
    scope: answers.scope in SCOPES ? answers.scope : "significant",
    target: text(answers.target), goal: text(answers.goal), duration: text(answers.duration),
    line: line?.id ?? "",
    usedUp: Boolean(line && answers.usedUp)
  };
}

/** The Pneuma a casting needs before the roll: its price, and Effort if Pneuma pays for that too. */
export const pointsForEffort = (points, pool, spell) => points - (spell && pool === SPELL_POOL ? SPELL_PRICE : 0);
