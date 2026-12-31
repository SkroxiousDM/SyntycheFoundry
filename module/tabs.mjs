// The tabs on the character and adversary sheets. Foundry changes the tab when a button with data-action="tab" is clicked.
import { isDying } from "./dying-rules.mjs";
import { say } from "./words.mjs";

export const TABS_TEMPLATE = "systems/syntyche-2d12/templates/tabs.hbs";
export const CHARACTER_TABS = ["play", "harm", "character", "abilities", "gear", "notes"];
export const ADVERSARY_TABS = ["play", "setup"];

/** Each tab scrolls on its own. In a very short window, the whole sheet scrolls too. */
export const scrollAreas = ids => ["", ...ids.map(id => `.tab[data-tab="${id}"]`)];

/** What templates/tabs.hbs shows. A label can replace the tab's own name. */
export function tabContext(ids, active, labels = {}) {
  return {
    list: ids.map(id => ({ id, active: id === active, label: labels[id] ?? say(`Tab.${id}`) })),
    open: { [active]: true }
  };
}

/**
 * Change the tab as soon as its button is pressed. Saving a box redraws the sheet, which can replace the button before
 * the click ends, and then the click is lost. Leaving the box first saves what was typed. Keyboard clicks still use Foundry's own action.
 */
export function pressTabs(sheet) {
  for (const button of sheet.element.querySelectorAll(".tabs button")) {
    button.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      button.ownerDocument.activeElement?.blur();
      sheet.changeTab(button.dataset.tab, "main");
    });
  }
}

/** The Harm tab counts the statuses, or warns that the Dying clock is running. */
export function harmLabel({ dying, statuses }) {
  if (dying && isDying(dying)) return say("Tab.harmDying");
  return statuses.length ? say("Tab.harmCount", { count: statuses.length }) : say("Tab.harm");
}
