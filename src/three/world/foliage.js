import { Color, DataTexture, DoubleSide, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, ShaderChunk, SRGBColorSpace, Vector3 } from 'three';
import { canvas } from '../textures.js';
import { breathe } from './air.js';
import { coveringMips, LEAF_PICTURES, leafPicture } from './leaf-art.js';
import { random } from './noise.js';

// What the coast's plants are made of: their bark, and their leaves, which sway in the wind and
// glow where the sun shines through them. The leaves are photographed single leaves, fronds and
// tufts of grass from one sheet (see scripts/plants.mjs), put together into sprays: hanging gum
// leaves, dense dark rainforest leaves and small scrub leaves (see leaf-art.js). Until the sheet
// comes, they are drawn here instead.

/** The wind: the way it blows, along the ground (x, z), and how hard, from 0 to 1. */
export const WIND = { windTime: { value: 0 }, wind: { value: new Vector3(-0.92, 0.39, 0.45) } };

// GLSL for the vertex shaders. flex: how far a point moves, in metres, as the whole plant bends
// (x) and as its leaves flutter (y), at full strength.
const WIND_VERTEX = /* glsl */ `
  uniform float windTime; uniform vec3 wind; uniform float fadeFar; attribute vec2 flex;
  vec3 windShift(vec3 place, vec3 root, float scale) {
    float phase = dot(root.xz, vec2(0.37, 0.71));
    float gust = 0.6 + 0.4 * sin(dot(root.xz, wind.xy) * 0.03 - windTime * 0.8) * sin(dot(root.xz, vec2(-wind.y, wind.x)) * 0.017 + windTime * 0.31);
    float bend = flex.x * scale * wind.z * (0.6 * gust + 0.25 * sin(windTime * 1.6 + phase));
    float flutter = flex.y * scale * wind.z * (0.4 + gust);
    return vec3(wind.x, 0.0, wind.y) * bend + flutter * vec3(sin(windTime * 7.1 + phase + place.y * 2.3), 0.6 * sin(windTime * 5.3 + phase * 1.7 + place.x * 1.9), sin(windTime * 6.3 + phase * 0.7 + place.z * 2.1));
  }`;

/** Moves the vertices with the wind, after the plant is in its place (instanceMatrix) and before the camera. */
function windy(vertexShader) {
  return vertexShader.replace('#include <common>', `#include <common>\n${WIND_VERTEX}`).replace(
    '#include <project_vertex>',
    ShaderChunk.project_vertex.replace(
      'mvPosition = modelViewMatrix * mvPosition;',
      `#ifdef USE_INSTANCING
        vec3 windRoot = instanceMatrix[3].xyz; float windScale = length(instanceMatrix[1].xyz);
      #else
        vec3 windRoot = vec3(0.0); float windScale = 1.0;
      #endif
      // Plants shrink away towards the edge of where they are drawn, rather than all go at once.
      mvPosition.xyz = windRoot + (mvPosition.xyz - windRoot) * (1.0 - smoothstep(fadeFar * 0.82, fadeFar, distance(windRoot.xz, cameraPosition.xz)));
      mvPosition.xyz += windShift(mvPosition.xyz, windRoot, windScale);
      mvPosition = modelViewMatrix * mvPosition;`,
    ),
  );
}

// The sun through a leaf: from behind, it glows the colour of the leaf; from the side, a little.
const THROUGH_LEAF = /* glsl */ `
  uniform float leafThrough;
  void RE_Direct_Leaf( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
    RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    float behind = pow( saturate( dot( - geometryViewDir, directLight.direction ) ), 4.0 );
    float side = saturate( dot( geometryNormal, directLight.direction ) * 0.5 + 0.5 );
    reflectedLight.directDiffuse += directLight.color * material.diffuseColor * leafThrough * ( 0.12 * side + behind );
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Leaf`;

/**
 * Leaves, fronds or grass, cut out of their cards, with edges smoothed by the several samples a
 * pixel has. Their normals are the plant's own (see species.js): both sides of a card face the same
 * way. through: how much light comes through them. fade: metres from the camera at which they are gone.
 */
export function leafMaterial(map, { through = 0.6, roughness = 0.72, fade } = {}) {
  const material = new MeshStandardMaterial({ map, vertexColors: true, side: DoubleSide, alphaTest: 0.5, alphaToCoverage: true, roughness });
  const uniforms = { leafThrough: { value: through }, fadeFar: { value: fade ?? 1e6 } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WIND, uniforms);
    shader.vertexShader = windy(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${THROUGH_LEAF}`);
  };
  material.customProgramCacheKey = () => 'leaves 2';
  return breathe(material);
}

/**
 * Bark: the colours of its vertices, in patches where it has shed (patch: the colour they take it
 * to), and with fine streaks up the trunk. fade: as for the leaves.
 */
export function barkMaterial({ patch = '#8f877c', roughness = 0.86, fade } = {}) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness });
  const uniforms = { barkPatch: { value: new Color(patch) }, fadeFar: { value: fade ?? 1e6 } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WIND, uniforms);
    shader.vertexShader = windy(shader.vertexShader)
      .replace('#include <common>', '#include <common>\nvarying vec3 vBark;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBark = position;
        #ifdef USE_INSTANCING
          vBark += instanceMatrix[3].xyz * 0.37; // each tree its own patches
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBark; uniform vec3 barkPatch;
        float barkHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float barkNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(barkHash(i), barkHash(i + vec3(1, 0, 0)), u.x), mix(barkHash(i + vec3(0, 1, 0)), barkHash(i + vec3(1, 1, 0)), u.x), u.y),
                     mix(mix(barkHash(i + vec3(0, 0, 1)), barkHash(i + vec3(1, 0, 1)), u.x), mix(barkHash(i + vec3(0, 1, 1)), barkHash(i + vec3(1, 1, 1)), u.x), u.y), u.z);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float shed = barkNoise(vBark * vec3(2.6, 0.8, 2.6)) * 0.65 + barkNoise(vBark * vec3(7.0, 2.2, 7.0)) * 0.35;
        diffuseColor.rgb *= mix(barkPatch, vec3(1.0), smoothstep(0.38, 0.62, shed)) * (0.84 + 0.16 * barkNoise(vBark * vec3(18.0, 0.7, 18.0)));`,
      );
  };
  material.customProgramCacheKey = () => 'bark 2';
  return breathe(material);
}

/**
 * Hanging, narrow gum leaves in a loose clump, olive to grey-green, on nothing: for the plants
 * until the sheet comes.
 */
export function drawnLeaves() {
  const size = 256;
  const [, g] = canvas(size, size);
  const next = random(77);
  g.strokeStyle = '#5c4e3c';
  g.lineWidth = 2;
  for (let k = 0; k < 7; k++) {
    g.beginPath();
    g.moveTo(128 + (next() - 0.5) * 30, 200);
    g.quadraticCurveTo(128 + (next() - 0.5) * 160, 130, 128 + (next() - 0.5) * 200, 40 + next() * 80);
    g.stroke();
  }
  const greens = [[84, 100, 56], [112, 126, 88], [64, 80, 44], [98, 112, 66]];
  for (let k = 0; k < 340; k++) {
    const angle = next() * Math.PI * 2;
    const far = Math.sqrt(next()) * 108;
    const x = 128 + Math.cos(angle) * far;
    const y = 124 + Math.sin(angle) * far * 0.9;
    const [r, gg, b] = greens[Math.floor(next() * greens.length)];
    const light = 0.75 + next() * 0.45 + (128 - y) / 600; // lighter towards the top, where the sun is
    g.fillStyle = `rgb(${Math.min(255, r * light)}, ${Math.min(255, gg * light)}, ${Math.min(255, b * light)})`;
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 2 + (next() - 0.5) * 1.3); // mostly hanging
    const long = 9 + next() * 8;
    const wide = 1.8 + next() * 1.6;
    g.beginPath();
    g.moveTo(-long, 0);
    g.quadraticCurveTo(0, -wide * 2, long, 0);
    g.quadraticCurveTo(0, wide * 2, -long, 0);
    g.fill();
    g.restore();
  }
  return finished(g.getImageData(0, 0, size, size), size);
}

/**
 * The plants' leaves from the sheet, by kind (see leaf-art.js), as textures. Made by a worker, so
 * that the drive doesn't stop while they are; where a browser can't, here, one a frame.
 */
export async function leafPictures(sheet) {
  let made = await new Promise((resolve) => {
    try {
      const worker = new Worker(new URL('./leaf-worker.js', import.meta.url), { type: 'module' });
      const done = (pictures) => {
        worker.terminate();
        resolve(pictures);
      };
      worker.onmessage = ({ data }) => done(data.pictures);
      worker.onerror = () => done(null);
      worker.postMessage(sheet);
    } catch {
      resolve(null);
    }
  });
  if (!made) {
    made = {};
    for (const name of Object.keys(LEAF_PICTURES)) {
      await new Promise(requestAnimationFrame);
      made[name] = leafPicture(name, sheet, canvas);
    }
  }
  return Object.fromEntries(Object.entries(made).map(([name, { size, levels }]) => [name, textureOf(levels, size)]));
}

/** A texture of the picture, with smaller copies that cover as much of each card as it does. */
function finished(image, size) {
  return textureOf(coveringMips(image.data, size), size);
}

function textureOf(mipmaps, size) {
  const texture = new DataTexture(mipmaps[0].data, size, size, RGBAFormat);
  Object.assign(texture, { mipmaps, colorSpace: SRGBColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, generateMipmaps: false, anisotropy: 4, needsUpdate: true });
  return texture;
}
