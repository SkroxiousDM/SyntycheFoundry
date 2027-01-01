// The Spellbook window (Optional Module G): what a character knows, its rotes and what it has prepared. Its layout is in templates/spellbook.hbs.
import { LIST_TEMPLATE } from "./lists.mjs";
import { castSpell } from "./spell-cast.mjs";
import { changeSpellList, partName, spellListContext } from "./spell-lists.mjs";
import { PARTS, canCast, idsFor, knows, readSpells } from "./spell-rules.mjs";
import { magicTruth, spellcraftOn } from "./spell-settings.mjs";
import { say } from "./words.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** What a component does, shown when the pointer rests on it. */
const ABOUT = {
  element: id => say(`Spell.Touches.${id}`),
  art: id => say(`Spell.Does.${id}`),
  conduit: id => `${say("Spell.RequiresNote", { text: say(`Spell.Requires.${id}`) })} ${say("Spell.ReachesNote", { text: say(`Spell.Reaches.${id}`) })}`
};

export class Spellbook extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["syntyche"],
    position: { width: 520, height: 720 },
    window: { resizable: true },
    actions: {
      castSpell: Spellbook.#onCast,
      changeList: Spellbook.#onChangeList
    }
  };

  static PARTS = {
    book: { template: "systems/syntyche-2d12/templates/spellbook.hbs", templates: [LIST_TEMPLATE], scrollable: [".syntyche-spellbook"] }
  };

  constructor({ actor, ...options }) {
    super(options);
    this.actor = actor;
  }

  /** spell-settings.mjs looks for this when the switch changes. */
  isSpellbook = true;

  get title() {
    return say("Spell.Title", { name: this.actor.name });
  }

  async _prepareContext() {
    const { system } = this.actor._source;
    const spells = readSpells(system);
    const editable = this.actor.isOwner;
    return {
      id: this.id, editable, witch: spells.witch, canCast: editable && canCast(system),
      truth: say("Spell.TruthNow", { truth: say(`Spell.Truth.${magicTruth()}`) }),
      parts: Object.keys(PARTS).map(part => ({
        part, label: say(`Spell.Parts.${part}`),
        choices: idsFor(part).map(id => ({ id, label: partName(part, id), about: ABOUT[part](id), known: knows(spells, part, id) }))
      })),
      rotes: spellListContext("rote", spells, editable),
      prepared: spellListContext("prepared", spells, editable)
    };
  }

  /** Foundry redraws every window in a character's list when the character changes. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.actor.apps[this.id] = this;
    this.element.addEventListener("change", event => this.#onTick(event));
  }

  _onClose(options) {
    super._onClose(options);
    delete this.actor.apps[this.id];
  }

  /** Save the whole row of ticks, so two quick clicks can't undo each other. */
  #onTick({ target }) {
    if (!this.actor.isOwner) return;
    const { part } = target.dataset;
    if (target.name === "witch") return this.actor.update({ "system.spells.witch": target.checked });
    if (!(part in PARTS)) return;
    const known = [...this.element.querySelectorAll(`[data-part="${part}"]`)].filter(({ checked }) => checked).map(({ value }) => value);
    return this.actor.update({ [`system.spells.${PARTS[part]}`]: known });
  }

  static #onCast(event, target) {
    if (this.actor.isOwner) return castSpell(this.actor, target.dataset.source);
  }

  static #onChangeList(event, target) {
    if (this.actor.isOwner) return changeSpellList(this.actor, target.dataset);
  }
}

/** Open a character's Spellbook, or bring it to the front. */
export function openSpellbook(actor) {
  if (!spellcraftOn()) return;
  const id = `syntyche-spellbook-${actor.uuid.replaceAll(".", "-")}`;
  const open = foundry.applications.instances.get(id);
  return open ? open.bringToFront() : new Spellbook({ id, actor }).render({ force: true });
}
