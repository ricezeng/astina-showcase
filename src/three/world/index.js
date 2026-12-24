import { DirectionalLight, FogExp2, Group, HemisphereLight } from 'three';
import { SUN_ONLY } from '../layers.js';
import { AIR } from './air.js';
import { createLand } from './land.js';
import { createPlants } from './plants.js';
import { createRoad } from './road.js';
import { createRoadway } from './roadway.js';
import { createSea } from './sea.js';
import { LIGHT, createSky, skyAround, skyLight, usePhoto } from './sky.js';
import { createStructures } from './structures.js';

// The place to drive: a made-up stretch of the NSW coast with a bridge like Sea Cliff Bridge.
// Its shape is all made here, from numbers. Its sky and the surfaces of its rock, scrub, sand,
// road and concrete are photos, which come later (see pictures.js): until then it has a plain
// sky and plain colours.

/** phone: a coarser shadow. */
export function createWorld(renderer, { phone = false } = {}) {
  const road = createRoad();
  const land = createLand(road);
  const sea = createSea();
  const built = createStructures(road, land);
  const roadway = createRoadway(road, renderer);
  const group = new Group();
  group.name = 'world';
  group.add(createSky(), sea.mesh, land.mesh, roadway.mesh, ...built.parts, ...createPlants(road, land));

  // The sun casts shadows only round the car: its shadow camera follows it.
  const sun = new DirectionalLight(LIGHT.sun, LIGHT.strength);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 80 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = phone ? 1 : 1.6; // the edges of a shadow, softened a little
  sun.shadow.camera.layers.enable(SUN_ONLY); // the car's shadow is cast by copies only the sun sees
  const fill = new HemisphereLight('#bcd2ea', '#5e5040', 0.35); // the plain sky's light from all round
  group.add(sun, sun.target, fill);
  const fog = new FogExp2(LIGHT.horizon, LIGHT.haze);

  // The sky's light on every surface, and the air's colour all round: made again when the sky changes.
  let environment = null;
  let air = null;
  function light() {
    environment?.dispose();
    environment = skyLight(renderer);
    air?.dispose();
    air = skyAround(renderer);
    AIR.airMap.value = air.texture;
    return environment;
  }
  light();

  return {
    group,
    road,
    land,
    /** Where the barriers are at s: see createStructures. */
    edges: built.edges,
    sun,
    fog,
    /** The sky's light, for the scene's environment. */
    get environment() {
      return environment;
    },
    /** The sky's light again, after the graphics memory was lost. */
    relight: light,
    /** The photographed sky, from loadCoast in pictures.js. Its sun lights the coast, and the sky's own light comes from all round. */
    photograph(sky) {
      usePhoto(sky);
      sun.color.copy(LIGHT.sun);
      sun.intensity = LIGHT.strength;
      fill.intensity = 0;
      fog.color.copy(LIGHT.horizon);
      fog.density = LIGHT.haze;
      light();
    },
    /** The photographed surfaces, from loadCoast in pictures.js. */
    dress(surfaces) {
      land.dress(surfaces);
      roadway.dress(surfaces);
      built.dress(surfaces);
    },
    /** Keeps the sun's shadows on whatever is at this place. */
    follow(place) {
      sun.target.position.copy(place);
      sun.position.copy(place).addScaledVector(LIGHT.direction, 40);
    },
    update(seconds) {
      sea.update(seconds);
      land.update(seconds);
    },
  };
}
