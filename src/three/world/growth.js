import { BRIDGE } from './network.js';
import { townness, VERGE } from './land.js';
import { escarpment } from './escarpment.js';
import { gardenPlants, layLots } from './lots.js';
import { fbm, hash, noise, smoothstep } from './noise.js';

// Where the trees, the scrub and the grass grow, in squares of the map CHUNK metres across (grass:
// GRASS_CHUNK): thick on the escarpment and the forest on top, in clumps with clearings between
// them on the hills, and none on the roads, the cuttings and embankments, the cliffs, the beach or
// in town. Rainforest, with tree ferns and ferns under it, fills the gullies and the foot of the
// escarpment; tall gums the rest of it and the forest on top; shorter, crooked gums the hills by the
// sea. Grass grows in the open and along the roads, and the town's gardens have their own shrubs
// and trees (see lots.js). The same every time. Plain numbers only: the workers that build the
// land work it out.

export const CHUNK = 128;
export const GRASS_CHUNK = 32;
const KINDS = {
  trees: { every: 9, clear: 6.5, steepest: 0.55, chance: 0.9, salt: 11 },
  shrubs: { every: 5.5, clear: 3.4, steepest: 0.9, chance: 0.75, salt: 23 },
};

/** How thick the bush is at (x, z), from 0 to 1: as the land's own colours have it (see dress in land.js). */
export function thickness(land, x, z, off) {
  const forest = smoothstep(0, 140, escarpment(z).foot - x);
  const beach = land.beachness(z);
  const thick = smoothstep(3, 16, off) * Math.min(1, 0.45 + 0.75 * smoothstep(-0.5, 0.4, noise(x / 61 + 3.1, z / 61)) + forest * 0.6);
  return thick * (1 - townness(x, z)) * (1 - 0.8 * beach * (1 - forest));
}

/** How much of a rainforest there is at (x, z), from 0 to 1: in the gullies of the escarpment, and along its foot. */
export function rainforest(x, z) {
  const { foot, edge } = escarpment(z);
  const s = (foot - x) / (foot - edge); // up the slope, 0 at its foot and 1 at the cliffs
  if (s <= 0 || s >= 1) return 0;
  const gully = smoothstep(0.02, -0.22, fbm(x / 170 + 4.2, z / 170)); // the hollows: see rise in escarpment.js
  const low = 1 - smoothstep(0.08, 0.4, s);
  return smoothstep(0, 0.06, s) * (1 - smoothstep(0.86, 0.97, s)) * Math.min(1, gully + 0.55 * low);
}

/**
 * The plants in the square (cx, cz), by kind: gum (tall forest gums), woodland (gums by the sea),
 * rain (rainforest trees), treefern, scrub and fern. For each plant, x, y, z and two numbers from
 * 0 to 1 for its size and the way it is turned: five numbers a plant.
 */
export function plantsIn(land, cx, cz) {
  const near = {};
  const result = { gum: [], woodland: [], rain: [], treefern: [], scrub: [], fern: [] };
  for (const [name, { every, clear, steepest, chance, salt }] of Object.entries(KINDS)) {
    const cells = Math.round(CHUNK / every);
    const size = CHUNK / cells;
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const gi = cx * cells + i;
        const gj = cz * cells + j;
        const x = (gi + 0.1 + 0.8 * hash(gi * 3 + salt, gj)) * size;
        const z = (gj + 0.1 + 0.8 * hash(gi + salt * 7, gj * 5 + 1)) * size;
        const forest = smoothstep(0, 140, escarpment(z).foot - x);
        if (noise(x / 55, z / 55) < -0.3 - 0.45 * forest) continue; // a clearing, fewer in the forest
        const road = land.network.nearest(x, z, 40, near);
        const off = road ? road.edge - (road.road.kerbs ? 2.4 : 0) : 40;
        const wetness = rainforest(x, z);
        if (off < clear - (name === 'trees' ? 2 * wetness : 0) || (road && road.kind === BRIDGE && off < 12)) continue; // rainforest comes closer
        if (hash(gi * 13 + salt, gj * 17) > chance * thickness(land, x, z, off + 6)) continue;
        if (land.pads.some((pad) => Math.max(Math.abs(x - pad.x) - pad.half[0], Math.abs(z - pad.z) - pad.half[1]) < 4)) continue;
        if (land.pads.some((pad) => pad.name === 'lookout' && x > pad.x && x < pad.x + 70 && Math.abs(z - pad.z) < pad.half[1] + 30)) continue; // the view
        const y = land.height(x, z);
        if (y < 4.2 || land.shoreX(z) - x < 30 + 60 * land.beachness(z)) continue; // the beach and the cliffs' edge
        if (name === 'trees' && Math.abs(y - land.natural(x, z)) > 2.5) continue; // deep cuttings and high embankments are kept clear of trees
        const slope = Math.hypot(land.height(x + 1.5, z) - land.height(x - 1.5, z), land.height(x, z + 1.5) - land.height(x, z - 1.5)) / 3;
        if (slope > steepest) continue;
        const wet = wetness > hash(gi * 19 + salt, gj * 23 + 5);
        let kind;
        if (name === 'shrubs') kind = wet ? 'fern' : 'scrub';
        else if (wet) kind = hash(gi * 29 + salt, gj * 31 + 7) < 0.35 ? 'treefern' : 'rain';
        else kind = forest > 0.45 + 0.3 * noise(x / 90 + 5.3, z / 90) ? 'gum' : 'woodland';
        result[kind].push(x, y, z, hash(gi * 7 + salt, gj * 3 + 2), hash(gi * 5 + 3, gj * 11 + salt));
      }
    }
  }
  // The gardens' shrubs and trees, laid out the first time they are asked for.
  land.lots ??= layLots(land);
  const gardens = gardenPlants(land, land.lots, cx * CHUNK, cz * CHUNK, CHUNK);
  for (const kind of Object.keys(gardens)) result[kind].push(...gardens[kind]);
  return Object.fromEntries(Object.entries(result).map(([kind, list]) => [kind, Float32Array.from(list)]));
}

/**
 * What covers the ground in the square (cx, cz) of GRASS_CHUNK metres. grass: clumps of it along the
 * roads past their gravel, and thinner in the open; none on bare dirt (see groundAt in land.js),
 * sand, rock, car parks, in town or under thick bush. ferns: under the rainforest instead. Five
 * numbers each, as for the plants.
 */
export function grassIn(land, cx, cz) {
  const near = {};
  const list = [];
  const ferns = [];
  const cells = Math.round(GRASS_CHUNK / 0.95);
  const size = GRASS_CHUNK / cells;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const gi = cx * cells + i;
      const gj = cz * cells + j;
      const x = (gi + 0.1 + 0.8 * hash(gi * 3 + 71, gj)) * size;
      const z = (gj + 0.1 + 0.8 * hash(gi + 497, gj * 5 + 1)) * size;
      const wet = rainforest(x, z) > hash(gi * 11 + 5, gj * 7 + 13);
      if (!wet && noise(x / 31 + 7.7, z / 31) > 0.3) continue; // bare dirt
      if (townness(x, z) > 0.4) continue;
      const road = land.network.nearest(x, z, 40, near);
      const off = road ? road.edge - (road.road.kerbs ? 2.4 : 0) : 40;
      if (off < VERGE + 0.7 || (road && road.kind === BRIDGE && off < 12)) continue;
      if (wet) {
        if (off < 3 || hash(gi * 23 + 1, gj * 29 + 3) > 0.08 + 0.62 * smoothstep(-0.25, 0.3, noise(x / 11 + 2.3, z / 11))) continue; // in patches
        const y = land.height(x, z);
        if (Math.hypot(land.height(x + 1, z) - y, land.height(x, z + 1) - y) > 1.1) continue;
        ferns.push(x, y, z, hash(gi * 7 + 5, gj * 3 + 2), hash(gi * 5 + 3, gj * 11 + 9));
        continue;
      }
      const forest = smoothstep(0, 140, escarpment(z).foot - x);
      const keep = off < 14 ? 0.95 * (1 - 0.6 * forest) : 0.78 * (1 - 0.4 * thickness(land, x, z, off + 6)) * (1 - 0.8 * forest);
      if (hash(gi * 13 + 7, gj * 17 + 3) > keep) continue;
      if (land.pads.some((pad) => Math.max(Math.abs(x - pad.x) - pad.half[0], Math.abs(z - pad.z) - pad.half[1]) < 1)) continue;
      const y = land.height(x, z);
      if (y < 4.2 || land.shoreX(z) - x < 26 + 50 * land.beachness(z)) continue; // the beach
      const slope = Math.hypot(land.height(x + 1, z) - y, land.height(x, z + 1) - y);
      if (slope > 1.1) continue; // rock
      list.push(x, y, z, hash(gi * 7 + 5, gj * 3 + 2), hash(gi * 5 + 3, gj * 11 + 9));
    }
  }
  return { grass: Float32Array.from(list), ferns: Float32Array.from(ferns) };
}
