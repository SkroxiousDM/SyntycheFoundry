// Checks the tabs on the sheets: what each one holds, and what the Harm tab says.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const words = JSON.parse(read("lang/en-sheet.json")).SYNTYCHE;
const lookUp = key => key.split(".").slice(1).reduce((at, part) => at?.[part], words) ?? key;
globalThis.game = { i18n: { localize: lookUp, format: (key, data) => lookUp(key).replace(/{(\w+)}/g, (all, name) => data[name]) } };

const { ADVERSARY_TABS, CHARACTER_TABS, harmLabel, pressTabs, scrollAreas, tabContext } = await import("../module/tabs.mjs");
const SHEETS = { character: CHARACTER_TABS, adversary: ADVERSARY_TABS };

/** Split a sheet's template into the part above the tabs and the tabs themselves. */
function split(type) {
  const [above, ...rest] = read(`templates/${type}-sheet.hbs`).split("<section ");
  return { above, tabs: Object.fromEntries(rest.map(text => [text.match(/data-tab="(\w+)"/)[1], text.split("</section>")[0]])) };
}

test("each sheet's layout has exactly the tabs its code lists", () => {
  for (const [type, ids] of Object.entries(SHEETS)) {
    const { tabs } = split(type);
    assert.deepEqual(Object.keys(tabs), ids);
    for (const id of ids) assert.ok(tabs[id].includes(`tabs.open.${id}`) && tabs[id].includes('data-group="main"'), id);
  }
});

test("the name and the character sentence stay above the tabs", () => {
  const { above } = split("character");
  for (const name of ["name", "system.descriptor", "system.playbook", "system.focus"]) assert.ok(above.includes(`name="${name}"`), name);
  assert.ok(split("adversary").above.includes('name="name"'));
});

test("each tab holds what was agreed", () => {
  const { tabs } = split("character");
  const { tabs: card } = split("adversary");
  const holds = [
    [tabs.play, ["system.pools", "system.effortLevel", "system.tyche.value", "system.armour.value", "system.armour.shield", "system.skills", 'data-action="resist"', 'data-action="treat"', 'data-action="rest"']],
    [tabs.harm, ["list.hbs\" statuses", "list.hbs\" scars", "dying.hbs", "startDying"]],
    [tabs.character, ["system.tags", "system.beliefs", "system.goal", "system.instinct", "system.xp", "list.hbs\" specialisations", "system.advances.taken", "system.quickRecovery", "takeAdvance", "system.player", "system.setting", "system.anchor"]],
    [tabs.abilities, ["chooseAbilities"]],
    [tabs.gear, ["system.load", "list.hbs\" gear", "system.carried"]],
    [tabs.notes, ["list.hbs\" knowledge", "system.circle", "list.hbs\" contacts", "system.focusLink", "list.hbs\" favours", "system.notes"]],
    [card.play, ["system.threat", "system.shrugs", "system.bodies", "system.ratings", "system.harm", "system.powerTags", "system.weaknessTags", "useSpecial", "system.tell", "list.hbs\" statuses"]],
    [card.setup, ["system.kind\"", "system.rank", "system.role\"", "system.boss", "system.desperate", "system.strong\"", "system.poor", "fillCard"]]
  ];
  for (const [text, parts] of holds) for (const part of parts) assert.ok(text.includes(part), part);
});

test("one tab is open, and it can have its own label", () => {
  const { list, open } = tabContext(CHARACTER_TABS, "harm", { harm: "Harm (2)" });
  assert.deepEqual(list.map(({ label }) => label), ["Play", "Harm (2)", "Character", "Abilities", "Gear", "Notes"]);
  assert.deepEqual(list.filter(({ active }) => active).map(({ id }) => id), ["harm"]);
  assert.deepEqual(open, { harm: true });
  assert.deepEqual(scrollAreas(["play"]), ["", '.tab[data-tab="play"]']);
});

test("the Harm tab counts statuses, and says when the Dying clock is running", () => {
  const status = { id: "a", name: "Cut", boxes: [1] };
  assert.equal(harmLabel({ statuses: [] }), "Harm");
  assert.equal(harmLabel({ statuses: [status, status], dying: { state: "", marks: 0 } }), "Harm (2)");
  assert.equal(harmLabel({ statuses: [status], dying: { state: "dying", marks: 0 } }), "Harm: Dying");
  assert.equal(harmLabel({ statuses: [status], dying: { state: "stable", marks: 1 } }), "Harm (1)");
  assert.equal(harmLabel({ statuses: [status], dying: {} }), "Harm (1)");
});

test("tab buttons hold only text, because Foundry reads the tab from the exact element clicked", () => {
  const [, inside] = read("templates/tabs.hbs").match(/<button[^]*?aria-pressed="[^"]*">(.*?)<\/button>/);
  assert.equal(inside, "{{label}}");
});

test("pressing a tab leaves the box being typed in, then changes the tab", () => {
  const done = [];
  let press;
  const button = { dataset: { tab: "harm" }, ownerDocument: { activeElement: { blur: () => done.push("saved") } }, addEventListener: (name, run) => { assert.equal(name, "pointerdown"); press = run; } };
  pressTabs({ element: { querySelectorAll: () => [button] }, changeTab: (...args) => done.push(args) });
  press({ button: 2 });
  assert.deepEqual(done, []);
  press({ button: 0 });
  assert.deepEqual(done, ["saved", ["harm", "main"]]);
});
