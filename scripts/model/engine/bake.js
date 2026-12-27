// Soft shading for the engine: how much open space each point sees. Draws depth pictures of the
// engine from many directions, then checks for each point how many of those directions it can be
// seen from. Runs in the page that build.mjs opens. Like ../shade.js, which does the car. Opened
// with ?alone, it shades each piece of the engine in pieces by itself, as if nothing else were
// there, with depth pictures as sharp as it needs. Otherwise, a part opened up by others (the
// gearbox's insides, by its case: see opened in parts/pieces.mjs) is shaded with those others off.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DIRECTIONS = 384;
const SIZE = 2048; // width and height of a depth picture, at most
const PIXEL = 0.0009; // a piece by itself is drawn this sharp, in metres
const LIFT = 0.0012; // points start this far off their surface, in metres
const alone = new URLSearchParams(location.search).has('alone');
const CLEAR = /^capclear$/; // shaded, but casting no shade on what is behind it, which shows through

const renderer = new THREE.WebGLRenderer();
const picture = new THREE.WebGLRenderTarget(SIZE, SIZE, {
  type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
});
const depthOnly = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: 'varying float depth; void main() { vec4 place = modelViewMatrix * vec4(position, 1.0); depth = -place.z; gl_Position = projectionMatrix * place; }',
  fragmentShader: 'varying float depth; void main() { gl_FragColor = vec4(depth, 0.0, 0.0, 1.0); }',
});

const { scene: engine } = await new GLTFLoader().loadAsync('/model.glb');
engine.updateMatrixWorld(true);

const groups = [];
engine.traverse((mesh) => {
  if (!mesh.isMesh) return;
  let part = mesh;
  while (part.parent !== engine) part = part.parent;
  const { position, normal } = mesh.geometry.attributes;
  const turned = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  mesh.userData.partName = part.name;
  const group = { key: `${part.name}|${mesh.material.name}`, piece: part.userData.piece ?? part.name, opened: part.userData.opened ?? [], mesh, count: position.count, places: new Float32Array(position.count * 3), facings: new Float32Array(position.count * 3), open: new Float32Array(position.count), total: new Float32Array(position.count) };
  const place = new THREE.Vector3();
  const facing = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    facing.fromBufferAttribute(normal, i).applyMatrix3(turned).normalize();
    place.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).addScaledVector(facing, LIFT);
    place.toArray(group.places, i * 3);
    facing.toArray(group.facings, i * 3);
  }
  groups.push(group);
  mesh.userData.clear = CLEAR.test(mesh.material.name);
  mesh.visible = !mesh.userData.clear;
  mesh.material = depthOnly;
});

if (alone) {
  const pieces = Map.groupBy(groups, (group) => group.piece);
  for (const list of pieces.values()) {
    const own = new Set(list.map((group) => group.mesh));
    engine.traverse((mesh) => mesh.isMesh && (mesh.visible = own.has(mesh) && !mesh.userData.clear));
    const box = new THREE.Box3();
    for (const mesh of own) box.expandByObject(mesh);
    const radius = (box.getSize(new THREE.Vector3()).length() / 2) * 1.01;
    look(list, box.getCenter(new THREE.Vector3()), radius, Math.min(SIZE, Math.ceil((2 * radius) / PIXEL / 256) * 256));
  }
} else {
  const whole = new THREE.Box3().setFromObject(engine);
  const centre = whole.getCenter(new THREE.Vector3());
  const radius = (whole.getSize(new THREE.Vector3()).length() / 2) * 1.01;
  for (const [key, list] of Map.groupBy(groups, (group) => group.opened.join(','))) {
    const off = new Set(key ? key.split(',') : []);
    engine.traverse((mesh) => mesh.isMesh && (mesh.visible = !off.has(mesh.userData.partName)));
    look(list, centre, radius, SIZE);
  }
}

const result = Object.fromEntries(groups.map(({ key, count, open, total }) => {
  const shares = Uint8Array.from({ length: count }, (_, i) => Math.round(255 * (total[i] ? open[i] / total[i] : 1)));
  let text = '';
  for (let i = 0; i < shares.length; i += 8192) text += String.fromCharCode(...shares.subarray(i, i + 8192));
  return [key, btoa(text)];
}));
await fetch('/done', { method: 'POST', body: JSON.stringify(result) });

/** Shades the points of the meshes listed, looking at a ball round what is drawn, in pictures size pixels across. */
function look(list, centre, radius, size) {
  const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0, 4 * radius);
  const scene = new THREE.Scene().add(engine);
  const toPicture = new THREE.Matrix4();
  const pixelSize = (2 * radius) / size;
  const depths = new Float32Array(size * size);
  picture.setSize(size, size);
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
    renderer.readRenderTargetPixels(picture, 0, 0, size, size, depths);

    const p = toPicture.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const v = camera.matrixWorldInverse.elements;
    const pixel = (share) => Math.min(Math.max(((share * 0.5 + 0.5) * size) | 0, 0), size - 1);
    for (const { count, places, facings, open, total } of list) {
      for (let i = 0, j = 0; i < count; i++, j += 3) {
        const weight = facings[j] * way.x + facings[j + 1] * way.y + facings[j + 2] * way.z;
        if (weight <= 0.02) continue;
        total[i] += weight;
        const x = places[j];
        const y = places[j + 1];
        const z = places[j + 2];
        const seen = depths[pixel(p[1] * x + p[5] * y + p[9] * z + p[13]) * size + pixel(p[0] * x + p[4] * y + p[8] * z + p[12])];
        const depth = -(v[2] * x + v[6] * y + v[10] * z + v[14]);
        if (seen === 0 || depth <= seen + 2 * pixelSize + pixelSize / Math.max(weight, 0.2)) open[i] += weight;
      }
    }
  }
}
