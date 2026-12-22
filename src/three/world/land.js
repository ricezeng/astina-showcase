import { BufferGeometry, Color, Float32BufferAttribute, Mesh } from 'three';
import { createCover } from './cover.js';
import { triangulate } from './delaunay.js';
import { fbm, hash, noise, smoothstep } from './noise.js';
import { BRIDGE, BUSH, CLIFF } from './road.js';

// The land: sandstone cliffs along the sea, a cove under the bridge, bush on the tops,
// and hills further inland. The road is cut into it, with flat verges beside it.

const VERGE = 1.2; // gravel and grass beside the road, level with it
const REACH = 70; // how far from the road its cuttings and embankments can go
const SLOPES = {
  [CLIFF]: { cut: 2.6, fill: 2.4 }, // rock walls above the cliff road, a steep drop below
  [BRIDGE]: { cut: 2.6, fill: 0 },
  [BUSH]: { cut: 1.1, fill: 0.75 }, // earth cuttings and embankments
};
const AREA = { west: -3600, east: 1000, north: -3600, south: 3600 };

/** The land around a road from createRoad(). Also marks where the road is a bridge. */
export function createLand(road) {
  const shoreX = coastline(road);
  const natural = (x, z) => ground(x, z, shoreX(z));
  followLand(road, natural);
  markBridges(road, natural);
  const near = {};
  const height = (x, z) => carve(natural(x, z), road.nearest(x, z, REACH, near), road, x, z);
  const { mesh, dress, update } = terrain(road, height, shoreX);
  return { mesh, dress, update, height, natural, shoreX };
}

/** x of the water's edge for each z: east of the coast road, and set back in a cove under the bridge. */
function coastline(road) {
  const coast = [];
  for (let i = 0; i < road.count; i++) if (road.kind[i] !== BUSH) coast.push([road.z[i], road.x[i]]);
  coast.sort((a, b) => a[0] - b[0]);
  const first = coast[0][0];
  const last = coast.at(-1)[0];
  const table = [];
  for (let z = first, k = 0; z <= last; z += 2) {
    while (k < coast.length - 2 && coast[k + 1][0] < z) k++;
    const [za, xa] = coast[k];
    const [zb, xb] = coast[k + 1];
    table.push(xa + (xb - xa) * Math.min(1, Math.max(0, (z - za) / (zb - za || 1))));
  }
  const roadX = (z) => {
    const f = (Math.min(last, Math.max(first, z)) - first) / 2;
    const i = Math.min(Math.floor(f), table.length - 2);
    return table[i] + (table[i + 1] - table[i]) * (f - i);
  };
  const away = (z) => 18 - 63 * smoothstep(-275, -185, z) * (1 - smoothstep(175, 265, z));
  const far = (z) => 55 + 70 * Math.sin(z / 600 + 0.4) + 35 * Math.sin(z / 260 + 1.3);
  return (z) => {
    const near = roadX(z) + away(z);
    const beyond = Math.max(first - z, z - last, 0);
    return near + (far(z) - near) * smoothstep(0, 260, beyond) + 5 * noise(z / 45, 3.7);
  };
}

/** Height of the land before the road was built. */
function ground(x, z, shore) {
  const inland = shore - x;
  const along = Math.abs(z);
  const detail = fbm(x / 80, z / 80);
  if (inland < 0) {
    const rocks = Math.max(0, noise(x / 7, z / 7) - 0.3) * 6 * smoothstep(-18, -3, inland);
    return Math.max(-9, inland * 0.45) + detail * 2.5 + rocks;
  }
  // The cliff: steep from the water, rounding off at the top. Lower near the ends of the loop.
  const top = 30 + 26 * (1 - smoothstep(230, 440, along)) + 34 * smoothstep(700, 1200, along);
  const t = Math.min(inland / 50, 1);
  let h = top * (1 - (1 - t) ** 1.6);
  h += -8 * smoothstep(50, 230, inland) + 330 * smoothstep(420, 1800, inland) ** 1.3; // a dip, then the mountains
  h += detail * (2 + 7 * smoothstep(10, 120, inland)) + 60 * fbm(x / 700, z / 700) * smoothstep(300, 1200, inland);
  return h;
}

/**
 * Up in the bush the road keeps close to the lie of the land, with no sudden changes.
 * Along the coast it stays at the heights it was planned at.
 */
function followLand(road, natural) {
  const { count } = road;
  const land = Float64Array.from({ length: count }, (_, i) => natural(road.x[i], road.z[i]) + 0.6);
  const lie = average(land, 70);
  // How far each point is from the coast road, along the loop.
  const fromCoast = new Float64Array(count).fill(Infinity);
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < 2 * count; k++) {
      const i = pass ? (2 * count - k) % count : k % count;
      const before = pass ? (i + 1) % count : (i - 1 + count) % count;
      fromCoast[i] = road.kind[i] === BUSH ? Math.min(fromCoast[i], fromCoast[before] + road.step) : 0;
    }
  }
  for (let i = 0; i < count; i++) road.y[i] += (lie[i] - road.y[i]) * smoothstep(0, 140, fromCoast[i]);
  road.y.set(average(road.y, 20));
}

function average(values, reach) {
  const count = values.length;
  const result = new Float64Array(count);
  let sum = 0;
  for (let k = -reach; k <= reach; k++) sum += values[(k + count) % count];
  for (let i = 0; i < count; i++) {
    result[i] = sum / (2 * reach + 1);
    sum += values[(i + reach + 1) % count] - values[(i - reach + count) % count];
  }
  return result;
}

/** Bridge wherever the ground under the coast road is well below it for a good stretch. */
function markBridges(road, natural) {
  const { count } = road;
  const low = (i) => road.kind[i] === CLIFF && natural(road.x[i], road.z[i]) < road.y[i] - 5;
  let start = 0;
  while (low(start)) start = (start + 1) % count; // begin on solid ground
  for (let k = 0, run = 0; k <= count; k++) {
    const i = (start + k) % count;
    if (k < count && low(i)) {
      run++;
      continue;
    }
    if (run * road.step >= 40) for (let j = -run - 6; j <= 5; j++) road.kind[(i + j + count) % count] = BRIDGE; // and onto the ends
    run = 0;
  }
}

/** The road's cuttings and embankments, and its flat verges. Rock faces are left rough. */
function carve(h, near, road, x, z) {
  if (!near) return h;
  const { cut, fill } = SLOPES[near.kind];
  const beyond = Math.abs(near.d) - road.half - VERGE;
  const top = near.y - 0.03;
  const rough = (noise(x / 7, z / 7) * 1.4 + noise(x / 19, z / 19) * 2.6) * smoothstep(0.5, 7, beyond);
  const wall = top + Math.max(beyond, 0) * cut * (0.8 + 0.35 * noise(x / 45, z / 45)) + rough;
  if (near.kind === BRIDGE) {
    const under = Math.abs(near.d) < road.half + 7 ? near.y - 3.4 : Infinity; // room for the deck
    return Math.min(h, under, wall);
  }
  if (beyond <= 0) return top;
  return Math.min(Math.max(h, top - beyond * fill + rough * 0.4), wall);
}

/** Points close together beside the road and far apart in the distance, joined into triangles. */
function terrain(road, height, shoreX) {
  const xs = [];
  const zs = [];
  const add = (x, z) => {
    xs.push(x);
    zs.push(z);
  };

  // Rows along both edges of the road: [metres beyond the edge, metres between points].
  const ROWS = [[0, 2], [0.6, 2], [1.2, 2], [2.4, 2], [4, 4], [6.5, 4], [10, 4], [15, 6], [22, 8], [31, 10], [43, 12], [57, 14]];
  const p = {};
  const q = {};
  for (const [beyond, spacing] of ROWS) {
    for (let s = 0; s < road.length - spacing / 2; s += spacing) {
      road.at(s, p);
      if (p.kind === BRIDGE && beyond < 16) continue;
      for (const side of [1, -1]) {
        const off = side * (road.half + beyond);
        const x = p.x + p.tz * off;
        const z = p.z - p.tx * off;
        const near = road.nearest(x, z, road.half + beyond + 2, q);
        if (near && Math.abs(near.d) > road.half + beyond - 0.4) add(x, z);
      }
    }
  }

  // Along the shore, so the foot of the cliffs is sharp.
  for (let z = -1500; z <= 1500; z += 6) {
    for (const inland of [-6, 0, 5, 14, 28]) {
      const x = shoreX(z) - inland;
      const near = road.nearest(x, z, 64, q);
      if (!near) add(x + (hash(z, inland) - 0.5) * 3, z);
    }
  }

  // Everywhere else, a jittered grid that gets coarser away from the road.
  const distance = distanceTo(road);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < road.count; i++) {
    minX = Math.min(minX, road.x[i]);
    maxX = Math.max(maxX, road.x[i]);
    minZ = Math.min(minZ, road.z[i]);
    maxZ = Math.max(maxZ, road.z[i]);
  }
  const LEVELS = [[7, 60, 140], [14, 140, 320], [30, 320, 800], [70, 800, 2000], [160, 2000, Infinity]];
  for (const [spacing, from, to] of LEVELS) {
    const west = Math.max(AREA.west, minX - to);
    const east = Math.min(AREA.east, maxX + to);
    const north = Math.max(AREA.north, minZ - to);
    const south = Math.min(AREA.south, maxZ + to);
    for (let gx = Math.floor(west / spacing) * spacing; gx <= east; gx += spacing) {
      for (let gz = Math.floor(north / spacing) * spacing; gz <= south; gz += spacing) {
        const x = gx + (hash(gx, gz) - 0.5) * spacing * 0.7;
        const z = gz + (hash(gz + 7, gx) - 0.5) * spacing * 0.7;
        const d = distance(x, z);
        if (d >= from && d < to) add(x, z);
      }
    }
  }

  const coords = new Float64Array(xs.length * 2);
  const ys = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) {
    coords[2 * i] = xs[i];
    coords[2 * i + 1] = zs[i];
    ys[i] = height(xs[i], zs[i]);
  }
  const corners = triangulate(coords);

  const kept = [];
  for (let t = 0; t < corners.length; t += 3) {
    const [a, b, c] = [corners[t], corners[t + 1], corners[t + 2]];
    if (ys[a] < -4 && ys[b] < -4 && ys[c] < -4) continue; // deep under the sea
    const cx = (xs[a] + xs[b] + xs[c]) / 3;
    const cz = (zs[a] + zs[b] + zs[c]) / 3;
    const near = road.nearest(cx, cz, 40, q);
    if (near && near.kind !== BRIDGE && Math.abs(near.d) < road.half - 0.02) continue; // the road itself
    kept.push(a, b, c);
  }
  const count = xs.length;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) positions.set([xs[i], ys[i], zs[i]], i * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(kept);
  geometry.computeVertexNormals(); // smooth: neighbouring triangles share their corners

  // What covers each corner, from how steep the land is there, how high, and what is near it.
  const normals = geometry.attributes.normal;
  const cover = new Float32Array(count * 4);
  const vary = new Float32Array(count * 3);
  const tint = new Float32Array(count * 3);
  const colour = new Color();
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [xs[i], ys[i], zs[i]];
    const up = Math.abs(normals.getY(i));
    const inland = shoreX(z) - x;
    const near = road.nearest(x, z, 40, q);
    paint(colour, x, y, z, up, inland, near, road);
    tint.set([colour.r, colour.g, colour.b], i * 3);
    covering(cover, i * 4, x, y, z, up, inland, near, road);
    vary[i * 3] = fbm(x / 40, z / 40) * 2.4; // where the rock's beds lie
    vary[i * 3 + 1] = 0.5 + 0.5 * noise(x / 23, z / 23); // patches: weathered rock, lusher scrub
    // How thick the bush is: open along the road and in clearings, dense further off.
    const off = near ? Math.abs(near.d) - road.half : 40;
    vary[i * 3 + 2] = smoothstep(3, 16, off) * Math.min(1, 0.45 + 0.75 * smoothstep(-0.5, 0.4, noise(x / 61 + 3.1, z / 61)));
  }
  geometry.setAttribute('cover', new Float32BufferAttribute(cover, 4));
  geometry.setAttribute('vary', new Float32BufferAttribute(vary, 3));
  geometry.setAttribute('tint', new Float32BufferAttribute(tint, 3));
  geometry.computeBoundingSphere();
  const { material, dress, update } = createCover();
  const mesh = new Mesh(geometry, material);
  mesh.name = 'land';
  mesh.receiveShadow = true;
  mesh.userData.points = count;
  return { mesh, dress, update };
}

/**
 * How much of a corner is rock, scrub and grass, sand, and verge: out[at] to out[at + 3], adding
 * up to 1. up: 1 where the land is level, 0 for a wall.
 */
function covering(out, at, x, y, z, up, inland, near, road) {
  const patch = noise(x / 23, z / 23);
  // Steep ground is bare rock, and so are the odd outcrops on the slopes.
  const rock = Math.min(1, smoothstep(0.8, 0.55, up) + 0.6 * smoothstep(0.35, 0.75, patch) * smoothstep(0.95, 0.8, up));
  const verge = near && near.kind !== BRIDGE ? (1 - rock) * smoothstep(road.half + VERGE + 1, road.half + VERGE + 0.2, Math.abs(near.d)) : 0;
  const sand = (1 - rock - verge) * smoothstep(4, 2.4, y) * smoothstep(32, 20, inland);
  out[at] = rock;
  out[at + 1] = Math.max(0, 1 - rock - verge - sand);
  out[at + 2] = sand;
  out[at + 3] = verge;
}

/** Roughly how far each place is from the road, from a 50 m grid worked out once. */
function distanceTo(road) {
  const size = 50;
  const columns = Math.ceil((AREA.east - AREA.west) / size) + 1;
  const rows = Math.ceil((AREA.south - AREA.north) / size) + 1;
  const grid = new Float32Array(columns * rows);
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const x = AREA.west + i * size;
      const z = AREA.north + j * size;
      let best = Infinity;
      for (let k = 0; k < road.count; k += 4) best = Math.min(best, (road.x[k] - x) ** 2 + (road.z[k] - z) ** 2);
      grid[i * rows + j] = Math.sqrt(best);
    }
  }
  return (x, z) => {
    const fx = Math.min(columns - 1.001, Math.max(0, (x - AREA.west) / size));
    const fz = Math.min(rows - 1.001, Math.max(0, (z - AREA.north) / size));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const at = (a, b) => grid[(i + a) * rows + j + b];
    return (at(0, 0) * (1 - tx) + at(1, 0) * tx) * (1 - tz) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * tz;
  };
}

const PALETTE = Object.fromEntries(
  Object.entries({
    deep: '#2e4a4c',
    foam: '#d3d1c6',
    sand: '#d6c094',
    rock: '#6f6457',
    stone: '#b68a62',
    stoneLight: '#cbac85',
    stoneDark: '#8f6c52',
    stoneGrey: '#9a9086',
    scrub: '#6a6c3d',
    scrubLight: '#7f7a4a',
    bush: '#4b5b2f',
    bushLight: '#5a6a38',
    bushDark: '#3d4a26',
    verge: '#8e8a5e',
  }).map(([name, hex]) => [name, new Color(hex)]),
);

/** The colour of one place before its photos come, by its height, steepness and what is near it. up: 1 for flat, 0 for a wall. */
function paint(colour, x, y, z, up, inland, near, road) {
  const n = noise(x / 23, z / 23);
  const jitter = 0.94 + 0.12 * hash(Math.round(x * 7), Math.round(z * 7));
  if (y < -0.7) colour.copy(PALETTE.deep);
  else if (y < 1.3 && inland < 30) colour.copy(PALETTE.foam);
  else if (up < 0.5) {
    // Sandstone, in bands of slightly different colour.
    const band = Math.sin(y * 0.62 + fbm(x / 40, z / 40) * 2.4);
    colour.copy(band > 0.45 ? PALETTE.stoneLight : band < -0.5 ? PALETTE.stoneDark : PALETTE.stone);
    if (n > 0.45) colour.lerp(PALETTE.stoneGrey, 0.6);
    if (y < 4 && inland < 40) colour.lerp(PALETTE.rock, 0.6);
  } else if (up < 0.8) colour.copy(n > 0.1 ? PALETTE.scrub : n > -0.3 ? PALETTE.scrubLight : PALETTE.stoneGrey);
  else if (y < 3.5 && inland < 26) colour.copy(PALETTE.sand);
  else colour.copy(n > 0.3 ? PALETTE.bushDark : n > -0.2 ? PALETTE.bush : PALETTE.bushLight);
  if (near && near.kind !== BRIDGE && Math.abs(near.d) < road.half + VERGE + 0.4 && up > 0.8) colour.copy(PALETTE.verge);
  colour.multiplyScalar(jitter);
}
