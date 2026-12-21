import { atOnce } from '../../../lib/slowly.js';
import { randomFrom } from '../../../three/random.js';

// The battlefield as numbers: where the roads, towers, ruins and craters are, how high the ground
// is and where the sun gets to. The machines walk, shoot and see by it, and city.js draws it.
// Metres; x to the east, z to the south, the middle of the city at 0, 0.

export const SIZE = 1200; // from one side of the map to the other
export const EDGE = 575; // from the middle to where the machines have to turn back
const N = 1024; // points of the map along each side
const CELL = SIZE / N;
const COARSE = 256; // points along each side for what changes slowly
const PLAZA = 96;
const HASH = 24; // metres: walls are looked up in squares this big
export const STEP = 1.3; // a ledge that a machine can step onto, metres

/** The low sun: which way it is, and how steeply its light falls. */
export const SUN = (() => {
  const [way, height] = [(232 / 180) * Math.PI, (16 / 180) * Math.PI];
  return { x: Math.cos(way - Math.PI) * Math.cos(height), y: Math.sin(height), z: Math.sin(way - Math.PI) * Math.cos(height) };
})();

/**
 * What stands there. foot: how much room it needs, solids: the boxes nothing gets through, as
 * [x, z, half its width, half its depth, top, bottom]. towers.js builds them to these sizes.
 */
export const KINDS = {
  bastion: { foot: 16, solids: [[0, 0, 14, 11, 14], [0, 0, 11, 8.5, 70], [0, 0, 8, 6, 88], [0, 0, 4.5, 3.5, 98]] },
  spire: { foot: 13, solids: [[0, 0, 11, 4.6, 12], [0, 0, 4.6, 11, 12], [0, 0, 7.6, 7.6, 40], [0, 0, 5.6, 5.6, 78], [0, 0, 3.6, 3.6, 116], [0, 0, 1.2, 1.2, 150]] },
  reactor: { foot: 14, solids: [[0, 0, 12, 5, 30], [0, 0, 5, 12, 30], [0, 0, 8.6, 8.6, 37]] },
  ruin: { foot: 14, solids: [[0, 0, 12, 9, 24], [-6, -2, 5, 6, 38]] },
  frame: { foot: 13, solids: [...[-9, 0, 9].flatMap((x) => [-7, 0, 7].map((z) => [x, z, 0.75, 0.75, 34])), [0, 0, 10, 8, 9.2, 8.2], [-3, 0, 7, 8, 17.6, 16.6]] },
  hall: { foot: 15, solids: [[0, 0, 13, 9, 11]] },
  gate: { foot: 0, solids: [[-21, 0, 5, 7, 62], [21, 0, 5, 7, 62], [0, 0, 26, 5, 60, 46]] },
  barrier: { foot: 4, solids: [[0, 0, 3.6, 0.75, 2.7]] },
  block: { foot: 3, solids: [[0, 0, 2.2, 1.6, 2.9]] },
  pylon: { foot: 1, solids: [[0, 0, 0.45, 0.45, 15]] },
  pile: { foot: 5, solids: [] },
  pipes: { foot: 0, solids: [[-11, 0, 0.7, 1.6, 12], [11, 0, 0.7, 1.6, 12], [0, 0, 15, 1.8, 14, 11]] },
  relay: { foot: 9, solids: [[0, 0, 2.6, 2.6, 17]] },
  core: { foot: 60, solids: [[0, 0, 26, 11, 34], [0, 0, 11, 26, 34], [0, 0, 19, 19, 90], [0, 0, 13, 13, 170], [4, 3, 8, 8, 205]] },
  wreck: { foot: 60, solids: [[-34, 0, 26, 12, 19], [6, 2, 18, 13, 24], [36, 4, 16, 9, 15], [58, 6, 8, 5, 8]] },
};

const { sin, cos, hypot, min, max, floor, ceil, atan2, abs, PI } = Math;
const clamp = (value, low, high) => min(high, max(low, value));
const smooth = (from, to, x) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

export const createPlan = (seed) => atOnce(planning(seed));

/** The same, bit by bit: see lib/slowly.js. */
export function* planning(seed = 4177) {
  const random = randomFrom(seed);
  const between = (low, high) => low + (high - low) * random();

  // ---------------------------------------------------------------- roads
  const avenues = Array.from({ length: 6 }, (_, i) => {
    let way = (i / 6) * PI * 2 + 0.8 + between(-0.05, 0.05);
    return { half: 15, points: [40, 240, 435, 640].map((r, k) => {
      if (k) way += between(-0.13, 0.13);
      return [cos(way) * r, sin(way) * r];
    }) };
  });
  const rings = [{ r: 245, half: 12 }, { r: 442, half: 11 }];

  /** How far a place is from the nearest road's middle line and from its edge, and which way that road runs. */
  function road(x, z, out = {}) {
    const r = hypot(x, z);
    out.edge = r - PLAZA;
    out.middle = max(0, r - PLAZA + 20);
    out.way = atan2(x, z);
    for (const ring of rings) {
      const off = abs(r - ring.r);
      if (off - ring.half < out.edge) Object.assign(out, { edge: off - ring.half, middle: off, way: atan2(z, -x) });
    }
    for (const { points, half } of avenues) {
      for (let i = 1; i < points.length; i++) {
        const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
        const [ex, ez] = [bx - ax, bz - az];
        const t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1);
        const off = hypot(x - ax - ex * t, z - az - ez * t);
        if (off - half < out.edge) Object.assign(out, { edge: off - half, middle: off, way: atan2(ex, ez) });
      }
    }
    return out;
  }
  /** A place on an avenue, r metres from the middle of the city, moved aside, and the way out of the city there. */
  function along(avenue, r, aside = 0) {
    const { points } = avenues[avenue];
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [hypot(...points[i - 1]), hypot(...points[i])];
      if (r > b && i < points.length - 1) continue;
      const t = (r - a) / (b - a);
      const [ex, ez] = [points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]];
      const l = hypot(ex, ez);
      return { x: points[i - 1][0] + ex * t + (ez / l) * aside, z: points[i - 1][1] + ez * t - (ex / l) * aside, way: atan2(ex, ez) };
    }
    return null;
  }

  // ---------------------------------------------------------------- what stands where
  const things = [];
  const craters = [];
  const mounds = []; // rubble that has piled up on the ground
  const place = (kind, x, z, { turn = 0, scale = 1, tall = 1, variant = 0 } = {}) => {
    const thing = { kind, x, z, turn, scale, tall, variant, seed: random() };
    things.push(thing);
    return thing;
  };
  const here = {};

  place('core', 0, 0, { turn: 0.5 });
  const camps = [0, 1, 2, 3, 4, 5].map((i) => {
    const { x, z, way } = along(i, i % 2 ? 245 : 442);
    place('relay', x, z, { turn: way });
    return { x, z, way, r: hypot(x, z) };
  });
  const free = (x, z, room) => camps.every((camp) => hypot(x - camp.x, z - camp.z) > 26 + room);
  const wreckAt = along(3, 505, 62);
  place('wreck', wreckAt.x, wreckAt.z, { turn: wreckAt.way + 1.25 });
  const clearOfWreck = (x, z, room) => {
    const [dx, dz, s, c] = [x - wreckAt.x, z - wreckAt.z, sin(wreckAt.way + 1.25), cos(wreckAt.way + 1.25)];
    return abs(c * dx - s * dz) > 74 + room || abs(s * dx + c * dz) > 18 + room;
  };

  // Whole districts were bombed flat: open ground, and the sun gets in.
  const fields = [[1.5, 342, 74], [4.5, 340, 70], [2.5, 520, 78], [0.5, 170, 50], [3.5, 178, 46], [5.4, 530, 80]].map(([between, r, room]) => {
    const way = (between / 6) * PI * 2 + 0.8;
    return { x: cos(way) * r, z: sin(way) * r, room };
  });

  const SPACE = 39;
  const CHOICE = [
    [260, { bastion: 0.27, spire: 0.24, reactor: 0.1, ruin: 0.24, frame: 0.07, hall: 0.08 }],
    [440, { bastion: 0.24, spire: 0.11, reactor: 0.13, ruin: 0.28, frame: 0.11, hall: 0.13 }],
    [Infinity, { bastion: 0.14, spire: 0.06, reactor: 0.12, ruin: 0.32, frame: 0.14, hall: 0.22 }],
  ];
  for (let j = -16; j <= 16; j++) {
    for (let i = -16; i <= 16; i++) {
      const x = i * SPACE + (j % 2 ? SPACE / 2 : 0) + between(-6, 6);
      const z = j * SPACE + between(-6, 6);
      const r = hypot(x, z);
      if (r > 588) continue;
      const choice = CHOICE.find(([most]) => r < most)[1];
      let draw = random();
      let kind = Object.keys(choice).find((name) => (draw -= choice[name]) < 0) ?? 'ruin';
      const flat = fields.some((field) => hypot(x - field.x, z - field.z) < field.room);
      if (flat && random() < 0.72) {
        for (let k = 0; k < 2; k++) place(random() < 0.75 ? 'pile' : 'block', x + between(-14, 14), z + between(-14, 14), { turn: random() * 6.28, scale: between(0.7, 1.7), variant: floor(random() * 3) });
        continue;
      }
      if (flat) kind = 'ruin';
      const scale = between(0.82, 1.18);
      const room = KINDS[kind].foot * scale;
      road(x, z, here);
      if (here.edge < room * 0.8 || !free(x, z, room) || !clearOfWreck(x, z, room)) continue;
      const tall = (flat ? 0.45 : kind === 'bastion' || kind === 'spire' ? between(0.6, 1.25) : between(0.8, 1.15)) * (1.12 - 0.5 * smooth(200, 560, r));
      place(kind, x, z, { turn: here.way + (random() < 0.5 ? PI / 2 : 0) + between(-0.05, 0.05), scale, tall, variant: floor(random() * 3) });
      if (kind === 'ruin' || kind === 'frame') {
        mounds.push([x, z, 21 * scale, 1.5]);
        for (let k = 0; k < 3; k++) {
          const way = random() * PI * 2;
          const out = between(15, 23) * scale;
          place(random() < 0.6 ? 'pile' : 'block', x + cos(way) * out, z + sin(way) * out, { turn: random() * 6.28, scale: between(0.7, 1.4), variant: floor(random() * 3) });
        }
      }
    }
  }
  avenues.forEach((_, i) => {
    for (let r = 122; r < 580; r += between(27, 41)) {
      const spot = along(i, r, between(-11, 11));
      if (!free(spot.x, spot.z, 2) || !clearOfWreck(spot.x, spot.z, 4)) continue;
      const turn = spot.way + (random() < 0.7 ? 0 : between(-0.8, 0.8));
      place(random() < 0.62 ? 'barrier' : 'block', spot.x, spot.z, { turn, scale: between(0.85, 1.3), variant: floor(random() * 3) });
      if (random() < 0.45) {
        const next = along(i, r + between(4, 9), between(-12, 12));
        place('pile', next.x, next.z, { turn: random() * 6.28, scale: between(0.5, 0.9), variant: floor(random() * 3) });
      }
    }
    for (let r = 116, side = i % 2 ? 1 : -1; r < 590; r += 41, side = -side) {
      const spot = along(i, r, side * 13.6);
      if (random() < 0.2 || !clearOfWreck(spot.x, spot.z, 4)) continue;
      place('pylon', spot.x, spot.z, { turn: spot.way + (side > 0 ? -PI / 2 : PI / 2), variant: random() < 0.25 ? 1 : 0 });
    }
    if (i !== 0) {
      const spot = along(i, i % 2 ? 340 : 172);
      place('gate', spot.x, spot.z, { turn: spot.way });
    }
  });
  // Pipelines over the ring roads.
  for (let i = 0; i < 26; i++) {
    const { r } = rings[i % 2];
    const way = (i / 26) * PI * 2 + between(-0.05, 0.05);
    const [x, z] = [cos(way) * r, sin(way) * r];
    if (avenues.some((_, k) => { const spot = along(k, r); return hypot(spot.x - x, spot.z - z) < 38; }) || random() < 0.25) continue;
    place('pipes', x, z, { turn: -way });
  }
  for (const camp of camps) {
    for (let k = 0; k < 7; k++) {
      const way = (k / 7) * PI * 2 + between(-0.2, 0.2);
      const out = between(15, 21);
      place(k % 3 ? 'barrier' : 'block', camp.x + cos(way) * out, camp.z + sin(way) * out, { turn: -way + PI / 2 + between(-0.3, 0.3), scale: between(0.9, 1.3), variant: floor(random() * 3) });
    }
  }
  for (let i = 0; i < 110; i++) {
    const field = i >= 14 && i < 46 ? fields[i % fields.length] : null;
    const [way, r] = [random() * PI * 2, field ? between(0, field.room) : i < 14 ? between(48, 92) : between(100, 585)];
    const [x, z] = [(field?.x ?? 0) + cos(way) * r, (field?.z ?? 0) + sin(way) * r];
    if (i >= 46 && road(x, z, here).edge > -3) continue;
    if (!free(x, z, -16)) continue;
    craters.push([x, z, between(4, i % 5 && !field ? 9 : 16)]);
  }

  // ---------------------------------------------------------------- the ground
  const heights = new Float32Array(N * N);
  const at = (k) => (k + 0.5) * CELL - SIZE / 2;
  for (let j = 0; j < N; j++) {
    const z = at(j);
    for (let i = 0; i < N; i++) {
      const x = at(i);
      heights[j * N + i] = 1.4 * sin(x * 0.0131 + 0.6) * cos(z * 0.0117 - 0.4) + 0.5 * sin(x * 0.037 - z * 0.029);
    }
    if (j % 64 === 63) yield;
  }
  /** Runs fn(index, distance) for all points within reach of a place. */
  function near(x, z, reach, fn) {
    const [i0, i1, j0, j1] = [x - reach, x + reach, z - reach, z + reach].map((v) => clamp(floor((v + SIZE / 2) / CELL), 0, N - 1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const r = hypot(at(i) - x, at(j) - z);
      if (r < reach) fn(j * N + i, r);
    }
  }
  for (const [x, z, r] of craters) {
    near(x, z, r * 1.75, (k, d) => {
      const t = d / r;
      heights[k] += r * (t < 1 ? 0.17 * (t * t - 1) * (1 - 0.25 * t) + 0.055 * smooth(0.7, 1, t) : 0.055 * (1 - smooth(1, 1.75, t)));
    });
  }
  yield;
  for (const [x, z, r, high] of mounds) near(x, z, r, (k, d) => (heights[k] += high * smooth(r, r * 0.45, d)));

  function sample(field, count, x, z) {
    const size = SIZE / count;
    const u = clamp((x + SIZE / 2) / size - 0.5, 0, count - 1.001);
    const v = clamp((z + SIZE / 2) / size - 0.5, 0, count - 1.001);
    const [i, j] = [floor(u), floor(v)];
    const [s, t] = [u - i, v - j];
    const k = j * count + i;
    return (field[k] * (1 - s) + field[k + 1] * s) * (1 - t) + (field[k + count] * (1 - s) + field[k + count + 1] * s) * t;
  }
  const ground = (x, z) => sample(heights, N, x, z);

  // ---------------------------------------------------------------- walls
  const walls = [];
  for (const thing of things) {
    const { x, z, turn, scale, tall } = thing;
    const [s, c] = [sin(turn), cos(turn)];
    const base = ground(x, z);
    thing.y = KINDS[thing.kind].foot > 8 || thing.kind === 'gate' ? base - 0.6 : base - 0.12;
    for (const [ox, oz, hx, hz, top, bottom = null] of KINDS[thing.kind].solids) {
      walls.push({
        x: x + (c * ox + s * oz) * scale, z: z + (-s * ox + c * oz) * scale, hx: hx * scale, hz: hz * scale, s, c, thing,
        top: thing.y + top * scale * tall, bottom: bottom === null ? -Infinity : thing.y + bottom * scale * tall,
      });
    }
  }
  yield;
  const SIDE = ceil(SIZE / HASH);
  const squares = Array.from({ length: SIDE * SIDE }, () => []);
  const square = (v) => clamp(floor((v + SIZE / 2) / HASH), 0, SIDE - 1);
  for (const wall of walls) {
    const reach = [abs(wall.c) * wall.hx + abs(wall.s) * wall.hz, abs(wall.s) * wall.hx + abs(wall.c) * wall.hz];
    for (let j = square(wall.z - reach[1] - 3); j <= square(wall.z + reach[1] + 3); j++) {
      for (let i = square(wall.x - reach[0] - 3); i <= square(wall.x + reach[0] + 3); i++) squares[j * SIDE + i].push(wall);
    }
  }
  const around = (x, z) => squares[square(z) * SIDE + square(x)];

  /** The surface under something at height y: the ground, or the top of a wall it is on. */
  function floorAt(x, z, y = -Infinity) {
    let best = ground(x, z);
    for (const wall of around(x, z)) {
      if (wall.top <= best || wall.top > y + STEP) continue;
      const [dx, dz] = [x - wall.x, z - wall.z];
      if (abs(wall.c * dx - wall.s * dz) < wall.hx && abs(wall.s * dx + wall.c * dz) < wall.hz) best = wall.top;
    }
    return best;
  }

  /**
   * Keeps something round out of the walls: spot has x, y and z, and is moved. tall: its height.
   * Returns null, or the way it was pushed as { x, z }.
   */
  const pushed = { x: 0, z: 0 };
  function keepOut(spot, radius, tall) {
    let hit = null;
    const r = hypot(spot.x, spot.z);
    if (r > EDGE) {
      [pushed.x, pushed.z] = [-spot.x / r, -spot.z / r];
      spot.x *= EDGE / r;
      spot.z *= EDGE / r;
      hit = pushed;
    }
    for (const wall of around(spot.x, spot.z)) {
      if (spot.y + STEP > wall.top || spot.y + tall < wall.bottom) continue;
      const [dx, dz] = [spot.x - wall.x, spot.z - wall.z];
      const [u, v] = [wall.c * dx - wall.s * dz, wall.s * dx + wall.c * dz];
      const [ou, ov] = [abs(u) - wall.hx, abs(v) - wall.hz];
      if (ou > radius || ov > radius) continue;
      let [nu, nv, over] = [0, 0, 0];
      if (ou > 0 && ov > 0) {
        const l = hypot(ou, ov);
        if (l >= radius) continue;
        [nu, nv, over] = [(ou / l) * Math.sign(u), (ov / l) * Math.sign(v), radius - l];
      } else if (ou > ov) [nu, over] = [Math.sign(u) || 1, radius - ou];
      else [nv, over] = [Math.sign(v) || 1, radius - ov];
      [pushed.x, pushed.z] = [wall.c * nu + wall.s * nv, -wall.s * nu + wall.c * nv];
      spot.x += pushed.x * over;
      spot.z += pushed.z * over;
      hit = pushed;
    }
    return hit;
  }

  /**
   * How far something flies from a place, given a way (of length 1), before it hits a wall or the
   * ground, up to most. out.nx, ny, nz: what it hits faces that way.
   */
  function flight(x, y, z, wx, wy, wz, most, out = null) {
    let best = most;
    const seen = flight.seen++;
    const steps = ceil((most * hypot(wx, wz)) / (HASH * 0.5)) + 1;
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * most;
      if (t > best + HASH) break;
      for (const wall of around(x + wx * t, z + wz * t)) {
        if (wall.seen === seen) continue;
        wall.seen = seen;
        const [dx, dz] = [x - wall.x, z - wall.z];
        const [u, v, du, dv] = [wall.c * dx - wall.s * dz, wall.s * dx + wall.c * dz, wall.c * wx - wall.s * wz, wall.s * wx + wall.c * wz];
        const low = max(wall.bottom, -50);
        let [from, to, side] = [0, best, 0];
        for (const [o, d, a, b, n] of [[u, du, -wall.hx, wall.hx, 1], [v, dv, -wall.hz, wall.hz, 2], [y, wy, low, wall.top, 3]]) {
          if (abs(d) < 1e-9) {
            if (o < a || o > b) to = -1;
            continue;
          }
          const [t0, t1] = d > 0 ? [(a - o) / d, (b - o) / d] : [(b - o) / d, (a - o) / d];
          if (t0 > from) [from, side] = [t0, n];
          if (t1 < to) to = t1;
        }
        if (from > to || !side) continue;
        best = from;
        if (out) {
          const [nu, nv] = side === 1 ? [-Math.sign(du), 0] : side === 2 ? [0, -Math.sign(dv)] : [0, 0];
          Object.assign(out, { nx: wall.c * nu + wall.s * nv, ny: side === 3 ? -Math.sign(wy) : 0, nz: -wall.s * nu + wall.c * nv, wall });
        }
      }
    }
    // The ground is nearly flat, so a few steps find where it is hit.
    if (y + wy * best < ground(x + wx * best, z + wz * best)) {
      let [a, b] = [0, best];
      const rough = min(12, ceil(best / 6));
      for (let k = 1; k <= rough; k++) {
        const t = (best * k) / rough;
        if (y + wy * t < ground(x + wx * t, z + wz * t)) {
          b = t;
          break;
        }
        a = t;
      }
      for (let k = 0; k < 7; k++) {
        const t = (a + b) / 2;
        if (y + wy * t < ground(x + wx * t, z + wz * t)) b = t;
        else a = t;
      }
      best = b;
      if (out) Object.assign(out, { nx: 0, ny: 1, nz: 0, wall: null });
    }
    return best;
  }
  flight.seen = 1;

  /** Whether one place can be seen from another. */
  function sees(a, b) {
    const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const l = hypot(dx, dy, dz) || 1;
    return flight(a.x, a.y, a.z, dx / l, dy / l, dz / l, l) >= l - 0.5;
  }

  // ---------------------------------------------------------------- light and shade
  // How high the shadow of the city reaches over every point, by walking away from the sun.
  const tops = new Float32Array(N * N).fill(-100);
  const [vast, roads] = [new Float32Array(COARSE * COARSE), new Float32Array(COARSE * COARSE)];
  for (const wall of walls) {
    if (wall.bottom > 0 && wall.thing.kind !== 'gate') continue;
    const reach = hypot(wall.hx, wall.hz) + CELL;
    near(wall.x, wall.z, reach, (k) => {
      const [dx, dz] = [at(k % N) - wall.x, at(floor(k / N)) - wall.z];
      const inside = min(wall.hx - abs(wall.c * dx - wall.s * dz), wall.hz - abs(wall.s * dx + wall.c * dz));
      if (inside > -CELL * 0.5) tops[k] = max(tops[k], wall.top);
    });
  }
  yield;
  const shadow = new Float32Array(N * N).fill(-100);
  const flat = hypot(SUN.x, SUN.z);
  const [wx, wz] = [SUN.x / flat, SUN.z / flat];
  const rows = abs(wz) >= abs(wx);
  const [main, side] = rows ? [wz, wx] : [wx, wz];
  const from = main > 0 ? N - 1 : 0;
  const onward = main > 0 ? -1 : 1;
  const lean = side / abs(main); // points to the side for each row
  const drop = (CELL / abs(main)) * (SUN.y / flat);
  for (let n = 1; n < N; n++) {
    const row = from + onward * n;
    const before = row - onward;
    for (let i = 0; i < N; i++) {
      const u = clamp(i + lean, 0, N - 1.001);
      const [k, t] = [floor(u), u - floor(u)];
      const index = rows ? [before * N + k, before * N + k + 1, row * N + i] : [k * N + before, (k + 1) * N + before, i * N + row];
      const [a, b] = [max(tops[index[0]], shadow[index[0]]), max(tops[index[1]], shadow[index[1]])];
      shadow[index[2]] = a + (b - a) * t - drop;
    }
    if (n % 48 === 47) yield;
  }
  // How built up it is all round, for the soft light from the sky, and how far the road is.
  const ratio = N / COARSE;
  for (let j = 0; j < COARSE; j++) {
    for (let i = 0; i < COARSE; i++) {
      let sum = 0;
      for (let v = 0; v < ratio; v++) for (let u = 0; u < ratio; u++) sum += clamp(tops[(j * ratio + v) * N + i * ratio + u], 0, 45);
      vast[j * COARSE + i] = sum / (ratio * ratio);
      const size = SIZE / COARSE;
      roads[j * COARSE + i] = road((i + 0.5) * size - SIZE / 2, (j + 0.5) * size - SIZE / 2, here).edge;
    }
    if (j % 16 === 15) yield;
  }
  for (let round = 0; round < 3; round++) {
    for (const [a, b] of [[1, COARSE], [COARSE, 1]]) {
      for (let line = 0; line < COARSE; line++) {
        const kept = Array.from({ length: COARSE }, (_, i) => vast[line * b + i * a]);
        for (let i = 0; i < COARSE; i++) vast[line * b + i * a] = (kept[max(0, i - 2)] + kept[max(0, i - 1)] + kept[i] + kept[min(COARSE - 1, i + 1)] + kept[min(COARSE - 1, i + 2)]) / 5;
      }
    }
  }
  /** How much of the sun gets to a place, 0 to 1. */
  const sunny = (x, y, z) => smooth(-0.7, 1.1, y - sample(shadow, N, x, z));

  const begin = along(3, 552, -4);
  return {
    things, walls, camps, craters, avenues, along, road, ground, floorAt, keepOut, flight, sees, sunny, heights, shadow, vast, roads, N, COARSE,
    /** Where one arrives: on an avenue, looking towards the middle of the city. */
    start: { x: begin.x, z: begin.z, heading: begin.way + PI },
  };
}
