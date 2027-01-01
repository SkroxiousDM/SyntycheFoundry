// Checks Spellcraft against Module G in the latest book. Run tools/get-book.mjs first.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ARTS, CONDUITS, DANGERS, ELEMENTS, MAGIC_TRUTHS } from "../../module/spell-rules.mjs";

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const words = JSON.parse(read("lang/en-spells.json")).SYNTYCHE.Spell;
const book = read("book/docs/2d12System/chapter-3-module-g-spellcraft.typ");
const section = number => book.split(`=== G.${number} `)[1].split("\n=== ")[0];
const plain = cell => cell.replace(/#emph\[(.+?)\]/g, "$1").replaceAll("*", "");
/** The rows of the table whose heading starts with this column. */
const table = (number, heading) => section(number).split("table.header([").find(text => text.startsWith(`${heading}]`)).split("\n))")[0].split("\n").slice(1)
  .map(line => plain(line.trim()).replace(/^\[|\],?$/g, "").split("], ["));

test("the 12 Elements match the book", () => {
  assert.deepEqual(ELEMENTS.map(id => [words.element[id], words.Touches[id]]), table(2, "Element"));
});

test("each Art buys what the book says", () => {
  const names = { truth: "Create", condition: "Create", attack: "Attack", weakenStatus: "Weaken", weakenCondition: "Weaken", suppress: "Weaken", restore: "Restore", disruptWoe: "Disrupt", disruptAction: "Disrupt", discover: "Discover", tick: "Tick", enhance: "Enhance" };
  const theirs = table(2, "Art");
  assert.deepEqual(Object.entries(ARTS).map(([id, effects]) => [words.art[id], [...new Set(effects.map(effect => names[effect]))].join("; ")]), theirs.map(([name, effects]) => [name, effects]));
  Object.keys(ARTS).forEach((id, row) => {
    const [, effects, fiction] = theirs[row];
    assert.equal(words.Does[id], `${fiction}. Buys: ${effects.replaceAll("; ", ", ")}, and Extra Feat.`);
  });
});

test("each Conduit has the book's requirement, reach and usual dangers", () => {
  const theirs = table(2, "Conduit"), dangers = table(6, "Conduit");
  Object.keys(CONDUITS).forEach((id, row) => {
    const [name, requires, reaches] = theirs[row];
    assert.equal(words.conduit[id], name);
    assert.equal(words.Requires[id], requires.replace(" (see below)", ""));
    if (id !== "link") assert.equal(words.Reaches[id], reaches); // The window gives both forms in place of "as set by the form".
    assert.deepEqual([name, CONDUITS[id].dangers.map(danger => words.danger[danger]).join(", ")], dangers[row]);
  });
  assert.equal(theirs.length, Object.keys(CONDUITS).length);
  assert.match(section(2), /only Tool and Word work without preparation[\s\S]*an action gains you a Keepsake, you can use it from your next action/);
});

test("each danger has the book's three examples", () => {
  assert.deepEqual(DANGERS.map(id => [words.danger[id], ...["minor", "moderate", "major"].map(severity => words.Example[id][severity])]), table(6, "Danger"));
});

test("each Magic Truth has the book's rating", () => {
  assert.deepEqual(Object.entries(MAGIC_TRUTHS).map(([id, risky]) => [words.Truth[id].split(":")[0], risky ? `Risky ${risky}` : "Not Risky"]), table(3, "Campaign Truth").map(([name, rating]) => [name, rating]));
});

test("the price, the Element's tag and the rote's die are still the book's", () => {
  assert.match(section(4), /Pay #strong\[1 Pneuma\] before rolling, plus any Effort/);
  assert.match(section(4), /The spell's Element counts as a relevant tag/);
  assert.match(section(5), /adds #strong\[one free bonus die\]/);
});
