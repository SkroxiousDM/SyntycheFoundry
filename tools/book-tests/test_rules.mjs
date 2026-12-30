// Checks the conflict rules against the latest book. Run tools/get-book.mjs first.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { OPTIONS, POOL_STEP } from "../../module/advance-rules.mjs";
import { ACTION_SKILLS, DISPOSITION_SKILLS, interact } from "../../module/conflict-rules.mjs";
import { thresholdsFor } from "../../module/phase-rules.mjs";
import { CALL_COST } from "../../module/reserve-rules.mjs";
import { ADVANCE_COST, QUESTIONS } from "../../module/session-rules.mjs";
import { GRADES, gradeFor } from "../../module/settle-rules.mjs";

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

test("compromise grades and injury tiers match the book", () => {
  const book = read("book/docs/2d12System/chapter-2.10-conflict-system-aftermath.typ").split("<core-compromise>")[1];
  const rows = [...book.split("==== What Compromise Means")[0].matchAll(/^ {2}\[(.+?)\], \[(.+?)\],$/gm)].map(match => match.slice(1));
  assert.deepEqual(rows, [["None", "None"], ["More than 0, less than half", "Minor"], ["At least half, less than three-quarters", "Significant"], ["Three-quarters or more", "Major"]]);
  // The Disposition left out of 8, on each side of every line.
  for (const [left, grade] of [[8, "none"], [7, "minor"], [5, "minor"], [4, "significant"], [3, "significant"], [2, "major"], [1, "major"]]) assert.equal(gradeFor(8, left), grade, `${left}`);
  const tiers = Object.entries(GRADES).filter(([, tier]) => tier).map(([grade, tier]) => `tier ${tier} for ${grade[0].toUpperCase()}${grade.slice(1)}`);
  for (const phrase of tiers) assert.ok(book.includes(phrase), phrase);
});

test("phase thresholds and call costs match the book", () => {
  const phases = read("book/docs/2d12System/chapter-adversaries-part-4.typ");
  assert.match(phases, /Record Cornered as half that value rounded down, and Desperate as one third/);
  const examples = [...phases.matchAll(/reference of (\d+) gives (?:thresholds )?(\d+) and (\d+)/g)].map(match => match.slice(1).map(Number));
  assert.equal(examples.length, 3);
  for (const [start, cornered, desperate] of examples) assert.deepEqual(thresholdsFor(start), { cornered, desperate });
  assert.match(phases, /gains \+2 to its rating\. Defend uses the card's Weak rating/);
  const [, group, established, great] = read("book/docs/2d12System/chapter-adversaries-part-2.typ").match(/costs (\d) Woe for a minion group or Minor, (\d) for Established, and (\d) for Great or Paramount/).map(Number);
  assert.deepEqual(CALL_COST, { minionGroup: group, minor: group, established, great, paramount: great });
});

test("the XP questions and the cost of an Advance match the book", () => {
  const book = read("book/docs/2d12System/chapter-2.12-advancement.typ").split("<core-earning-xp>")[1];
  const questions = [...book.split("The Belief question")[0].matchAll(/^- Did (.+)$/gm)].map(match => match[1]);
  const topics = { trigger: "playbook XP trigger", goal: "accomplish your Goal", belief: "World, Other, or Self Beliefs", instinct: "Instinct", compel: "compelled tag, Scar, Belief or Instinct" };
  assert.equal(questions.length, 5);
  Object.entries(QUESTIONS).forEach(([id, most], index) => {
    assert.ok(questions[index].includes(topics[id]), id);
    assert.equal(questions[index].includes("or 2 in a scene with lethal stakes or a listed Danger"), most === 2, id);
  });
  assert.match(book, new RegExp(`${ADVANCE_COST} XP = 1 Advance`));
  assert.match(book, /that player gets \+1 Tychē Point at the next session \(above Refresh, within the cap\)/);
});

test("the Advances and when they open match the book's table", () => {
  const book = read("book/docs/2d12System/chapter-2.12-advancement.typ").split("<core-spending-xp>")[1].split("<core-reviewing-beliefs-instincts>")[0];
  const rows = [...book.matchAll(/^ {2}\[#strong\[(.+?)\]\], \[(.+)\], \[(Any|\d+)\w*\], \[(.+)\],$/gm)];
  const advances = JSON.parse(read("lang/en-advances.json")).SYNTYCHE.Advance;
  const names = { ...advances.Option, scar: "Scar" };
  assert.deepEqual(rows.map(([, name]) => name), Object.keys(OPTIONS).map(id => names[id]));
  assert.deepEqual(rows.map(([, , , opens]) => (opens === "Any" ? 1 : Number(opens))), Object.values(OPTIONS));
  const costs = Object.fromEntries(rows.map(([, name, , , cost]) => [name, cost]));
  for (const id of ["playbook", "focus2", "focus3"]) assert.equal(costs[names[id]], "★: 1 Refresh");
  assert.equal(costs["Veteran ability"], "1 Refresh (★: 2)");
  assert.match(book, new RegExp(`\\+${POOL_STEP} to one pool's maximum`));
  assert.match(book, /at least 4 abilities from that playbook\. One per character/);
  assert.match(book, /a purchase can't take it below 1/);
});
