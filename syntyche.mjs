// Copyright © 2026 SkroxiousDM. GNU GPL version 3 or later, with an additional permission. See NOTICE.md, which covers every code file in this folder.
// Foundry loads this file first. It sets up the character and adversary sheets, the reading windows, the chat cards, the scene list, the clocks, the tier 6 cards, the conflict window, the Oracle, Spellcraft and the Weal and Woe tracker.
import { AdversaryData } from "./module/adversary-model.mjs";
import { AdversarySheet } from "./module/adversary-sheet.mjs";
import { CharacterData } from "./module/data-models.mjs";
import { CharacterSheet } from "./module/character-sheet.mjs";
import { EntrySheet } from "./module/entry-sheet.mjs";
import { ITEM_MODELS } from "./module/item-models.mjs";
import { registerCards } from "./module/card.mjs";
import { registerClocks } from "./module/clock-store.mjs";
import { watchClocks } from "./module/clocks.mjs";
import { watchConflict } from "./module/conflict.mjs";
import { connectRolls } from "./module/conflict-rolls.mjs";
import { registerConflict } from "./module/conflict-store.mjs";
import { registerDying } from "./module/dying.mjs";
import { registerNewDay } from "./module/new-day.mjs";
import { registerOracle } from "./module/oracle.mjs";
import { registerResist } from "./module/resist-pay.mjs";
import { registerSceneList } from "./module/scene-list.mjs";
import { registerSharedTotals } from "./module/shared-totals.mjs";
import { registerSpellcraft } from "./module/spell-settings.mjs";
import { registerTierSix } from "./module/tier-six.mjs";
import { registerTreat } from "./module/treat.mjs";
import { openTracker, startTracker } from "./module/tracker.mjs";

Hooks.once("init", () => {
  CONFIG.Actor.dataModels.character = CharacterData;
  foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Actor, "syntyche-2d12", CharacterSheet, {
    types: ["character"],
    makeDefault: true,
    label: "SYNTYCHE.Sheet.Character"
  });
  CONFIG.Actor.dataModels.adversary = AdversaryData;
  foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Actor, "syntyche-2d12", AdversarySheet, {
    types: ["adversary"],
    makeDefault: true,
    label: "SYNTYCHE.Sheet.Adversary"
  });
  Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);
  foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, "syntyche-2d12", EntrySheet, {
    types: Object.keys(ITEM_MODELS),
    makeDefault: true,
    label: "SYNTYCHE.Sheet.Entry"
  });
  registerSharedTotals();
  registerSceneList();
  registerClocks();
  watchClocks();
  registerConflict();
  watchConflict();
  connectRolls();
  registerCards();
  registerResist();
  registerDying();
  registerTierSix();
  registerTreat();
  registerNewDay();
  registerOracle();
  registerSpellcraft();
});

Hooks.once("ready", startTracker);

// A button in the token controls, for opening the tracker again after closing it.
Hooks.on("getSceneControlButtons", controls => {
  controls.tokens.tools.syntycheTracker = {
    name: "syntycheTracker",
    title: "SYNTYCHE.Tracker.Title",
    icon: "fa-solid fa-scale-balanced",
    order: Object.keys(controls.tokens.tools).length,
    button: true,
    onChange: () => openTracker()
  };
});
