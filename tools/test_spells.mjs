// Checks the rules for Spellcraft (Optional Module G). tools/book-tests/test_spells.mjs compares its tables with the book.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EFFECTS, effectsFor } from "../module/effect-rules.mjs";
import { DIFFICULTIES } from "../module/roll-rules.mjs";
import {
  ARTS, SCOPES, artAllows, canCast, conflictWarning, isUsedUp, planSpell, pointsForEffort, preparedProblem, readSpells, roteProblem, witchRote
} from "../module/spell-rules.mjs";

const ember = { id: "r1", name: "Ember Ring", element: "fire", art: "warding", conduit: "circle" };
const tide = { id: "r2", name: "Tide Call", element: "water", art: "conjuring", conduit: "word" };
const book = extra => readSpells({ spells: { elements: ["fire"], arts: ["warding"], conduits: ["circle", "brew", "link"], rotes: [ember, tide], prepared: [], ...extra } });
const cast = (spells, answers) => planSpell(spells, { danger1: "peril", ...answers });

test("a character from an older version has an empty Spellbook and can't cast", () => {
  assert.deepEqual(readSpells({}), { elements: [], arts: [], conduits: [], rotes: [], prepared: [], witch: false });
  assert.equal(canCast({}), false);
  assert.equal(canCast({ spells: book() }), true);
});

test("a spell needs all three parts, and the character has to know them", () => {
  const spells = book();
  assert.equal(cast(spells, { source: "new", element: "fire", art: "warding" }).problem, "parts");
  assert.equal(cast(spells, { source: "new", element: "water", art: "warding", conduit: "circle" }).problem, "unknown");
  assert.equal(cast(spells, { source: "new", element: "fire", art: "warding", conduit: "toString" }).problem, "parts");
  const spell = cast(spells, { source: "new", element: "fire", art: "warding", conduit: "brew", asWritten: true });
  assert.deepEqual([spell.element, spell.art, spell.conduit, spell.rote, spell.name], ["fire", "warding", "brew", false, ""]);
});

test("a rote gives its free die only when it's cast as written", () => {
  assert.equal(cast(book(), { source: "rote.r1", asWritten: true }).rote, true);
  assert.equal(cast(book(), { source: "rote.r1", asWritten: false }).rote, false);
  assert.equal(cast(book(), { source: "rote.r2" }).problem, "unknown");
  assert.equal(cast(book(), { source: "rote.gone" }).problem, "gone");
  assert.equal(roteProblem(book(), { ...ember, art: "" }), "unfinished");
});

test("Witch Talent casts one rote without its components, and nothing else", () => {
  const spells = book({ witch: true, rotes: [ember, tide, { ...tide, id: "r3" }] });
  assert.equal(witchRote(spells).id, "r2"); // The first that needs it.
  assert.equal(roteProblem(spells, spells.rotes[1]), "");
  assert.equal(roteProblem(spells, spells.rotes[2]), "unknown");
  const witch = { spells: { witch: true, rotes: [tide] } };
  assert.equal(canCast(witch), true);
  assert.equal(cast(readSpells(witch), { source: "new", element: "water", art: "conjuring", conduit: "word" }).problem, "unknown");
});

test("a spell needs one danger and can have two different ones", () => {
  const plan = dangers => planSpell(book(), { source: "rote.r1", ...dangers });
  assert.equal(plan({}).problem, "danger");
  assert.deepEqual(plan({ danger1: "peril", danger2: "peril" }).dangers, ["peril"]);
  assert.deepEqual(plan({ danger1: "", danger2: "delay" }).dangers, ["delay"]);
  assert.deepEqual(plan({ danger1: "peril", danger2: "delay" }).dangers, ["peril", "delay"]);
});

test("a Prepared line supplies its rote or its own parts, and only a line that's used can be used up", () => {
  const prepared = [{ id: "p1", conduit: "circle", rote: "r1" }, { id: "p2", conduit: "link", form: "keepsake", element: "fire", art: "" }, { id: "p3", conduit: "brew", rote: "r1" }];
  const spells = book({ prepared });
  const circle = cast(spells, { source: "prepared.p1", asWritten: true });
  assert.deepEqual([circle.name, circle.rote, circle.line], ["Ember Ring", true, "p1"]);
  const link = cast(spells, { source: "prepared.p2", art: "warding", usedUp: true });
  assert.deepEqual([link.art, link.form, link.line, link.usedUp], ["warding", "keepsake", "p2", true]);
  assert.equal(cast(spells, { source: "prepared.p2", usedUp: true }).problem, "parts");
  assert.equal(cast(spells, { source: "rote.r1", through: "p1" }).line, "p1");
  assert.equal(cast(spells, { source: "rote.r1", through: "p2", usedUp: true }).usedUp, false); // A Link can't serve a Circle.
  // A rote for another Conduit doesn't count, so the line needs its own parts.
  assert.equal(cast(spells, { source: "prepared.p3" }).problem, "parts");
  assert.equal(preparedProblem(spells, { conduit: "binding" }), "unknown");
});

test("a Brew, a Binding and a Keepsake are used up, and an Effigy isn't", () => {
  assert.deepEqual(["brew", "binding", "circle", "tool"].map(conduit => isUsedUp({ conduit })), [true, true, false, false]);
  assert.equal(isUsedUp({ conduit: "link", form: "keepsake" }), true);
  assert.equal(isUsedUp({ conduit: "link", form: "effigy" }), false);
});

test("a conflict warns about anything that isn't ready", () => {
  assert.deepEqual(["tool", "word"].map(id => conflictWarning(id, false)), ["", ""]);
  assert.deepEqual(["brew", "circle", "binding"].map(id => conflictWarning(id, false)), Array(3).fill("unprepared"));
  assert.equal(conflictWarning("link", false), "link"); // A Keepsake can be gained during the conflict.
  assert.deepEqual(["brew", "circle", "link", "binding"].map(id => conflictWarning(id, true)), ["", "", "", ""]);
  assert.deepEqual(["offering", "rite"].map(id => conflictWarning(id, true)), ["tooSlow", "tooSlow"]);
});

test("Pneuma pays for the spell before it pays for Effort", () => {
  assert.equal(pointsForEffort(3, "pneuma", {}), 2);
  assert.equal(pointsForEffort(3, "metis", {}), 3);
  assert.equal(pointsForEffort(3, "pneuma", null), 3);
});

test("each Art names real Effects, and each scope a real Difficulty", () => {
  for (const effect of Object.values(ARTS).flat()) assert.ok(effect in EFFECTS, effect);
  for (const difficulty of Object.values(SCOPES)) assert.ok(difficulty in DIFFICULTIES, difficulty);
  assert.equal(artAllows("toString", "attack"), false);
});

test("a card for a spell buys only what its Art allows, plus Extra Feat, and in a conflict the action has to allow it too", () => {
  const ids = card => effectsFor(card).map(effect => (typeof effect === "string" ? effect : effect.id));
  assert.deepEqual(ids({ spell: { art: "divining" } }).sort(), ["discover", "extraFeat"]);
  assert.deepEqual(ids({ spell: { art: "infusing" } }).sort(), ["attack", "enhance", "extraFeat"]);
  const maneuver = ids({ spell: { art: "conjuring" }, conflict: { action: "maneuver" } });
  assert.ok(maneuver.includes("truth") && !maneuver.includes("impede") && !maneuver.includes("attack"));
  assert.ok(ids({}).includes("restore"));
});
