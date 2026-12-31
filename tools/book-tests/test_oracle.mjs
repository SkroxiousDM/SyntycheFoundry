// Checks the Oracle against Module I in the latest book. Run tools/get-book.mjs first.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LIKELIHOODS, chanceOfYes, countOutcomes } from "../../module/oracle-rules.mjs";

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const words = { ...JSON.parse(read("lang/en-oracle.json")).SYNTYCHE.Oracle, Outcome: JSON.parse(read("lang/en.json")).SYNTYCHE.Outcome };
const book = read("book/docs/2d12System/chapter-3-module-i-oracle.typ");
const section = number => book.split(`=== I.${number} `)[1].split("\n=== ")[0];
const rows = text => text.split("\n").filter(line => /^ {2}\[.+\],$/.test(line)).map(line => [...line.matchAll(/\[(.+?)\]/g)].map(([, cell]) => cell));

test("each likelihood has the book's target and chance", () => {
  const ours = Object.entries(LIKELIHOODS).map(([id, target]) => [words.Likelihoods[id], String(target), `${(chanceOfYes(id) * 100).toFixed(2)}%`]);
  assert.deepEqual(ours, rows(section(2)));
});

test("each outcome has the book's answer and meaning", () => {
  const theirs = rows(section(4));
  assert.equal(theirs.length, 6);
  for (const [name, answer, meaning] of theirs) {
    const id = Object.keys(words.Outcome).find(key => words.Outcome[key] === name);
    assert.equal(words.Answer[id], answer, name);
    // "Fitting the established fiction" reads better on a card as "that fits".
    assert.equal(words.Meaning[id], meaning.replace("turn, fitting", "turn that fits"), name);
  }
});

test("the odds match the book's table", () => {
  const order = ["criticalSuccess", "cleanSuccess", "successWithComplication", "failureWithBenefit", "failureWithComplication", "criticalFailure"];
  const theirs = rows(section(7));
  assert.equal(theirs.length, 6);
  Object.keys(LIKELIHOODS).forEach((likelihood, column) => {
    const counts = countOutcomes(likelihood);
    order.forEach((outcome, row) => {
      const book = parseFloat(theirs[row][column + 1]);
      assert.ok(Math.abs(counts[outcome] / 1.44 - book) <= 0.0501, `${likelihood}, ${outcome}: ${counts[outcome] / 1.44} and ${book}`);
    });
  });
});

test("a player still has one Invoke per question, for a reroll or +2", () => {
  assert.match(section(3), /may Invoke once per question.+reroll all the dice, or add \+2 to the total/);
  assert.match(section(1), /the GM may ask on the world's behalf, and nobody can Invoke on that roll/);
});
