// An adversary's Specials: adding, editing and removing them, and paying Woe to use one.
import { linkSections } from "./adversary-rules.mjs";
import { getConflict } from "./conflict-store.mjs";
import { lockOf, UNLOCKS } from "./phase-rules.mjs";
import { unlockChoices } from "./phases.mjs";
import { postCard } from "./roll.mjs";
import { changeTotals } from "./shared-totals.mjs";
import { say } from "./words.mjs";

const TEMPLATES = "systems/syntyche-2d12/templates";
const { renderTemplate } = foundry.applications.handlebars;

/** A Special's cost, such as "1 Woe per Hired Gun". */
export function costLabel({ cost, costNote }) {
  return [say("Special.Cost", { cost }), costNote].filter(Boolean).join(" ");
}

/** Ask first if this belongs to the phased boss in the running conflict, and isn't unlocked yet. */
async function mayUse(actor, { id, name }) {
  const conflict = getConflict();
  const gm = conflict?.sides.gm;
  const uuid = gm?.phases && gm.participants.find(person => person.id === gm.phases.boss)?.uuid;
  // A token on the map can have its own copy of the sheet.
  if (!uuid || ![actor.uuid, actor.isToken && `Actor.${actor.id}`].includes(uuid)) return true;
  const lock = lockOf(conflict, id);
  return !lock || foundry.applications.api.DialogV2.confirm({
    classes: ["syntyche"],
    window: { title: say("Phase.LockedTitle", { name }) },
    content: `<p>${say(`Phase.LockedHint.${lock}`)}</p>`,
    rejectClose: false
  });
}

/** Take the Woe, then post the Special to chat. */
export async function useSpecial(actor, id) {
  const special = actor.system.specials.find(entry => entry.id === id);
  if (!special || !await mayUse(actor, special)) return;
  if (special.cost && !await changeTotals({ add: { woe: -special.cost } })) return;
  const content = await renderTemplate(`${TEMPLATES}/special-card.hbs`, {
    name: special.name,
    paid: say(special.cost ? "Special.Paid" : "Special.Free", { cost: special.cost }),
    text: linkSections(special.text, special.links)
  });
  await postCard(actor, { content });
}

/** Do what a Special's button asks, then save the list. */
export async function changeSpecials(actor, { change, id }) {
  const read = () => actor._source.system.specials;
  const save = specials => actor.update({ "system.specials": specials });
  const old = read().find(entry => entry.id === id);
  if (change === "add") {
    const special = await askSpecial();
    return special && save([...read(), special]);
  }
  if (!old) return;
  if (change === "edit") {
    const special = await askSpecial(old);
    return special && save(read().map(entry => (entry.id === id ? special : entry)));
  }
  const sure = await foundry.applications.api.DialogV2.confirm({
    classes: ["syntyche"],
    window: { title: say("List.RemoveTitle", { name: old.name }) },
    content: say("List.RemoveHint"),
    rejectClose: false
  });
  return sure && save(read().filter(entry => entry.id !== id));
}

async function askSpecial(old) {
  const content = document.createElement("div");
  content.innerHTML = await renderTemplate(`${TEMPLATES}/special-window.hbs`, { cost: 1, ...old, phases: unlockChoices(old?.phase ?? "") });
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"],
    window: { title: old ? say("List.EditTitle", { name: old.name }) : say("Special.Add") },
    position: { width: 480 },
    content,
    ok: { label: say("List.Save") },
    rejectClose: false
  });
  return answers && readSpecial(answers, old);
}

/** Turn the window's answers into a Special. Editing keeps the links to the book. */
export function readSpecial(answers, old) {
  const trimmed = text => String(text ?? "").trim();
  return {
    id: old?.id ?? foundry.utils.randomID(),
    name: trimmed(answers.name) || say("List.Unnamed"),
    cost: Math.max(0, Math.trunc(Number(answers.cost) || 0)),
    costNote: trimmed(answers.costNote),
    text: trimmed(answers.text),
    phase: UNLOCKS.includes(answers.phase) ? answers.phase : "",
    links: old?.links ?? []
  };
}
