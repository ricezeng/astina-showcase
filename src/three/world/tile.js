import { BRIDGE } from './network.js';
import { FOOTPATH, dress } from './land.js';
import { seabedAt } from './seabed.js';

// One square of the land, as a grid of 65 × 65 corners, for the GPU: built by the worker in
// tile-worker.js. Near the car the corners are a metre apart; further off, twice as far at each
// step out. Plain numbers only.

export const CELLS = 64; // squares along each side
export const SIDE = CELLS + 1; // corners along each side
export const SKIRT = 4 * SIDE; // corners hanging below the edges, to hide gaps between squares of different sizes
export const CORNERS = SIDE * SIDE + SKIRT;
const SPARSE = 16; // metres between corners from which roads are left out: too small to see

/**
 * The height of the land at a corner of a grid with corners spacing metres apart. Beside a road,
 * a coarse grid is kept below the road, or its triangles would rise over it. list, count: the
 * roads near (x, z), from land.network.nearby().
 */
export function cornerHeight(land, x, z, spacing, count) {
  if (spacing >= SPARSE) return land.natural(x, z);
  let h = land.built(x, z, land.natural(x, z), count, true);
  if (spacing > 1.01) {
    for (let k = 0; k < count; k++) {
      const near = land.list[k];
      if (near.kind === BRIDGE) continue;
      if (near.edge < (near.road.kerbs ? FOOTPATH : 0) + spacing) h = Math.min(h, near.y - 0.05);
    }
  }
  return h;
}

/** The roads near (x, z) for a grid of this spacing, into land.list. Returns how many. */
export function roadsNear(land, x, z, spacing) {
  return spacing >= SPARSE ? 0 : land.network.nearby(x, z, land.REACH, land.list);
}

/**
 * The square from (x0, z0), size metres along each side: where each corner is, which way it faces,
 * what covers it and its colour, packed small; and the swell, from seabed if there is one (see
 * tileSwell). Also its lowest and highest points.
 */
export function buildTile(land, x0, z0, size, seabed = null) {
  const spacing = size / CELLS;
  // Heights with a ring of corners round the outside, for the way each corner faces.
  const ring = SIDE + 2;
  const heights = new Float64Array(ring * ring);
  for (let j = 0; j < ring; j++) {
    for (let i = 0; i < ring; i++) {
      const x = x0 + (i - 1) * spacing;
      const z = z0 + (j - 1) * spacing;
      heights[j * ring + i] = cornerHeight(land, x, z, spacing, roadsNear(land, x, z, spacing));
    }
  }

  const position = new Float32Array(CORNERS * 3);
  const normal = new Int8Array(CORNERS * 3);
  const coverRaw = new Float32Array(SIDE * SIDE * 4);
  const varyRaw = new Float32Array(SIDE * SIDE * 3);
  const tintRaw = new Float32Array(SIDE * SIDE * 3);
  let low = Infinity;
  let high = -Infinity;
  const near = {};
  for (let j = 0; j < SIDE; j++) {
    for (let i = 0; i < SIDE; i++) {
      const n = j * SIDE + i;
      const x = x0 + i * spacing;
      const z = z0 + j * spacing;
      const at = (j + 1) * ring + i + 1;
      const y = heights[at];
      const dx = (heights[at + 1] - heights[at - 1]) / (2 * spacing);
      const dz = (heights[at + ring] - heights[at - ring]) / (2 * spacing);
      const length = Math.hypot(dx, 1, dz);
      position.set([x, y, z], n * 3);
      normal[n * 3] = Math.round((-dx / length) * 127);
      normal[n * 3 + 1] = Math.round((1 / length) * 127);
      normal[n * 3 + 2] = Math.round((-dz / length) * 127);
      low = Math.min(low, y);
      high = Math.max(high, y);
      const road = spacing < SPARSE ? land.network.nearest(x, z, 40, near) : null;
      dress(land, x, y, z, 1 / length, road, coverRaw, varyRaw, tintRaw, n);
    }
  }

  // The skirt: each edge corner again, hanging below it.
  const drop = 2 + spacing * 1.5;
  const edges = skirtCorners();
  for (let k = 0; k < SKIRT; k++) {
    const from = edges[k];
    const n = SIDE * SIDE + k;
    position.set([position[from * 3], position[from * 3 + 1] - drop, position[from * 3 + 2]], n * 3);
    normal.set(normal.subarray(from * 3, from * 3 + 3), n * 3);
  }

  // Packed: cover as bytes from 0 to 1, the rock's bed a third of its size, the colour's square root (see cover.js).
  const cover = new Uint8Array(CORNERS * 4);
  const vary = new Int8Array(CORNERS * 3);
  const tint = new Uint8Array(CORNERS * 3);
  for (let n = 0; n < CORNERS; n++) {
    const from = n < SIDE * SIDE ? n : edges[n - SIDE * SIDE];
    for (let c = 0; c < 4; c++) cover[n * 4 + c] = Math.round(Math.min(1, Math.max(0, coverRaw[from * 4 + c])) * 255);
    vary[n * 3] = Math.round(Math.max(-1, Math.min(1, varyRaw[from * 3] / 3)) * 127);
    vary[n * 3 + 1] = Math.round(Math.max(0, Math.min(1, varyRaw[from * 3 + 1])) * 127);
    vary[n * 3 + 2] = Math.round(Math.max(-1, Math.min(1, varyRaw[from * 3 + 2])) * 127);
    for (let c = 0; c < 3; c++) tint[n * 3 + c] = Math.round(Math.sqrt(Math.min(1, Math.max(0, tintRaw[from * 3 + c]))) * 255);
  }
  const swell = tileSwell(x0, z0, size, seabed);
  return { position, normal, cover, vary, tint, swell, swelled: Boolean(seabed), low: low - drop, high };
}

/**
 * For the waves on the shore, at each corner of the square from (x0, z0), size metres along each
 * side, from seabed, the near map from bakeSeabed in seabed.js: when the swell gets there, in
 * hundredths of a second after it would on the open sea, and 1000 m more than how far the corner
 * is from the water's edge. 0, 0 off the map, or without one.
 */
export function tileSwell(x0, z0, size, seabed) {
  const spacing = size / CELLS;
  const swell = new Int16Array(CORNERS * 2);
  if (!seabed) return swell;
  const edges = skirtCorners();
  const bed = {};
  for (let n = 0; n < CORNERS; n++) {
    const from = n < SIDE * SIDE ? n : edges[n - SIDE * SIDE];
    if (!seabedAt(seabed, x0 + (from % SIDE) * spacing, z0 + Math.floor(from / SIDE) * spacing, bed)) continue;
    swell[n * 2] = Math.round(Math.max(-300, Math.min(300, bed.late)) * 100);
    swell[n * 2 + 1] = Math.round(1000 + Math.max(-100, Math.min(100, bed.reach)));
  }
  return swell;
}

let edgeList = null;
/** Which grid corner each skirt corner hangs from: along the north edge, the south, the west, then the east. */
export function skirtCorners() {
  if (edgeList) return edgeList;
  edgeList = new Uint16Array(SKIRT);
  for (let i = 0; i < SIDE; i++) {
    edgeList[i] = i; // north: j = 0
    edgeList[SIDE + i] = CELLS * SIDE + i; // south: j = CELLS
    edgeList[2 * SIDE + i] = i * SIDE; // west: i = 0
    edgeList[3 * SIDE + i] = i * SIDE + CELLS; // east: i = CELLS
  }
  return edgeList;
}

/**
 * The triangles, the same for every square: two for each grid square, facing up, split along
 * the diagonal from its north-east corner to its south-west one; and the skirts, facing out.
 */
export function tileTriangles() {
  const list = [];
  const at = (i, j) => j * SIDE + i;
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
      list.push(a, c, b, b, c, d);
    }
  }
  const skirt = (k) => SIDE * SIDE + k;
  for (let i = 0; i < CELLS; i++) {
    const n = [at(i, 0), at(i + 1, 0), skirt(i), skirt(i + 1)]; // north edge, facing north
    list.push(n[0], n[1], n[2], n[1], n[3], n[2]);
    const s = [at(i, CELLS), at(i + 1, CELLS), skirt(SIDE + i), skirt(SIDE + i + 1)]; // south, facing south
    list.push(s[0], s[2], s[1], s[1], s[2], s[3]);
    const w = [at(0, i), at(0, i + 1), skirt(2 * SIDE + i), skirt(2 * SIDE + i + 1)]; // west, facing west
    list.push(w[0], w[2], w[1], w[1], w[2], w[3]);
    const e = [at(CELLS, i), at(CELLS, i + 1), skirt(3 * SIDE + i), skirt(3 * SIDE + i + 1)]; // east, facing east
    list.push(e[0], e[1], e[2], e[1], e[3], e[2]);
  }
  return new Uint16Array(list);
}

/**
 * The height of the land the car is on at (x, z): the triangle of a grid with corners spacing
 * metres apart that (x, z) is in, worked out exactly as the GPU draws it. corner(i, j): the height
 * of the grid's corner at (i·spacing, j·spacing).
 */
export function onGrid(x, z, spacing, corner, out) {
  const fx = x / spacing;
  const fz = z / spacing;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const u = fx - i;
  const v = fz - j;
  const h00 = corner(i, j);
  const h10 = corner(i + 1, j);
  const h01 = corner(i, j + 1);
  let h;
  let sx;
  let sz;
  if (u + v <= 1) {
    sx = (h10 - h00) / spacing;
    sz = (h01 - h00) / spacing;
    h = h00 + sx * u * spacing + sz * v * spacing;
  } else {
    const h11 = corner(i + 1, j + 1);
    sx = (h11 - h01) / spacing;
    sz = (h11 - h10) / spacing;
    h = h11 - sx * (1 - u) * spacing - sz * (1 - v) * spacing;
  }
  out.y = h;
  out.slopeX = sx;
  out.slopeZ = sz;
  return out;
}
