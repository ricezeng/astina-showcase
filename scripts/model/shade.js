// Soft shading: how much open space each point of the model sees.
// Draws depth pictures of the car from many directions, then checks for each point how
// many of those directions it can be seen from. Runs in the page that shade.mjs opens.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DIRECTIONS = 320;
const SIZE = 2048; // width and height of a depth picture
const LIFT = 0.007; // points start this far off their surface, in metres
const SEE_THROUGH = /^(glass|lens$|headglass|clearlens|indclear)/;
// The shadow on the road is a grid under the car. final.py builds the same grid.
const GROUND = { columns: 73, rows: 121, width: 3.6, length: 6.4 };

const renderer = new THREE.WebGLRenderer();
const picture = new THREE.WebGLRenderTarget(SIZE, SIZE, {
  type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
});
const depths = new Float32Array(SIZE * SIZE);
const depthOnly = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: 'varying float depth; void main() { vec4 place = modelViewMatrix * vec4(position, 1.0); depth = -place.z; gl_Position = projectionMatrix * place; }',
  fragmentShader: 'varying float depth; void main() { gl_FragColor = vec4(depth, 0.0, 0.0, 1.0); }',
});

const { scene: car } = await new GLTFLoader().loadAsync('/model.glb');
car.updateMatrixWorld(true);

const meshes = [];
car.traverse((mesh) => {
  if (!mesh.isMesh) return;
  let part = mesh;
  while (part.parent !== car) part = part.parent;
  meshes.push({ mesh, part: part.name, material: mesh.material.name });
  mesh.material = depthOnly;
});

// Mirrored halves (L) and the rear wheel share their shape with another part.
const groups = meshes
  .filter(({ part }) => !part.endsWith('L') && part !== 'wheelR' && part !== 'brakeR')
  .map(({ mesh, part, material }) => {
    const { position, normal } = mesh.geometry.attributes;
    const turned = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const group = points(`${part}|${material}`, position.count, part.startsWith('wheel'));
    const place = new THREE.Vector3();
    const facing = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      facing.fromBufferAttribute(normal, i).applyMatrix3(turned).normalize();
      place.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).addScaledVector(facing, LIFT);
      place.toArray(group.places, i * 3);
      facing.toArray(group.facings, i * 3);
    }
    return group;
  });

// A mirrored half carries the same shading as its original. Parts that sit on one side only, such as
// the wiper pivots, would leave their shade on both, so the clearer of the two sides counts.
const left = new Set(meshes.map(({ part }) => part).filter((part) => part.endsWith('L')));
const twins = groups
  .filter(({ key, wheel }) => !wheel && left.has(`${key.split('|')[0]}L`))
  .map((group) => {
    const twin = points(group.key, group.count, false);
    for (let i = 0; i < group.places.length; i++) {
      const side = i % 3 ? 1 : -1;
      twin.places[i] = side * group.places[i];
      twin.facings[i] = side * group.facings[i];
    }
    group.twin = twin;
    return twin;
  });

const road = points('ground|ground', GROUND.columns * GROUND.rows, false);
for (let row = 0; row < GROUND.rows; row++) {
  for (let column = 0; column < GROUND.columns; column++) {
    const i = (row * GROUND.columns + column) * 3;
    road.places[i] = (column / (GROUND.columns - 1) - 0.5) * GROUND.width;
    road.places[i + 1] = 0.002;
    road.places[i + 2] = (row / (GROUND.rows - 1) - 0.5) * GROUND.length;
    road.facings[i + 1] = 1;
  }
}
groups.push(road);

// The car as a whole, then a wheel by itself: it turns, so it can't carry the shade of the arch.
const show = (wanted) => meshes.forEach((entry) => (entry.mesh.visible = wanted(entry) && !SEE_THROUGH.test(entry.material)));
show(() => true);
const whole = new THREE.Box3().setFromObject(car);
look([...groups.filter(({ wheel }) => !wheel), ...twins], whole.getCenter(new THREE.Vector3()), (whole.getSize(new THREE.Vector3()).length() / 2) * 1.01);
show(({ part }) => part === 'wheelF');
const front = new THREE.Box3();
for (const { mesh, part } of meshes) if (part === 'wheelF') front.expandByObject(mesh);
look(groups.filter(({ wheel }) => wheel), front.getCenter(new THREE.Vector3()), 0.46);

const share = ({ open, total }, i) => (total[i] ? open[i] / total[i] : 1);
const result = Object.fromEntries(groups.map((group) => {
  const { key, count, twin } = group;
  const shares = Uint8Array.from({ length: count }, (_, i) => Math.round(255 * Math.max(share(group, i), twin ? share(twin, i) : 0)));
  let text = '';
  for (let i = 0; i < shares.length; i += 8192) text += String.fromCharCode(...shares.subarray(i, i + 8192));
  return [key, btoa(text)];
}));
await fetch('/done', { method: 'POST', body: JSON.stringify(result) });

function points(key, count, wheel) {
  return { key, wheel, count, places: new Float32Array(count * 3), facings: new Float32Array(count * 3), open: new Float32Array(count), total: new Float32Array(count) };
}

function look(list, centre, radius) {
  const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0, 4 * radius);
  const scene = new THREE.Scene().add(car);
  const toPicture = new THREE.Matrix4();
  renderer.setClearColor(0x000000, 0);

  for (let k = 0; k < DIRECTIONS; k++) {
    // Evenly spread over a sphere
    const y = 1 - (2 * (k + 0.5)) / DIRECTIONS;
    const ring = Math.sqrt(1 - y * y);
    const way = new THREE.Vector3(Math.cos(k * 2.399963) * ring, y, Math.sin(k * 2.399963) * ring);
    camera.up.set(Math.abs(y) > 0.9 ? 1 : 0, Math.abs(y) > 0.9 ? 0 : 1, 0);
    camera.position.copy(centre).addScaledVector(way, 2 * radius);
    camera.lookAt(centre);
    camera.updateMatrixWorld(true);
    renderer.setRenderTarget(picture);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(picture, 0, 0, SIZE, SIZE, depths);

    const p = toPicture.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const v = camera.matrixWorldInverse.elements;
    const pixel = (share) => Math.min(Math.max(((share * 0.5 + 0.5) * SIZE) | 0, 0), SIZE - 1);
    for (const { count, places, facings, open, total } of list) {
      for (let i = 0, j = 0; i < count; i++, j += 3) {
        const weight = facings[j] * way.x + facings[j + 1] * way.y + facings[j + 2] * way.z;
        if (weight <= 0.02) continue;
        total[i] += weight;
        const x = places[j];
        const y = places[j + 1];
        const z = places[j + 2];
        const seen = depths[pixel(p[1] * x + p[5] * y + p[9] * z + p[13]) * SIZE + pixel(p[0] * x + p[4] * y + p[8] * z + p[12])];
        const depth = -(v[2] * x + v[6] * y + v[10] * z + v[14]);
        if (seen === 0 || depth <= seen + 0.004 + 0.003 / Math.max(weight, 0.2)) open[i] += weight;
      }
    }
  }
}
