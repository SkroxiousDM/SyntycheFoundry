// What Foundry saves for a character. Adversaries use some of the same fields; see adversary-model.mjs.
import { DYING_SIZE } from "./dying-rules.mjs";
import { MAX_ITEM_LOAD } from "./gear-rules.mjs";
import { MAX_ARMOUR } from "./resist-rules.mjs";
import { RESTS } from "./rest-rules.mjs";
import { BELIEFS } from "./session-rules.mjs";
import { MAX_DAYS } from "./treatment-rules.mjs";

const { ArrayField, BooleanField, HTMLField, NumberField, SchemaField, StringField } = foundry.data.fields;

/** The four pools, in the order the character sheet lists them. */
export const POOLS = ["soma", "metis", "psyche", "pneuma"];

/** The 20 skills, and the pool that pays for each by default (Core Rules §3.3). */
export const SKILLS = {
  athletics: "soma", brawl: "soma", fight: "soma", endure: "soma", survival: "soma",
  shoot: "metis", stealth: "metis", drive: "metis", craft: "metis",
  notice: "psyche", investigate: "psyche", lore: "psyche", tech: "psyche", medicine: "psyche", deceive: "psyche",
  will: "pneuma", persuade: "pneuma", intimidate: "pneuma", empathy: "pneuma", arcana: "pneuma"
};

export const MAX_SKILL = 4;

/** Edge can't go above 3 in a pool (Core Rules §12). Penalties can take it below 0. */
export const MAX_EDGE = 3;

/** How many times a character can use Effort on one roll (Core Rules §2.4). */
export const MAX_EFFORT_LEVEL = 3;

/** Refresh runs from 1 to 3 (Core Rules §4.1). */
export const MAX_REFRESH = 3;

/** The character sheet's 12 tag slots. */
export const TAGS = Array.from({ length: 12 }, (_, index) => `tag${index + 1}`);

export function wholeNumber(limits) {
  return new NumberField({ required: true, nullable: false, integer: true, ...limits });
}

function pool() {
  const points = () => wholeNumber({ min: 0, initial: 0 });
  return new SchemaField({
    value: points(),
    max: points(),
    edge: wholeNumber({ max: MAX_EDGE, initial: 0 })
  });
}

/** 0 is untrained. */
function skill() {
  return wholeNumber({ min: 0, max: MAX_SKILL, initial: 0 });
}

function tag() {
  // A tag is suppressed by Disarm or Weaken, and burned for Power.
  return new SchemaField({ name: new StringField(), burned: new BooleanField(), suppressed: new BooleanField() });
}

const words = () => new StringField({ initial: "" });

/** A status keeps the pool that ran dry, if that is what caused it, and how it recovers (Core Rules §5.1, §6.2, §6.6). */
export function status() {
  return new SchemaField({
    id: new StringField(),
    name: new StringField(),
    helpful: new BooleanField(),
    marks: new ArrayField(wholeNumber({ min: 1, max: 6 })),
    scope: new StringField(),
    ending: new StringField(),
    pool: new StringField(),
    recovery: new StringField(), // Its kind: see RECOVERIES in track-rules.mjs.
    // For injuries only: whether ordinary treatment has lowered it, whether it can heal, and the full days it has spent healing.
    treated: new BooleanField(),
    ready: new BooleanField(),
    days: wholeNumber({ min: 0, max: MAX_DAYS, initial: 0 })
  });
}

/** A Scar without a name is waiting for the player and GM to agree on the words (Core Rules §6.3). */
const scar = () => new SchemaField({ id: new StringField(), name: new StringField(), pool: new StringField() });

/** One line of the Advances history, in the words the chat card used. The number is the count when it was taken. */
const advance = () => new SchemaField({ id: words(), number: wholeNumber({ min: 0, initial: 0 }), text: words() });

const specialisation = () => new SchemaField({ id: words(), skill: words(), name: words() });

/** The lists on the Gear and Notes tabs. An item's tags are the player's own words. "owing" is a favour the character owes. */
const item = () => new SchemaField({ id: words(), name: words(), load: wholeNumber({ min: 0, max: MAX_ITEM_LOAD, initial: 0 }), tags: words(), signature: new BooleanField() });
const knowledge = () => new SchemaField({ id: words(), name: words() });
const contact = () => new SchemaField({ id: words(), name: words(), note: words() });
const favour = () => new SchemaField({ id: words(), name: words(), owing: new BooleanField() });

/** The Spellbook (Optional Module G). See spell-rules.mjs for the ids. A Prepared line keeps the id of its rote, or the parts already chosen. */
const rote = () => new SchemaField({ id: words(), name: words(), element: words(), art: words(), conduit: words(), target: words(), effect: words(), scope: words(), duration: words(), danger: words() });
const prepared = () => new SchemaField({ id: words(), name: words(), conduit: words(), form: words(), target: words(), rote: words(), element: words(), art: words() });
const spellbook = () => new SchemaField({
  elements: new ArrayField(words()), arts: new ArrayField(words()), conduits: new ArrayField(words()),
  rotes: new ArrayField(rote()), prepared: new ArrayField(prepared()), witch: new BooleanField()
});

/** A copy of an ability from another Playbook. "from" is that Playbook's name. The other fields match the abilities in item-models.mjs. */
function veteran() {
  const html = () => new HTMLField({ initial: "" });
  return new SchemaField({
    id: words(), name: words(), tier: words(), from: words(),
    major: new BooleanField(), capstone: new BooleanField(),
    trigger: html(), cost: html(), benefit: html(), limit: html(),
    modules: new ArrayField(words()), gmNotes: new ArrayField(words())
  });
}

/** One Dying clock. See dying-rules.mjs for what each field means. */
function dying() {
  return new SchemaField({
    state: new StringField({ initial: "" }), // "", "dying", "stable" or "dead".
    marks: wholeNumber({ min: 0, max: DYING_SIZE, initial: 0 }),
    status: new StringField({ initial: "" }), // The id of the injury it's for.
    interval: new StringField({ initial: "" }),
    began: new StringField({ initial: "" })
  });
}

export class CharacterData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      descriptor: new StringField(),
      playbook: new StringField(),
      focus: new StringField(),
      player: words(),
      setting: words(),
      anchor: words(), // The id of the playbook's anchor skill (Core Rules §3.3).
      effortLevel: wholeNumber({ min: 1, max: MAX_EFFORT_LEVEL, initial: 1 }),
      tyche: new SchemaField({
        value: wholeNumber({ min: 0, initial: MAX_REFRESH }),
        refresh: wholeNumber({ min: 1, max: MAX_REFRESH, initial: MAX_REFRESH })
      }),
      pools: new SchemaField(Object.fromEntries(POOLS.map(id => [id, pool()]))),
      skills: new SchemaField(Object.fromEntries(Object.keys(SKILLS).map(id => [id, skill()]))),
      tags: new SchemaField(Object.fromEntries(TAGS.map(id => [id, tag()]))),
      // The player's own words (Core Rules §3.5). Ending a session clears an accomplished Goal.
      beliefs: new SchemaField(Object.fromEntries(BELIEFS.map(id => [id, words()]))),
      goal: words(),
      instinct: words(),
      xp: wholeNumber({ min: 0, initial: 0 }),
      // Advances taken decides which options are open. The history is only a record, so the two can differ (Core Rules §12.2).
      advances: new SchemaField({ taken: wholeNumber({ min: 0, initial: 0 }), history: new ArrayField(advance()) }),
      specialisations: new ArrayField(specialisation()), // Core Rules §3.3.
      quickRecovery: new BooleanField(),
      mvp: new BooleanField(), // Whether the next New session gives an extra Tychē Point.
      abilities: new ArrayField(new StringField()), // The ids of the Playbook and Focus abilities the character has.
      veterans: new ArrayField(veteran()), // Kept apart from "abilities", which holds only ids from the character's own Playbook and Focus.
      statuses: new ArrayField(status()),
      scars: new ArrayField(scar()),
      scarred: new BooleanField(), // Whether tier 6 has already given a Scar in this scene.
      dying: dying(),
      armour: new SchemaField({ value: wholeNumber({ min: 0, max: MAX_ARMOUR, initial: 0 }), note: new StringField(), damaged: new BooleanField(), shield: new BooleanField() }),
      load: new StringField({ initial: "normal" }), // One of LOADS in gear-rules.mjs.
      gear: new ArrayField(item()), // Only what the character has now.
      carried: words(), // Items that are always carried and have no load.
      // Characters start with two Knowledge Skills and one contact to name (Core Rules §3.3, §3.6). Fixed ids keep the empty lines the same each time.
      knowledge: new ArrayField(knowledge(), { initial: () => ["knowledge1", "knowledge2"].map(id => ({ id, name: "" })) }),
      circle: words(),
      contacts: new ArrayField(contact(), { initial: () => [{ id: "contact1", name: "", note: "" }] }),
      favours: new ArrayField(favour()),
      focusLink: words(),
      notes: words(),
      spells: spellbook(),
      // How many rests the character has had in this cycle, and a recovery roll whose points haven't been split yet.
      rest: new SchemaField({ taken: wholeNumber({ min: 0, max: RESTS.length - 1, initial: 0 }), points: wholeNumber({ min: 0, initial: 0 }), message: new StringField() })
    };
  }
}
