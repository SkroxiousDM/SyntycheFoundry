// The character sheet window. Its layout is in templates/character-sheet.hbs.
import { ABILITY_TEMPLATE, chooseAbilities, chosenAbilities, heldEntries } from "./abilities.mjs";
import { takeAdvance } from "./advance.mjs";
import { changeRecords, historyRows, specialisationContext } from "./advance-lists.mjs";
import { MAX_EDGE, MAX_EFFORT_LEVEL, MAX_REFRESH, MAX_SKILL, POOLS, SKILLS, TAGS } from "./data-models.mjs";
import { addEntry } from "./drop.mjs";
import { DYING_TEMPLATE, mortalInjuries, showDying, startDying } from "./dying.mjs";
import { ITEM_MODELS } from "./item-models.mjs";
import { LIST_TEMPLATE, changeList, listContext } from "./lists.mjs";
import { openResist } from "./resist.mjs";
import { nextRest } from "./rest-rules.mjs";
import { takeRest } from "./rest.mjs";
import { rollSkill } from "./roll.mjs";
import { tycheCap } from "./roll-rules.mjs";
import { changeScars, scarContext } from "./scars.mjs";
import { ADVANCE_COST, BELIEFS } from "./session-rules.mjs";
import { CHARACTER_TABS, TABS_TEMPLATE, harmLabel, pressTabs, scrollAreas, tabContext } from "./tabs.mjs";
import { openTreat } from "./treat.mjs";
import { openTracker } from "./tracker.mjs";
import { say } from "./words.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

export class CharacterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["syntyche", "character"],
    position: { width: 640, height: 800 },
    window: { resizable: true },
    form: { submitOnChange: true }, // Save each field as soon as it changes.
    actions: {
      rollSkill: CharacterSheet.#onRollSkill,
      changeList: CharacterSheet.#onChangeList,
      chooseAbilities: CharacterSheet.#onChooseAbilities,
      readEntry: CharacterSheet.#onReadEntry,
      resist: CharacterSheet.#onResist,
      rest: CharacterSheet.#onRest,
      treat: CharacterSheet.#onTreat,
      takeAdvance: CharacterSheet.#onTakeAdvance,
      startDying: CharacterSheet.#onStartDying,
      openTracker: () => openTracker()
    }
  };

  static PARTS = {
    sheet: { template: "systems/syntyche-2d12/templates/character-sheet.hbs", templates: [LIST_TEMPLATE, ABILITY_TEMPLATE, DYING_TEMPLATE, TABS_TEMPLATE], scrollable: scrollAreas(CHARACTER_TABS) }
  };

  /** The tab each person has open is their own, and stays open when the sheet redraws. */
  tabGroups = { main: "play" };

  /** Gather what the template shows. */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    // _source holds the saved values, so the form never saves a calculated one by mistake.
    const { name, system } = this.document._source;
    const held = heldEntries(this.document);
    const statuses = listContext("status", system.statuses, this.isEditable);
    // The Dying clock sits beside its injury, or below the list if that injury is gone.
    const dying = showDying(this.document);
    const injury = dying && statuses.rows.find(({ id }) => id === dying.status);
    if (injury) injury.dying = dying;
    return Object.assign(context, {
      name,
      system,
      tabs: tabContext(CHARACTER_TABS, this.tabGroups.main, { harm: harmLabel(system) }),
      maxEdge: MAX_EDGE,
      maxSkill: MAX_SKILL,
      maxEffortLevel: MAX_EFFORT_LEVEL,
      maxRefresh: MAX_REFRESH,
      maxTyche: tycheCap(system.tyche.refresh),
      armour: ["None", "Light", "Heavy"].map((id, value) => ({ value, label: say(`Armour.${id}`), selected: value === system.armour.value })),
      rest: system.rest.points ? say("Rest.Pending", { points: system.rest.points }) : say(`Rest.Next.${nextRest(system.rest.taken)}`),
      tags: TAGS.map(id => ({ id, ...system.tags[id] })),
      beliefs: BELIEFS.map(id => ({ id, label: say(`Belief.${id}`), text: system.beliefs?.[id] ?? "" })),
      canAdvance: system.xp >= ADVANCE_COST,
      history: historyRows(system.advances?.history),
      specialisations: specialisationContext(system.specialisations, this.isEditable),
      canEdit: this.isEditable,
      sentence: Object.fromEntries(Object.entries(held).map(([type, entry]) => [type, Boolean(entry)])),
      abilities: chosenAbilities(this.document),
      statuses,
      dying: injury ? null : dying,
      canStartDying: game.user.isGM && !dying && mortalInjuries(system).length > 0,
      scars: scarContext(system.scars, this.isEditable),
      pools: POOLS.map(pool => ({
        id: pool,
        label: `SYNTYCHE.Pool.${pool}`,
        ...system.pools[pool],
        skills: Object.keys(SKILLS).filter(id => SKILLS[id] === pool)
          .map(id => ({ id, label: `SYNTYCHE.Skill.${id}`, rating: system.skills[id] }))
      }))
    });
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    pressTabs(this);
  }

  /** Keep abilities the player opened open when the sheet redraws. */
  _syncPartState(partId, newElement, priorElement, state) {
    for (const { dataset } of priorElement.querySelectorAll("details[open]")) {
      const same = newElement.querySelector(`details[data-id="${dataset.id}"]`);
      if (same) same.open = true;
    }
    super._syncPartState(partId, newElement, priorElement, state);
  }

  /** Add a Descriptor, Playbook or Focus that was dragged onto the sheet. */
  async _onDropItem(event, item) {
    if (!this.isEditable || item.parent === this.document || !(item.type in ITEM_MODELS)) return null;
    return addEntry(this.document, item);
  }

  /** Keep Tychē Points between 0 and the most the character can hold. An empty box counts as 0. */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const tyche = data.system?.tyche;
    if (tyche) {
      const refresh = Math.min(MAX_REFRESH, Math.max(1, tyche.refresh ?? MAX_REFRESH));
      tyche.value = Math.min(tycheCap(refresh), Math.max(0, tyche.value ?? 0));
      form.elements["system.tyche.value"].value = tyche.value;
    }
    return data;
  }

  /** Open the roll window for the skill that was clicked. */
  static #onRollSkill(event, target) {
    return rollSkill(this.document, target.dataset.skill);
  }

  /** Resist harm that the GM imposes by hand. Harm on a chat card has its own button. */
  static #onResist() {
    return this.isEditable && openResist(this.document);
  }

  static #onRest() {
    return this.isEditable && takeRest(this.document);
  }

  static #onTreat() {
    return this.isEditable && openTreat(this.document);
  }

  /** Open the window that spends 6 XP on an Advance. */
  static #onTakeAdvance() {
    return this.isEditable && takeAdvance(this.document);
  }

  static #onStartDying() {
    return startDying(this.document);
  }

  static #onChooseAbilities() {
    return this.isEditable && chooseAbilities(this.document);
  }

  /** Open the reading window for the character's Descriptor, Playbook or Focus. */
  static #onReadEntry(event, target) {
    return heldEntries(this.document)[target.dataset.type]?.sheet.render(true);
  }

  /** Add, change or remove a status, a Scar, a Specialisation, a line of the history or a Veteran ability. */
  static #onChangeList(event, target) {
    if (!this.isEditable) return;
    const actor = this.document;
    if (target.dataset.kind === "scar") return changeScars(actor, target.dataset);
    if (target.dataset.kind !== "status") return changeRecords(actor, target.dataset);
    return changeList(target.dataset, () => actor._source.system.statuses, statuses => actor.update({ "system.statuses": statuses }));
  }
}
