import { climbX } from './escarpment.js';
import { smoothstep } from './noise.js';
import { sampleSpline } from './spline.js';

// The roads: about 14 km of them over 3 × 3 km of made-up coast. The loop from before, along the
// cliffs and over the S-bend bridge and back through the bush; the coast road north from it to a
// small town on a beach; and from the town a road that climbs the escarpment in hairpins, runs
// south through the forest along its top, past a lookout, and comes down again to the loop.
// x is east, out to sea; z is south; heights are above the sea. Metres throughout. Plain
// numbers only, so the worker that builds the land can use it too.

export const CLIFF = 0;
export const BRIDGE = 1;
export const BUSH = 2;
export const TOWN = 3;
export const FOREST = 4;

export const HALF_WIDTH = 4; // the main roads: two 3.5 m lanes and their edges
const STEP = 1; // metres between samples
const CELL = 24; // size of the squares used to find the nearest part of a road
const COARSE = 4; // the search looks at every fourth sample first
const GRADE = 0.11; // steepest a road that follows the land may climb

/** The edge of the map: the roads, the town and the land you can drive on are all inside it. */
export const MAP = { west: -2050, east: 450, north: -1520, south: 1480 };

// The loop, as before: x, height, z, and what the road is from there to the next point.
const LOOP = [
  [24, 22, -390, CLIFF], [30, 21.5, -300, CLIFF], [40, 21, -215, CLIFF], [60, 20.5, -140, CLIFF], [80, 20, -50, CLIFF], [82, 20, 40, CLIFF],
  [68, 20, 130, CLIFF], [48, 20.5, 205, CLIFF], [36, 21, 270, CLIFF], [28, 22.5, 340, BUSH], [12, 25, 410, BUSH], [-30, 29, 455, BUSH],
  [-90, 33, 465, BUSH], [-145, 37, 430, BUSH], [-175, 41, 365, BUSH], [-185, 45, 270, BUSH], [-205, 49, 160, BUSH], [-212, 52, 50, BUSH],
  [-195, 52, -60, BUSH], [-200, 49, -170, BUSH], [-212, 45, -270, BUSH], [-200, 41, -360, BUSH], [-160, 36, -430, BUSH], [-100, 31, -470, BUSH],
  [-40, 27, -470, BUSH], [5, 24, -440, BUSH],
];

/** A hairpin round a point: in from one side, round the far end and out on the other. way: -1 round the north end, 1 round the south. */
function hairpin(cx, cz, way, kind, r = 22) {
  return [[cx + r, cz - way * 12, kind], [cx + r * 0.72, cz + way * r * 0.72, kind], [cx, cz + way * r, kind], [cx - r * 0.72, cz + way * r * 0.72, kind], [cx - r, cz - way * 12, kind]];
}
const reversed = (points) => points.slice().reverse();

/**
 * Hairpins up or down the escarpment, where it has risen by each of heights, with their ends on the
 * lines z = ends[0] and ends[1] in turn. Going up the road goes west, taking each hairpin in from
 * its east side; going down, east.
 */
function zigzag(heights, ends, down, kind) {
  const points = [];
  heights.forEach((height, k) => {
    const z = ends[k % 2];
    const pin = hairpin(climbX(z, height), z, z < ends[(k + 1) % 2] ? -1 : 1, kind);
    points.push(...(down ? reversed(pin) : pin));
  });
  return points;
}
const CLIMB = [30, 70, 110, 150, 190]; // metres the escarpment has risen at each hairpin
const TOP = 226; // and at the top

// The town: a ring of streets round eight blocks, with an avenue and three streets inside it.
const RING = { east: 12, west: -275, north: -1430, south: -1000, corner: 16 };
const AVENUE = -130;
const STREETS = [-1110, -1220, -1330];

function ring() {
  const { east, west, north, south, corner: c } = RING;
  const k = c * 0.29; // the corners as quarter circles
  return [
    [east, south - c], [east, north + c], [east - k, north + k], [east - c, north], [west + c, north], [west + k, north + k],
    [west, north + c], [west, south - c], [west + k, south - k], [west + c, south], [east - c, south], [east - k, south - k],
  ].map(([x, z]) => [x, z, TOWN]);
}

/**
 * Each road: its points [x, z, kind], or [x, height, z, kind] for planned heights; its half width;
 * its paint: 'coast' (edge lines and a double line down the middle), 'town' (a broken line down the
 * middle) or 'none'; kerbs; and which roads its ends join, by name. A road can only join one
 * that comes before it.
 */
const PLAN = [
  { name: 'loop', closed: true, points: LOOP, planned: true },
  { name: 'ring', closed: true, points: ring(), paint: 'town', kerbs: true },
  {
    name: 'north',
    points: [[6, -444, CLIFF], [10, -540, CLIFF], [22, -640, CLIFF], [34, -740, CLIFF], [30, -840, CLIFF], [4, -930, BUSH], [-36, -975, TOWN], [-60, -1000, TOWN]],
    joins: { start: 'loop', end: 'ring' },
  },
  { name: 'avenue', points: [[AVENUE, RING.south, TOWN], [AVENUE, RING.north, TOWN]], half: 3.5, paint: 'town', kerbs: true, joins: { start: 'ring', end: 'ring' } },
  ...STREETS.flatMap((z, i) => [
    { name: `street${i + 1}east`, points: [[RING.east, z, TOWN], [AVENUE, z, TOWN]], half: 3.5, paint: 'town', kerbs: true, joins: { start: 'ring', end: 'avenue' } },
    { name: `street${i + 1}west`, points: [[AVENUE, z, TOWN], [RING.west, z, TOWN]], half: 3.5, paint: 'town', kerbs: true, joins: { start: 'avenue', end: 'ring' } },
  ]),
  {
    name: 'range',
    half: 3.6,
    points: [
      [RING.west, -1220, TOWN], [-330, -1218, BUSH], [-460, -1212, BUSH], [-590, -1200, BUSH],
      // Up the escarpment in five hairpins, and up the ramp at its north end to the top.
      ...zigzag(CLIMB, [-1440, -1045], false, BUSH),
      [climbX(-1060, TOP), -1060, FOREST],
      // South along the top through the forest, past the lookout.
      [-1512, -900, FOREST], [-1530, -760, FOREST], [-1560, -500, FOREST], [-1532, -250, FOREST], [-1580, 0, FOREST], [-1620, 250, FOREST],
      [-1592, 500, FOREST], [-1600, 700, FOREST], [climbX(890, TOP), 890, FOREST],
      // Down the ramp at its south end, and down in five hairpins.
      ...zigzag(CLIMB.slice().reverse(), [1385, 1005], true, BUSH),
      [-600, 1300, BUSH], [-400, 1292, BUSH], [-200, 1284, BUSH], [-60, 1274, BUSH], [10, 1262, CLIFF],
      // And north along the cliffs to the loop, turning to meet it square on.
      [46, 1170, CLIFF], [64, 1000, CLIFF], [76, 800, CLIFF], [62, 620, CLIFF], [44, 500, CLIFF], [42, 430, BUSH], [36, 407, BUSH], [22, 400, BUSH],
    ],
    joins: { start: 'ring', end: 'loop' },
  },
  { name: 'lookout', half: 3, paint: 'none', points: [[-1530, -772, FOREST], [-1452, -774, FOREST], [-1366, -776, FOREST]], joins: { start: 'range' } },
];

/** Level places beside the roads: the car parks at the beach and the lookout. Gravel. fill: how steep the bank round it is where the land is lower. */
export const PADS = [
  { name: 'beach', x: 40, z: -1250, half: [22, 40], join: 'ring', fill: 0.6 },
  { name: 'lookout', x: -1357, z: -776, half: [14, 22], join: 'lookout', fill: 4 }, // its fence at the top of the cliffs, which go straight down
];

/**
 * Where the map can take you: on a road at s metres along it, or nearest to a point, facing the way
 * it runs or the other way (back); or in a car park, ahead metres east of its middle, facing the sea.
 */
export const PLACES = {
  bridge: { road: 'loop', s: 60 },
  town: { road: 'avenue', near: [-130, -1175] },
  beach: { pad: 'beach', heading: Math.PI / 2 },
  lookout: { pad: 'lookout', heading: Math.PI / 2, ahead: 10 },
};

/**
 * Lays out the roads, without heights yet: see raise(). Each road is sampled every metre, with its
 * direction, what it is at each sample, and where its ends join other roads.
 */
export function layRoads() {
  const roads = [];
  const byName = {};
  for (const plan of PLAN) {
    const points = plan.points.map((p) => (p.length === 4 ? p : [p[0], 0, p[1], p[2]]));
    // An end that joins another road starts or stops on that road's middle.
    const ends = {};
    for (const end of ['start', 'end']) {
      const other = byName[plan.joins?.[end]];
      if (!other) continue;
      const i = end === 'start' ? 0 : points.length - 1;
      const near = nearestOn(other, points[i][0], points[i][2]);
      points[i] = [near.x, 0, near.z, points[i][3]];
      ends[end] = { road: other, index: near.index };
    }
    const sampled = sampleSpline(points.map(([x, y, z]) => [x, y, z]), { closed: plan.closed, step: STEP });
    const road = finish(plan, sampled, points, roads.length);
    road.ends = ends;
    roads.push(road);
    byName[plan.name] = road;
  }
  return { roads, byName };
}

/** Samples into a road: its direction and kind at each sample, and how to look up any s. */
function finish(plan, { x, y, z, length, step }, points, index) {
  const count = x.length;
  const closed = Boolean(plan.closed);
  const tx = new Float64Array(count);
  const tz = new Float64Array(count);
  const kind = new Uint8Array(count);
  // Each sample's kind: that of the plan's point it is nearest to, before it along the road.
  let p = 0;
  for (let i = 0; i < count; i++) {
    while (p < points.length - 1 && (x[i] - points[p + 1][0]) ** 2 + (z[i] - points[p + 1][2]) ** 2 < (x[i] - points[p][0]) ** 2 + (z[i] - points[p][2]) ** 2) p++;
    kind[i] = points[p][3];
  }
  for (let i = 0; i < count; i++) {
    const next = closed ? (i + 1) % count : Math.min(count - 1, i + 1);
    const last = closed ? (i - 1 + count) % count : Math.max(0, i - 1);
    const dx = x[next] - x[last];
    const dz = z[next] - z[last];
    const size = Math.hypot(dx, dz) || 1;
    tx[i] = dx / size;
    tz[i] = dz / size;
  }
  const wrap = closed ? (s) => ((s % length) + length) % length : (s) => Math.min(length, Math.max(0, s));
  const road = {
    name: plan.name, index, closed, length, count, step, x, y, z, tx, tz, kind, wrap,
    half: plan.half ?? HALF_WIDTH, paint: plan.paint ?? 'coast', kerbs: Boolean(plan.kerbs), planned: Boolean(plan.planned), joins: plan.joins ?? {},
    /** The middle of the road at distance s along it, with its direction. */
    at(s, out = {}) {
      const f = wrap(s) / step;
      const i = closed ? Math.floor(f) % count : Math.min(count - 2, Math.floor(f));
      const j = closed ? (i + 1) % count : i + 1;
      const t = f - Math.floor(f) + (closed ? 0 : Math.floor(f) - i);
      out.x = x[i] + (x[j] - x[i]) * t;
      out.y = y[i] + (y[j] - y[i]) * t;
      out.z = z[i] + (z[j] - z[i]) * t;
      const dx = tx[i] + (tx[j] - tx[i]) * t;
      const dz = tz[i] + (tz[j] - tz[i]) * t;
      const size = Math.hypot(dx, dz) || 1;
      out.tx = dx / size;
      out.tz = dz / size;
      out.grade = (y[j] - y[i]) / step;
      out.kind = kind[t < 0.5 ? i : j];
      out.s = wrap(s);
      out.road = road;
      out.half = road.half;
      return out;
    },
  };
  return road;
}

const MEET = 12; // m past the edge of the road it joins over which a side road turns from that road's slope to its own
const ENDS = ['start', 'end'];
const middle = {};
const meeting = {};

/** The height of a road's middle at the point of it nearest to (px, pz), looked for near sample index; meeting.across says how far that is. */
function heightOn(road, index, span, px, pz) {
  let best = index;
  let nearest = Infinity;
  for (let k = index - span; k <= index + span; k++) {
    const i = road.closed ? (k + road.count) % road.count : k;
    if (i < 0 || i >= road.count) continue;
    const d = (road.x[i] - px) ** 2 + (road.z[i] - pz) ** 2;
    if (d < nearest) [nearest, best] = [d, i];
  }
  const ahead = (px - road.x[best]) * road.tx[best] + (pz - road.z[best]) * road.tz[best];
  road.at(best * road.step + Math.max(-road.step, Math.min(road.step, ahead)), meeting);
  meeting.across = Math.abs((px - meeting.x) * meeting.tz - (pz - meeting.z) * meeting.tx);
  return meeting.y;
}

/**
 * The height of a road's surface at (px, pz), s metres along it, where y is the height of its middle.
 * Near where it joins another road it tilts from side to side to meet that road's edge, which climbs
 * as that road does, so the two meet without a step; MEET metres out it is level across again.
 */
export function meet(road, s, px, pz, y) {
  for (const end of ENDS) {
    const table = road.meets?.[end];
    if (!table) continue;
    const other = road.ends[end].road;
    const from = end === 'start' ? s : road.length - s;
    if (from > other.half + road.half + MEET) continue;
    const k = 4 * Math.min(table.length / 4 - 1, Math.max(0, Math.round(from / road.step)));
    const i = end === 'start' ? k / 4 : road.count - 1 - k / 4;
    const [tx, tz] = [table[k], table[k + 1]];
    road.at(s, middle);
    const along = (px - middle.x) * tx + (pz - middle.z) * tz; // along the other road, from beside this one's middle
    const across = Math.abs(table[k + 3] + (px - road.x[i]) * tz - (pz - road.z[i]) * tx); // from the other road's middle
    y += table[k + 2] * along * (1 - smoothstep(other.half, other.half + MEET, across));
  }
  return y;
}

/** For each end of a road that joins another: beside each sample near it, which way that road runs, how steeply it climbs, and how far the sample is from its middle. */
function prepareMeets(road) {
  road.meets = {};
  for (const end of ENDS) {
    const join = road.ends[end];
    if (!join) continue;
    const other = join.road;
    const count = Math.min(road.count, Math.ceil((other.half + road.half + MEET) / road.step) + 2);
    const table = new Float64Array(4 * count);
    for (let k = 0; k < count; k++) {
      const i = end === 'start' ? k : road.count - 1 - k;
      heightOn(other, join.index, reach(road, other), road.x[i], road.z[i]);
      table.set([meeting.tx, meeting.tz, meeting.grade, (road.x[i] - meeting.x) * meeting.tz - (road.z[i] - meeting.z) * meeting.tx], 4 * k);
    }
    road.meets[end] = table;
  }
}

/** The sample of a road nearest to a point, by looking at all of them: only while laying out. */
function nearestOn(road, px, pz) {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < road.count; i++) {
    const d = (road.x[i] - px) ** 2 + (road.z[i] - pz) ** 2;
    if (d < bestDistance) [best, bestDistance] = [i, d];
  }
  return { x: road.x[best], z: road.z[best], index: best };
}

/**
 * Heights for the roads, from natural(x, z), the land before they were built. The loop keeps its
 * planned heights along the coast. The others follow the land, smoothly and no steeper than
 * GRADE, and meet the roads they join at the same height. Then the bridges: wherever a coast road
 * is well above the ground for a good stretch. Returns the network.
 */
export function raise({ roads, byName }, natural) {
  for (const road of roads) {
    if (road.planned) planHeights(road, natural);
    else followHeights(road, natural);
    markBridges(road, natural);
  }
  roads.forEach(prepareMeets);
  const grid = gridOf(roads);
  return { roads, byName, ...search(roads, grid), place: placer(byName) };
}

function planHeights(road, natural) {
  const { count, kind, y } = road;
  y.set(average(y, 25, true));
  // Up in the bush the loop keeps close to the lie of the land, with no sudden changes.
  const land = Float64Array.from({ length: count }, (_, i) => natural(road.x[i], road.z[i]) + 0.6);
  const lie = average(land, 70, true);
  const fromCoast = new Float64Array(count).fill(Infinity);
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < 2 * count; k++) {
      const i = pass ? (2 * count - k) % count : k % count;
      const before = pass ? (i + 1) % count : (i - 1 + count) % count;
      fromCoast[i] = kind[i] === BUSH ? Math.min(fromCoast[i], fromCoast[before] + road.step) : 0;
    }
  }
  for (let i = 0; i < count; i++) y[i] += (lie[i] - y[i]) * smoothstep(0, 140, fromCoast[i]);
  y.set(average(y, 20, true));
  limitGrade(y, GRADE * road.step, [], true);
  y.set(average(y, 8, true));
}

function followHeights(road, natural) {
  const { count, y, step, closed } = road;
  for (let i = 0; i < count; i++) y[i] = natural(road.x[i], road.z[i]) + 0.6;
  y.set(average(y, 70, closed));
  // Where it joins another road it comes out from it at its edge: there it is at that road's height,
  // easing to its own over 90 m.
  const pins = [];
  for (const end of ENDS) {
    const join = road.ends[end];
    if (!join) continue;
    const at = alongside(road, end, () => {});
    const height = heightOn(join.road, join.index, reach(road, join.road), road.x[at], road.z[at]);
    pins.push([at, height]);
    const change = height - y[at];
    for (let i = 0; i < count; i++) y[i] += change * (1 - smoothstep(0, 90, Math.abs(i - at) * step));
  }
  for (let round = 0; round < 3; round++) {
    limitGrade(y, GRADE * step, pins, closed);
    y.set(average(y, 12, closed));
    // Back to the height of the road it joins, eased in over 30 m so there is no kink.
    for (const [at, height] of pins) {
      const change = height - y[at];
      for (let i = 0; i < count; i++) y[i] += change * (1 - smoothstep(0, 30, Math.abs(i - at) * step));
    }
  }
  // Up to that edge it lies on the road it joins.
  for (const end of ENDS) if (road.ends[end]) alongside(road, end, (i, height) => (y[i] = height));
}

/** How far along the road it joins to look for the part of it beside a side road's end. */
const reach = (road, other) => Math.ceil((other.half + 2 * road.half + MEET) / other.step);

/**
 * The samples of a road from its end, while they are on the road it joins there: each given to
 * visit with the height of that road beside it. Returns the first sample clear of it.
 */
function alongside(road, end, visit) {
  const join = road.ends[end];
  const other = join.road;
  for (let k = 0; k * road.step < 30; k++) {
    const i = end === 'start' ? k : road.count - 1 - k;
    const height = heightOn(other, join.index, reach(road, other), road.x[i], road.z[i]);
    if (meeting.across >= other.half) return i;
    visit(i, height);
  }
  return end === 'start' ? Math.floor(30 / road.step) : road.count - 1 - Math.floor(30 / road.step);
}

/** No climb steeper than most a sample, keeping the pinned samples where they are. */
function limitGrade(y, most, pins, closed) {
  const count = y.length;
  const fixed = new Set(pins.map(([at]) => at));
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 1; k < (closed ? 2 * count : count); k++) {
      const i = pass ? (closed ? (2 * count - k) % count : count - 1 - k) : k % count;
      const before = pass ? (i + 1) % count : (i - 1 + count) % count;
      if (fixed.has(i)) continue;
      y[i] = Math.min(y[before] + most, Math.max(y[before] - most, y[i]));
    }
  }
}

/** A running average over reach samples each way. An open road's ends average with what is there. */
function average(values, reach, closed) {
  const count = values.length;
  const result = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    let n = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = i + k;
      if (!closed && (j < 0 || j >= count)) continue;
      sum += values[((j % count) + count) % count];
      n++;
    }
    result[i] = sum / n;
  }
  return result;
}

/** Bridge wherever the ground under a coast road is well below it for a good stretch. */
function markBridges(road, natural) {
  const { count, closed } = road;
  const low = (i) => road.kind[i] === CLIFF && natural(road.x[i], road.z[i]) < Math.min(road.y[i] - 5, 2); // over the water
  let start = 0;
  if (closed) while (start < count && low(start)) start++; // begin on solid ground
  for (let k = 0, run = 0; k <= count; k++) {
    const i = closed ? (start + k) % count : k;
    if (k < count && low(i)) {
      run++;
      continue;
    }
    if (run * road.step >= 40) {
      for (let j = -run - 6; j <= 5; j++) {
        const at = closed ? (i + j + count) % count : i + j;
        if (at >= 0 && at < count) road.kind[at] = BRIDGE; // and onto the ends
      }
    }
    run = 0;
  }
}

/** Squares of the map, each listing [road, sample] for every fourth sample in it. */
function gridOf(roads) {
  const cells = new Map();
  for (const road of roads) {
    for (let i = 0; i < road.count; i += COARSE) {
      const k = key(Math.floor(road.x[i] / CELL), Math.floor(road.z[i] / CELL));
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(road.index, i);
    }
  }
  return cells;
}
const key = (cx, cz) => cx * 100003 + cz;

/** How to find the parts of the roads near a point. */
function search(roads, cells) {
  const bestIndex = new Int32Array(roads.length);
  const bestDistance = new Float64Array(roads.length);
  // How many joins each road is from one that joins none: where two meet, the one with fewer is on top, as the roads are drawn.
  const level = new Int32Array(roads.length).fill(-1);
  const levelOf = (road) => {
    if (level[road.index] < 0) level[road.index] = Object.values(road.ends ?? {}).reduce((most, end) => Math.max(most, levelOf(end.road) + 1), 0);
    return level[road.index];
  };
  roads.forEach(levelOf);
  const other = {};

  /** The nearest sample of each road within reach, found among every fourth and then made exact. */
  function scan(px, pz, reach) {
    bestIndex.fill(-1);
    bestDistance.fill((reach + COARSE * STEP) ** 2);
    const range = Math.ceil((reach + COARSE * STEP) / CELL);
    const cx = Math.floor(px / CELL);
    const cz = Math.floor(pz / CELL);
    for (let i = -range; i <= range; i++) {
      for (let j = -range; j <= range; j++) {
        const list = cells.get(key(cx + i, cz + j));
        if (!list) continue;
        for (let n = 0; n < list.length; n += 2) {
          const r = list[n];
          const road = roads[r];
          const s = list[n + 1];
          const d = (road.x[s] - px) ** 2 + (road.z[s] - pz) ** 2;
          if (d < bestDistance[r]) {
            bestDistance[r] = d;
            bestIndex[r] = s;
          }
        }
      }
    }
    for (let r = 0; r < roads.length; r++) {
      if (bestIndex[r] < 0) continue;
      const road = roads[r];
      let best = bestIndex[r];
      let bestD = bestDistance[r];
      for (let k = -COARSE; k <= COARSE; k++) {
        let s = best + k;
        if (road.closed) s = (s + road.count) % road.count;
        else if (s < 0 || s >= road.count) continue;
        const d = (road.x[s] - px) ** 2 + (road.z[s] - pz) ** 2;
        if (d < bestD) [best, bestD] = [s, d];
      }
      bestIndex[r] = best;
      bestDistance[r] = bestD;
    }
  }

  /**
   * The point on a road's middle nearest to (px, pz), near its sample i: s, the sideways distance d
   * (left of the way it runs is positive), height and so on; past, how far beyond the end of a road
   * that ends; and edge, how far from the road's surface, or inside it if less than 0.
   */
  function exact(road, i, px, pz, out) {
    const ahead = (px - road.x[i]) * road.tx[i] + (pz - road.z[i]) * road.tz[i];
    const along = Math.max(-road.step, Math.min(road.step, ahead));
    road.at(i * road.step + along, out);
    out.d = (px - out.x) * out.tz - (pz - out.z) * out.tx;
    out.distance = Math.hypot(px - out.x, pz - out.z);
    const s = i * road.step + ahead;
    out.past = road.closed ? 0 : Math.max(0, -s, s - road.length);
    out.edge = out.past > 0 ? Math.hypot(Math.max(0, Math.abs(out.d) - road.half), out.past) : Math.abs(out.d) - road.half;
    out.y = meet(road, out.s, px, pz, out.y);
    return out;
  }

  return {
    /** The nearest part of any road within reach metres of its middle, or null. */
    nearest(px, pz, reach = 60, out = {}) {
      scan(px, pz, reach);
      let best = -1;
      for (let r = 0; r < roads.length; r++) if (bestIndex[r] >= 0 && (best < 0 || bestDistance[r] < bestDistance[best])) best = r;
      if (best < 0) return null;
      exact(roads[best], bestIndex[best], px, pz, out);
      return out.distance <= reach ? out : null;
    },
    /**
     * The road whose surface is at (px, pz), as nearest() gives it. Where two overlap, at a
     * junction, the one the other joins, which is drawn on top; off the roads, the nearest.
     */
    under(px, pz, reach = 60, out = {}) {
      scan(px, pz, reach);
      let best = -1;
      for (let r = 0; r < roads.length; r++) if (bestIndex[r] >= 0 && (best < 0 || bestDistance[r] < bestDistance[best])) best = r;
      if (best < 0) return null;
      exact(roads[best], bestIndex[best], px, pz, out);
      if (out.distance > reach) return null;
      // Near a junction: another road whose surface this is too, and is on top.
      for (let r = 0; r < roads.length; r++) {
        if (r === best || bestIndex[r] < 0 || level[r] >= level[out.road.index] && out.edge < 0) continue;
        if (bestDistance[r] > (roads[r].half + 1) ** 2 + 4 * STEP * STEP) continue;
        exact(roads[r], bestIndex[r], px, pz, other);
        if (other.edge < 0 && (out.edge >= 0 || level[r] < level[out.road.index])) Object.assign(out, other);
      }
      return out;
    },
    /** The nearest part of each road within reach, as many as there are, into list. Returns how many. */
    nearby(px, pz, reach, list) {
      scan(px, pz, reach);
      let n = 0;
      for (let r = 0; r < roads.length; r++) {
        if (bestIndex[r] < 0) continue;
        list[n] ??= {};
        exact(roads[r], bestIndex[r], px, pz, list[n]);
        if (list[n].distance <= reach) n++;
      }
      return n;
    },
  };
}

/** Where each of PLACES is: x, z, heading, and the road or car park. */
function placer(byName) {
  return (name) => {
    const place = PLACES[name];
    if (!place) return null;
    if (place.pad) {
      const pad = PADS.find((p) => p.name === place.pad);
      return { x: pad.x + (place.ahead ?? 0), z: pad.z, heading: place.heading };
    }
    const road = byName[place.road];
    let s = place.s ?? 0;
    if (place.near) {
      let best = Infinity;
      for (let i = 0; i < road.count; i++) {
        const d = (road.x[i] - place.near[0]) ** 2 + (road.z[i] - place.near[1]) ** 2;
        if (d < best) [best, s] = [d, i * road.step];
      }
    }
    const p = road.at(s, {});
    const heading = Math.atan2(p.tx, p.tz) + (place.back ? Math.PI : 0);
    return { x: p.x, z: p.z, heading, road, s };
  };
}
