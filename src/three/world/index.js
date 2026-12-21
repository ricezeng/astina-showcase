import { DirectionalLight, FogExp2, Group, HemisphereLight } from 'three';
import { createLand } from './land.js';
import { createPlants } from './plants.js';
import { createRoad } from './road.js';
import { createRoadway } from './roadway.js';
import { createSea } from './sea.js';
import { LIGHT, createSky, skyLight } from './sky.js';
import { createStructures } from './structures.js';

// The place to drive: a stylised stretch of the NSW coast with a bridge like Sea Cliff
// Bridge. It is all made here, from numbers, so there is nothing to download.

export function createWorld(renderer) {
  const road = createRoad();
  const land = createLand(road);
  const sea = createSea();
  const built = createStructures(road, land);
  const group = new Group();
  group.name = 'world';
  group.add(createSky(), sea.mesh, land.mesh, createRoadway(road, renderer), ...built.parts, ...createPlants(road, land));

  // The sun casts shadows only round the car: its shadow camera follows it.
  const sun = new DirectionalLight(LIGHT.sun, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 80 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const fill = new HemisphereLight('#bcd2ea', '#5e5040', 0.35);
  group.add(sun, sun.target, fill);

  return {
    group,
    road,
    land,
    /** Where the barriers are at s: see createStructures. */
    edges: built.edges,
    sun,
    fog: new FogExp2(LIGHT.horizon, LIGHT.haze),
    environment: skyLight(renderer),
    /** The sky's light again, after the graphics memory was lost. */
    relight: () => skyLight(renderer),
    /** Keeps the sun's shadows on whatever is at this place. */
    follow(place) {
      sun.target.position.copy(place);
      sun.position.copy(place).addScaledVector(LIGHT.direction, 40);
    },
    update: sea.update,
  };
}
