// The rules for progress clocks (Core Rules §7). This file doesn't use Foundry, so the tests can check it on its own.

export const TYPES = ["player", "danger"];
export const SIZES = Array.from({ length: 15 }, (_, index) => index + 2);
export const LARGEST = SIZES.at(-1);
/** The sizes the book names. */
export const NAMED_SIZES = { 4: "simple", 6: "complex", 8: "daunting", 12: "epic" };

export const filledOf = ({ marks }) => marks.length;
export const roomIn = ({ size, marks }) => size - marks.length;
export const isFull = clock => roomIn(clock) <= 0;

/** The clocks that Tick can fill. Danger clocks fill with Woe instead. */
export const canTick = clock => Boolean(clock) && clock.type === "player" && !clock.locked && !isFull(clock);

const byId = (clocks, id) => clocks.find(clock => clock.id === id);

/** The clock that opens this one, if there is one. */
export const openerOf = (clocks, id) => clocks.find(({ opens }) => opens && opens === id);

/** The clocks this one could open. A chain of links can't come back to where it started, or its clocks could never open. */
export function openChoices(clocks, id) {
  const leadsHere = start => {
    for (let at = start; at; at = byId(clocks, at.opens)) if (at.id === id) return true;
    return false;
  };
  return clocks.filter(clock => clock.id !== id && !(id && leadsHere(clock)));
}

const trimmed = text => String(text ?? "").trim();

/**
 * Work out a change to the clocks. The list passed in stays as it was.
 * Each mark says how a segment was filled, "woe" or "free", so removing it can give back the Woe.
 * @param {object[]} clocks
 * @param {object} request   Its type, the clock's id, and for "add" and "edit" the details. "fill" can have a count.
 * @returns {{problem: string}|{clocks: object[], woe: number, news: string|null}}
 *   The new list, the change to Woe, and what the players should hear about: "filled", "shown", "opened" or nothing.
 */
export function changeClocks(clocks, { type, id, details, count = 1 }) {
  const next = structuredClone(clocks);
  if (type === "add") {
    if (!id || byId(next, id)) return { problem: "gone" };
    next.push({ id, marks: [], hidden: true, locked: false, race: "", opens: "" });
    return setDetails(next, byId(next, id), details) ?? { clocks: next, woe: 0, news: null };
  }
  const clock = byId(next, id);
  if (!clock) return { problem: "gone" };
  const wasFull = isFull(clock);
  let woe = 0;
  let news = null;
  const problem = {
    edit: () => setDetails(next, clock, details)?.problem,
    remove: () => {
      setRace(next, clock, "");
      setOpens(next, clock, "");
      const opener = openerOf(next, id);
      if (opener) opener.opens = "";
      next.splice(next.indexOf(clock), 1);
    },
    woe: () => {
      if (clock.type !== "danger") return "type";
      woe = -1;
      return fill(clock, 1, "woe");
    },
    fill: () => fill(clock, count, "free"),
    unfill: () => {
      if (!clock.marks.length) return "empty";
      if (clock.marks.pop() === "woe") woe = 1;
    },
    reset: () => { clock.marks = []; },
    show: () => {
      if (clock.hidden) news = "shown";
      clock.hidden = false;
    },
    hide: () => { clock.hidden = true; },
    open: () => {
      const opener = openerOf(next, id);
      if (!clock.locked || (opener && !isFull(opener))) return "locked";
      // The link has done its job.
      if (opener) opener.opens = "";
      Object.assign(clock, { locked: false, hidden: false });
      news = "opened";
    }
  }[type]?.();
  if (problem) return { problem };
  if (!wasFull && isFull(clock) && !clock.hidden && type !== "remove") news = "filled";
  return { clocks: next, woe, news };
}

function fill(clock, count, how) {
  if (clock.locked) return "locked";
  if (!Number.isInteger(count) || count < 1 || count > roomIn(clock)) return "full";
  for (let filled = 0; filled < count; filled++) clock.marks.push(how);
}

function setDetails(clocks, clock, details = {}) {
  const name = trimmed(details.name);
  const size = Number(details.size);
  if (!name) return { problem: "name" };
  if (!SIZES.includes(size) || size < clock.marks.length) return { problem: "size" };
  Object.assign(clock, { name, size, type: TYPES.includes(details.type) ? details.type : "player", note: trimmed(details.note) });
  setRace(clocks, clock, details.race);
  if (details.opens && !openChoices(clocks, clock.id).some(({ id }) => id === details.opens)) return { problem: "link" };
  setOpens(clocks, clock, details.opens);
}

/** Pair two clocks. A clock is in one race at a time, so this ends any other race either of them is in. */
function setRace(clocks, clock, id) {
  const rival = id === clock.id ? null : byId(clocks, id);
  if (rival && clock.race === rival.id) return;
  for (const one of [clock, rival]) {
    const old = one && byId(clocks, one.race);
    if (old) old.race = "";
    if (one) one.race = "";
  }
  if (!rival) return;
  clock.race = rival.id;
  rival.race = clock.id;
}

/** Link a clock to the one it opens, which locks that one. Taking the link away unlocks it again. */
function setOpens(clocks, clock, id) {
  const target = byId(clocks, id);
  if (clock.opens === (target?.id ?? "")) return;
  const old = byId(clocks, clock.opens);
  if (old) old.locked = false;
  const opener = target && openerOf(clocks, target.id);
  if (opener) opener.opens = "";
  if (target) target.locked = true;
  clock.opens = target?.id ?? "";
}

/** The clocks this person can see, in groups: a pair for a race, or one clock alone. */
export function groupClocks(clocks, isGM) {
  const seen = clocks.filter(({ hidden }) => isGM || !hidden);
  const groups = [];
  for (const clock of seen) {
    if (groups.flat().includes(clock)) continue;
    const rival = byId(seen, clock.race);
    groups.push(rival ? [clock, rival] : [clock]);
  }
  return groups;
}
