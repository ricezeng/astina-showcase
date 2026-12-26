import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FAR_SHADOW, REFLECTED } from '../layers.js';
import { breathe } from './air.js';
import { SURFACE } from './cover.js';
import { BRIDGE, BUSH, CLIFF, FOREST, TOWN } from './network.js';
import { FOOTPATH, KERB } from './land.js';

// What is built along the roads: the bridge with its piers, footpath, barriers and railing,
// guardrails where the ground falls away, guide posts in the bush, kerbs and footpaths in town,
// and the fence at the lookout. The concrete is a photo (see pictures.js), laid on from all three
// sides. The barriers, guardrails and fence stop the car: each goes into the obstacles.

const CONCRETE = { color: '#bdb7ab', roughness: 0.85, flatShading: true };
const STEEL = { color: '#a9afb4', roughness: 0.45, metalness: 0.55 };

/** network: from network.js. land: from land.js. obstacles: see obstacles.js. */
export function createStructures(network, land, obstacles) {
  const parts = [];
  const surface = { concrete: { value: null }, concreteRelief: { value: null }, textured: { value: 0 } };
  const concrete = cast(CONCRETE, surface);
  const darkConcrete = cast({ ...CONCRETE, color: '#9d978c' }, surface);
  const kerbConcrete = cast({ ...CONCRETE, color: '#a9a49a', flatShading: false }, surface);
  const steel = breathe(new MeshStandardMaterial(STEEL));
  const standing = []; // where the bridge's piers stand in the water, for the sea
  for (const road of network.roads) parts.push(...along(road, network, land, obstacles, { concrete, darkConcrete, kerbConcrete, steel, standing }));
  parts.push(...lookoutFence(land, obstacles));

  /** surfaces: from pictures.js. The photo fades in over a second. */
  function dress(surfaces) {
    surface.concrete.value = surfaces.concrete.colour;
    surface.concreteRelief.value = surfaces.concrete.relief;
    const start = performance.now();
    const fade = () => {
      surface.textured.value = Math.min(1, (performance.now() - start) / 1000);
      if (surface.textured.value < 1) requestAnimationFrame(fade);
    };
    fade();
  }
  return { parts: parts.filter(Boolean), dress, piers: standing };
}

/** What is built along one road. */
function along(road, network, land, obstacles, { concrete, darkConcrete, kerbConcrete, steel, standing }) {
  const parts = [];
  const h = road.half;
  const p = {};
  /** A barrier for the car along the road from s metres to s metres, d to the side, r thick each side, standing from low to high above the road. */
  const barrier = (from, to, d, r, low = -0.4, high = 1.1) => {
    for (let s = from; s < to; s += 2) {
      road.at(s, p);
      const [ax, az, ay] = [p.x + p.tz * d, p.z - p.tx * d, p.y];
      road.at(Math.min(to, s + 2), p);
      obstacles.segment(ax, az, p.x + p.tz * d, p.z - p.tx * d, r, Math.min(ay, p.y) + low, Math.max(ay, p.y) + high);
    }
  };

  for (const [from, to] of spans(road, (i) => road.kind[i] === BRIDGE)) {
    // The deck: a box girder under the road, wider at the top, with the footpath on the sea side.
    const deck = sweep(road, from, to, [[h + 3.3, 0.22], [h + 3.3, -0.45], [3.1, -0.62], [2.5, -2.7], [-2.1, -2.7], [-2.6, -0.62], [-h - 0.85, -0.45], [-h - 0.85, 0.12]]);
    const path = sweep(road, from, to, [[h + 0.55, 0.22], [h + 3.3, 0.22]]);
    const wall = sweep(road, from, to, [[h - 0.05, 0], [h + 0.04, 0.26], [h + 0.14, 0.88], [h + 0.36, 0.88], [h + 0.46, 0.26], [h + 0.55, 0.22]]);
    const parapet = sweep(road, from, to, [[-h - 0.85, 0.1], [-h - 0.85, 1.05], [-h - 0.55, 1.05], [-h - 0.4, 0.3], [-h - 0.05, 0], [-h + 0.06, -0.01]]); // its foot under the road's edge
    const rails = [1.12, 0.62].map((top) => sweep(road, from, to, [[h + 3.13, top - 0.07], [h + 3.13, top], [h + 3.23, top], [h + 3.23, top - 0.07]], { closed: true }));
    const span = mesh(mergeGeometries([deck, wall, parapet]), concrete, 'bridge');
    span.layers.enable(FAR_SHADOW); // its shadow on the sea and the rocks
    span.layers.enable(REFLECTED);
    parts.push(span, mesh(path, darkConcrete, 'footpath'), mesh(mergeGeometries(rails), steel, 'railing'));
    parts.push(posts(road, from, to, 1.6, h + 3.18, new BoxGeometry(0.05, 0.9, 0.05).translate(0, 0.22 + 0.45, 0), steel, 'balusters'));
    parts.push(piers(road, land, from, to, concrete, standing), lamps(road, from, to, steel));
    barrier(from, to, h + 0.25, 0.17); // the barrier on the left, its face h + 0.08 from the middle
    barrier(from, to, -h - 0.6, 0.18); // the parapet on the right
  }

  // Guardrails wherever the ground beside the road drops away, which is all along the cliffs; but
  // not where another road comes in.
  const guarded = { [1]: new Uint8Array(road.count), [-1]: new Uint8Array(road.count) };
  const mouths = new Uint8Array(road.count);
  for (const other of network.roads) {
    for (const join of Object.values(other.ends)) {
      if (join.road !== road) continue;
      for (let k = -18; k <= 18; k++) {
        const i = road.closed ? (join.index + k + road.count) % road.count : join.index + k;
        if (i >= 0 && i < road.count) mouths[i] = 1;
      }
    }
  }
  for (const side of road.kerbs ? [] : [1, -1]) {
    const falls = (i) => {
      if (road.kind[i] === BRIDGE || road.kind[i] === TOWN || mouths[i]) return false;
      if (!road.closed && (i < 30 || i > road.count - 30) && Object.keys(road.ends).length) return false; // where it meets another road
      road.at(i * road.step, p);
      const d = side * (h + 5);
      return road.y[i] - land.height(p.x + p.tz * d, p.z - p.tx * d) > (road.kind[i] === CLIFF ? 1.2 : 2.6);
    };
    for (const [from, to] of spans(road, falls, 4)) {
      if (to - from < 16) continue;
      guarded[side].fill(1, Math.floor(from / road.step), Math.ceil(to / road.step));
      const d = side * (h + 0.55);
      const beam = sweep(road, from, to, [[d - 0.04, 0.5], [d - 0.04, 0.82], [d + 0.04, 0.82], [d + 0.04, 0.5]], { closed: true });
      parts.push(mesh(beam, steel, 'guardrail'), posts(road, from, to, 2, d + side * 0.1, new BoxGeometry(0.1, 0.9, 0.14).translate(0, 0.35, 0), steel, 'guardrail posts'));
      barrier(from, to, d, 0.06, -0.3, 1);
    }
  }
  if (!road.kerbs && road.paint !== 'none') parts.push(guidePosts(road, guarded));
  if (road.kerbs) parts.push(...kerbs(road, network, kerbConcrete));
  return parts;
}

/**
 * Kerbs and footpaths along both sides of a town street, with gaps where other streets come in:
 * the kerb's face, its top and the footpath behind it, and a small face down to the lawns.
 */
function kerbs(road, network, material) {
  const h = road.half;
  const list = [];
  const parts = [];
  const p = {};
  for (const side of [1, -1]) {
    // Not across another road.
    const open = (i) => {
      road.at(i * road.step, p);
      const d = side * (h + 1.2);
      const count = network.nearby(p.x + p.tz * d, p.z - p.tx * d, 12, list);
      for (let k = 0; k < count; k++) if (list[k].road !== road && list[k].edge < 0.4) return false;
      return true;
    };
    const shape = [[h, 0.01], [h, KERB], [h + 0.15, KERB], [h + FOOTPATH, KERB], [h + FOOTPATH, 0]].map(([d, up]) => [d * side, up]);
    for (const [from, to] of spans(road, open)) {
      if (to - from < 3) continue;
      parts.push(sweep(road, from, to, side > 0 ? shape : shape.slice().reverse(), { step: 1 }));
    }
  }
  if (!parts.length) return [];
  const result = mesh(mergeGeometries(parts), material, `kerbs: ${road.name}`);
  return [result];
}

/** A timber post-and-rail fence round the lookout's edge, where the land drops away. */
function lookoutFence(land, obstacles) {
  const pad = land.pads.find((p) => p.name === 'lookout');
  if (!pad) return [];
  const x = pad.x + pad.half[0] - 0.4;
  const [z0, z1] = [pad.z - pad.half[1], pad.z + pad.half[1]];
  const posts = [];
  const geometry = [];
  for (let z = z0; z <= z1 + 0.01; z += 2.4) posts.push(new BoxGeometry(0.14, 1.1, 0.14).translate(x, pad.y + 0.55, z).toNonIndexed());
  for (const high of [0.55, 0.95]) geometry.push(new BoxGeometry(0.08, 0.12, z1 - z0).translate(x, pad.y + high, (z0 + z1) / 2).toNonIndexed());
  obstacles.segment(x, z0, x, z1, 0.1, pad.y - 1, pad.y + 1.2);
  const fence = new Mesh(mergeGeometries([...posts, ...geometry]), breathe(new MeshStandardMaterial({ color: '#7a644c', roughness: 0.9 })));
  fence.name = 'lookout fence';
  fence.receiveShadow = true;
  return [fence];
}

/** Concrete of this colour, with the photo's stains and pits on it once it has come. */
function cast(settings, surface) {
  const material = new MeshStandardMaterial(settings);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surface);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D concrete, concreteRelief; uniform float textured; varying vec3 vPlace;
        ${SURFACE}`)
      .replace(
        '#include <map_fragment>',
        `vec3 facing = normalize(cross(dFdx(vPlace), dFdy(vPlace)));
        vec3 castNormal = facing; float castRough = roughness;
        if (textured > 0.0) {
          Seen poured = sides(concrete, concreteRelief, vPlace / 2.0, facing);
          diffuseColor.rgb *= mix(vec3(1.0), poured.colour / vec3(0.193, 0.163, 0.108), 0.75 * textured);
          castNormal = normalize(mix(facing, poured.normal, textured));
          castRough = mix(roughness, 0.62 + 0.4 * poured.rough, textured);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = castRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * castNormal);');
  };
  material.customProgramCacheKey = () => 'concrete';
  return breathe(material);
}

/** Stretches of road (from, to in metres) where test(sample) is true, grown by extra metres at each end. */
function spans(road, test, extra = 0) {
  const result = [];
  let start = -1;
  for (let i = 0; i <= road.count; i++) {
    const on = i < road.count && test(i);
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      result.push([Math.max(0, start * road.step - extra), Math.min(road.length, i * road.step + extra)]);
      start = -1;
    }
  }
  return result;
}

/**
 * A cross-section carried along the road: [sideways, up] points, left of the road is +,
 * listed clockwise as seen from behind. Each edge gets its own strip, so corners stay sharp.
 */
function sweep(road, from, to, shape, { step = 2, closed = false } = {}) {
  const p = {};
  const count = Math.max(1, Math.ceil((to - from) / step));
  const positions = [];
  const indices = [];
  const edges = shape.length - (closed ? 0 : 1);
  for (let e = 0; e < edges; e++) {
    const [d0, h0] = shape[e];
    const [d1, h1] = shape[(e + 1) % shape.length];
    const base = positions.length / 3;
    for (let k = 0; k <= count; k++) {
      road.at(from + ((to - from) * k) / count, p);
      positions.push(p.x + p.tz * d0, p.y + h0, p.z - p.tx * d0, p.x + p.tz * d1, p.y + h1, p.z - p.tx * d1);
      if (k) {
        const a = base + 2 * (k - 1);
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function mesh(geometry, material, name) {
  const result = new Mesh(geometry, material);
  result.name = name;
  result.castShadow = false;
  result.receiveShadow = true;
  return result;
}

/** The same small shape every few metres along the road, d metres to the side, turned to face along it. */
function posts(road, from, to, every, d, geometry, material, name) {
  const p = {};
  const places = [];
  for (let s = from + every / 2; s < to; s += every) {
    road.at(s, p);
    places.push(frame(p, d, 0));
  }
  return instanced(geometry, material, places, name);
}

/** Where to put something beside the road at s: d to the side, up metres above it, facing along the road. */
function frame(p, d, up) {
  return new Matrix4().compose(
    new Vector3(p.x + p.tz * d, p.y + up, p.z - p.tx * d),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(p.tx, p.tz)),
    new Vector3(1, 1, 1),
  );
}

function instanced(geometry, material, matrices, name) {
  if (!matrices.length) return null;
  const result = new InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, i) => result.setMatrixAt(i, matrix));
  result.name = name;
  result.receiveShadow = true;
  result.computeBoundingSphere();
  return result;
}

/**
 * Tall, tapering piers from the sea bed to the underside of the deck, every 55 m or so. Those that
 * stand in the sea go into standing: the middle of each, which way the road goes there, and how
 * wide and long it is at the water.
 */
function piers(road, land, from, to, material, standing) {
  const length = to - from;
  const count = Math.max(1, Math.round((length - 90) / 55));
  const geometries = [];
  const p = {};
  for (let k = 0; k <= count; k++) {
    const s = from + 45 + ((length - 90) * k) / count;
    road.at(s, p);
    const top = p.y - 2.7;
    const ground = land.natural(p.x, p.z);
    const bottom = Math.min(ground, 0) - 2;
    const water = (0 - bottom) / (top - bottom); // how far up it the sea comes
    if (ground < 0) standing.push({ x: p.x, z: p.z, tx: p.tx, tz: p.tz, width: 3.2 + 1.2 * water, length: 1.7 + 0.5 * water });
    const box = new BoxGeometry(1, 1, 1, 1, 1, 1).translate(0, 0.5, 0);
    const { position } = box.attributes;
    for (let i = 0; i < position.count; i++) {
      const up = position.getY(i);
      const across = position.getX(i) * (3.2 + 1.2 * up);
      const along = position.getZ(i) * (1.7 + 0.5 * up);
      position.setXYZ(i, p.x + p.tz * across + p.tx * along, bottom + (top - bottom) * up, p.z - p.tx * across + p.tz * along);
    }
    geometries.push(box.toNonIndexed());
  }
  const result = new Mesh(mergeGeometries(geometries), material);
  result.geometry.computeVertexNormals();
  result.name = 'piers';
  result.receiveShadow = true;
  result.layers.enable(FAR_SHADOW);
  result.layers.enable(REFLECTED);
  return result;
}

/** Street lamps along the footpath, leaning out over the road. */
function lamps(road, from, to, material) {
  const pole = new CylinderGeometry(0.07, 0.1, 8, 6).translate(0, 4, 0);
  const arm = new BoxGeometry(1.9, 0.08, 0.08).translate(-0.95, 7.95, 0);
  const head = new BoxGeometry(0.6, 0.14, 0.26).translate(-1.95, 7.9, 0);
  const shape = mergeGeometries([pole.toNonIndexed(), arm.toNonIndexed(), head.toNonIndexed()]); // the arm reaches over the road
  const p = {};
  const places = [];
  for (let s = from + 20; s < to - 10; s += 42) {
    road.at(s, p);
    places.push(frame(p, road.half + 2.95, 0.22));
  }
  return instanced(shape, material, places, 'lamps');
}

/** White posts with a red reflector on the left of the road and a white one on the right, where there is no guardrail. */
function guidePosts(road, guarded) {
  const p = {};
  const posts = [];
  const reflectors = { red: [], white: [] };
  for (let s = 0; s < road.length; s += 24) {
    road.at(s, p);
    if (p.kind === BRIDGE) continue;
    for (const side of [1, -1]) {
      const d = side * (road.half + 1.05);
      if (guarded[side][Math.floor(s / road.step)]) continue;
      if (p.kind !== BUSH && p.kind !== FOREST && side > 0) continue;
      posts.push(frame(p, d, 0));
      reflectors[side > 0 ? 'red' : 'white'].push(frame(p, d, 0.86));
    }
  }
  const post = new BoxGeometry(0.1, 1, 0.13).translate(0, 0.5, 0);
  const reflector = new BoxGeometry(0.07, 0.16, 0.02).translate(0, 0, -0.07);
  const group = new Object3D();
  group.name = 'guide posts';
  group.add(
    instanced(post, breathe(new MeshStandardMaterial({ color: '#e9e8e2', roughness: 0.6 })), posts, 'posts'),
    instanced(reflector, breathe(new MeshStandardMaterial({ color: '#c1121c', emissive: '#5a0a0e', roughness: 0.3 })), reflectors.red, 'red reflectors') ?? new Object3D(),
    instanced(reflector, breathe(new MeshStandardMaterial({ color: '#f4f4ee', emissive: '#4a4a46', roughness: 0.3 })), reflectors.white, 'white reflectors') ?? new Object3D(),
  );
  return group;
}
