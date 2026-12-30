// Draws a round clock as SVG, with equal segments that fill clockwise from the top. This file doesn't use Foundry.
const RADIUS = 46;

/** A point on the clock's edge. Turn 0 is the top, and turn 1 is back at the top. */
function point(turn) {
  const angle = turn * 2 * Math.PI;
  return `${(RADIUS * Math.sin(angle)).toFixed(2)} ${(-RADIUS * Math.cos(angle)).toFixed(2)}`;
}

/**
 * @param {object} face
 * @param {number} face.size     How many segments the clock has.
 * @param {number} face.filled   How many are filled.
 * @param {string} face.look     "player", "danger" or "locked". The style sheet has a colour for each.
 */
export function drawClock({ size, filled, look }) {
  const total = Math.max(2, Math.trunc(Number(size)) || 2);
  const wedges = Array.from({ length: total }, (_, index) =>
    `<path class="${index < filled ? "filled" : "empty"}" d="M0 0L${point(index / total)}A${RADIUS} ${RADIUS} 0 0 1 ${point((index + 1) / total)}Z"/>`);
  const style = ["player", "danger", "locked"].includes(look) ? look : "player";
  // The words beside the clock say the same thing, so screen readers can skip the drawing.
  return `<svg class="clock-face ${style}${total > 8 ? " large" : ""}" viewBox="-50 -50 100 100" aria-hidden="true">${wedges.join("")}<circle r="${RADIUS}"/></svg>`;
}
