import { CatmullRomCurve3, Vector3 } from 'three';

// The road: a closed loop of about 2 km. South along the cliffs and over the S-bend
// bridge, up a valley, back north across the top through the bush, and down again.
// x is east, out to sea; z is south; heights are above the sea. Metres throughout.

export const HALF_WIDTH = 4; // two 3.5 m lanes and their edges
export const CLIFF = 0;
export const BRIDGE = 1;
export const BUSH = 2;

// x, height, z, and what the road is from there to the next point.
const PLAN = [
  [24, 22, -390, CLIFF],
  [30, 21.5, -300, CLIFF],
  [40, 21, -215, CLIFF],
  [60, 20.5, -140, CLIFF],
  [80, 20, -50, CLIFF],
  [82, 20, 40, CLIFF],
  [68, 20, 130, CLIFF],
  [48, 20.5, 205, CLIFF],
  [36, 21, 270, CLIFF],
  [28, 22.5, 340, BUSH],
  [12, 25, 410, BUSH],
  [-30, 29, 455, BUSH],
  [-90, 33, 465, BUSH],
  [-145, 37, 430, BUSH],
  [-175, 41, 365, BUSH],
  [-185, 45, 270, BUSH],
  [-205, 49, 160, BUSH],
  [-212, 52, 50, BUSH],
  [-195, 52, -60, BUSH],
  [-200, 49, -170, BUSH],
  [-212, 45, -270, BUSH],
  [-200, 41, -360, BUSH],
  [-160, 36, -430, BUSH],
  [-100, 31, -470, BUSH],
  [-40, 27, -470, BUSH],
  [5, 24, -440, BUSH],
];

const STEP = 1; // metres between samples
const CELL = 24; // size of the squares used to find the nearest part of the road

/**
 * Samples of the loop every metre: where the middle of the road is, which way it runs,
 * and how to find the nearest part of it from anywhere. s is the distance along it.
 */
export function createRoad() {
  const curve = new CatmullRomCurve3(PLAN.map(([x, y, z]) => new Vector3(x, y, z)), true, 'centripetal');
  const length = curve.getLength();
  const count = Math.round(length / STEP);
  const step = length / count;
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const z = new Float64Array(count);
  const tx = new Float64Array(count); // direction, along the ground
  const tz = new Float64Array(count);
  const kind = new Uint8Array(count);
  const point = new Vector3();
  for (let i = 0; i < count; i++) {
    const u = i / count;
    curve.getPointAt(u, point);
    [x[i], y[i], z[i]] = [point.x, point.y, point.z];
    kind[i] = PLAN[Math.floor(curve.getUtoTmapping(u) * PLAN.length) % PLAN.length][3];
  }
  smoothHeights(y, 25);
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const last = (i - 1 + count) % count;
    const dx = x[next] - x[last];
    const dz = z[next] - z[last];
    const size = Math.hypot(dx, dz);
    tx[i] = dx / size;
    tz[i] = dz / size;
  }

  // Squares of the map, each listing the samples in it.
  const cells = new Map();
  const key = (cx, cz) => cx * 100003 + cz;
  for (let i = 0; i < count; i++) {
    const k = key(Math.floor(x[i] / CELL), Math.floor(z[i] / CELL));
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(i);
  }

  const wrap = (s) => ((s % length) + length) % length;

  /** The middle of the road at distance s along it, with its direction. */
  function at(s, out = {}) {
    const f = wrap(s) / step;
    const i = Math.floor(f) % count;
    const j = (i + 1) % count;
    const t = f - Math.floor(f);
    out.x = x[i] + (x[j] - x[i]) * t;
    out.y = y[i] + (y[j] - y[i]) * t;
    out.z = z[i] + (z[j] - z[i]) * t;
    const dx = tx[i] + (tx[j] - tx[i]) * t;
    const dz = tz[i] + (tz[j] - tz[i]) * t;
    const size = Math.hypot(dx, dz);
    out.tx = dx / size;
    out.tz = dz / size;
    out.grade = (y[j] - y[i]) / step;
    out.kind = kind[i];
    out.s = wrap(s);
    return out;
  }

  /**
   * The nearest part of the road within reach metres: s, the sideways distance d (left of
   * the direction of travel is positive) and the height of the road there. Null if none.
   */
  function nearest(px, pz, reach = 60, out = {}) {
    const range = Math.ceil(reach / CELL);
    const cx = Math.floor(px / CELL);
    const cz = Math.floor(pz / CELL);
    let best = -1;
    let bestDistance = reach * reach;
    for (let i = -range; i <= range; i++) {
      for (let j = -range; j <= range; j++) {
        const list = cells.get(key(cx + i, cz + j));
        if (!list) continue;
        for (const n of list) {
          const d = (x[n] - px) ** 2 + (z[n] - pz) ** 2;
          if (d < bestDistance) [best, bestDistance] = [n, d];
        }
      }
    }
    if (best < 0) return null;
    // Between this sample and the one before or after it.
    const ahead = (px - x[best]) * tx[best] + (pz - z[best]) * tz[best];
    const along = Math.max(-step, Math.min(step, ahead));
    at(best * step + along, out);
    out.d = (px - out.x) * out.tz - (pz - out.z) * out.tx;
    out.distance = Math.hypot(px - out.x, pz - out.z);
    return out;
  }

  return { length, count, step, x, y, z, tx, tz, kind, at, nearest, wrap, half: HALF_WIDTH };
}

/** A running average of the heights, so the road has no small bumps. */
function smoothHeights(y, reach) {
  const count = y.length;
  const copy = Float64Array.from(y);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += copy[(i + k + count) % count];
    y[i] = sum / (2 * reach + 1);
  }
}
