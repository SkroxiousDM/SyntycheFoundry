// The rules for reserves and reinforcements (Running Syntyche §6.5). This file doesn't use Foundry, so the tests can check it on its own.
import { VOLLEYS, canAct, dispositionOf, freeName, stageOf } from "./conflict-rules.mjs";

/** What a call costs in Woe, by Rank. A caller's own card can change it. */
export const CALL_COST = { minionGroup: 1, minor: 1, established: 2, great: 3, paramount: 3 };

export const reservesOf = conflict => conflict.sides.gm.reserves ?? [];
export const onTheWay = conflict => reservesOf(conflict).filter(({ status }) => status === "called");

const isDown = conflict => Object.values(conflict.sides).some(side => dispositionOf(side) === 0);

/** Calls are open before the first volley and between volleys, but not after volley 3 or once a side is at 0. */
export function canCall(conflict) {
  return stageOf(conflict) === "scripts" && !isDown(conflict) && conflict.revealed < VOLLEYS && (!conflict.volley || Boolean(conflict.volley.applied));
}

// Changes the GM can make during setup.
export const ROSTER_CHANGES = {
  /** One entry is one copy, so two Hired Guns are two entries. */
  addReserve(conflict, { person }) {
    const { gm } = conflict.sides;
    gm.reserves ??= [];
    const name = freeName(person.name, [...gm.participants, ...gm.reserves]);
    gm.reserves.push({ id: person.id, uuid: person.uuid ?? "", name, leader: Boolean(person.leader), status: "ready", caller: "", paid: 0 });
  },
  removeReserve(conflict, { id }) {
    conflict.sides.gm.reserves = reservesOf(conflict).filter(reserve => reserve.id !== id);
  }
};

// Changes the GM can make once setup is finished.
export const RESERVE_CHANGES = {
  callReserve(conflict, { conflict: id, reserve: wanted, caller, cost }) {
    const { gm } = conflict.sides;
    const reserve = reservesOf(conflict).find(entry => entry.id === wanted);
    if (conflict.id !== id || !reserve || reserve.status !== "ready" || !canCall(conflict)) return { problem: "CannotCall" };
    const person = gm.participants.find(entry => entry.id === caller);
    if (!person || !canAct(gm, person)) return { problem: "NoCaller" };
    const paid = Math.max(0, Math.trunc(Number(cost) || 0));
    Object.assign(reserve, { status: "called", caller: person.name, paid });
    return paid ? { price: { woe: -paid } } : {};
  },
  /** Undo a call made by mistake. */
  cancelCall(conflict, { id }) {
    const reserve = onTheWay(conflict).find(entry => entry.id === id);
    return reserve ? refund([reserve]) : { problem: "TooLate" };
  }
};

/** Make these ready again, and give back their Woe. */
function refund(reserves) {
  const paid = reserves.reduce((sum, reserve) => sum + reserve.paid, 0);
  for (const reserve of reserves) Object.assign(reserve, { status: "ready", caller: "", paid: 0 });
  return paid ? { price: { woe: paid } } : {};
}

/** Going back to setup undoes every call. */
export const undoCalls = conflict => refund(onTheWay(conflict));

/**
 * Bring in the called reserves the GM ticked. Anyone else called still waits.
 * Each adds 1 to current Disposition. Starting Disposition stays the same. A side at 0 stays at 0.
 */
export function arrive(conflict, ids = []) {
  const { gm } = conflict.sides;
  const adds = dispositionOf(gm) > 0 ? 1 : 0;
  for (const reserve of onTheWay(conflict).filter(({ id }) => ids.includes(id))) {
    reserve.status = "arrived";
    gm.participants.push({
      id: reserve.id, uuid: reserve.uuid, name: freeName(reserve.name, gm.participants), leader: reserve.leader, boss: false,
      share: gm.bossSide ? adds : 0, start: gm.bossSide ? 1 : 0, out: false, acted: false, backing: true, value: null, tags: []
    });
    if (!gm.bossSide) gm.current += adds;
  }
}
