// Scars: the list on the character sheet, the notice about the last one, and the limit of one for each scene (Core Rules §6.3).
import { POOLS } from "./data-models.mjs";
import { LAST_SCAR } from "./dying-rules.mjs";
import { say } from "./words.mjs";

const TEMPLATES = "systems/syntyche-2d12/templates";

export const scarName = ({ name }) => name || say("Scar.Unnamed");
export const poolChoices = chosen => POOLS.map(id => ({ id, label: say(`Pool.${id}`), selected: id === chosen }));

/** A Scar from a window's answers. It can stay unnamed until the player and GM agree on the words. */
export const readScar = ({ name, pool }, scar) => ({ id: scar?.id ?? foundry.utils.randomID(), name: String(name ?? "").trim(), pool: POOLS.includes(pool) ? pool : POOLS[0] });

/** What templates/list.hbs shows for the Scars. */
export const scarContext = (scars, editable) => ({
  kind: "scar", editable, addLabel: say("Scar.Add"), empty: say("Scar.None"),
  rows: scars.map(scar => ({ id: scar.id, title: scarName(scar), notes: [say("Scar.Pool", { pool: say(`Pool.${scar.pool}`) })] }))
});

/** Add, edit or remove a Scar by hand. This doesn't count towards the limit for the scene. */
export async function changeScars(actor, { change, id }) {
  const read = () => actor._source.system.scars;
  const save = scars => actor.update({ "system.scars": scars });
  if (change === "add") {
    const scar = await askScar(say("Scar.Add"));
    return scar && save([...read(), scar]);
  }
  const scar = read().find(entry => entry.id === id);
  if (!scar) return;
  if (change === "edit") {
    const edited = await askScar(say("List.EditTitle", { name: scarName(scar) }), scar);
    return edited && save(read().map(old => (old.id === id ? edited : old)));
  }
  const sure = await foundry.applications.api.DialogV2.confirm({
    classes: ["syntyche"], window: { title: say("List.RemoveTitle", { name: scarName(scar) }) }, content: say("Scar.RemoveHint"), rejectClose: false
  });
  return sure && save(read().filter(old => old.id !== id));
}

async function askScar(title, scar) {
  const content = document.createElement("div");
  content.innerHTML = await foundry.applications.handlebars.renderTemplate(`${TEMPLATES}/scar-window.hbs`, { name: scar?.name, pools: poolChoices(scar?.pool) });
  const answers = await foundry.applications.api.DialogV2.input({
    classes: ["syntyche"], window: { title }, position: { width: 440 }, content, ok: { action: "ok", label: say("List.Save") }, rejectClose: false
  });
  return answers && readScar(answers, scar);
}

/** Tell everyone that a character has their last Scar. Nothing on the sheet is locked. */
export async function postLastScar({ name }) {
  const content = await foundry.applications.handlebars.renderTemplate(`${TEMPLATES}/scar-card.hbs`, { name, text: say("Scar.Last", { name, count: LAST_SCAR }) });
  const ChatMessage = getDocumentClass("ChatMessage");
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ alias: name }), content }, { messageMode: "public" });
}

/** A new scene can give each character a Scar again. */
export async function resetScarLimit() {
  for (const actor of game.actors.filter(({ type, system }) => type === "character" && system.scarred)) await actor.update({ "system.scarred": false });
}
