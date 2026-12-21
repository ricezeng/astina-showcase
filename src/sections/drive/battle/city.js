import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, DataTexture, DataUtils, DirectionalLight, DynamicDrawUsage, FogExp2, Frustum, Group, HalfFloatType, InstancedBufferAttribute,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoColorSpace, Quaternion, RedFormat, RepeatWrapping, RGBAFormat, Sphere, SRGBColorSpace, Texture, Vector3, Vector4,
} from 'three';
import { randomFrom } from '../../../three/random.js';
import { AIR } from './air.js';
import { drawHull } from './hull.js';
import { KINDS, SIZE, SUN } from './plan.js';
import { createSky } from './sky.js';
import { createCityMaterial, createGroundMaterial } from './surfaces.js';
import { buildTower, MADE, VARIANTS } from './towers.js';
import { createWeather } from './weather.js';

// The battlefield as it is seen. plan.js says where everything is.

const SMALL = /^(barrier|block|pylon|pile)$/;
const SUNLIGHT = 3.1;
const BLOBS = 16;

/** Fetches the pictures for the battlefield. base: the address of its folder. phone: smaller ones. */
export async function loadSurfaces(base, { phone = false } = {}) {
  const small = phone ? '-phone' : '';
  const [sky, gain, settings, metal, metalRelief, plates, platesRelief, rubble, rubbleRelief] = await Promise.all([
    picture(`${base}/sky${small}.webp`, { colour: true, tiled: false }),
    picture(`${base}/sky-gain.webp`, { tiled: false }),
    fetched(`${base}/sky.json`).then((response) => response.json()),
    ...['metal', 'plates', 'rubble'].flatMap((name) => [picture(`${base}/${name}${small}.webp`, { colour: true }), picture(`${base}/${name}-relief${small}.webp`)]),
  ]);
  return { sky, gain, settings, metal, metalRelief, plates, platesRelief, rubble, rubbleRelief };
}
async function fetched(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}
async function picture(url, { colour = false, tiled = true } = {}) {
  const image = await createImageBitmap(await (await fetched(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  return Object.assign(new Texture(image), {
    colorSpace: colour ? SRGBColorSpace : NoColorSpace, flipY: false, wrapS: RepeatWrapping, wrapT: tiled ? RepeatWrapping : ClampToEdgeWrapping,
    minFilter: tiled ? LinearMipmapLinearFilter : LinearFilter, generateMipmaps: tiled, anisotropy: tiled ? 8 : 1, needsUpdate: true,
  });
}

/** plan: from createPlan(). rest(): called between the heavy steps, so that a running game doesn't stall. */
export async function createCity(renderer, plan, pictures, { phone = false, rest = async () => {} } = {}) {
  const group = new Group();
  group.name = 'battlefield';
  const hull = drawHull(renderer);
  await maps(plan, rest);

  const sky = createSky({ view: pictures.sky, gain: pictures.gain }, pictures.settings);
  group.add(sky.mesh);
  const blobs = { value: Array.from({ length: BLOBS }, () => new Vector4()) };
  const ground = new Mesh(squares(7), createGroundMaterial({ plates: pictures.plates, platesRelief: pictures.platesRelief, rubble: pictures.rubble, rubbleRelief: pictures.rubbleRelief, hull }, { blobs }));
  ground.frustumCulled = false;
  ground.receiveShadow = true;
  group.add(ground);

  // ---------------------------------------------------------------- buildings
  const material = createCityMaterial({ skin: pictures.metal, relief: pictures.metalRelief, hull });
  const random = randomFrom(733);
  const all = plan.things.filter(({ kind }) => MADE.includes(kind));
  // Beyond the map the city goes on, as far as one can see through the smoke.
  for (let i = 0; i < 150; i++) {
    const [way, r] = [random() * Math.PI * 2, 640 + random() ** 1.5 * 900];
    all.push({ kind: ['bastion', 'spire', 'bastion', 'reactor', 'spire', 'ruin'][Math.floor(random() * 6)], variant: Math.floor(random() * 3), x: Math.cos(way) * r, y: -3, z: Math.sin(way) * r, turn: random() * 3, scale: 1 + random() * 1.2, tall: 0.7 + random() * 0.8, seed: random(), far: true });
  }
  const batches = new Map();
  for (const thing of all) {
    const key = `${thing.kind}${(thing.variant ?? 0) % (VARIANTS[thing.kind] ?? 1)}`;
    if (!batches.has(key)) batches.set(key, { kind: thing.kind, variant: (thing.variant ?? 0) % (VARIANTS[thing.kind] ?? 1), list: [] });
    batches.get(key).list.push(thing);
  }
  const [place, turn, size, up] = [new Vector3(), new Quaternion(), new Vector3(), new Vector3(0, 1, 0)];
  for (const batch of batches.values()) {
    const { kind, variant, list } = batch;
    const single = list.length === 1;
    const fine = buildTower(kind, variant, true);
    await rest();
    const plain = buildTower(kind, variant, false);
    const { center, radius } = fine.boundingSphere;
    batch.meshes = [fine, plain].map((geometry) => {
      const mesh = new InstancedMesh(geometry, material, list.length);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      const seeds = new InstancedBufferAttribute(new Float32Array(list.length), 1).setUsage(DynamicDrawUsage);
      geometry.setAttribute('seed', seeds);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      group.add(mesh);
      return { mesh, seeds };
    });
    for (const thing of list) {
      const { x, y, z, turn: way, scale, tall } = thing;
      thing.matrix = new Matrix4().compose(place.set(x, y, z), turn.setFromAxisAngle(up, way), size.set(scale, scale * tall, scale));
      thing.ball = new Sphere(center.clone().applyMatrix4(thing.matrix), radius * scale * Math.max(1, tall));
    }
    const small = SMALL.test(kind);
    batch.near = (small ? 85 : single ? 420 : 210) * (phone ? 0.6 : 1);
    batch.far = small ? (phone ? 170 : 300) : Infinity;
    await rest();
  }

  // ---------------------------------------------------------------- light
  const sun = new DirectionalLight(new Color(1, 0.57, 0.29), SUNLIGHT);
  sun.castShadow = true;
  const reach = phone ? 18 : 26;
  sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 160 });
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.05;
  group.add(sun, sun.target);
  const environment = sky.light(renderer);
  const strength = 1.55; // how much of the sky's light counts: more than is true, as eyes get used to the dark

  const fires = plan.things.filter(({ kind, seed }) => (kind === 'ruin' || kind === 'frame') && seed < 0.075).slice(0, 13).map(({ x, y, z, seed }) => [x, y + 6, z, 46 + seed * 500, 170 + seed * 1500]);
  const wreck = plan.things.find(({ kind }) => kind === 'wreck');
  fires.push([wreck.x + 10, 12, wreck.z + 6, 80, 330], [0, 208, 0, 90, 260]);
  const weather = createWeather(fires, { ash: phone ? 350 : 800 });
  group.add(weather.group);

  const frustum = new Frustum();
  const sight = new Matrix4();
  let shade = 1;
  let open = 1;

  /** Once for each frame. camera: in its place. focus: whoever the shadows are worked out round. */
  function update(seconds, camera, focus, pixels = 900) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(sight.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = camera.position;
    for (const { list, meshes, near, far } of batches.values()) {
      const counts = [0, 0];
      for (const thing of list) {
        const away = Math.hypot(thing.x - eye.x, thing.z - eye.z);
        if (away > far || !frustum.intersectsSphere(thing.ball)) continue;
        const which = !thing.far && away < near + thing.ball.radius * 0.5 ? 0 : 1;
        const { mesh, seeds } = meshes[which];
        thing.matrix.toArray(mesh.instanceMatrix.array, counts[which] * 16);
        seeds.array[counts[which]++] = thing.seed;
      }
      meshes.forEach(({ mesh, seeds }, i) => {
        mesh.count = counts[i];
        mesh.visible = counts[i] > 0;
        if (!counts[i]) return;
        for (const [attribute, length] of [[mesh.instanceMatrix, 16], [seeds, 1]]) {
          attribute.clearUpdateRanges();
          attribute.addUpdateRange(0, counts[i] * length);
          attribute.needsUpdate = true;
        }
      });
    }
    ground.material.uniforms.middle.value.set(eye.x, eye.z, 0, 0);
    sun.target.position.copy(focus);
    sun.position.set(focus.x + SUN.x * 90, focus.y + SUN.y * 90, focus.z + SUN.z * 90);
    // The car's own materials know nothing of the city's shadows. So the sun itself is dimmed when
    // the robot is in the shade, and the city makes up for that.
    const lit = Math.max(0.03, (plan.sunny(focus.x, focus.y + 1, focus.z) + plan.sunny(focus.x, focus.y + 4, focus.z)) / 2);
    shade += (lit - shade) * (1 - Math.exp(-seconds * 9));
    sun.intensity = SUNLIGHT * shade;
    AIR.sunEven.value = 1 / shade;
    weather.update(seconds, pixels);
    open = shade;
  }

  /** The city rises from the ground round a place, as far as front metres from it. */
  const rise = (x, z, front) => material.uniforms.front.value.set(x, z, front, 0);

  return {
    group, environment, strength, sun, blobs: blobs.value, update, rise, material, ground, hull,
    fog: new FogExp2(new Color(0.16, 0.12, 0.1), 0.0036), // for the few things that don't use air.js
    relight: () => sky.light(renderer),
    get lit() { return open; },
  };
}

/** The plan as pictures for the graphics chip. */
async function maps(plan, rest) {
  const { N, COARSE } = plan;
  const half = DataUtils.toHalfFloat;
  const high = new Uint16Array(N * N);
  const land = new Uint16Array(N * N * 4);
  const soft = (field, u, v) => {
    const [x, y] = [Math.min(COARSE - 1.001, Math.max(0, u)), Math.min(COARSE - 1.001, Math.max(0, v))];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [s, t] = [x - i, y - j];
    const k = j * COARSE + i;
    return (field[k] * (1 - s) + field[k + 1] * s) * (1 - t) + (field[k + COARSE] * (1 - s) + field[k + COARSE + 1] * s) * t;
  };
  const ratio = COARSE / N;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      high[k] = half(plan.heights[k]);
      land[k * 4] = half(Math.max(-90, plan.shadow[k]));
      const [u, v] = [(i + 0.5) * ratio - 0.5, (j + 0.5) * ratio - 0.5];
      land[k * 4 + 1] = half(soft(plan.vast, u, v));
      land[k * 4 + 2] = half(Math.max(-60, Math.min(60, soft(plan.roads, u, v))));
    }
    if (j % 128 === 127) await rest();
  }
  const texture = (data, format) => Object.assign(new DataTexture(data, N, N, format, HalfFloatType), { magFilter: LinearFilter, minFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, needsUpdate: true });
  AIR.heightMap.value = texture(high, RedFormat);
  AIR.landMap.value = texture(land, RGBAFormat);
}

/** The ground's mesh: squares of 64 by 64, y says which. See createGroundMaterial. */
function squares(levels) {
  const HALF = 32;
  const side = HALF * 2 + 1;
  const places = [];
  const index = [];
  for (let level = 0; level < levels; level++) {
    const start = places.length / 3;
    for (let j = -HALF; j <= HALF; j++) for (let i = -HALF; i <= HALF; i++) places.push(i, level, j);
    for (let j = 0; j < side - 1; j++) {
      for (let i = 0; i < side - 1; i++) {
        const a = start + j * side + i;
        // The middle of the coarser squares is always covered by finer ones.
        if (level && Math.abs(i - HALF + 0.5) < HALF / 2 - 4 && Math.abs(j - HALF + 0.5) < HALF / 2 - 4) continue;
        index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(index), 1));
  return geometry;
}

export { KINDS, SIZE };
