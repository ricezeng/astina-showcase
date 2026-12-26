import { DirectionalLight, FogExp2, Group, HemisphereLight } from 'three';
import { REFLECTED, SUN_ONLY } from '../layers.js';
import { AIR } from './air.js';
import { createBuilder } from './builder.js';
import { createCover } from './cover.js';
import { createLand } from './land.js';
import { PADS, PLACES } from './network.js';
import { createObstacles } from './obstacles.js';
import { WIND } from './foliage.js';
import { createFlora } from './plants.js';
import { createReflections } from './reflect.js';
import { createRoadway } from './roadway.js';
import { createSea } from './sea.js';
import { createFarShade } from './shade.js';
import { LIGHT, createSky, skyAround, skyLight, usePhoto } from './sky.js';
import { createStructures } from './structures.js';
import { useSeabed } from './swell.js';
import { createTerrain } from './terrain.js';
import { createSigns } from './signs.js';
import { createTown } from './town.js';

// The place to drive: about 3 × 3 km of made-up NSW coast, with a bridge like Sea Cliff Bridge, a
// beach and a small town, and a road up the escarpment and through the forest on top. Its shape is
// all made here, from numbers (see network.js and land.js). Only the land round the camera is
// built and drawn, finer near it, and the plants on it; workers build them while the car drives
// (see terrain.js and plants.js). The swell comes in off the sea, and breaks on the beach and the
// rocks, as maps of the sea bed worked out by the workers once the land round the start is built
// have it (see seabed.js and sea.js). The town's houses, gardens, streets and poles, and the road
// signs, are built a piece at a time meanwhile (see town.js and signs.js). Its sky and the surfaces of its rock, scrub, grass, sand,
// gravel, road and concrete are photos, which come later (see pictures.js): until then it has a
// plain sky and plain colours.

/** phone: a coarser shadow, fewer squares of land, and fewer plants, drawn less far. words: the names on the road signs (see signs.js). */
export function createWorld(renderer, { phone = false, words = {} } = {}) {
  const land = createLand();
  const { network } = land;
  const obstacles = createObstacles();
  const builder = createBuilder(land);
  const cover = createCover();
  const terrain = createTerrain(cover.material, builder, { split: phone ? 1.05 : 1.3 });
  const flora = createFlora(builder, obstacles, { phone });
  const built = createStructures(network, land, obstacles);
  const sea = createSea({ piers: built.piers, phone });
  const town = createTown(land, obstacles, { paving: built.paving, kerbs: built.kerbConcrete, ground: cover.material });
  const signs = createSigns(land, words, obstacles);
  const roadway = createRoadway(network, renderer);
  const group = new Group();
  group.name = 'world';
  const sky = createSky();
  group.add(sky, sea.mesh, terrain.group, roadway.group, ...built.parts, town.group, signs.group, flora.group);

  // The sun's sharp shadows are only round the car: its shadow camera follows it. Its shadows
  // further off, of the land, plants and buildings, are drawn now and then by a second sun.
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
  for (const thing of [sky, sea.mesh, sun, fill]) thing.layers.enable(REFLECTED);
  const reflections = createReflections(renderer, { sky, size: phone ? 128 : 256 });
  const fog = new FogExp2(LIGHT.horizon, LIGHT.haze);
  const shade = createFarShade(renderer, { phone });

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

  // The maps of the sea bed, once the land and the plants round the start are built: the workers
  // make them then, so as not to hold those up, and until they come the sea is deep everywhere and
  // has no surf. The near one also says when each wave gets to the beach, for the squares of the
  // land built from then on, and those built before.
  Promise.all([terrain.ready, flora.ready]).then(() => Promise.all(['near', 'far'].map((name) => builder.ask({ type: 'sea', name }).then((bed) => {
    if (name === 'near') {
      builder.share(bed);
      terrain.swell();
    }
    useSeabed(bed);
  }))))
    .catch((error) => console.warn('The sea has no shallows.', error));

  let before = 0;
  return {
    group,
    land,
    network,
    obstacles,
    terrain,
    flora,
    town,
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
      sea.relight();
      light();
    },
    /** The photographed surfaces, from loadCoast in pictures.js. */
    dress(surfaces) {
      cover.dress(surfaces);
      sea.dress(surfaces);
      roadway.dress(surfaces);
      built.dress(surfaces);
    },
    /** The photographed leaves, from loadCoast in pictures.js. */
    leaves(sheet) {
      return flora.dress(sheet);
    },
    /** Starts building what is round the camera at eye. */
    view(eye) {
      terrain.update(eye, 0);
      flora.update(eye);
    },
    /** Resolves once what is round the camera is built, and the town: call view() first. */
    get ready() {
      return Promise.all([terrain.ready, flora.ready, town.ready, signs.ready]);
    },
    /** One of the places on the map (see PLACES in network.js), as a place to begin: see ground.js. */
    place(name) {
      const place = network.place(name);
      if (!place) return null;
      return place.road ? { road: place.road, s: place.s, back: Boolean(PLACES[name].back) } : { ...place, exact: true };
    },
    /** The car parks, for the map. */
    pads: PADS,
    /** What the car's clear coat and glass mirror (see reflect.js), made again each frame from place in scene; none while scene is null, as in the battle. */
    reflect(scene, place) {
      if (scene) reflections.update(scene, place);
      else reflections.off();
    },
    /** Keeps the sun's shadows on whatever is at this place. */
    follow(place) {
      sun.target.position.copy(place);
      sun.position.copy(place).addScaledVector(LIGHT.direction, 40);
    },
    /**
     * seconds: since the drive began. eye: where the camera is, round which the land is built;
     * none while the coast is put away. camera: the camera, which the far shadows are mostly ahead of.
     */
    update(seconds, eye, camera) {
      const since = Math.max(0, seconds - before);
      WIND.windTime.value = seconds;
      sea.update(seconds);
      if (eye) {
        terrain.update(eye, since);
        flora.update(eye);
      }
      if (eye && camera) shade.update(group, camera, since, terrain.changes + flora.changes);
      else shade.off();
      before = seconds;
    },
  };
}
