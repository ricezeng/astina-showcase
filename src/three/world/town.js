import { Group } from 'three';
import { KERB_BACK, PATH } from './land.js';
import { createGardens } from './gardens.js';
import { createHouses, houseMeshes } from './houses.js';
import { layLots } from './lots.js';
import { createPoles } from './poles.js';
import { createStreets } from './streets.js';

// The town by the beach: houses of brick and weatherboard under tiled and steel roofs, set back
// from the streets behind their front gardens (see houses.js and gardens.js); the streets' kerbs,
// nature strips and footpaths (see streets.js); and timber power poles along the nature strips.
// The houses, fences and poles stop the car.

/**
 * land: see land.js. obstacles: see obstacles.js; each house and pole goes in it. paving: the
 * concrete of the driveways and paths, kerbs: of the kerbs and footpaths (see structures.js);
 * ground: the land's material (see cover.js), for the nature strips. It is built a piece at a time
 * while the land round the start is built by the workers, so as not to hold up anything else:
 * ready resolves once it is all there, and until then its houses and poles are empty.
 */
export function createTown(land, obstacles, { paving, kerbs, ground }) {
  const group = new Group();
  group.name = 'town';
  const town = { group, houses: [], poles: [], lots: [], ready: null };
  const work = {};
  const steps = [
    () => (town.lots = land.lots ??= layLots(land)), // the gardens' plants use them too (see growth.js)
    () => Object.assign(work, createHouses(land, town.lots, obstacles)),
    () => (work.gardens = createGardens(land, work.houses, work.out, obstacles, paving)),
    () => (work.streets = createStreets(land, town.lots, work.out, { concrete: kerbs, ground })),
    () => {
      const poles = polesAlong(land, work.streets, obstacles);
      group.add(houseMeshes(work.out), work.gardens.group, work.streets.group, createPoles(poles, work.houses));
      town.houses.push(...work.houses);
      town.poles.push(...poles);
    },
  ];
  town.ready = new Promise((resolve) => {
    const next = () => {
      steps.shift()();
      if (steps.length) setTimeout(next, 0);
      else resolve(town);
    };
    setTimeout(next, 0);
  });
  return town;
}

/** Poles along the left side of each street, in the nature strip, clear of the driveways and drains. */
function polesAlong(land, streets, obstacles) {
  const { network } = land;
  const poles = [];
  const p = {};
  const q = {};
  const strip = (KERB_BACK + PATH[0]) / 2;
  for (const road of network.roads) {
    if (!road.kerbs) continue;
    const crossings = streets.crossings.get(`${road.index} 1`) ?? [];
    const drains = streets.drains.get(`${road.index} 1`) ?? [];
    const apart = (a, b) => {
      const gap = Math.abs(a - b);
      return road.closed ? Math.min(gap, road.length - gap) : gap;
    };
    for (let s = 20; s < road.length - 10; s += 38) {
      let at = s;
      for (let n = 0; n < 4; n++) {
        const blocked = crossings.find(([a, b]) => apart(at, (a + b) / 2) < (b - a) / 2 + 0.6) ?? drains.find((d) => apart(at, d) < 1.6);
        if (!blocked) break;
        at += 2.5;
      }
      road.at(at, p);
      const d = road.half + strip;
      const x = p.x + p.tz * d;
      const z = p.z - p.tx * d;
      const near = network.nearest(x, z, 40, q);
      if (near?.road !== road || poles.some((pole) => (pole.x - x) ** 2 + (pole.z - z) ** 2 < 15 ** 2)) continue;
      poles.push({ x, y: land.height(x, z), z, heading: Math.atan2(p.tx, p.tz), road, s: at });
      obstacles.circle(x, z, 0.17);
    }
  }
  return poles;
}
