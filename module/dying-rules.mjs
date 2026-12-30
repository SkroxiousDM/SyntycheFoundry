// The rules for tier 6, Scars and Dying (Core Rules §6.3 and §6.7). This file doesn't use Foundry, so the tests can check it on its own.
import { levelOf } from "./track-rules.mjs";

/** The Dying clock always has 3 segments. The character dies when the last one is marked. */
export const DYING_SIZE = 3;
/** A character's fourth Scar retires them. */
export const LAST_SCAR = 4;

export const isDying = dying => dying?.state === "dying";
/** Whether Dying can begin: there is no clock yet, or the character is stable. Foundry leaves the state of a new sheet undefined, not blank. */
export const canBegin = dying => !dying?.state || dying.state === "stable";
/** Every segment is marked, and the GM hasn't confirmed the death yet. */
export const isLastMoment = dying => isDying(dying) && dying.marks >= DYING_SIZE;
export const atSix = ({ helpful, marks }) => !helpful && levelOf(marks) === 6;

/** The statuses that have just reached tier 6. One that was already there doesn't count again. */
export function newSixes(before, after) {
  const old = new Set(before.filter(atSix).map(({ id }) => id));
  return after.filter(status => atSix(status) && !old.has(status.id)).map(({ id }) => id);
}

/** Whether a new list of Scars reaches the last one. */
export const reachesLastScar = (before, after) => before.length < LAST_SCAR && after.length >= LAST_SCAR;

/** Whether this is the injury the Dying clock is for, and care can still help. */
export const isMortal = (dying, status) => Boolean(status) && ["dying", "stable"].includes(dying?.state) && dying.status === status.id && atSix(status);

/** The exchange that is being played, or "" outside one. Its own clocks don't move when it ends. */
export const exchangeNow = conflict => (conflict && conflict.stage !== "setup" ? `${conflict.id} ${conflict.exchange}` : "");

/** Whether someone is in a conflict that has finished setup, so its exchanges move their clock. */
export const fightsIn = (conflict, uuid) => Boolean(exchangeNow(conflict)) && Object.values(conflict.sides).some(side => side.participants.some(person => person.uuid === uuid));

/**
 * Work out a change to a Dying clock. The one passed in stays as it was.
 * @param {object} dying      Its state ("", "dying", "stable" or "dead"), marks, status, interval, and the exchange it began in.
 * @param {object} request    What to do: { type, ...details }.
 * @returns {{problem: string}|{dying: object, news: string|null}}   The news is what the players should hear about.
 */
export function changeDying(dying, { type, status, interval, began = "" }) {
  const next = { ...dying };
  const { state, marks } = dying;
  const done = news => ({ dying: next, news });
  const change = {
    start() {
      if (!canBegin(dying)) return { problem: "already" };
      // A character who was stable keeps their marked segments.
      Object.assign(next, { state: "dying", status, began, interval: trimmed(interval), marks: state ? marks : 0 });
      return done("begins");
    },
    again() {
      if (state !== "stable") return { problem: "notStable" };
      Object.assign(next, { state: "dying", began });
      return done("begins");
    },
    interval() {
      next.interval = trimmed(interval);
      return done(null);
    },
    time: () => mark("time"),
    harm: () => mark("harm"),
    /** An exchange has ended. The one Dying began in doesn't count. */
    exchange: () => (isDying(dying) && began !== dying.began && !isLastMoment(dying) ? mark("exchange") : done(null)),
    undo() {
      if (!marks) return { problem: "empty" };
      Object.assign(next, { marks: marks - 1, state: state === "dead" ? "dying" : state });
      return done(null);
    },
    stabilise() {
      if (!isDying(dying)) return { problem: "notDying" };
      if (isLastMoment(dying)) return { problem: "full" };
      next.state = "stable";
      return done("stable");
    },
    death() {
      if (!isLastMoment(dying)) return { problem: "notFull" };
      next.state = "dead";
      return done("dead");
    },
    clear() {
      if (!state) return { problem: "notDying" };
      Object.assign(next, { state: "", marks: 0, status: "", interval: "", began: "" });
      return done("cleared");
    }
  }[type];
  function mark(news) {
    if (!isDying(dying)) return { problem: "notDying" };
    if (isLastMoment(dying)) return { problem: "full" };
    next.marks = marks + 1;
    return done(news);
  }
  return change?.() ?? { problem: "notDying" };
}

const trimmed = text => String(text ?? "").trim();
