// Works out what the conflict window shows for each revealed volley. The layout is in templates/conflict-volley.hbs.
import { SIDES, canAct, interact, rollProblem } from "./conflict-rules.mjs";
import { MARKERS } from "./effect-rules.mjs";
import { changeFor, replacementsFor, resultsOf, rolls, uncommitted, unrolled } from "./volley-rules.mjs";
import { carriedLabels } from "./roll.mjs";
import { say, signed } from "./words.mjs";

const actionName = id => say(`Rating.${id}`);
const nameOf = (side, id) => side.participants.find(person => person.id === id)?.name ?? "";
/** Several short facts on one line. */
const list = parts => parts.filter(Boolean).join(", ");

/**
 * Both sides of one revealed volley. The newest one also has its rolls and the changes waiting to be applied.
 * Players never get the GM's note, a boss side's waiting split or the reminders.
 */
export function volleyContext(conflict, index, sheets, isGM) {
  const { volley } = conflict;
  const latest = index === conflict.revealed - 1;
  // A volley revealed by version 0.9.0 has no rolls.
  const open = latest && volley ? volley : null;
  const actions = SIDES.map(side => conflict.sides[side].script[index]);
  const results = open ? SIDES.map(side => resultsOf(open)[side]) : interact(...actions.map(step => step.action));
  return {
    label: say("Conflict.Volley", { number: index + 1 }),
    latest,
    actions: SIDES.map((side, place) => ({
      side: say(`Conflict.Side.${side}`),
      action: actionName(actions[place].action),
      name: nameOf(conflict.sides[side], actions[place].actor),
      result: say(`Conflict.Result.${results[place]}`),
      trumped: ["trumped", "lost"].includes(results[place]),
      ...(open && stepContext(conflict, side, sheets, isGM))
    })),
    changes: open && SIDES.map(side => changeContext(conflict, side, sheets, isGM)),
    applied: Boolean(open?.applied),
    canApply: Boolean(open) && isGM && !open.applied,
    askInvoke: Boolean(open) && isGM && !open.applied && mayInvoke(open)
  };
}

/** One side's roll, and what can be done about it now. */
function stepContext(conflict, id, sheets, isGM) {
  const { volley } = conflict;
  const side = conflict.sides[id];
  const step = volley.steps[id];
  const { roll, typedTotal, lost, carried } = step;
  const sheet = sheets[step.actor];
  const waiting = !volley.applied && rolls(resultsOf(volley)[id]);
  const canUseSheet = Boolean(sheet?.isCharacter) || Number.isInteger(sheet?.ratings?.[step.action]);
  const person = side.participants.find(({ id: other }) => other === step.actor);
  const stuck = Boolean(person) && !canAct(side, person);
  const replacements = isGM && !volley.applied ? replacementsFor(side, step) : [];
  const canType = isGM && waiting && !roll && !canUseSheet;
  const canRoll = waiting && canUseSheet && !rollProblem(conflict, id) && typedTotal === null && (isGM || (id === "party" && Boolean(sheet?.mine)));
  return {
    id,
    status: rollStatus(volley, id),
    // Once there's a roll, its card shows these.
    carried: waiting && !roll ? carriedLabels(carried) : [],
    byHand: canType && Boolean(carried?.impede || carried?.position),
    markers: isGM && waiting && !roll ? markerBoxes(carried) : null,
    canRoll,
    canCast: canRoll && Boolean(sheet?.caster),
    canClear: isGM && !volley.applied && Boolean(roll),
    canType,
    typedTotal,
    canLose: isGM && !volley.applied && (stuck || lost),
    lost,
    replacements: replacements.length ? replacements.map(({ id: other, name }) => ({ id: other, name })) : null
  };
}

/** Tick boxes for Impede and Gain Position, so the GM can fix one by hand. */
export function markerBoxes(markers) {
  return MARKERS.map(id => ({ id, label: say(`Marker.${id}`), ticked: Boolean(markers?.[id]) }));
}

function rollStatus(volley, id) {
  const { roll, typedTotal, action } = volley.steps[id];
  if (!rolls(resultsOf(volley)[id])) return "";
  if (typedTotal !== null) return say("Volley.Total", { total: typedTotal });
  if (!roll) return volley.applied || !unrolled(volley).includes(id) ? "" : say("Volley.NotRolled");
  if (!roll.outcome) return ""; // It was saved a moment ago, and its result is still being worked out.
  return list([
    roll.auto ? "" : say("Volley.Total", { total: roll.total }),
    say(`Outcome.${roll.outcome}`),
    roll.success && action !== "maneuver" && (roll.committed === null ? say("Volley.NotCommitted") : say("Volley.Committed", { committed: roll.committed }))
  ]);
}

/** The change waiting for one side, or the one that was applied. */
function changeContext(conflict, id, sheets, isGM) {
  const side = conflict.sides[id];
  const { volley } = conflict;
  const label = say(`Conflict.Side.${id}`);
  if (volley.applied) return { id, label, text: say("Volley.Applied", { change: number(volley.applied[id]) }) };
  const change = changeFor(conflict, id);
  const { loss, extra, gain, adjust, current, after, shares, wanted, fromAttack } = change;
  const shown = {
    id, label,
    text: say("Volley.Waiting", { current, after, change: number(change.change) }),
    parts: list([
      loss && say("Volley.Loss", { loss, power: loss - 1 }),
      extra && say("Volley.Extra", { extra }),
      gain && say("Volley.Gain", { gain }),
      adjust && say("Volley.Adjusted", { adjust: signed(adjust) })
    ])
  };
  if (!isGM) return shown;
  const escorts = side.participants.filter(person => !person.out && !person.boss && person.share > 0);
  const standing = side.participants.filter(person => canAct(side, person));
  return {
    ...shown, isGM, adjust, note: volley.steps[id].note,
    split: shares && list(side.participants.filter(person => shares[person.id] !== person.share)
      .map(person => say("Volley.Share", { name: person.name, from: person.share, to: shares[person.id] }))),
    first: shares && wanted < 0 && escorts.length > 1 ? escorts.map(({ id: person, name }) => ({ id: person, name, selected: person === volley.first })) : null,
    // Ordinary adversaries can't trade an injury, but a rival built as a full character can (Core Rules §10.12).
    injury: loss > 0 && standing.some(person => sheets[person.id]?.isCharacter),
    holdTheLine: fromAttack && standing.some(person => sheets[person.id]?.role === "bulwark")
  };
}

const number = change => (change ? signed(change) : "0");

/** Whether the GM's side has won a versus but the party can still Invoke, so its Power should wait. */
function mayInvoke({ steps }) {
  const { party, gm } = steps;
  return Boolean(gm.roll?.success && !gm.roll.settled && gm.roll.committed === null && party.roll && !party.roll.auto && !party.roll.settled
    && resultsOf({ steps }).gm === "versus");
}

/** What the GM should know before applying this volley: rolls or commitments that are missing. */
export function missingFrom(conflict) {
  const names = sides => sides.map(side => say(`Conflict.Side.${side}`)).join(", ");
  const rollsLeft = unrolled(conflict.volley);
  const powerLeft = uncommitted(conflict.volley);
  return [
    rollsLeft.length && say("Volley.MissingRoll", { sides: names(rollsLeft) }),
    powerLeft.length && say("Volley.MissingPower", { sides: names(powerLeft) })
  ].filter(Boolean);
}
