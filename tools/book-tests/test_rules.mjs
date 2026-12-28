// Checks the conflict rules against the latest book. Run tools/get-book.mjs first.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACTION_SKILLS, DISPOSITION_SKILLS, interact } from "../../module/conflict-rules.mjs";

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const words = JSON.parse(read("lang/en.json")).SYNTYCHE;
const readBook = () => read("book/docs/2d12System/chapter-2.10-conflict-system.typ");

test("actions interact as the book's table says", () => {
  const book = readBook().split("==== Action Interactions")[1];
  const rows = [...book.matchAll(/^ {2}\[(Attack|Defend|Feint|Maneuver)\], \[(.+?)\], \[(.+?)\], \[(.+?)\], \[(.+?)\],$/gm)];
  assert.equal(rows.length, 4);
  const columns = ["Attack", "Defend", "Feint", "Maneuver"];
  for (const [, mine, ...cells] of rows) {
    cells.forEach((cell, index) => {
      const theirs = columns[index];
      const expected = cell.includes(";") ? [mine, theirs].map(name => cell.match(new RegExp(`${name} (\\w+)`))[1]) : [cell.toLowerCase(), cell.toLowerCase()];
      assert.deepEqual(interact(mine.toLowerCase(), theirs.toLowerCase()), expected, `${mine} and ${theirs}`);
    });
  }
});

test("the Disposition skills match the book's table", () => {
  const book = readBook().split("<core-conflict-types>")[1].split("<core-scripting-volleys>")[0];
  for (const [type, skills] of Object.entries(DISPOSITION_SKILLS)) {
    const cell = book.split(`[${type}], [`)[1].split("]")[0];
    assert.equal(skills.map(skill => words.Skill[skill]).join(" or "), cell.split(",")[0]);
  }
});

test("each action's skills match the book's table", () => {
  const book = readBook().split("<core-conflict-types>")[1].split("<core-scripting-volleys>")[0];
  for (const [type, actions] of Object.entries(ACTION_SKILLS)) {
    const cells = [...book.split(`[${type}], `)[1].split("\n")[0].matchAll(/\[([^\]]*)\]/g)].map(match => match[1]);
    // The first cell holds the Disposition skills. A dash means the action isn't available. The book shortens Drive/Pilot here.
    const listed = cells.slice(1).map(cell => (cell === "---" ? [] : cell.split(" / ")));
    const ours = ["attack", "defend", "feint", "maneuver"].map(action => actions[action].map(skill => words.Skill[skill].split("/")[0]));
    assert.deepEqual(ours, listed, type);
  }
});
