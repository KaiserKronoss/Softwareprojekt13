import { AULA_SYMBOLS } from "./aula-symbols.js";

export const POSITION_EPSILON = 1e-6;

function ellipse(centerY, radiusY) {
  return Array.from({ length: 64 }, (_, step) => {
    const angle = step * 2 * Math.PI / 64;
    return [0.5 + 0.5 * Math.cos(angle), centerY + radiusY * Math.sin(angle)];
  });
}

function doorSweep() {
  const arc = Array.from({ length: 17 }, (_, step) => {
    const angle = step * Math.PI / 32;
    return [Math.cos(angle), Math.sin(angle)];
  });
  return [[0, 0], ...arc];
}

function turn([ax, ay], [bx, by], [cx, cy]) {
  return (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
}

function pianoFootprint(outline) {
  // Vom linken oberen Punkt aus lässt sich die Kontur fächerförmig in konvexe Teile zerlegen.
  const [start, second, ...rest] = outline;
  const parts = [];
  let part = [start, second];
  for (const point of rest) {
    const last = part.at(-1);
    if (part.length > 2 && turn(part.at(-2), last, point) < -POSITION_EPSILON) {
      parts.push(part);
      part = [start, last];
    }
    part.push(point);
  }
  parts.push(part);
  return parts;
}

const seatFootprint = [ellipse(0.5, 0.5)];

export const ROOM_OBJECT_FOOTPRINTS = {
  fluegel: pianoFootprint(AULA_SYMBOLS.fluegel.footprint),
  door: [doorSweep()],
  sitzplatz: seatFootprint,
  stehplatz: seatFootprint,
  pult: [AULA_SYMBOLS.pult.footprint],
  notenstaender: [[
    [37.5, 49], [69, 70], [66, 74], [40, 75], [35, 75], [9, 74], [6, 70]
  ].map(([x, y]) => [x / 75, y / 75])],
  schlagzeug: [ellipse(0.625, 0.375)]
};

function rectangle({ left, right, top, bottom }) {
  return [[left, top], [right, top], [right, bottom], [left, bottom]];
}

function project(polygon, axisX, axisY) {
  let min = Infinity;
  let max = -Infinity;
  for (const [x, y] of polygon) {
    const distance = x * axisX + y * axisY;
    min = Math.min(min, distance);
    max = Math.max(max, distance);
  }
  return { min, max };
}

function hasSeparatingEdge(first, second) {
  return first.some(([x, y], index) => {
    const [nextX, nextY] = first[(index + 1) % first.length];
    const dx = nextX - x;
    const dy = nextY - y;
    const length = Math.hypot(dx, dy);
    if (length <= POSITION_EPSILON) return false;
    const a = project(first, -dy / length, dx / length);
    const b = project(second, -dy / length, dx / length);
    return Math.min(a.max, b.max) - Math.max(a.min, b.min) <= POSITION_EPSILON;
  });
}

export function overlaps(first, second) {
  if (Math.min(first.right, second.right) - Math.max(first.left, second.left) <= POSITION_EPSILON
    || Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) <= POSITION_EPSILON) return false;
  if (!first.polygons && !second.polygons) return true;

  const firstPolygons = first.polygons ?? [rectangle(first)];
  const secondPolygons = second.polygons ?? [rectangle(second)];
  // Konvexe Teilflächen überlappen sich, wenn sie sich durch keine Kante trennen lassen.
  return firstPolygons.some(a => secondPolygons.some(b => !hasSeparatingEdge(a, b) && !hasSeparatingEdge(b, a)));
}
