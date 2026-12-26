import { Group, Mesh } from 'three';
import { CONCRETE, Mesher, box } from './houses.js';
import { FOOTPATH, KERB, KERB_BACK, KERB_FACE, PATH, dress } from './land.js';

// The edges of the town's streets: a concrete gutter and a roll-top kerb, the grass nature strip,
// a footpath, a concrete crossing where each driveway comes out, and here and there a drain in the
// gutter with its lintel in the kerb. The nature strip is the land's own material, so it is the
// same grass as the lawns; the land itself is kept down out of sight beneath (see carve in
// land.js). Each street's edge goes as far as the land nearest that street, the same land that
// street shapes, so at a corner the kerbs, strips and footpaths of two streets meet on the
// diagonal, and where a road without kerbs comes in they stop where its verge begins.

const STEP = 4; // metres between the places along a street where it is looked at for corners, each corner then found to the centimetre
const KEYS = [0, KERB_BACK, PATH[0], PATH[1]]; // the lines along a street's edge, from its surface, at which each part is cut off
/** Across the gutter and the kerb: [how far from the road's surface, how high over it]. */
const KERB_SHAPE = [[0, 0], [0.34, -0.012], [KERB_FACE, 0.07], [0.5, KERB], [KERB_BACK, KERB - 0.008], [KERB_BACK, -0.14]];
/** And at a drain: the gutter, then the lintel over the opening into the pit. As many points. */
const DRAIN_SHAPE = [[0, 0], [0.345, -0.012], [0.36, 0.18], [0.95, 0.18], [0.97, 0.165], [0.97, -0.14]];
const DRAIN = 0.9; // half as long as a lintel
const STRIP = KERB - 0.03; // how high the nature strip is over the road, as high as the lawns (see carve)
const FOOT = KERB + 0.01; // and the top of the footpath
const DARK = [0.012, 0.012, 0.012];
const GRATE = [0.16, 0.16, 0.15];

/**
 * land: see land.js. lots: from layLots in lots.js, for their driveways. out: the houses' parts
 * (see houses.js), which the drains' grates go into. concrete: the kerbs' material; ground: the
 * land's (see cover.js). Returns the crossings along each side of each street, keyed `road side`,
 * as [from, to] along the road, and the drains, as where along the road each is.
 */
export function createStreets(land, lots, out, { concrete, ground }) {
  const { network } = land;
  const solid = new Mesher({ joint: 2 });
  const strips = new Mesher({ cover: 4, vary: 3, tint: 3, swell: 2 });
  const crossings = crossingsOf(network, lots);
  const drains = new Map();
  const list = [];
  const p = {};
  const buffers = { cover: new Float32Array(4), vary: new Float32Array(3), tint: new Float32Array(3) };

  /** The road whose land (x, z) is: the nearest, as the land is shaped (see built in land.js). */
  const owner = (x, z) => {
    const count = network.nearby(x, z, 14, list);
    let best = null;
    for (let k = 0; k < count; k++) if (!best || list[k].distance < best.distance) best = list[k];
    return best;
  };

  for (const road of network.roads) {
    if (!road.kerbs) continue;
    for (const side of [1, -1]) {
      const key = `${road.index} ${side}`;
      /** The point e metres out from the road's surface at s on this side, y over the road there; with the way out from the road. */
      const at = (s, e, y) => {
        road.at(s, p);
        const d = side * (road.half + e);
        const c = [p.x + p.tz * d, p.y + y, p.z - p.tx * d];
        c.s = s;
        c.near = { road, kind: p.kind, edge: e, d, y: p.y, past: 0 }; // the road, as nearest() in network.js would give it
        c.out = [side * p.tz, side * -p.tx];
        c.along = [p.tx, p.tz];
        return c;
      };
      const owns = (s, e) => {
        const c = at(s, e, 0);
        return owner(c[0], c[2])?.road === road;
      };

      // Samples along this side, for a closed road from somewhere it isn't this road's, so that no stretch runs round past the start.
      let start = 0;
      if (road.closed) {
        for (let s = 0; s < road.length; s += STEP) {
          if (!owns(s, KEYS[0]) && !owns(s, KEYS[3])) {
            start = s;
            break;
          }
        }
      }
      const count = Math.ceil(road.length / STEP);
      const sampleAt = (i) => (road.closed ? start + (i * road.length) / count : Math.min(road.length, i * STEP));
      const rows = rowsOf(road, start);
      const owned = KEYS.map(() => new Uint8Array(count + 1));
      for (let i = 0; i <= count; i++) {
        const s = sampleAt(i);
        const [a, b] = [owns(s, KEYS[0]), owns(s, KEYS[3])];
        owned[0][i] = a;
        owned[3][i] = b;
        owned[1][i] = a === b ? a : owns(s, KEYS[1]);
        owned[2][i] = a === b ? a : owns(s, KEYS[2]);
      }
      // Where along the road each line stops being this road's, between s0 (not) and s1 (is).
      const edgeBetween = (k, s0, s1) => {
        for (let n = 0; n < 9; n++) {
          const mid = (s0 + s1) / 2;
          if (owns(mid, KEYS[k])) s1 = mid;
          else s0 = mid;
        }
        return s1;
      };

      // Stretches along the road where any of it is this road's, and how far along it each line runs.
      const shift = (span) => (road.closed && span[0] < start ? span.map((v) => v + road.length) : span);
      const all = (crossings.get(key) ?? []).map(shift).sort((a, b) => a[0] - b[0]);
      const mine = [];
      let i = 0;
      while (i <= count) {
        if (!owned.some((line) => line[i])) {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 <= count && owned.some((line) => line[j + 1])) j++;
        const spans = KEYS.map((_, k) => {
          let [f, l] = [-1, -1];
          for (let n = i; n <= j; n++) {
            if (!owned[k][n]) continue;
            if (f < 0) f = n;
            l = n;
          }
          if (f < 0) return null;
          const from = f > 0 ? edgeBetween(k, sampleAt(f - 1), sampleAt(f)) : sampleAt(f);
          const to = l < count ? edgeBetween(k, sampleAt(l + 1), sampleAt(l)) : sampleAt(l);
          return [from, to];
        });
        i = j + 1;
        if (spans.some((span) => !span) || spans[0][1] - spans[0][0] < 2) continue;
        mine.push(spans);
      }

      for (const spans of mine) {
        /** How far along the road the part e out from its surface runs: between the lines either side. */
        const spanAt = (e) => {
          let k = 0;
          while (k < KEYS.length - 2 && e > KEYS[k + 1]) k++;
          const t = Math.max(0, Math.min(1, (e - KEYS[k]) / (KEYS[k + 1] - KEYS[k])));
          return [spans[k][0] + (spans[k + 1][0] - spans[k][0]) * t, spans[k][1] + (spans[k + 1][1] - spans[k][1]) * t];
        };
        const [from, to] = [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))];
        // The driveways' crossings on this stretch, all of each on it.
        const sides = all.filter(([a, b]) => a - 0.6 > spans[1][0] && b + 0.6 < spans[1][1] && a > spans[3][0] && b < spans[3][1]);

        // Drains along the kerb, every 70 to 90 m, clear of the crossings and the corners.
        const here = [];
        for (let s = from + 25 + 20 * hashOf(road.index, side); s < to - 20; s += 70 + 20 * hashOf(road.index * 3, s)) {
          const lintel = [s - DRAIN - 0.1, s + DRAIN + 0.1];
          if (lintel[0] < spans[2][0] + 3 || lintel[1] > spans[2][1] - 3) continue;
          if (sides.some(([a, b]) => lintel[1] > a - 1.5 && lintel[0] < b + 1.5)) continue;
          here.push(s);
        }
        if (!drains.has(key)) drains.set(key, []);
        drains.get(key).push(...here.map((s) => road.wrap(s)));
        /** How much of a drain's lintel the kerb is at s, from 0 to 1. */
        const drainAt = (s) => Math.max(0, ...here.map((d) => Math.max(0, Math.min(1, (DRAIN + 0.05 - Math.abs(s - d)) / 0.05))));
        const shapeAt = (s) => {
          const t = drainAt(s);
          return t ? KERB_SHAPE.map(([e, y], n) => [e + (DRAIN_SHAPE[n][0] - e) * t, y + (DRAIN_SHAPE[n][1] - y) * t]) : KERB_SHAPE;
        };
        const extra = here.flatMap((d) => [d - DRAIN - 0.05, d - DRAIN, d + DRAIN, d + DRAIN + 0.05]);

        // The gutter and the kerb.
        sweep(solid, at, rows, from, to, shapeAt, spanAt, extra, (c) => [[c.s + 1, 3]], true);
        // The footpath, with a joint every 1.5 m.
        sweep(solid, at, rows, from, to, () => [[PATH[0], -0.12], [PATH[0], FOOT], [PATH[1], FOOT], [PATH[1], -0.12]], spanAt, [], (c) => [[c.s + 1, 1.5]], true);
        // The nature strip, where there are no crossings.
        const pieces = [[spanAt(KERB_BACK), spanAt(PATH[0])]];
        for (const [a, b] of sides) {
          const next = [];
          for (const [back, front] of pieces) {
            // Each crossing flares out to the kerb.
            const [ka, kb] = [a - 0.6, b + 0.6];
            if (kb <= back[0] || ka >= back[1]) {
              next.push([back, front]);
              continue;
            }
            if (ka > back[0] + 0.3) next.push([[back[0], ka], [front[0], Math.max(front[0], a)]]);
            if (kb < back[1] - 0.3) next.push([[kb, back[1]], [Math.min(front[1], b), front[1]]]);
          }
          pieces.splice(0, pieces.length, ...next);
        }
        for (const [back, front] of pieces) {
          const span = (e) => {
            const t = (e - KERB_BACK) / (PATH[0] - KERB_BACK);
            return [back[0] + (front[0] - back[0]) * t, back[1] + (front[1] - back[1]) * t];
          };
          const looks = (c) => (c.looks ??= landLooks(land, c, buffers));
          sweep(strips, at, rows, Math.min(back[0], front[0]), Math.max(back[1], front[1]), () => [[KERB_BACK, STRIP], [(KERB_BACK + PATH[0]) / 2, STRIP], [PATH[0], STRIP]], span, [], looks, false);
          // Down at its ends, where the land beside it may be lower.
          for (const end of [0, 1]) {
            const s = [back[end], (back[end] + front[end]) / 2, front[end]];
            const e = [KERB_BACK, (KERB_BACK + PATH[0]) / 2, PATH[0]];
            for (let n = 0; n < 2; n++) {
              const quad = [at(s[n], e[n], STRIP), at(s[n + 1], e[n + 1], STRIP), at(s[n + 1], e[n + 1], -0.1), at(s[n], e[n], -0.1)];
              const way = quad[0].along.map((v) => (end ? v : -v));
              strips.face(quad, [way[0], 0, way[1]], looks);
            }
          }
        }
        // The crossings, from the kerb over the strip, and from the footpath to the garden.
        for (const [a, b] of sides) crossing(solid, at, a, b);
        // The drains' grates in the gutter, the openings under their lintels, and the pits' lids behind.
        for (const d of here) drainParts(out.trims, at, d);
      }
    }
  }

  const group = new Group();
  group.name = 'streets';
  for (const [mesher, material, name] of [[solid, concrete, 'kerbs and footpaths'], [strips, ground, 'nature strips']]) {
    const mesh = new Mesh(mesher.geometry(), material);
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return { group, crossings, drains };
}

/**
 * Where along a road its edges need rows, so that they follow its bends and its rises and falls
 * to a centimetre or so, and no further apart than 8 m; for a closed road, from start for a lap.
 */
function rowsOf(road, start) {
  const p = {};
  const end = start + road.length;
  const samples = [];
  for (let s = start; s < end + 0.5; s += 1) {
    road.at(Math.min(s, end), p);
    samples.push([Math.min(s, end), Math.atan2(p.tx, p.tz), p.y]);
  }
  const rows = [samples[0][0]];
  let last = 0;
  const fits = (j) => {
    const [s0, h0, y0] = samples[last];
    const [s1, h1, y1] = samples[j];
    if (s1 - s0 > 8 || Math.abs(Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0))) > 0.04) return false;
    for (let k = last + 1; k < j; k++) if (Math.abs(samples[k][2] - (y0 + ((y1 - y0) * (samples[k][0] - s0)) / (s1 - s0))) > 0.012) return false;
    return true;
  };
  for (let j = 1; j < samples.length; j++) {
    if (fits(j)) continue;
    last = j - 1;
    rows.push(samples[last][0]);
  }
  rows.push(samples.at(-1)[0]);
  return rows;
}

/**
 * A shape carried along the road from s0 to s1, with rows at rows (see rowsOf): shapeAt(s) gives
 * its points [out, up], the same number at every s; spanAt(out) how far along the road the point
 * that far out runs, so that its ends can be cut on the slant. extra: more places along it for
 * rows. values(corner): the mesher's extras. capped: closed at its ends.
 */
function sweep(mesher, at, rows, s0, s1, shapeAt, spanAt, extra, values, capped) {
  const places = new Set([s0, s1, ...extra.filter((s) => s > s0 && s < s1)]);
  for (const s of rows) if (s > s0 && s < s1) places.add(s);
  for (const point of shapeAt(s0)) for (const s of spanAt(point[0])) places.add(s);
  const sorted = [...places].sort((a, b) => a - b);
  let last = null;
  const corners = (s) => {
    const shape = shapeAt(s);
    return shape.map(([e, y]) => {
      const [a, b] = spanAt(e);
      return at(Math.max(a, Math.min(b, s)), e, y);
    });
  };
  for (const s of sorted) {
    const row = corners(s);
    const shape = shapeAt(s);
    if (last) {
      for (let n = 0; n + 1 < row.length; n++) {
        const [a, b, c, d] = [last[n], last[n + 1], row[n + 1], row[n]];
        if (a.s === d.s && b.s === c.s) continue; // nothing between
        const [de, dy] = [shape[n + 1][0] - shape[n][0], shape[n + 1][1] - shape[n][1]];
        const o = d.out;
        const size = Math.hypot(de, dy) || 1;
        mesher.face([a, b, c, d], [(-dy * o[0]) / size, de / size, (-dy * o[1]) / size], values);
      }
    }
    last = row;
  }
  if (!capped) return;
  // Each end, as a fan from its last point.
  for (const [s, sign] of [[s0, -1], [s1, 1]]) {
    const row = corners(s);
    const way = [row[0].along[0] * sign, 0, row[0].along[1] * sign];
    for (let n = 0; n + 2 < row.length; n++) mesher.face([row.at(-1), row[n], row[n + 1]], way, values);
  }
}

/** A driveway's crossing from a to b along the road: from the kerb, flared, over the strip; and from the footpath into the garden. */
function crossing(mesher, at, a, b) {
  const joint = () => [[0, 0]];
  const outer = [at(a - 0.6, KERB_BACK, KERB), at(b + 0.6, KERB_BACK, KERB), at(b, PATH[0], FOOT), at(a, PATH[0], FOOT)];
  slab(mesher, outer, joint);
  const inner = [at(a, PATH[1], FOOT), at(b, PATH[1], FOOT), at(b, FOOTPATH + 0.4, KERB), at(a, FOOTPATH + 0.4, KERB)];
  slab(mesher, inner, joint);
}

/** A slab with its top at the four corners, and sides down 0.25 m. */
function slab(mesher, top, values) {
  mesher.face(top, [0, 1, 0], values);
  const centre = top.reduce((sum, c) => [sum[0] + c[0] / 4, sum[1], sum[2] + c[2] / 4], [0, 0, 0]);
  for (let n = 0; n < 4; n++) {
    const [p, q] = [top[n], top[(n + 1) % 4]];
    const down = (c) => Object.assign([c[0], c[1] - 0.25, c[2]], { s: c.s });
    const mid = [(p[0] + q[0]) / 2 - centre[0], (p[2] + q[2]) / 2 - centre[2]];
    mesher.face([p, q, down(q), down(p)], [mid[0], 0, mid[1]], values);
  }
}

/** A drain at d along the road: its grate in the gutter, the dark opening under the lintel, and the pit's lid behind. */
function drainParts(trims, at, d) {
  const quad = (s0, s1, e0, e1, y, colour) => trims.face([at(s0, e0, y), at(s1, e0, y), at(s1, e1, y), at(s0, e1, y)], [0, 1, 0], () => [colour]);
  quad(d - 0.45, d + 0.45, 0.02, 0.34, -0.008, DARK);
  for (let k = 0; k <= 12; k++) {
    const s = d - 0.45 + (0.9 * k) / 12;
    quad(s - 0.012, s + 0.012, 0.02, 0.34, -0.004, GRATE);
  }
  for (const e of [0.02, 0.34]) quad(d - 0.45, d + 0.45, e - 0.015, e + 0.015, -0.004, GRATE);
  // The opening, along the face of the lintel.
  const face = [at(d - DRAIN + 0.15, 0.358, -0.01), at(d + DRAIN - 0.15, 0.358, -0.01), at(d + DRAIN - 0.15, 0.358, 0.1), at(d - DRAIN + 0.15, 0.358, 0.1)];
  const o = face[0].out;
  trims.face(face, [-o[0], 0, -o[1]], () => [DARK]);
  // The pit's lid, in the strip behind.
  const lid = [at(d - 0.45, 1.05, STRIP + 0.025), at(d + 0.45, 1.05, STRIP + 0.025), at(d + 0.45, 1.85, STRIP + 0.025), at(d - 0.45, 1.85, STRIP + 0.025)];
  slab(trims, lid, () => [CONCRETE]);
}

/** What the land looks like at corner c of a nature strip, packed as the land's squares pack it (see tile.js). */
function landLooks(land, c, { cover, vary, tint }) {
  dress(land, c[0], c[1], c[2], 1, c.near, cover, vary, tint, 0);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  return [
    [...cover].map((v) => clamp(v, 0, 1)),
    [clamp(vary[0] / 3, -1, 1), clamp(vary[1], 0, 1), clamp(vary[2], -1, 1)],
    [...tint].map((v) => Math.sqrt(clamp(v, 0, 1))),
    [0, 0],
  ];
}

/** The driveways' crossings along each side of each street, keyed `road side`, as [from, to] along the road, in order. */
function crossingsOf(network, lots) {
  const result = new Map();
  const p = {};
  for (const lot of lots) {
    const { road, side, house } = lot;
    // Where the driveway's middle meets the road.
    const [x, z] = [lot.x + lot.ax * house.driveAt - lot.bx * (FOOTPATH / 2), lot.z + lot.az * house.driveAt - lot.bz * (FOOTPATH / 2)];
    let s = lot.s + house.driveAt;
    for (let n = 0; n < 3; n++) {
      road.at(s, p);
      s += (x - p.x) * p.tx + (z - p.z) * p.tz;
    }
    const half = house.driveWidth / 2 + 0.2;
    const key = `${road.index} ${side}`;
    if (!result.has(key)) result.set(key, []);
    result.get(key).push([s - half, s + half]);
  }
  for (const [key, spans] of result) {
    spans.sort((a, b) => a[0] - b[0]);
    // Two next to each other become one.
    const merged = [];
    for (const span of spans) {
      if (merged.length && span[0] < merged.at(-1)[1] + 1.4) merged.at(-1)[1] = Math.max(merged.at(-1)[1], span[1]);
      else merged.push(span);
    }
    result.set(key, merged);
  }
  return result;
}

const hashOf = (a, b) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
