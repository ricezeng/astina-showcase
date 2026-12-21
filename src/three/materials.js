import { Color, FrontSide, MeshPhysicalMaterial, Vector2 } from 'three';
import { DIALS, drawn } from './textures.js';

// Finishes for the parts of the car, by the material names in the model file.
// A model with other names keeps the materials it came with.

const FINISHES = {
  paint: { metalness: 0.62, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.03 },
  paintdark: { color: '#070c15', metalness: 0.4, roughness: 0.5, clearcoat: 0.6 },
  spoiler: { color: '#3d4044', roughness: 0.6 },
  flap: { color: '#11161e', roughness: 0.42, clearcoat: 0.25 },
  recess: { color: '#10151d', roughness: 0.6, metalness: 0.2 },

  // Trim and rubber
  gap: { color: '#050506', roughness: 0.95 },
  well: { color: '#060607', roughness: 1 },
  liner: { color: '#0b0b0c', roughness: 0.95 },
  trim: { color: '#33363a', roughness: 0.5 },
  rubber: { color: '#131315', roughness: 0.62 },
  black: { color: '#17181a', roughness: 0.62 },
  blackgloss: { color: '#08080a', roughness: 0.08, clearcoat: 1 },
  frit: { color: '#030303', roughness: 1, specularIntensity: 0 },

  // Glass
  glassF: { color: '#9fb5ae', roughness: 0.02, opacity: 0.16, clearcoat: 1 },
  glassS: { color: '#0a0c0f', roughness: 0.02, opacity: 0.72, clearcoat: 1 },
  glassR: { color: '#0a0c0f', roughness: 0.02, opacity: 0.7, clearcoat: 1 },
  mirror: { color: '#dfe5ea', roughness: 0.015, metalness: 1 },

  // Metal
  chrome: { color: '#e6e9ec', roughness: 0.08, metalness: 1 },
  badge: { color: '#dcdfe2', roughness: 0.18, metalness: 1 },
  silver: { color: '#c9ccd0', roughness: 0.3, metalness: 0.85 },
  steel: { color: '#8a8680', roughness: 0.45, metalness: 0.9 },
  steeldark: { color: '#3b3a39', roughness: 0.55, metalness: 0.8 },

  // Wheels
  alloy: { color: '#c4c8cc', roughness: 0.34, metalness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.15 },
  alloydark: { color: '#7d8184', roughness: 0.5, metalness: 0.5 },
  tyre: { color: '#1b1c1e', roughness: 0.86 },
  tyremark: { color: '#2b2c2f', roughness: 0.7 },
  disc: { color: '#9a9895', roughness: 0.34, metalness: 1 },
  caliper: { color: '#55524e', roughness: 0.6, metalness: 0.5 },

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
  panelred: { color: '#ffffff', roughness: 0.25, clearcoat: 1, map: 'panel' },
  revlens: { color: '#b4b5b2', roughness: 0.35, clearcoat: 1, ribs: 0.3 },
  plate: { color: '#ffffff', roughness: 0.4, map: 'plate' },
  plateedge: { color: '#202124', roughness: 0.5 },

  // Cabin
  dash: { color: '#232427', roughness: 0.74 },
  leather: { color: '#161618', roughness: 0.52 },
  cloth: { color: '#34353a', roughness: 0.97 },
  seatinsert: { color: '#ffffff', roughness: 0.96, map: 'cloth' },
  doorcloth: { color: '#26282d', roughness: 0.97 },
  headliner: { color: '#8d877e', roughness: 0.97 },
  carpet: { color: '#1b1b1d', roughness: 1 },
  mat: { color: '#2f2e2b', roughness: 1 },
  belt: { color: '#141416', roughness: 0.8 },
  gauges: { color: '#ffffff', roughness: 0.35, map: 'gauges' },
  indicatorwhite: { color: '#c9ccd0', roughness: 0.5 },
  screen: { color: '#27486b', roughness: 0.25, clearcoat: 1 },
  stitch: { color: '#4a4b50', roughness: 0.9 },
  yellow: { color: '#c9992a', roughness: 0.6 },
  spoke: { color: '#0f0f11', roughness: 0.48, clearcoat: 0.3, clearcoatRoughness: 0.25 },
  logored: { color: '#b4141c', roughness: 0.4 },
  carbon: { color: '#2c2e32', roughness: 0.38, clearcoat: 0.5 },
  white: { color: '#a9a9a5', roughness: 0.3, clearcoat: 0.8 },
};

/**
 * Makes the finishes for one car. cabinLight rises when the camera is inside. With
 * liveGauges, needles.value holds where the rev counter and speedo point, 0 to 1 of their dials.
 */
export function createFinishes({ paint, flecks, plate, liveGauges = false }) {
  const made = new Map();
  const textures = drawn({ plate, liveGauges });
  const cabinLight = { value: 0.12 };
  const needles = { value: new Vector2() };
  const fleckColour = { value: new Color(flecks ?? '#ffffff') };

  function finish(material, inside) {
    const look = FINISHES[material.name];
    if (!look) return material;
    const key = `${material.name}${inside ? ' inside' : ''}`;
    if (!made.has(key)) made.set(key, make(material.name, look, inside));
    return made.get(key);
  }

  function make(name, { map, ribs, ...look }, inside) {
    const material = new MeshPhysicalMaterial({ ...look, name, side: FrontSide });
    if (look.opacity) Object.assign(material, { transparent: true, depthWrite: false });
    if (map) material.map = textures[map]();
    if (ribs) {
      material.normalMap = textures.ribs();
      material.normalScale.set(ribs, ribs);
    }
    const speckled = name === 'paint' && Boolean(flecks);
    const live = name === 'gauges' && liveGauges;
    if (name === 'paint') material.color.set(paint);
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { cabinLight, fleckColour, needles });
      addShading(shader, { inside, speckled });
      if (live) addNeedles(shader);
    };
    material.customProgramCacheKey = () => `${inside}${speckled}${live}`;
    return material;
  }

  return { finish, cabinLight, needles };
}

/** The rev counter and speedo needles, drawn sharp at any distance where the dials are on the gauges picture. */
function addNeedles(shader) {
  const glsl = (n) => n.toFixed(5);
  const colour = (hex) => new Color(hex).toArray().map(glsl).join(', '); // linear, as the shader works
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
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${colour('#f2f3f5')}), max(a.x, b.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${colour('#08090a')}), max(a.y, b.y));
      }`);
}

/** Uses the shading stored in the model (how much open space each point sees), and draws the flecks in the paint. */
function addShading(shader, { inside, speckled }) {
  const insert = (stage, after, code) => {
    shader[stage] = shader[stage].replace(`#include <${after}>`, `#include <${after}>\n${code}`);
  };
  insert('vertexShader', 'common', `attribute float _ao; varying float vOpen; ${speckled ? 'varying vec3 vPlace; varying vec3 vFace;' : ''}`);
  insert('vertexShader', 'begin_vertex', `vOpen = _ao; ${speckled ? 'vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz; vFace = abs(normalize(mat3(modelMatrix) * normal));' : ''}`);
  insert('fragmentShader', 'common', `varying float vOpen; uniform float cabinLight; ${speckled ? FLECKS : ''}`);
  insert('fragmentShader', 'aomap_fragment', `
    float facing = saturate(dot(geometryNormal, geometryViewDir));
    reflectedLight.indirectDiffuse *= vOpen;
    reflectedLight.indirectSpecular *= computeSpecularOcclusion(facing, vOpen, material.roughness);
    reflectedLight.directDiffuse *= smoothstep(0.1, 0.6, vOpen);
    reflectedLight.directSpecular *= smoothstep(0.1, 0.6, vOpen);
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= computeSpecularOcclusion(facing, vOpen, material.clearcoatRoughness);
      clearcoatSpecularDirect *= smoothstep(0.1, 0.6, vOpen);
    #endif
    ${inside ? CABIN : ''}`);
  if (speckled) insert('fragmentShader', 'metalnessmap_fragment', `
    float fleck = flecks();
    diffuseColor.rgb = mix(diffuseColor.rgb, fleckColour, fleck);
    metalnessFactor *= 1.0 - 0.8 * fleck;`);
}

// Soft light from the windows on all sides, instead of the studio lamps the roof would block.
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

// One small dot in each square of an invisible grid on the paint, in real size: about half
// a millimetre wide and a centimetre or two apart. Dots smaller than a pixel fade out evenly.
const FLECKS = `
  varying vec3 vPlace; varying vec3 vFace; uniform vec3 fleckColour;
  vec3 scatter(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  float flecks() {
    bool x = vFace.x > vFace.y && vFace.x > vFace.z, y = !x && vFace.y > vFace.z;
    vec2 place = x ? vPlace.yz : y ? vPlace.xz : vPlace.xy;
    float pixel = max(length(dFdx(vPlace)), length(dFdy(vPlace)));
    float total = 0.0;
    for (int i = 0; i < 2; i++) {
      float square = i == 0 ? 0.012 : 0.019;
      vec2 at = place / square + float(i) * 41.7 + 500.0;
      vec3 random = scatter(vec3(floor(at), float(i) * 7.0 + (x ? 1.0 : y ? 2.0 : 3.0)));
      float size = mix(0.00016, 0.00052, random.z * random.z);
      float away = length(fract(at) - 0.15 - 0.7 * random.xy) * square;
      float share = size / (size + 0.5 * pixel);
      total += (1.0 - smoothstep(size, size + pixel, away)) * share * share;
    }
    return min(total, 1.0) * 0.85;
  }`;
