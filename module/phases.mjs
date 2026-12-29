// The boss phases part of the conflict window, and the chat card that tells the players. The layouts are in templates/conflict-phases.hbs and phase-card.hbs.
import { linkSections } from "./adversary-rules.mjs";
import { requestChange, getConflict } from "./conflict-store.mjs";
import { DESPERATE_ACTIONS, PHASES, UNLOCKS, isDefeatSpecial, lockOf, phaseState, planFor } from "./phase-rules.mjs";
import { say, signed } from "./words.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** A menu's choices, starting with an empty one. */
export const phaseChoices = (ids, group, chosen) => ["", ...ids].map(id => ({ id, label: say(`Phase.${group}.${id || "choose"}`), selected: id === chosen }));
export const actionChoices = chosen => phaseChoices(DESPERATE_ACTIONS, "Action", chosen);
export const unlockChoices = chosen => phaseChoices(UNLOCKS, "Unlock", chosen);

/** The GM's choices during setup, or null when they aren't needed. */
export function planContext(conflict, sheets) {
  if (!conflict.sides.gm.bossSide) return null;
  const plan = planFor(conflict, sheets);
  if (!plan) return { problems: [say("Conflict.OneBoss")] };
  return {
    ready: true,
    problems: plan.problems.map(problem => say(`Phase.Problem.${problem}`)),
    actions: actionChoices(plan.action),
    weak: plan.weak,
    specials: plan.specials.map(({ id, name, fixed, unlock }) => ({ id, name, fixed, choices: unlockChoices(unlock) })),
    thresholds: plan.thresholds && say("Phase.Thresholds", plan.thresholds)
  };
}

/** What the GM sees during the conflict, or null if nobody has phases. */
export function phaseContext(conflict) {
  const { gm } = conflict.sides;
  const { phases } = gm;
  if (!phases) return null;
  const names = list => list.map(({ name }) => name).join(", ");
  const locked = phases.specials.filter(({ id }) => lockOf(conflict, id) === "locked");
  const later = phases.specials.filter(({ unlock }) => unlock === "cornered");
  const desperate = [
    phases.action && say("Phase.Bonus", { action: say(`Rating.${phases.action}`) }),
    phases.weak !== null && say("Phase.Weak", { rating: signed(phases.weak) })
  ].filter(Boolean).join(" ");
  return {
    phases: PHASES.map(id => {
      const state = phaseState(conflict, id);
      const on = state !== "off";
      const notes = { cornered: on && later.length ? say("Phase.Unlocked", { names: names(later) }) : "", desperate: on ? `${desperate} ${say("Phase.DesperateHint")}`.trim() : "" };
      return {
        id, on,
        label: say(id === "cornered" && phases.escorts ? "Phase.AtOrCleared" : "Phase.At", { phase: say(`Phase.Name.${id}`), number: phases[id] }),
        state: on && say(`Phase.State.${state}`),
        note: notes[id],
        canReveal: on && !phases.shown[id],
        known: phases.shown[id]
      };
    }),
    locked: locked.length ? say("Phase.Locked", { names: names(locked) }) : ""
  };
}

/** What everyone can see once the GM has revealed it, such as "Cornered, Desperate". */
export function knownPhases(conflict) {
  const shown = conflict.sides.gm.phases?.shown ?? {};
  return PHASES.filter(id => shown[id]).map(id => say(`Phase.Name.${id}`)).join(", ");
}

/** Tell the players about a phase, with a card that everyone can see. */
export async function revealPhase(phase) {
  if (!await requestChange({ type: "revealPhase", phase })) return;
  const { participants, phases } = getConflict().sides.gm;
  const boss = participants.find(({ id }) => id === phases.boss);
  const actor = boss?.uuid ? await fromUuid(boss.uuid) : null;
  // Last Stand and Fail-safe are revealed with Cornered. The other Specials stay hidden.
  const specials = phase === "cornered" ? (actor?.system.specials ?? []).filter(({ name }) => isDefeatSpecial(name)) : [];
  const content = await renderTemplate("systems/syntyche-2d12/templates/phase-card.hbs", {
    title: say(`Phase.Name.${phase}`),
    text: say(`Phase.Card.${phase}`, { name: linkSections(boss?.name ?? say("Conflict.Boss")) }),
    specials: specials.map(({ name, text, links }) => ({ name, text: linkSections(text, links) }))
  });
  await getDocumentClass("ChatMessage").create({ content }, { messageMode: "public" });
}
