// Checks that the system's files agree with each other. Foundry isn't running here, so its classes are stand-ins.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { LIKELIHOODS, RIDERS } from "../module/oracle-rules.mjs";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = path => readFileSync(join(root, path), "utf8");
const manifest = JSON.parse(read("system.json"));
/** Foundry adds the second file's words to the first's. */
const merge = (first, second) => Object.entries(second).reduce((all, [key, value]) => ({ ...all, [key]: typeof value === "object" ? merge(all[key] ?? {}, value) : value }), first);
const words = manifest.languages.map(({ path }) => JSON.parse(read(path))).reduce(merge);
const lookUp = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);

class NumberField { constructor(options) { this.options = options; } }
class StringField {}
class HTMLField extends StringField {}
class ObjectField {}
class BooleanField {}
class ArrayField { constructor(element) { this.element = element; } }
class SchemaField { constructor(fields) { this.fields = fields; } }
class ItemSheetV2 {}
class ActorSheetV2 {
  constructor(document) { this.document = document; }
  async _prepareContext() { return {}; }
}

const registered = [];
let start;
globalThis.foundry = {
  data: { fields: { ArrayField, BooleanField, HTMLField, NumberField, ObjectField, SchemaField, StringField } },
  abstract: { TypeDataModel: class {} },
  documents: { Actor: class {}, Item: class {} },
  applications: {
    api: { ApplicationV2: class {}, HandlebarsApplicationMixin: Base => class extends Base {} },
    handlebars: { renderTemplate: async () => "" },
    sheets: { ActorSheetV2, ItemSheetV2 },
    apps: { DocumentSheetConfig: { registerSheet: (...args) => registered.push(args) } }
  }
};
globalThis.CONFIG = { Actor: { dataModels: {} }, Item: { dataModels: {} }, queries: {} };
globalThis.game = { settings: { register: () => {} } };
globalThis.Hooks = { once: (name, run) => { if (name === "init") start = run; }, on: () => {} };

await import("../syntyche.mjs");
start();
const { POOLS, SKILLS, TAGS } = await import("../module/data-models.mjs");
const { BONUS_SOURCES, DIFFICULTIES } = await import("../module/roll-rules.mjs");
const { SEVERITIES } = await import("../module/card-rules.mjs");
const { SceneList } = await import("../module/scene-list.mjs");
const { EntrySheet } = await import("../module/entry-sheet.mjs");
const { AdversarySheet } = await import("../module/adversary-sheet.mjs");
const { POWER_TAGS, WEAKNESS_TAGS } = await import("../module/adversary-model.mjs");
const { RANKS, RATINGS, ROLES } = await import("../module/adversary-rules.mjs");
const { PACKS, makeItems } = await import("./build-packs.js");
const { ConflictWindow } = await import("../module/conflict.mjs");
const { ClocksWindow } = await import("../module/clocks.mjs");
const { NAMED_SIZES, TYPES } = await import("../module/clock-rules.mjs");
const { SUPERIORITY } = await import("../module/conflict-rules.mjs");
const { DESPERATE_ACTIONS, PHASES, UNLOCKS } = await import("../module/phase-rules.mjs");
const { GRADES, OUTCOMES: SETTLED, TERMS } = await import("../module/settle-rules.mjs");
const { EFFECTS, MARKERS } = await import("../module/effect-rules.mjs");
const { SCALES } = await import("../module/lists.mjs");
const { BELIEFS, QUESTIONS } = await import("../module/session-rules.mjs");
const { OPTIONS } = await import("../module/advance-rules.mjs");
const { LOADS } = await import("../module/gear-rules.mjs");
const { RESTS } = await import("../module/rest-rules.mjs");
const { RECOVERIES } = await import("../module/track-rules.mjs");
const { ADVERSARY_TABS, CHARACTER_TABS } = await import("../module/tabs.mjs");
const { Spellbook } = await import("../module/spellbook.mjs");
const { DANGERS: SPELL_DANGERS, FORMS, MAGIC_TRUTHS, PARTS: SPELL_PARTS, SCOPES, idsFor } = await import("../module/spell-rules.mjs");
const { Tracker } = await import("../module/tracker.mjs");
const ASKED = ["against", "commit", "changeDie", "help", "invoke", "state", "add", "bank", "burn", "dry"];
const KINDS = ["status", "condition", "truth"];
const OUTCOMES = ["cleanSuccess", "successWithComplication", "criticalSuccess", "failureWithBenefit", "failureWithComplication", "criticalFailure", "waiting", "tie", "stalemate", "beaten", "automaticSuccess"];
const sheetFor = type => registered.find(([, , , { types }]) => types.includes(type));
const [, , Sheet, options] = sheetFor("character");
const template = read("templates/character-sheet.hbs");

test("the id is unchanged and every listed file exists", () => {
  assert.equal(manifest.id, "syntyche-2d12"); // Existing worlds need this id.
  for (const path of [...manifest.esmodules, ...manifest.styles, ...manifest.languages.map(l => l.path)]) {
    assert.ok(existsSync(join(root, path)), path);
  }
  for (const { template, templates = [] } of [Sheet, AdversarySheet, EntrySheet, Tracker, SceneList, ConflictWindow, ClocksWindow, Spellbook].flatMap(({ PARTS }) => Object.values(PARTS))) {
    for (const path of [template, ...templates]) assert.ok(existsSync(join(root, path.replace(`systems/${manifest.id}/`, ""))), path);
    // Foundry can only use a shared template if the window lists it.
    for (const [, path] of read(template.replace(`systems/${manifest.id}/`, "")).matchAll(/{{> "([^"]+)"/g)) assert.ok(templates.includes(path), path);
  }
});

test("each words file adds to the others and replaces nothing", () => {
  const paths = (object, start = "") => Object.entries(object).flatMap(([key, value]) => typeof value === "object" ? paths(value, `${start}${key}.`) : [`${start}${key}`]);
  const all = manifest.languages.flatMap(({ path }) => paths(JSON.parse(read(path))));
  assert.deepEqual(all.filter((path, index) => all.indexOf(path) !== index), []);
});

test("the install links point to this version's release", () => {
  const releases = "https://github.com/SkroxiousDM/SyntycheFoundry/releases";
  assert.equal(manifest.manifest, `${releases}/latest/download/system.json`);
  assert.equal(manifest.download, `${releases}/download/v${manifest.version}/syntyche-2d12.zip`);
});

test("the manifest gives a minimum and a verified Foundry version", () => {
  // Without a verified version, Foundry may list the system but not offer it for new worlds.
  assert.ok(manifest.compatibility.minimum);
  assert.ok(manifest.compatibility.verified);
});

test("every Actor type has a data model, a sheet and a name", () => {
  const types = Object.keys(manifest.documentTypes.Actor);
  assert.deepEqual(Object.keys(CONFIG.Actor.dataModels), types);
  for (const type of types) {
    const [, scope, , { types: listed, label }] = sheetFor(type);
    assert.equal(scope, manifest.id);
    assert.deepEqual(listed, [type]);
    assert.ok(words.TYPES.Actor[type] && lookUp(words, label), type);
  }
});

/** Follow a saved value down through the data model, and list the text it finds. */
function compare(field, value, path, found) {
  if (field instanceof SchemaField) {
    if (value === null) return;
    assert.deepEqual(Object.keys(value).filter(key => !(key in field.fields)), [], `${path} isn't saved`);
    for (const [key, inner] of Object.entries(field.fields)) {
      assert.ok(key in value, `${path}.${key} is missing`);
      compare(inner, value[key], path ? `${path}.${key}` : key, found);
    }
  } else if (field instanceof ArrayField) for (const item of value) compare(field.element, item, `${path}.*`, found);
  else if (field instanceof StringField) found.push({ path, value, html: field instanceof HTMLField });
}

test("the compendiums fit the data models, and all formatted text is listed in the manifest", () => {
  assert.deepEqual(Object.keys(CONFIG.Item.dataModels), Object.keys(manifest.documentTypes.Item));
  assert.deepEqual(sheetFor("focus")[3].types, Object.keys(manifest.documentTypes.Item));
  assert.deepEqual(manifest.packs.map(pack => pack.name), Object.keys(PACKS));
  const ids = [];
  for (const [pack, count] of Object.entries({ descriptors: 24, playbooks: 6, focuses: 23 })) {
    const items = makeItems(pack);
    const { type } = PACKS[pack];
    assert.equal(items.length, count);
    assert.ok(words.TYPES.Item[type] && words.SYNTYCHE.Sentence[type] && words.SYNTYCHE.Sheet.Read[type], type);
    const found = [];
    for (const item of items) {
      ids.push(item._id);
      assert.match(item._id, /^[a-zA-Z0-9]{16}$/);
      compare(new SchemaField(CONFIG.Item.dataModels[type].defineSchema()), item.system, "", found);
    }
    for (const { path, value, html } of found) {
      assert.ok(!value.includes("{{"), `${path}: ${value}`);
      if (!html) assert.doesNotMatch(value, /<|&\w+;/, path);
    }
    const formatted = new Set(found.filter(({ html }) => html).map(({ path }) => path));
    assert.deepEqual(new Set(manifest.documentTypes.Item[type].htmlFields), formatted, type);
  }
  const adversaries = makeItems("adversaries");
  assert.equal(adversaries.length, 8);
  for (const actor of adversaries) {
    ids.push(actor._id);
    assert.equal(actor._key, `!actors!${actor._id}`);
    const found = [];
    compare(new SchemaField(CONFIG.Actor.dataModels.adversary.defineSchema()), actor.system, "", found);
    for (const { path, value } of found) assert.doesNotMatch(value, /{{|<|&\w+;/, `${actor.name} ${path}`);
  }
  assert.equal(new Set(ids).size, 61);
  assert.ok(!makeItems("focuses").some(item => item.name === "Lives Off the Land"));
});

/** Check that each box on a sheet has a saved field, and return how many boxes there are. */
function checkForm(type, text, groups) {
  const schema = CONFIG.Actor.dataModels[type].defineSchema();
  const names = [...text.matchAll(/ name="system\.([^"]+)"/g)].map(match => match[1]);
  const paths = names.flatMap(name => name.includes("{{id}}") ? groups[name.split(".")[0]].map(id => name.replace("{{id}}", id)) : [name]);
  for (const path of paths) {
    const field = path.split(".").reduce((at, key) => (at?.fields ?? at)?.[key], schema);
    assert.ok([BooleanField, NumberField, StringField].some(kind => field instanceof kind), path);
  }
  return paths.length;
}

test("the formatted text in a character's Veteran abilities is listed in the manifest", () => {
  const { element } = CONFIG.Actor.dataModels.character.defineSchema().veterans;
  const formatted = Object.entries(element.fields).filter(([, field]) => field instanceof HTMLField).map(([name]) => `veterans.*.${name}`);
  assert.deepEqual(manifest.documentTypes.Actor.character.htmlFields, formatted);
});

test("every form field on the sheets is saved", () => {
  assert.equal(TAGS.length, 12);
  assert.equal(checkForm("character", template, { skills: Object.keys(SKILLS), tags: TAGS, pools: POOLS, beliefs: BELIEFS }), 94);
  const groups = { ratings: RATINGS, powerTags: POWER_TAGS, weaknessTags: WEAKNESS_TAGS };
  assert.equal(checkForm("adversary", read("templates/adversary-sheet.hbs"), groups), 50);
});

test("only the GM can open the adversary compendium", () => {
  assert.deepEqual(manifest.packs.filter(pack => pack.ownership.PLAYER === "NONE").map(pack => pack.name), ["adversaries"]);
});

test("the book's 20 skills each have a pool", () => {
  assert.equal(Object.keys(SKILLS).length, 20);
  assert.deepEqual(POOLS.map(pool => Object.values(SKILLS).filter(id => id === pool).length), [5, 4, 6, 5]);
});

test("every phrase in the templates and code has English text", () => {
  const templates = readdirSync(join(root, "templates")).map(name => read(`templates/${name}`)).join("\n");
  const code = readdirSync(join(root, "module")).map(name => read(`module/${name}`)).join("\n");
  const keys = [
    options.label,
    ...[...templates.matchAll(/localize "([^"]+)"/g)].map(match => match[1]),
    ...[...code.matchAll(/"((?:Ability|Action|Advance|Adversary|Ask|Belief|Buy|Card|Clock|Conflict|Drop|Dying|Fill|Gear|Heal|Identity|Kind|List|Marker|NewDay|Notes|Oracle|Paid|Phase|Reserve|Resist|Rest|Roll|Scar|Scene|Session|Settle|Setup|Six|Special|Specialisation|Spell|Stop|Tab|Totals|Tracker|Treat|Volley)\.\w+)"/g)].map(match => `SYNTYCHE.${match[1]}`),
    ...[...`${code}${read("syntyche.mjs")}`.matchAll(/"(SYNTYCHE\.[\w.]+)"/g)].map(match => match[1])
  ];
  for (const key of keys) assert.equal(typeof lookUp(words, key), "string", key);

  // Phrases whose last word is filled in while the system runs.
  const groups = {
    Pool: POOLS,
    "Advance.Option": [...Object.keys(OPTIONS), "component"],
    "Advance.Gain": [...Object.keys(OPTIONS), "component"],
    "Advance.Pick": ["skill", "specialisation", "pool", "edge", "tag", "scar", "playbook", "focus2", "focus3", "veteran", "capstone", "component"],
    "Advance.Words": ["specialisation", "tag", "component"],
    "Advance.Reminder": ["pool", "scar", "refresh", "component"],
    "Advance.Rest": Object.keys(SPELL_PARTS),
    "Advance.Reason": ["xp", "option", "choice", "words", "sameTag", "opens", "skillsFull", "pyramid", "noSkill", "edgeFull", "noScar", "quickTaken", "refreshFull", "effortHeld", "effortFirst", "capstoneHeld", "capstoneNeeds", "noFocus", "noPlaybook", "noOthers", "noneLeft", "refreshLow", "spellsFull"],
    "Oracle.Likelihoods": Object.keys(LIKELIHOODS),
    "Oracle.Answer": Object.keys(RIDERS),
    "Oracle.Meaning": Object.keys(RIDERS),
    ...Object.fromEntries(["Waiting", "Write", "Edit", "Clause"].map(id => [`Oracle.${id}`, ["and", "but"]])),
    ...Object.fromEntries([...Object.keys(SPELL_PARTS).map(part => [part, idsFor(part)]), ["Touches", idsFor("element")], ["Does", idsFor("art")], ["Requires", idsFor("conduit")], ["Reaches", idsFor("conduit")],
      ["form", FORMS], ["danger", SPELL_DANGERS], ["Truth", Object.keys(MAGIC_TRUTHS)], ["Scope", Object.keys(SCOPES)], ["Part", Object.keys(SPELL_PARTS)], ["Parts", Object.keys(SPELL_PARTS)],
      ...["Add", "None", "Unnamed", "Hint"].map(id => [id, ["rote", "prepared"]]), ...SPELL_DANGERS.map(id => [`Example.${id}`, ["minor", "moderate", "major"]]),
      ["Problem", ["unfinished", "unknown"]], ["Warn", ["unprepared", "tooSlow"]], ["Stop", ["gone", "parts", "unknown", "danger"]]].map(([id, ids]) => [`Spell.${id}`, ids])),
    Spell: ["TargetNote", "TriggerNote", "GoalNote", "DurationNote"],
    "Gear.Size": Object.keys(LOADS),
    "Gear.Effect": Object.keys(LOADS),
    ...Object.fromEntries(["Add", "None", "Unnamed", "Label", "Hint"].map(id => [`Notes.${id}`, ["gear", "knowledge", "contact", "favour"]])),
    Belief: BELIEFS,
    Tab: [...CHARACTER_TABS, ...ADVERSARY_TABS],
    "Session.Question": Object.keys(QUESTIONS),
    "Conflict.Side": ["party", "gm"],
    "Conflict.Result": ["independent", "versus", "trumped", "lost"],
    "Conflict.Rotation": ["out", "twice", "acted"],
    "Conflict.Confirm": ["Lock", "End", "MoveOn", "Clear", "Apply", "Effects"],
    "Conflict.ConfirmHint": ["Lock", "End", "MoveOn", "Clear", "Apply", "Effects"],
    Conflict: ["AlreadyIn", "RemoveLocked", "NotReady", "NotFinished", "AlreadyLocked", "Incomplete", "TooLate", "SameAction", "GMOnly", "AlreadyBegun", "NoLeader", "NoRoll", "NoValue", "OneBoss", "NotLeader", "AlreadyRolled", "NotYours", "StepRolled", "CannotAct", "CannotCall", "NoCaller"],
    "Phase.Name": PHASES,
    "Phase.Card": PHASES,
    "Phase.Action": ["choose", ...DESPERATE_ACTIONS],
    "Phase.Unlock": ["choose", "notChosen", ...UNLOCKS],
    "Phase.State": ["next", "on", "paused"],
    "Phase.Problem": ["LowRank", "NoAction", "NoRating", "NoUnlock"],
    "Phase.LockedHint": ["locked", "next"],
    "Reserve.Status": ["called", "arrived"],
    "Volley.Winner": ["party", "gm", "mutual"],
    "Volley.WinnerHint": ["one", "mutual"],
    "Settle.Outcome": Object.keys(SETTLED),
    "Settle.Grade": Object.keys(GRADES),
    "Settle.Meaning": Object.keys(GRADES),
    "Settle.NoGrade": ["setup", "concession", "mutual"],
    "Settle.Recorded": ["current", "changed"],
    ...Object.fromEntries(["win", "concession", "mutual"].map(kind => [`Settle.Terms.${kind}`, TERMS])),
    "Setup.Superiority": SUPERIORITY,
    "Setup.Sum": ["typed", "noRoll", "roll", "value", "backer", "backers", "others", "tags", "ambush", "minimum", "superiority"],
    "Setup.Missing": ["NoLeader", "NoRoll", "NoValue"],
    "Setup.Winner": ["party", "gm", "mutual"],
    "Setup.WinnerHint": ["one", "mutual"],
    Rank: Object.keys(RANKS),
    Role: Object.keys(ROLES),
    RoleTrait: Object.keys(ROLES),
    Rating: RATINGS,
    Skill: Object.keys(SKILLS),
    Difficulty: Object.keys(DIFFICULTIES),
    Bonus: Object.keys(BONUS_SOURCES),
    BonusHint: Object.keys(BONUS_SOURCES),
    Cost: Object.keys(BONUS_SOURCES).filter(id => id !== "help"),
    Shortage: ["effortLevel", "pool", "weal"],
    Outcome: OUTCOMES,
    OutcomeHint: OUTCOMES,
    Power: ["base", "margin", "tags", "critical", "bought", "burned", "listed", "weaknesses", "other"],
    Severity: Object.keys(SEVERITIES),
    Source: ["roll", "risk"],
    AskHint: ASKED,
    AskButton: ASKED,
    Action: [...ASKED, "buyOff", "reduce", "powerEffort", "powerWeal", "dryFor"],
    Paid: ["help", "invoke", "reroll", "buyOff", "reduce", "powerEffort", "powerWeal", "bank", "add", "burn", "dry", "changeDie"],
    Stop: ["closed", "notYours", "points", "tyche", "effortLevel", "weal", "woe", "bank", "tag", "commit", "die", "total"],
    Marker: MARKERS,
    "Buy.Name": Object.keys(EFFECTS),
    "Buy.Hint": Object.keys(EFFECTS),
    "Buy.Status": ["waiting", "offered", "resisting", "applied", "declined", "cancelled"],
    "Buy.Label": ["status", "truth", "condition", "tag", "clockName", "tier", "tierLower", "rating", "ratingLower", "segments", "question", "goal", "action", "note"],
    "Buy.Stop": ["effect", "once", "target", "name", "level", "ability", "power", "noStatus", "noCondition", "alreadySuppressed", "alreadyWaiting", "conflictOver", "noWoe", "clockShut", "clockRoom"],
    "Buy.Result": ["noted", "byHand", "now", "gone", "suppressed", "disarmed", "startTag", "scene", "woe", "noHarm"],
    "Clock.Type": TYPES,
    "Clock.TypeChoice": TYPES,
    "Clock.Size": Object.values(NAMED_SIZES),
    "Clock.Do": ["woe", "free", "fill", "unfill", "reset", "show", "hide", "open", "edit", "remove"],
    "Clock.News": ["filled", "shown", "opened"],
    "Clock.Stop": ["gone", "full", "empty", "locked", "type", "name", "size", "link"],
    DryStatus: POOLS,
    "Resist.Use": POOLS,
    Resist: ["LessResist", "LessArmour", "LessAbility"],
    Armour: ["None", "Light", "Heavy"],
    "Rest.Name": RESTS,
    "Rest.Next": RESTS,
    "Rest.Text": RESTS,
    "Rest.Problem": ["number", "full", "tier", "points"],
    Kind: ["none", ...RECOVERIES],
    "Treat.Way": ["roll", "routine", "ability"],
    "Treat.WayHint": ["roll", "routine", "routineGM", "ability"],
    "Treat.Hint": RECOVERIES,
    "Treat.Stop": ["nothing", "kind", "six", "treated", "limit", "depletion", "ability"],
    "NewDay.Clock": ["first", "back", "passed"],
    Effect: ["harmful", "helpful"],
    Scale: SCALES,
    Sentence: ["descriptor", "playbook", "focus"],
    Tier: ["tier1", "tier2", "tier3", "major", "capstone"],
    "Ability.hint": ["playbook", "focus"],
    "List.add": KINDS,
    "List.empty": KINDS,
    "List.hint": KINDS,
    "List.apply": ["status", "condition"],
    "List.six": ["status", "condition"]
  };
  for (const [group, ids] of Object.entries(groups)) {
    for (const id of ids) assert.equal(typeof lookUp(words.SYNTYCHE, `${group}.${id}`), "string", `${group}.${id}`);
  }
});
