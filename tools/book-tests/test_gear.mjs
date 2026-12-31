// Checks the load and anchor skill rules against the book.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ANCHOR_RATING, LOADS } from "../../module/gear-rules.mjs";

const read = name => readFileSync(new URL(`../../book/docs/2d12System/${name}`, import.meta.url), "utf8");
const playbooks = read("chapter-5-playbooks.typ");

test("each load carries what the book says, and heavy has the book's drawbacks", () => {
  for (const [name, capacity] of Object.entries(LOADS)) {
    assert.ok(playbooks.includes(`[#strong[${name[0].toUpperCase()}${name.slice(1)}];], [${capacity}],`), name);
  }
  assert.match(playbooks, /Mētis Effort costs \+1 \(\+2 in all with heavy armour\) and Stealth Difficulty is one step higher/);
});

test("armour and a shield weigh what the book says", () => {
  assert.match(playbooks, /#strong\[Light armour\];\], \[1\], \[#emph\[Armour 1\]/);
  assert.match(playbooks, /#strong\[Heavy armour\];\], \[2\], \[#emph\[Armour 2\]/);
  assert.match(playbooks, /#strong\[Shield [^\]]*\];\], \[1\], \[#emph\[\+1 Defend\] in Fight conflicts; counts as cover outside conflicts/);
});

test("an anchor skill starts at +3 or +4, and a character starts with two Knowledge Skills", () => {
  const creation = read("chapter-2.3-character-creation.typ");
  assert.ok(creation.includes(`anchor skill must sit at +${ANCHOR_RATING} or +4`));
  assert.ok(creation.includes("Start with #strong[two]"));
});
