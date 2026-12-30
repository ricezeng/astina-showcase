import { AddEquation, BackSide, Color, CustomBlending, DoubleSide, FrontSide, Matrix4, MeshPhysicalMaterial, OneFactor, OneMinusSrcAlphaFactor, ShaderChunk, Vector2 } from 'three';
import { SUN_SEEN } from './sun.js';
import { DIALS, drawn, LAMP_RIBS, SIDEWALL, SURFACES } from './textures.js';

// Finishes for the parts of the car, by the material names in the model file.
// A model with other names keeps the materials it came with. surface: a fine relief from
// SURFACES in textures.js, how strong (1 is as drawn), and how uneven at a larger scale (0 to 1).

const FINISHES = {
  // Metallic paint: tinted flakes under a clear coat, so it shines in its own colour and mirrors the room on top.
  paint: { metalness: 1, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03 },
  paintdark: { color: '#070c15', metalness: 0.4, roughness: 0.5, clearcoat: 0.6 },
  spoiler: { color: '#2b2d30', roughness: 0.46, surface: ['grain', 0.35] }, // the roof spoiler: satin grey plastic, as in the photos
  flap: { color: '#11161e', roughness: 0.42, clearcoat: 0.25 },
  recess: { color: '#10151d', roughness: 0.6, metalness: 0.2 },

  // Trim and rubber
  gap: { color: '#050506', roughness: 0.95 },
  well: { color: '#060607', roughness: 1 },
  liner: { color: '#0b0b0c', roughness: 0.95 },
  trim: { color: '#33363a', roughness: 0.5, surface: ['grain', 0.6] },
  rubber: { color: '#131315', roughness: 0.62 },
  black: { color: '#17181a', roughness: 0.62, surface: ['grain', 0.6] },
  blackgloss: { color: '#08080a', roughness: 0.08, clearcoat: 1 },
  frit: { color: '#030303', roughness: 1, specularIntensity: 0 },

  // Glass
  glassF: { color: '#9fb5ae', roughness: 0.02, opacity: 0.16, clearcoat: 1 },
  glassS: { color: '#0a0c0f', roughness: 0.02, opacity: 0.72, clearcoat: 1 },
  glassR: { color: '#0a0c0f', roughness: 0.02, opacity: 0.7, clearcoat: 1 },
  heater: { color: '#3b2418', roughness: 0.55 }, // the demister lines in the rear glass
  mirror: { color: '#dfe5ea', roughness: 0.015, metalness: 1 },

  // Metal
  chrome: { color: '#e6e9ec', roughness: 0.08, metalness: 1 },
  badge: { color: '#dcdfe2', roughness: 0.18, metalness: 1 },
  silver: { color: '#c9ccd0', roughness: 0.3, metalness: 0.85 },
  steel: { color: '#8a8680', roughness: 0.45, metalness: 0.9 },
  steeldark: { color: '#3b3a39', roughness: 0.55, metalness: 0.8 },
  exhaust: { color: '#45413d', roughness: 0.5, metalness: 0.85 },
  soot: { color: '#0d0c0b', roughness: 1 },
  lamphousing: { color: '#1b1c1e', roughness: 0.3, clearcoat: 0.5 },

  // Wheels
  alloy: { color: '#c4c8cc', roughness: 0.34, metalness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.15 },
  alloydark: { color: '#7d8184', roughness: 0.5, metalness: 0.5 },
  alloycap: { color: '#a4a6a8', roughness: 0.36, metalness: 0.7, clearcoat: 0.4 },
  tyre: { color: '#1b1c1e', roughness: 0.86, wall: true },
  disc: { color: '#9a9895', roughness: 0.34, metalness: 1 },
  caliper: { color: '#55524e', roughness: 0.6, metalness: 0.5 },
  spring: { color: '#1c1d20', roughness: 0.45, clearcoat: 0.4 }, // painted coil springs

  // Lights and plates
  headglass: { color: '#ffffff', roughness: 0.03, opacity: 0.8, clearcoat: 1, map: 'lamp' },
  clearlens: { color: '#dde2e6', roughness: 0.2, opacity: 0.42, clearcoat: 1, ribs: 0.35 },
  reflector: { color: '#dfe3e6', roughness: 0.2, metalness: 1 },
  lensball: { color: '#8b98a6', roughness: 0.03, metalness: 0.35, clearcoat: 1 },
  indclear: { color: '#b9bdbf', roughness: 0.4, metalness: 0.25 },
  indorange: { color: '#c9712a', roughness: 0.5 },
  orange: { color: '#f08a1c', roughness: 0.25, clearcoat: 1 },
  amber: { color: '#d9740f', roughness: 0.2, clearcoat: 1, ribs: 0.25 },
  red: { color: '#a8040b', roughness: 0.2, clearcoat: 1, ribs: 0.12 },
  reflex: { color: '#d01420', roughness: 0.25, clearcoat: 1 },
  brakelamp: { color: '#6d070c', roughness: 0.3, clearcoat: 1 },
  panelred: { color: '#ffffff', roughness: 0.25, clearcoat: 1, map: 'panel' },
  revlens: { color: '#96948f', roughness: 0.35, clearcoat: 1, ribs: 0.6 },
  plate: { color: '#ffffff', roughness: 0.4, map: 'plate' },
  plateedge: { color: '#202124', roughness: 0.5 },

  // Cabin
  dash: { color: '#232427', roughness: 0.74, surface: ['grain', 1] },
  leather: { color: '#161618', roughness: 0.52, surface: ['grain', 0.5] },
  cloth: { color: '#34353a', roughness: 0.97, surface: ['weave', 1] },
  seatinsert: { color: '#ffffff', roughness: 0.96, map: 'cloth', surface: ['weave', 0.8] },
  doorcloth: { color: '#26282d', roughness: 0.97, surface: ['weave', 1] },
  headliner: { color: '#8d877e', roughness: 0.97, surface: ['felt', 1] },
  carpet: { color: '#1b1b1d', roughness: 1, surface: ['carpet', 1] },
  mat: { color: '#2f2e2b', roughness: 1, surface: ['carpet', 0.8] },
  belt: { color: '#141416', roughness: 0.8, surface: ['weave', 0.7] },
  gauges: { color: '#ffffff', roughness: 0.35, map: 'gauges' },
  indicatorwhite: { color: '#c9ccd0', roughness: 0.5 },
  screen: { color: '#27486b', roughness: 0.25, clearcoat: 1 },
  stitch: { color: '#4a4b50', roughness: 0.9 },
  yellow: { color: '#c9992a', roughness: 0.6 },
  spoke: { color: '#0f0f11', roughness: 0.48, clearcoat: 0.3, clearcoatRoughness: 0.25 },
  logored: { color: '#b4141c', roughness: 0.4 },
  carbon: { color: '#2c2e32', roughness: 0.38, clearcoat: 0.5 },
  white: { color: '#a9a9a5', roughness: 0.3, clearcoat: 0.8 },

  // The engine. Cast aluminium as it comes from the mould, weathered, the iron block, the pressed and
  // painted sump, the heat shield of aluminised steel with its rust spots, and what is bolted on.
  casting: { color: '#a8a69f', roughness: 0.56, metalness: 0.7, surface: ['cast', 1] },
  gearcase: { color: '#9d9b93', roughness: 0.6, metalness: 0.65, surface: ['cast', 1.2] },
  iron: { color: '#34312e', roughness: 0.72, metalness: 0.45, surface: ['cast', 1.6] },
  pan: { color: '#1c1d1f', roughness: 0.5, metalness: 0.3, clearcoat: 0.2 },
  shield: { color: '#b4b2ab', roughness: 0.38, metalness: 0.85 },
  gasket: { color: '#3c3833', roughness: 0.85 },
  zinc: { color: '#b8bbbc', roughness: 0.32, metalness: 1 },
  goldzinc: { color: '#c9b47c', roughness: 0.32, metalness: 1 },
  copper: { color: '#c07a45', roughness: 0.35, metalness: 1 },
  pulley: { color: '#47474a', roughness: 0.42, metalness: 0.9 },
  plastic: { color: '#151517', roughness: 0.56, surface: ['grain', 0.4] },
  cap: { color: '#121214', roughness: 0.45 },
  boot: { color: '#121214', roughness: 0.72 },
  lead: { color: '#0e0e10', roughness: 0.36, clearcoat: 0.3 },
  wire: { color: '#19191b', roughness: 0.45 },
  tape: { color: '#0f0f11', roughness: 0.5 },
  hose: { color: '#151517', roughness: 0.74 },
  vbelt: { color: '#111113', roughness: 0.86 },
  green: { color: '#2e7a3a', roughness: 0.45 },
  filter: { color: '#1c3d8c', roughness: 0.3, clearcoat: 0.6 },
  label: { color: '#e9e7e0', roughness: 0.5 },
  stand: { color: '#232528', roughness: 0.5, metalness: 0.3, clearcoat: 0.3 },
  castor: { color: '#2b2c2e', roughness: 0.62 },
  // Inside it, for the cutaway: the cut faces painted red as on a show engine, the honed bores, soot
  // where it burns, and the parts that move, forged, ground or cast
  cut: { color: '#a3201b', roughness: 0.42, clearcoat: 0.3 },
  bore: { color: '#6b6863', roughness: 0.34, metalness: 0.8 },
  soot: { color: '#1d1a18', roughness: 0.8, metalness: 0.2 },
  forged: { color: '#55575a', roughness: 0.5, metalness: 0.85 },
  piston: { color: '#bcbab3', roughness: 0.42, metalness: 0.8 },
  camshaft: { color: '#8f9192', roughness: 0.28, metalness: 0.95 },
  valve: { color: '#9b968f', roughness: 0.32, metalness: 0.9 },
  ceramic: { color: '#ece9e1', roughness: 0.22, clearcoat: 0.4 },
  // Taken apart: the bearing shells' soft lining, and the clutch disc's friction facings
  bearing: { color: '#b5a47e', roughness: 0.36, metalness: 0.9 },
  clutch: { color: '#3b3631', roughness: 0.92 },
  // Inside the gearbox: the gears' ground steel, wet with oil, and the synchromesh rings' brass
  gear: { color: '#9c9d9b', roughness: 0.26, metalness: 1 },
  brass: { color: '#b48f55', roughness: 0.34, metalness: 1 },
  // The engine cut open has a clear distributor cap, to show the rotor inside
  capclear: { color: '#b9c2c8', roughness: 0.06, opacity: 0.14, clearcoat: 1 },
};

// Finishes that differ in the daylight of a real place. There, lamps show what is behind their glass.
// grime: how much brake dust lies in the corners that the light doesn't reach.
// lamp: the mirror bowl behind a coloured glass. bowl is its middle (metres from the car's centre
// line, and above the road) and half its width and height; glass the colour of the glass; fade
// where that turns into another colour, from and to metres from the centre line.
// behindRibs: this shows through ribbed glass, except in a circle: its middle, as above, and its size.
// upright: its pattern stands upright, measured straight across the car.
const IN_PLACE = {
  paint: { metalness: 1, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.015 },
  glassS: { color: '#0a0c0f', roughness: 0.02, opacity: 0.62, clearcoat: 1 },
  glassR: { color: '#0a0c0f', roughness: 0.02, opacity: 0.62, clearcoat: 1 },
  headglass: { color: '#ffffff', roughness: 0.02, opacity: 0.85, clearcoat: 1, map: 'lamp', upright: true },
  clearlens: { color: '#e8ecee', roughness: 0.06, opacity: 0.1, clearcoat: 1, ribs: 0.6 },
  indclear: { color: '#4c4e50', roughness: 0.4, lamp: { bowl: [0.5, 0.462, 0.17, 0.034], glass: '#adafae' } },
  indorange: { color: '#3c1504', roughness: 0.4, lamp: { bowl: [0.5, 0.462, 0.17, 0.034], glass: '#c04a0c', fade: [0.5, 0.425, '#a3988c'] } },
  reflector: { color: '#d2d2ce', roughness: 0.12, metalness: 1, behindRibs: [0.601, 0.568, 0.047] },
  lensball: { color: '#66727d', roughness: 0.02, metalness: 1, clearcoat: 1 },
  orange: { color: '#c65a08', roughness: 0.2, clearcoat: 1 },
  amber: { color: '#5a2404', roughness: 0.2, clearcoat: 1, lamp: { bowl: [0.625, 0.88, 0.13, 0.036], glass: '#a85008' } },
  red: { color: '#4d0307', roughness: 0.2, clearcoat: 1, lamp: { bowl: [0.625, 0.805, 0.14, 0.06], glass: '#8c1017' } },
  reflex: { color: '#74070f', roughness: 0.25, clearcoat: 1, lamp: { bowl: [0.56, 0.79, 0.1, 0.07], glass: '#9c1019' } },
  panelred: { color: '#b4b4b4', roughness: 0.25, clearcoat: 1, map: 'panel' },
  revlens: { color: '#54514e', roughness: 0.25, clearcoat: 1, lamp: { bowl: [0.397, 0.888, 0.085, 0.036], glass: '#8f8b86' } },
  brakelamp: { color: '#4d0408', roughness: 0.3, clearcoat: 1 },
  tyre: { color: '#272625', roughness: 0.86, grime: 0.3, wall: true },
  alloy: { color: '#b6b6ad', roughness: 0.5, metalness: 0.25, clearcoat: 0.35, clearcoatRoughness: 0.25, grime: 0.9 },
  alloydark: { color: '#5b5854', roughness: 0.6, metalness: 0.4, grime: 0.8 },
  disc: { color: '#6a6561', roughness: 0.4, metalness: 1 },
  caliper: { color: '#35302c', roughness: 0.75, metalness: 0.3, grime: 0.6 },

  // The cabin, in the brightness these materials really have
  dash: { color: '#3d3d3e', roughness: 0.68, surface: ['grain', 1.3] },
  leather: { color: '#2b2b2c', roughness: 0.5, surface: ['grain', 0.6] },
  cloth: { color: '#4d4c4b', roughness: 0.97, surface: ['weave', 1.6, 0.25] },
  doorcloth: { color: '#403f3f', roughness: 0.97, surface: ['weave', 1.4] },
  headliner: { color: '#b3ada2', roughness: 0.97, surface: ['felt', 1] },
  carpet: { color: '#3a3a3a', roughness: 1, surface: ['carpet', 1.6, 0.5] },
  mat: { color: '#6a6762', roughness: 1, surface: ['carpet', 1.6, 0.6] },
  belt: { color: '#2c2c2e', roughness: 0.8, surface: ['weave', 0.9] },

  // The engine, with the dirt of years where the air doesn't reach
  casting: { color: '#a3a097', roughness: 0.58, metalness: 0.65, surface: ['cast', 1.1, 0.35], grime: 0.55 },
  gearcase: { color: '#97948a', roughness: 0.62, metalness: 0.6, surface: ['cast', 1.3, 0.4], grime: 0.75 },
  iron: { color: '#2e2b28', roughness: 0.74, metalness: 0.4, surface: ['cast', 1.6, 0.3], grime: 0.5 },
  pan: { color: '#1b1c1e', roughness: 0.52, metalness: 0.3, clearcoat: 0.2, grime: 0.6 },
  shield: { color: '#aeaca4', roughness: 0.4, metalness: 0.85, grime: 0.35, rust: 0.9 },
  zinc: { color: '#aeb1b2', roughness: 0.34, metalness: 1, grime: 0.35 },
  goldzinc: { color: '#bba774', roughness: 0.34, metalness: 1, grime: 0.35 },
  pulley: { color: '#424245', roughness: 0.46, metalness: 0.9, grime: 0.5 },
  plastic: { color: '#19191b', roughness: 0.58, surface: ['grain', 0.4], grime: 0.3 },
  hose: { color: '#18181a', roughness: 0.76, grime: 0.3 },
  vbelt: { color: '#141416', roughness: 0.86, grime: 0.3 },
  stand: { color: '#232528', roughness: 0.5, metalness: 0.3, clearcoat: 0.3, grime: 0.3 },
};
const PAINT_IN_PLACE = 0.8; // daylight shows more of the paint's own colour than the lamps do

/**
 * Makes the finishes for one car. cabinLight rises when the camera is inside. With
 * liveGauges, needles.value holds where the rev counter and speedo point, 0 to 1 of their dials.
 * place: a real place from place.js for the car to stand in and mirror.
 */
export function createFinishes({ paint, flecks, plate, tyre, place = null, liveGauges = false }) {
  const made = new Map();
  const textures = drawn({ plate, tyre, liveGauges });
  const cabinLight = { value: 0.12 };
  const needles = { value: new Vector2() };
  const fleckColour = { value: new Color(flecks ?? '#ffffff') };

  function finish(material, inside) {
    const look = (place && IN_PLACE[material.name]) || FINISHES[material.name];
    if (!look) return material;
    const key = `${material.name}${inside ? ' inside' : ''}`;
    if (!made.has(key)) made.set(key, make(material.name, look, inside));
    return made.get(key);
  }

  function make(name, { map, ribs, surface, lamp, behindRibs, upright, wall, grime = 0, rust = 0, ...look }, inside) {
    const material = new MeshPhysicalMaterial({ ...look, name, side: FrontSide });
    const relief = surface && {
      surfaceMap: { value: textures.surface(surface[0]) },
      surfaceSize: { value: SURFACES[surface[0]].size },
      surfaceDepth: { value: surface[1] },
      surfaceUneven: { value: surface[2] ?? 0 },
    };
    const glass = Boolean(look.opacity);
    if (glass) Object.assign(material, { transparent: true, depthWrite: false }, place && REAL_GLASS);
    else Object.assign(material, { side: DoubleSide, shadowSide: BackSide }); // see darkBehind()
    if (map) material.map = textures[map]();
    if (ribs) {
      material.normalMap = textures.ribs();
      material.normalScale.set(ribs, ribs);
    }
    const speckled = name === 'paint' && Boolean(flecks);
    const live = name === 'gauges' && liveGauges;
    const mirror = name === 'mirror' && inside && place;
    if (mirror) Object.assign(material.userData, { mirrorView: { value: null }, mirrorAt: { value: new Matrix4() } }); // see mirror.js
    if (name === 'paint') material.color.set(paint).multiplyScalar(place ? PAINT_IN_PLACE : 1);
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { cabinLight, fleckColour, needles, ...relief, ...(wall && { tyreMap: { value: textures.tyre() } }), ...place?.uniforms, ...(mirror && material.userData) });
      addShading(shader, { inside, speckled, relief: Boolean(relief), wall, grime, rust, lamp, behindRibs, mirror, place });
      if (!glass) darkBehind(shader, place?.behind);
      if (live) addNeedles(shader);
      if (place) standIn(shader, place, glass);
      if (upright) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `diffuseColor *= texture2D(map, vec2(abs(vWorld.x) * ${glsl(1 / (LAMP_RIBS.count * LAMP_RIBS.width))}, vMapUv.y));`);
      if (place && look.clearcoat && !glass) underCoat(shader);
    };
    material.customProgramCacheKey = () => `${inside}${speckled}${live}${Boolean(relief)}${glass}${grime}${rust}${wall || lamp || behindRibs || upright || mirror ? name : ''}${Boolean(place)}${Boolean(place?.sun)}${Boolean(place?.veil)}${Boolean(place && look.clearcoat)}`;
    return material;
  }

  return { finish, cabinLight, needles };
}

// Glass adds what it mirrors to what shows through it, and its tint darkens that. Both sides are
// drawn, so what is seen through two windows is darkened twice.
const REAL_GLASS = { side: DoubleSide, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };

/**
 * The car is made of thin sheets. Through a gap between two of them you see the back of others,
 * which is as dark as the inside of a real car's bodywork. Without it you would look right through.
 * light: how light they are instead, for a place where the car comes apart.
 */
function darkBehind(shader, light = 'vec3(0.0)') {
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `void main() {
    if (!gl_FrontFacing) {
      gl_FragColor = vec4(${light}, 1.0);
      return;
    }`);
}

/**
 * Light that gets through a clear coat is bent, so it reaches the layer below steeply and that layer
 * has no sheen of its own at a shallow angle. three.js gives it one, which turns dark paint grey.
 */
function underCoat(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
    material.specularColor *= 1.0 - material.clearcoat;
    material.specularF90 *= 1.0 - material.clearcoat;`);
}

/** Lets a surface mirror the place it stands in, instead of three.js's own soft reflections. */
function standIn(shader, place, glass) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', place.mirror);
  // A place can hide part of the car, and add light at the edge of that
  if (place.veil) shader.fragmentShader = shader.fragmentShader.replace('void main() {', `void main() {\n${place.veil}`);
  if (place.edge) shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${place.edge}`);
  if (place.sun) {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${SUN_SEEN}`)
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
        directLight.color *= sunlight( vWorld, inverseTransformDirection( nonPerturbedNormal, viewMatrix ), inverseTransformDirection( directLight.direction, viewMatrix ), ${glass ? 'false' : 'true'} );`));
  }
  if (glass) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #ifdef FLIP_SIDED
        // From behind, a window only shows its tint: it mirrors the dark cabin. (three.js draws this side first.)
        gl_FragColor = vec4(vec3(0.0), diffuseColor.a);
      #else
        // What it mirrors doesn't get through it, so at a shallow angle it is all mirror.
        vec3 past = 1.0 - Fcc;
        gl_FragColor = vec4(outgoingLight - totalDiffuse * past * (1.0 - diffuseColor.a), 1.0 - (1.0 - diffuseColor.a) * past.g * past.g);
      #endif`);
  }
}

/** The rev counter and speedo needles, drawn sharp at any distance where the dials are on the gauges picture. */
function addNeedles(shader) {
  const dial = ({ x, y, radius, from, to }, share) =>
    `needle(face, vec2(${glsl(x)}, ${glsl(y)}), ${glsl(radius)}, radians(${glsl(from)} + ${glsl(to - from)} * ${share}))`;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      uniform vec2 needles;
      // How much of this point a needle covers, and its cap: x is the needle, y the cap.
      vec2 needle(vec2 face, vec2 centre, float radius, float angle) {
        vec2 way = vec2(cos(angle), sin(angle));
        vec2 from = face - centre;
        float away = length(from - way * clamp(dot(from, way), -0.16 * radius, 0.8 * radius));
        float pixel = fwidth(away) * 0.75;
        float middle = length(from);
        float capPixel = fwidth(middle) * 0.75;
        return vec2(1.0 - smoothstep(0.0175 * radius - pixel, 0.0175 * radius + pixel, away), 1.0 - smoothstep(0.13 * radius - capPixel, 0.13 * radius + capPixel, middle));
      }`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 face = vec2((vMapUv.x - 0.5) * 0.44, (vMapUv.y - 0.4) * 0.17); // metres across the face, as the picture is drawn
        vec2 a = ${dial(DIALS.rpm, 'needles.x')};
        vec2 b = ${dial(DIALS.speed, 'needles.y')};
        diffuseColor.rgb = mix(diffuseColor.rgb, ${linear('#f2f3f5')}, max(a.x, b.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${linear('#08090a')}, max(a.y, b.y));
      }`);
}

/**
 * Uses the shading stored in the model (how much open space each point sees), draws the
 * flecks in the paint and lays the fine relief on the cabin's surfaces.
 */
function addShading(shader, { inside, speckled, relief, wall, grime, rust = 0, lamp, behindRibs, mirror, place }) {
  const insert = (stage, after, code) => {
    shader[stage] = shader[stage].replace(`#include <${after}>`, `#include <${after}>\n${code}`);
  };
  // On a rounded edge thinner than a pixel, the smoothing of the graphics chip would otherwise read
  // these from beside the edge, where the surface seems to face another way, and draw bright dots.
  for (const [stage, chunk] of [['vertexShader', 'normal_pars_vertex'], ['fragmentShader', 'normal_pars_fragment']]) {
    shader[stage] = shader[stage].replace(`#include <${chunk}>`, ShaderChunk[chunk].replace('varying vec3 vNormal;', 'centroid varying vec3 vNormal;'));
  }
  const day = inside && place?.uniforms.placeDay;
  insert('vertexShader', 'common', `attribute float _ao; centroid varying float vOpen; ${day ? DAY_PLACE : ''} ${speckled ? 'varying vec3 vPlace; varying vec3 vFace;' : ''} ${relief ? RELIEF_PLACE : ''}`);
  insert('vertexShader', 'begin_vertex', `vOpen = _ao; ${day ? DAY_SET : ''} ${speckled ? 'vPlace = transformed * length(modelMatrix[0].xyz); vFace = abs(normal);' : ''} ${relief ? RELIEF_SET : ''}`);
  if (relief) {
    insert('fragmentShader', 'common', RELIEF);
    insert('fragmentShader', 'normal_fragment_maps', 'addRelief(normal, diffuseColor.rgb);');
  }
  insert('fragmentShader', 'common', `centroid varying float vOpen; uniform float cabinLight; ${day ? 'varying vec3 vDay; varying vec3 vDayFrom; uniform float placeDayAll;' : ''}`);
  if (speckled) insert('fragmentShader', 'lights_physical_pars_fragment', flecksIn(place));
  if (speckled && place) insert('fragmentShader', 'clearcoat_normal_fragment_maps', peel(place.peel ?? 1));
  if (wall) addSidewall(insert);
  if (grime || rust) addGrime(insert, grime, rust);
  if (mirror) insert('fragmentShader', 'common', 'uniform sampler2D mirrorView; uniform mat4 mirrorAt;');
  if (behindRibs) {
    insert('fragmentShader', 'common', 'float ribEdge = 0.0;');
    insert('fragmentShader', 'normal_fragment_maps', ribsBefore(behindRibs));
  }
  insert('fragmentShader', 'aomap_fragment', `
    float facing = saturate(dot(geometryNormal, geometryViewDir));
    reflectedLight.indirectDiffuse *= vOpen;
    ${lamp ? lampLight(lamp) : ''}
    reflectedLight.indirectSpecular *= computeSpecularOcclusion(facing, vOpen, material.roughness);
    ${behindRibs ? 'reflectedLight.indirectSpecular = mix(vec3(dot(reflectedLight.indirectSpecular, vec3(0.3, 0.6, 0.1))), reflectedLight.indirectSpecular, 0.35) * (1.0 - 0.9 * ribEdge); // each rib mixes the light of a wide strip' : ''}
    float lit = ${place ? 'smoothstep(0.0, 0.25, vOpen)' : 'smoothstep(0.1, 0.6, vOpen)'}; // in a place, the sun has shadows of its own
    reflectedLight.directDiffuse *= lit;
    reflectedLight.directSpecular *= lit;
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= computeSpecularOcclusion(facing, vOpen, material.clearcoatRoughness);
      clearcoatSpecularDirect *= lit;
    #endif
    ${speckled ? `reflectedLight.indirectSpecular += flecks(normal, geometryViewDir${place?.sun ? ', directLight.color' : ''}) * smoothstep(0.1, 0.6, vOpen);` : ''}
    ${mirror ? MIRROR : day ? DAY : inside ? CABIN : ''}`);
}

// The relief is laid on from the three sides of each part, in the part's own frame and in metres
// (the model file stores each part scaled to fit, the same in all directions), so it moves with it.
// Where a part faces between two sides, the two are blended.
const RELIEF_PLACE = 'varying vec3 vReliefPlace; varying vec3 vReliefFacing; varying mat3 vReliefTurn;';
const RELIEF_SET = `
  vReliefPlace = transformed * length(modelMatrix[0].xyz);
  vReliefFacing = objectNormal;
  vReliefTurn = normalMatrix;`;
const RELIEF = `
  ${RELIEF_PLACE}
  uniform sampler2D surfaceMap; uniform float surfaceSize; uniform float surfaceDepth; uniform float surfaceUneven;
  void addRelief(inout vec3 normal, inout vec3 colour) {
    vec3 facing = normalize(vReliefFacing);
    vec3 share = pow(abs(facing), vec3(4.0));
    share /= share.x + share.y + share.z;
    vec3 at = vReliefPlace / surfaceSize;
    vec4 x = texture2D(surfaceMap, at.zy), y = texture2D(surfaceMap, at.xz), z = texture2D(surfaceMap, at.xy);
    vec2 slopeX = (x.xy * 2.0 - 1.0) * surfaceDepth, slopeY = (y.xy * 2.0 - 1.0) * surfaceDepth, slopeZ = (z.xy * 2.0 - 1.0) * surfaceDepth;
    vec3 bent = normalize(vec3(facing.x, slopeX.yx + facing.yz) * share.x + vec3(slopeY.x + facing.x, facing.y, slopeY.y + facing.z) * share.y + vec3(slopeZ + facing.xy, facing.z) * share.z);
    normal = normalize(vReliefTurn * bent);
    float height = x.a * share.x + y.a * share.y + z.a * share.z;
    colour *= 1.0 - 0.25 * min(surfaceDepth, 1.0) * (1.0 - height);
    if (surfaceUneven == 0.0) return;
    // Soft surfaces are uneven at a larger scale as well: a pile that lies this way and that, and wear.
    at = at * 0.13 + 0.37;
    vec3 patches = vec3(texture2D(surfaceMap, at.zy).a, texture2D(surfaceMap, at.xz).a, texture2D(surfaceMap, at.xy).a);
    at = at * 0.21 + 0.71;
    vec3 wear = vec3(texture2D(surfaceMap, at.zy).a, texture2D(surfaceMap, at.xz).a, texture2D(surfaceMap, at.xy).a);
    colour *= 1.0 + surfaceUneven * (0.6 * dot(patches, share) + 0.9 * dot(wear, share) - 0.75);
  }`;

// Without a place: soft light from the windows on all sides, instead of the light
// from above that the roof would block.
// Metal mirrors the band of windows between the sills and the roof.
const CABIN = `
  vec3 way = inverseTransformDirection(geometryNormal, viewMatrix);
  float windows = 0.3 + 0.35 * saturate(way.y * 0.7 + 0.3) + 0.3 * way.x * way.x + 0.35 * saturate(-way.z);
  reflectedLight.indirectDiffuse += material.diffuseContribution * cabinLight * windows * (0.35 + 0.65 * smoothstep(0.0, 0.45, vOpen));
  float seen = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix).y;
  float band = smoothstep(-0.1, 0.15, seen) * (1.0 - 0.8 * smoothstep(0.45, 0.8, seen));
  reflectedLight.indirectSpecular = 0.22 * reflectedLight.indirectSpecular + material.specularColorBlended * material.metalness * cabinLight * (0.015 + 0.1 * band);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= 0.22;
  #endif`;

// In a real place, the cabin gets its light as daylight.js worked it out for every corner. The
// relief turns a surface a little towards or away from where most of it comes from. Satin surfaces
// shine on that side, and polished ones mirror the outside there. A little light goes on from
// surface to surface. The inside mirror has its own picture.
const DAY_PLACE = 'attribute float spot; varying vec3 vDay; varying vec3 vDayFrom; uniform sampler2D placeDay, placeDayFrom;';
const DAY_SET = `
  ivec2 dayAt = ivec2(int(spot + 0.5) % textureSize(placeDay, 0).x, int(spot + 0.5) / textureSize(placeDay, 0).x);
  vDay = texelFetch(placeDay, dayAt, 0).rgb;
  vDayFrom = texelFetch(placeDayFrom, dayAt, 0).xyz;`;
const MIRROR = `
  vec4 spot = mirrorAt * vec4(vWorld, 1.0);
  reflectedLight.indirectSpecular = 0.8 * texture2D(mirrorView, spot.xy / spot.w).rgb;`;
const DAY = `
  vec3 from = (viewMatrix * vec4(vDayFrom, 0.0)).xyz / max(1e-5, dot(vDay, vec3(0.2126, 0.7152, 0.0722)));
  float even = 1.0 - min(1.0, length(from)); // the share that comes from all sides
  float turned = (even + max(0.0, dot(geometryNormal, from))) / max(0.1, even + dot(normalize(vNormal) * faceDirection, from));
  vec3 bounced = vec3(placeDayAll * 0.013 * (0.2 + 0.8 * vOpen));
  reflectedLight.indirectDiffuse = material.diffuseContribution * RECIPROCAL_PI * (vDay * min(turned, 2.0) + bounced);
  vec3 towards = normalize(from + geometryNormal * 0.001);
  float polished = 1.0 - smoothstep(0.25, 0.5, material.roughness);
  float outside = smoothstep(0.1, 0.75, dot(reflect(-geometryViewDir, geometryNormal), towards));
  PhysicalMaterial wide = material;
  wide.roughness = max(0.5, material.roughness);
  reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * outside * polished + (1.0 - polished) * vDay * (1.0 - even) * min(BRDF_GGX(towards, geometryViewDir, geometryNormal, wide), vec3(1.0)) * smoothstep(0.0, 0.2, dot(geometryNormal, towards));
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= outside;
  #endif`;

// The glass has fine square prisms on its inside, 2 mm wide: each shows its own small piece of the bowl.
const glsl = (n) => n.toFixed(5);
const linear = (hex) => `vec3(${new Color(hex).toArray().map(glsl).join(', ')})`; // a colour as the shader works with it
const lampLight = ({ bowl, glass: colour, fade }) => `{
      vec3 outward = inverseTransformDirection(geometryNormal, viewMatrix);
      vec3 eye = inverseTransformDirection(geometryViewDir, viewMatrix);
      vec2 cell = vWorld.xy / 0.002;
      float fine = smoothstep(0.65, 0.25, max(fwidth(cell.x), fwidth(cell.y)));
      vec3 into = refract(-eye, normalize(outward + vec3((fract(cell) - 0.5) * 0.9 * fine, 0.0)), 0.67);
      vec2 off = (vWorld.xy - vec2(sign(vWorld.x) * ${glsl(bowl[0])}, ${glsl(bowl[1])})) / vec2(${glsl(bowl[2])}, ${glsl(bowl[3])});
      vec3 away = reflect(into, normalize(vec3(-0.75 * off, sign(outward.z))));
      vec3 way = normalize((viewMatrix * vec4(away, 0.0)).xyz);
      vec3 through = ${linear(colour)};
      ${fade ? `through = mix(through, ${linear(fade[2])}, smoothstep(${glsl(fade[0])}, ${glsl(fade[1])}, abs(vWorld.x)));` : ''}
      reflectedLight.indirectDiffuse += getIBLRadiance(way, way, mix(0.8, 0.45, fine)) * through * smoothstep(-0.1, 0.5, dot(away, outward)) * smoothstep(0.0, 0.5, vOpen);
    }`;

// The upright ribs in the glass of a headlight, 3.5 cm in front of the bowl. Each one
// is a small lens that shows a piece of the bowl from one side to the other, and no two are quite the
// same. Where two ribs meet, the glass bends the light so much that little gets back out.
const ribsBefore = ([x, y, size]) => `{
      vec3 eye = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
      vec2 at = vWorld.xy + eye.xy * 0.035 / max(0.3, abs(eye.z));
      float rib = abs(at.x) / ${glsl(LAMP_RIBS.width)};
      float fine = smoothstep(0.75, 0.3, fwidth(rib));
      float ribbed = smoothstep(${glsl(size)}, ${glsl(size + 0.004)}, distance(vec2(abs(at.x), at.y), vec2(${glsl(x)}, ${glsl(y)})));
      vec2 random = fract(sin(floor(rib) * vec2(12.9898, 78.233)) * 43758.5453);
      vec2 bend = vec2((fract(rib) * 2.0 - 1.0) * mix(0.3, 0.6, random.x) + 0.2 * (random.y - 0.5), 0.12 * (random.x - 0.5)) * fine;
      normal = normalize(normal + (viewMatrix * vec4(bend * ribbed, 0.0, 0.0)).xyz);
      ribEdge = ribbed * mix(0.3, smoothstep(0.35, 1.0, abs(fract(rib) * 2.0 - 1.0)) * (0.6 + 0.4 * random.y), fine);
      roughnessFactor = mix(roughnessFactor, 0.45, ribbed * (1.0 - fine));
    }`;

/**
 * The ribs and names on the outside of a tyre, see textures.js. The model says where each point of
 * a wheel is, seen from outside: that gives the angle and the distance from the middle exactly.
 */
function addSidewall(insert) {
  insert('vertexShader', 'common', 'varying vec3 vRing;');
  insert('vertexShader', 'begin_vertex', 'vRing = vec3((uv - 0.5) * 0.64, -position.x);');
  insert('fragmentShader', 'common', `varying vec3 vRing; uniform sampler2D tyreMap;
    vec2 sidewall(vec2 at, float level) {
      return textureLod(tyreMap, vec2(atan(at.x, at.y) * 0.15915494, (length(at) - ${glsl(SIDEWALL.from)}) / ${glsl(SIDEWALL.to - SIDEWALL.from)}), level).rg;
    }`);
  insert('fragmentShader', 'normal_fragment_maps', `{
      const float dot1 = ${glsl((SIDEWALL.to - SIDEWALL.from) / SIDEWALL.pixels[1])}; // one pixel of the picture, in metres
      vec2 right = dFdx(vRing.xy), down = dFdy(vRing.xy);
      float pixel = max(length(right), length(down));
      float wide = max(1.0, dot1 / pixel), level = max(0.0, log2(pixel / dot1));
      vec3 across = dFdx(-vViewPosition) * wide, along = dFdy(-vViewPosition) * wide;
      if (vRing.z > 0.0) {
        vec2 here = sidewall(vRing.xy, level);
        vec2 rise = vec2(sidewall(vRing.xy + right * wide, level).r, sidewall(vRing.xy + down * wide, level).r) - here.r;
        vec3 a = cross(along, normal), b = cross(normal, across);
        float turn = dot(across, a);
        normal = normalize(abs(turn) * normal - sign(turn) * ${glsl(SIDEWALL.depth)} * (rise.x * a + rise.y * b));
        diffuseColor.rgb *= here.g;
      }
    }`);
}

/** Brake dust and road dirt: they stay where nothing wipes them off, and thin out towards the open faces. */
// One spot of rust at most in each whole-numbered cell of at, in share of them, at a random place: up to largest
// cells across, with a stain round it. 1 on the spot, less on the stain, 0 elsewhere.
const RUST_SPOTS = `
    float rustSpots(vec3 at, float share, float largest) {
      vec3 cell = floor(at);
      if (grimeHash(cell) >= share) return 0.0;
      float size = largest * mix(0.35, 1.0, grimeHash(cell + 5.9));
      float reach = size * 1.8;
      vec3 centre = reach + (1.0 - 2.0 * reach) * vec3(grimeHash(cell + 17.1), grimeHash(cell + 31.7), grimeHash(cell + 47.3));
      float away = length(fract(at) - centre);
      return max(1.0 - smoothstep(size * 0.55, size, away), 0.3 * (1.0 - smoothstep(size, reach, away)));
    }`;

function addGrime(insert, strength, rust = 0) {
  insert('vertexShader', 'common', 'varying vec3 vSpot;');
  insert('vertexShader', 'begin_vertex', 'vSpot = transformed * length(modelMatrix[0].xyz);');
  insert('fragmentShader', 'common', `varying vec3 vSpot;
    // A random number from 0 to 1 for each whole-numbered place, without sin(), which repeats in patterns far from the middle.
    float grimeHash(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.zyx + 31.32);
      return fract((p.x + p.y) * p.z);
    }
    float speck(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f *= f * (3.0 - 2.0 * f);
      vec4 low = vec4(grimeHash(i), grimeHash(i + vec3(1.0, 0.0, 0.0)), grimeHash(i + vec3(0.0, 1.0, 0.0)), grimeHash(i + vec3(1.0, 1.0, 0.0)));
      vec4 high = vec4(grimeHash(i + vec3(0.0, 0.0, 1.0)), grimeHash(i + vec3(1.0, 0.0, 1.0)), grimeHash(i + vec3(0.0, 1.0, 1.0)), grimeHash(i + vec3(1.0, 1.0, 1.0)));
      vec4 mixed = mix(low, high, f.z);
      vec2 row = mix(mixed.xz, mixed.yw, f.x);
      return mix(row.x, row.y, f.y);
    }${rust ? RUST_SPOTS : ''}`);
  insert('fragmentShader', 'metalnessmap_fragment', `
    float cloud = 0.6 * speck(vSpot * 45.0) + 0.4 * speck(vSpot * 190.0);
    float dust = speck(vSpot * 900.0); // single specks, in the thinner parts
    float grime = smoothstep(0.95, 0.15, vOpen + 0.5 * (cloud - 0.5));
    grime = ${strength.toFixed(2)} * max(mix(grime * smoothstep(0.25, 0.75, dust + 0.6 * grime), grime, 0.45), 0.16 * smoothstep(0.45, 0.8, cloud));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.050, 0.039), grime);
    metalnessFactor *= 1.0 - grime;
    roughnessFactor = mix(roughnessFactor, 0.95, grime);${rust ? `
    // Rust: round pinholes up to a millimetre or two across where the coating has gone, in clusters, each with a
    // faint stain round it. Two scattered layers of spots, turned against each other so that they never line up.
    float clusters = smoothstep(0.4, 0.7, speck(vSpot * 38.0 + 11.0));
    float rust = max(rustSpots(vSpot * 300.0, 0.4 * clusters, 0.14), rustSpots(mat3(0.6, 0.64, 0.48, -0.8, 0.48, 0.36, 0.0, -0.6, 0.8) * vSpot * 170.0 + 5.0, 0.18 * clusters, 0.2));
    rust *= ${rust.toFixed(2)};
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.075, 0.03, 0.011), vec3(0.17, 0.065, 0.022), speck(vSpot * 700.0)), rust);
    metalnessFactor *= 1.0 - rust;
    roughnessFactor = mix(roughnessFactor, 0.9, rust);` : ''}`);
}

// A sprayed clear coat is never quite flat: up close, the edges of what it mirrors waver a little.
const peel = (much) => `{
    float pixel = max(length(dFdx(vPlace)), length(dFdy(vPlace)));
    float close = smoothstep(0.0016, 0.0005, pixel);
    if (close > 0.0) {
      vec3 at = vPlace * 420.0, cell = floor(at), f = fract(at);
      f = f * f * (3.0 - 2.0 * f);
      vec3 slope = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        vec3 corner = vec3(i & 1, (i >> 1) & 1, i >> 2);
        vec3 share = mix(1.0 - f, f, corner);
        slope += (scatter(cell + corner) - 0.5) * share.x * share.y * share.z;
      }
      clearcoatNormal = normalize(clearcoatNormal + mat3(viewMatrix) * slope * ${(0.006 * much).toFixed(5)} * close);
    }
  }`;

// The flecks: one tiny mirror in each square of an invisible grid on the paint, in real size,
// a fraction of a millimetre wide and a few millimetres apart, each tilted its own way, a few of
// them a lot. Each one glints when it catches a lamp or the sun, as in the close-up photo, and
// stays faint otherwise. Flecks smaller than a pixel give up their light in proportion to their size.
// In a real place they lie flatter, and mirror the sky only softly.
const flecksIn = (place) => `
  varying vec3 vPlace; varying vec3 vFace; uniform vec3 fleckColour;
  vec3 scatter(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  vec3 flecks(vec3 surface, vec3 toEye${place?.sun ? ', vec3 sunlit' : ''}) {
    bool x = vFace.x > vFace.y && vFace.x > vFace.z, y = !x && vFace.y > vFace.z;
    vec2 place = x ? vPlace.yz : y ? vPlace.xz : vPlace.xy;
    float pixel = max(length(dFdx(vPlace)), length(dFdy(vPlace)));
    vec3 across = normalize(cross(surface, abs(surface.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 along = cross(surface, across);
    vec3 total = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float square = i == 0 ? 0.0037 : i == 1 ? 0.0061 : 0.0113;
      vec2 at = place / square + float(i) * 41.7 + 500.0;
      vec3 random = scatter(vec3(floor(at), float(i) * 7.0 + (x ? 1.0 : y ? 2.0 : 3.0)));
      float size = mix(0.00006, i == 2 ? 0.00026 : 0.00018, random.z * random.z);
      float away = length(fract(at) - 0.15 - 0.7 * random.xy) * square;
      float share = size / (size + 0.5 * pixel);
      float cover = (1.0 - smoothstep(size, size + pixel, away)) * share * share;
      if (cover <= 0.0) continue;
      vec3 tilt = scatter(random * 91.7 + 3.1) - 0.5;
      vec3 flake = normalize(surface + (across * tilt.x + along * tilt.y) * ${place ? '(0.2 + 1.6 * random.x * random.x * random.x)' : '0.7'});
      vec3 light = vec3(0.0);
      #ifdef USE_ENVMAP
        light += ${place?.glint ?? `textureLod(envMap, envMapRotation * inverseTransformDirection(reflect(-toEye, flake), viewMatrix), roughnessToMip(${place ? '0.3' : '0.05'})).rgb`} * envMapIntensity;
      #endif
      #if NUM_DIR_LIGHTS > 0
        for (int k = 0; k < NUM_DIR_LIGHTS; k++) {
          vec3 between = normalize(directionalLights[k].direction + toEye);
          light += ${place?.sun ? 'sunlit' : 'directionalLights[k].color'} * pow(saturate(dot(flake, between)), ${place ? '500.0) * 40.0' : '900.0) * 60.0'};
        }
      #endif
      total += cover * ${place ? 'min(light, vec3(12.0))' : 'light'};
    }
    return total * fleckColour * 0.35;
  }`;
