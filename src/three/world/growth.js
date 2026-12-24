import { BRIDGE } from './network.js';
import { townness } from './land.js';
import { escarpment } from './escarpment.js';
import { hash, noise, smoothstep } from './noise.js';

// Where the gum trees and the scrub grow, in squares of the map CHUNK metres across: thick on the
// escarpment and the forest on top, in clumps with clearings between them on the hills, and none on
// the roads, the cuttings and embankments, the cliffs, the beach or in town. The same every time.
// Plain numbers only: the workers that build the land work it out.

export const CHUNK = 128;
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

/**
 * The plants in the square (cx, cz): for each, x, y, z and two numbers from 0 to 1 for its size and
 * the way it is turned, five numbers a plant.
 */
export function plantsIn(land, cx, cz) {
  const near = {};
  const result = {};
  for (const [name, { every, clear, steepest, chance, salt }] of Object.entries(KINDS)) {
    const list = [];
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
        if (off < clear || (road && road.kind === BRIDGE && off < 12)) continue;
        if (hash(gi * 13 + salt, gj * 17) > chance * thickness(land, x, z, off + 6)) continue;
        if (land.pads.some((pad) => Math.max(Math.abs(x - pad.x) - pad.half[0], Math.abs(z - pad.z) - pad.half[1]) < 4)) continue;
        if (land.pads.some((pad) => pad.name === 'lookout' && x > pad.x && x < pad.x + 70 && Math.abs(z - pad.z) < pad.half[1] + 30)) continue; // the view
        const y = land.height(x, z);
        if (y < 4.2 || land.shoreX(z) - x < 30 + 60 * land.beachness(z)) continue; // the beach and the cliffs' edge
        if (Math.abs(y - land.natural(x, z)) > 0.6) continue; // a cutting or an embankment
        const slope = Math.hypot(land.height(x + 1.5, z) - land.height(x - 1.5, z), land.height(x, z + 1.5) - land.height(x, z - 1.5)) / 3;
        if (slope > steepest) continue;
        list.push(x, y, z, hash(gi * 7 + salt, gj * 3 + 2), hash(gi * 5 + 3, gj * 11 + salt));
      }
    }
    result[name] = Float32Array.from(list);
  }
  return result;
}
