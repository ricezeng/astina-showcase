import { beachness, onMap } from './land.js';
import { smoothstep } from './noise.js';

// The sea bed, worked out once from the land for the sea and the beach: how deep the water is,
// how far it is to dry land, when the swell gets to each place, and where the bottom is rock.
// Plain numbers only, so that a worker can do it (see tile-worker.js).
//
// The swell comes in from the open sea, from the south-east. Out there its crests are straight
// lines, and it goes at one speed. In shallow water it slows (to the square root of 9.8 times the
// depth, in metres a second), so its crests bend round until they come in nearly side on to the
// shore, and they bunch up. When each crest gets to each place is worked out as light's path
// would be, by the fast sweeping method (Zhao, 2005). Which way the crests go at each place is
// kept too, worked out here from those times, as the graphics card would only be able to guess it
// from the difference between one pixel and the next, which it rounds too much.

const GRAVITY = 9.81;
const DEEP = 9; // m: deeper than this, the swell goes at one speed
const WAY = Math.hypot(-0.83, -0.56);

/** The swell on the open sea: which way it goes (x, z), and how fast (m/s). */
export const SWELL = { way: [-0.83 / WAY, -0.56 / WAY], speed: Math.sqrt(GRAVITY * DEEP) };

/**
 * The two maps of the sea bed: fine along the coast that can be driven, and coarse further along
 * it, out to the ends of the land (see terrain.js). x0, z0: the corner, in metres; step: metres
 * between points; width, height: how many points.
 */
export const SEABEDS = {
  near: { x0: -40, z0: -1850, step: 2, width: 290, height: 1825 },
  far: { x0: -200, z0: -4150, step: 8, width: 113, height: 1038 },
};

const INLAND = 30; // m: how far onto the land the swell's time is carried, for the waves running up the beach
const SHORE = 10; // m: how far either side of the water's edge the swell's time is smoothed

/**
 * The map named, from land.js. In data, four numbers a point, as 16-bit floats: the height of the
 * bottom (below 0 under the sea), how far it is to dry land (m; on land, how far to the water,
 * below 0), when the swell gets there after it would have on the open sea (s), and how much of the
 * bottom is rock, from 0 to 1. In slow, two more: which way the swell goes there and how slowly,
 * as how much later it gets a metre further along x and along z (s).
 */
export function bakeSeabed(land, name) {
  const { x0, z0, step, width, height } = SEABEDS[name];
  const count = width * height;
  const ground = new Float32Array(count);
  for (let j = 0; j < height; j++) {
    const z = z0 + (j + 0.5) * step;
    for (let i = 0; i < width; i++) {
      const x = x0 + (i + 0.5) * step;
      let h = land.natural(x, z);
      // Near the water's edge the roads and car parks can change the land: as built there.
      if (h > -4 && h < 1.5 && onMap(x, z, -60)) h = land.height(x, z);
      ground[j * width + i] = h;
    }
  }
  const wet = (k) => ground[k] < 0;

  // How far it is to dry land, or on land how far to the water, below 0: exactly, from the middle
  // of each point to the middle of the nearest on the other side (Felzenszwalb and Huttenlocher,
  // 2012); close to the edge, from how fast the ground rises, which is finer than the points.
  const dry = distances(ground, width, height, step, true);
  const water = distances(ground, width, height, step, false);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      const inside = i > 0 && j > 0 && i < width - 1 && j < height - 1;
      const rise = inside ? Math.hypot(ground[k + 1] - ground[k - 1], ground[k + width] - ground[k - width]) / (2 * step) : 0;
      const close = rise > 0.02 ? Math.abs(ground[k]) / rise : Infinity;
      dry[k] = wet(k) ? Math.min(dry[k], close) : -Math.min(water[k], close);
    }
  }

  // When the swell gets to each place, against when it would on the open sea.
  const plane = (k) => ((x0 + ((k % width) + 0.5) * step) * SWELL.way[0] + (z0 + (Math.floor(k / width) + 0.5) * step) * SWELL.way[1]) / SWELL.speed;
  const time = new Float64Array(count).fill(Infinity);
  const slowness = new Float32Array(count);
  const fixed = new Uint8Array(count);
  for (let k = 0; k < count; k++) {
    if (!wet(k)) continue;
    const depth = -ground[k];
    if (depth >= DEEP) {
      time[k] = plane(k);
      fixed[k] = 1;
    } else slowness[k] = 1 / Math.sqrt(GRAVITY * Math.max(depth, 0.2));
  }
  sweep(time, slowness, fixed, wet, width, height, step);
  // Onto the land, a little way: each dry point near the water takes the time of the water beside it.
  carryInland(time, wet, width, height, Math.ceil(INLAND / step));
  // The points are too far apart to say just where the water's edge is, and the swell goes slowly
  // there, so from one point along the shore to the next its time would jump by a second or more,
  // and the swash with it: smoothed out, near the edge.
  smoothShore(time, dry, width, height, SHORE);

  // Rock: along the cliffs, where the bottom is steep or rough; the beach's bottom is sand.
  const rock = new Float32Array(count);
  for (let j = 1; j < height - 1; j++) {
    const z = z0 + (j + 0.5) * step;
    const cliffs = 1 - beachness(z);
    for (let i = 1; i < width - 1; i++) {
      const k = j * width + i;
      const rise = Math.hypot(ground[k + 1] - ground[k - 1], ground[k + width] - ground[k - width]) / (2 * step);
      rock[k] = cliffs * Math.min(1, 0.3 + smoothstep(0.12, 0.5, rise)) + (1 - cliffs) * smoothstep(0.4, 0.9, rise);
    }
  }

  // Which way the swell goes and how slowly: how its time changes from each point to the next. On
  // dry land beside the water, as in the water beside it, for the points between.
  const slow = new Float32Array(count * 2);
  const open = [SWELL.way[0] / SWELL.speed, SWELL.way[1] / SWELL.speed];
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      slow[k * 2] = open[0];
      slow[k * 2 + 1] = open[1];
      if (!wet(k)) continue;
      slow[k * 2] = change(i > 0 && wet(k - 1) ? time[k - 1] : NaN, time[k], i < width - 1 && wet(k + 1) ? time[k + 1] : NaN, step, open[0]);
      slow[k * 2 + 1] = change(j > 0 && wet(k - width) ? time[k - width] : NaN, time[k], j < height - 1 && wet(k + width) ? time[k + width] : NaN, step, open[1]);
    }
  }
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      if (wet(k)) continue;
      let [x, z, n] = [0, 0, 0];
      for (const m of [i > 0 ? k - 1 : -1, i < width - 1 ? k + 1 : -1, j > 0 ? k - width : -1, j < height - 1 ? k + width : -1]) {
        if (m < 0 || !wet(m)) continue;
        x += slow[m * 2];
        z += slow[m * 2 + 1];
        n++;
      }
      if (n) {
        slow[k * 2] = x / n;
        slow[k * 2 + 1] = z / n;
      }
    }
  }

  const data = new Uint16Array(count * 4);
  const ways = new Uint16Array(count * 2);
  for (let k = 0; k < count; k++) {
    ways[k * 2] = half(slow[k * 2]);
    ways[k * 2 + 1] = half(slow[k * 2 + 1]);
    const late = Number.isFinite(time[k]) ? time[k] - plane(k) : 0;
    data[k * 4] = half(Math.max(-30, Math.min(30, ground[k])));
    data[k * 4 + 1] = half(Math.max(-100, Math.min(100, dry[k])));
    data[k * 4 + 2] = half(Math.max(-20, Math.min(400, late)));
    data[k * 4 + 3] = half(rock[k]);
  }
  return { name, x0, z0, step, width, height, data, slow: ways };
}

/** How much a time changes in a metre, from the times either side of here (NaN where there isn't one), step metres apart. */
function change(before, here, after, step, otherwise) {
  const [a, b] = [Number.isFinite(before), Number.isFinite(after)];
  if (!Number.isFinite(here)) return otherwise;
  if (a && b) return (after - before) / (2 * step);
  if (b) return (after - here) / step;
  if (a) return (here - before) / step;
  return otherwise;
}

/** For each wet point (ground below 0), how far it is to the nearest dry one, in metres, and 0 on dry land; or the other way round. */
function distances(ground, width, height, step, wetSide) {
  const FAR = 1e12;
  const grid = new Float64Array(width * height);
  for (let k = 0; k < grid.length; k++) grid[k] = ground[k] < 0 === wetSide ? FAR : 0;
  const n = Math.max(width, height);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let i = 0; i < width; i++) {
    for (let j = 0; j < height; j++) f[j] = grid[j * width + i];
    line(f, height, d, v, z);
    for (let j = 0; j < height; j++) grid[j * width + i] = d[j];
  }
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) f[i] = grid[j * width + i];
    line(f, width, d, v, z);
    for (let i = 0; i < width; i++) grid[j * width + i] = d[i];
  }
  const out = new Float32Array(width * height);
  for (let k = 0; k < out.length; k++) out[k] = Math.min(Math.sqrt(grid[k]), 1e4) * step;
  return out;
}

/** The squared distance along one line: the lower envelope of parabolas. */
function line(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/**
 * The times at the wet points that aren't fixed, from those that are, going at 1 / slowness:
 * Godunov's update, swept across in all four ways, three times over.
 */
function sweep(time, slowness, fixed, wet, width, height, step) {
  const at = (i, j) => (i < 0 || j < 0 || i >= width || j >= height ? Infinity : time[j * width + i]);
  for (let round = 0; round < 3; round++) {
    for (const [di, dj] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      for (let jj = 0; jj < height; jj++) {
        const j = dj > 0 ? jj : height - 1 - jj;
        for (let ii = 0; ii < width; ii++) {
          const i = di > 0 ? ii : width - 1 - ii;
          const k = j * width + i;
          if (fixed[k] || !wet(k)) continue;
          let a = Math.min(at(i - 1, j), at(i + 1, j));
          let b = Math.min(at(i, j - 1), at(i, j + 1));
          if (a > b) [a, b] = [b, a];
          if (a === Infinity) continue;
          const s = slowness[k] * step;
          const t = b - a >= s ? a + s : (a + b + Math.sqrt(2 * s * s - (a - b) * (a - b))) / 2;
          if (t < time[k]) time[k] = t;
        }
      }
    }
  }
}

/** The times of the points within band metres of the water's edge, either side, each made the mean of it and those beside it, a few times over. */
function smoothShore(time, dry, width, height, band) {
  const near = [];
  for (let j = 1; j < height - 1; j++) {
    for (let i = 1; i < width - 1; i++) {
      const k = j * width + i;
      if (Math.abs(dry[k]) < band && Number.isFinite(time[k])) near.push(k);
    }
  }
  const next = new Float64Array(near.length);
  for (let pass = 0; pass < 16; pass++) {
    for (let n = 0; n < near.length; n++) {
      const k = near[n];
      let sum = time[k] * 2;
      let count = 2;
      for (const m of [k - 1, k + 1, k - width, k + width]) {
        if (Number.isFinite(time[m])) {
          sum += time[m];
          count++;
        }
      }
      next[n] = sum / count;
    }
    for (let n = 0; n < near.length; n++) time[near[n]] = next[n];
  }
}

/** Dry points up to reach points from the water take the mean time of the points beside them that have one. */
function carryInland(time, wet, width, height, reach) {
  let edge = [];
  const done = new Uint8Array(width * height);
  for (let k = 0; k < done.length; k++) if (wet(k) && Number.isFinite(time[k])) done[k] = 1;
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      if (!done[k] && near(i, j)) edge.push(k);
    }
  }
  function near(i, j) {
    return (i > 0 && done[j * width + i - 1]) || (i < width - 1 && done[j * width + i + 1]) || (j > 0 && done[(j - 1) * width + i]) || (j < height - 1 && done[(j + 1) * width + i]);
  }
  for (let r = 0; r < reach && edge.length; r++) {
    for (const k of edge) {
      const i = k % width;
      const j = (k - i) / width;
      let sum = 0;
      let n = 0;
      for (const m of [i > 0 ? k - 1 : -1, i < width - 1 ? k + 1 : -1, j > 0 ? k - width : -1, j < height - 1 ? k + width : -1]) {
        if (m >= 0 && done[m]) {
          sum += time[m];
          n++;
        }
      }
      time[k] = sum / n;
    }
    for (const k of edge) done[k] = 1;
    const next = new Set();
    for (const k of edge) {
      const i = k % width;
      const j = (k - i) / width;
      for (const m of [i > 0 ? k - 1 : -1, i < width - 1 ? k + 1 : -1, j > 0 ? k - width : -1, j < height - 1 ? k + width : -1]) if (m >= 0 && !done[m]) next.add(m);
    }
    edge = [...next];
  }
}

/**
 * For the beach: from a map from bakeSeabed, at (x, z), into out: when the swell gets there after
 * it would have on the open sea (s), and how far it is to dry land (on land, to the water, below
 * 0). Null outside the map.
 */
export function seabedAt(bed, x, z, out) {
  const fx = (x - bed.x0) / bed.step - 0.5;
  const fz = (z - bed.z0) / bed.step - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= bed.width - 1 || j >= bed.height - 1) return null;
  const u = fx - i;
  const v = fz - j;
  const { data, width } = bed;
  const at = (k, c) => full(data[k * 4 + c]);
  const k = j * width + i;
  const mix = (c) => (at(k, c) * (1 - u) + at(k + 1, c) * u) * (1 - v) + (at(k + width, c) * (1 - u) + at(k + width + 1, c) * u) * v;
  out.late = mix(2);
  out.reach = mix(1);
  return out;
}

// A number as a 16-bit float, for the graphics card, and back.
function full(h) {
  const exponent = (h >> 10) & 0x1f;
  const value = exponent ? (1 + (h & 0x3ff) / 1024) * 2 ** (exponent - 15) : (h & 0x3ff) * 2 ** -24;
  return h & 0x8000 ? -value : value;
}
const single = new Float32Array(1);
const bits = new Uint32Array(single.buffer);
function half(value) {
  single[0] = value;
  const x = bits[0];
  const sign = (x >>> 16) & 0x8000;
  const exponent = ((x >>> 23) & 0xff) - 112;
  const mantissa = x & 0x7fffff;
  if (exponent <= 0) {
    if (exponent < -10) return sign;
    return sign | (((mantissa | 0x800000) >>> (1 - exponent)) + 0x1000) >>> 13;
  }
  if (exponent >= 31) return sign | 0x7bff;
  return (sign | (exponent << 10)) + ((mantissa + 0x1000) >>> 13);
}
