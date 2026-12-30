import { BufferAttribute, MeshBasicMaterial } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createRest } from '../lib/slowly.js';
import { createFinishes } from './materials.js';

const CABIN = /^(cabin|dash|steering)/;

/**
 * Loads a car model and dresses it. Parts can be found by name, such as
 * car.getObjectByName('steering') or 'wheelF'. place: a real place for it to stand in, or the
 * promise of one. The place draws the car's shadow, so the one in the model file is left out.
 */
export async function loadCar(url, { onProgress, place = null, ...look }) {
  const [data, setting] = await Promise.all([download(url, onProgress), place, document.fonts.load('700 20px Archivo')]);
  const { scene: car } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
  const { finish, cabinLight, needles } = createFinishes({ ...look, place: setting });
  if (setting) car.getObjectByName('ground')?.removeFromParent();
  const rest = createRest();
  const meshes = [];
  car.traverse((mesh) => mesh.isMesh && meshes.push(mesh));
  for (const mesh of meshes) {
    const part = partOf(mesh, car);
    const { position, _ao: shading } = mesh.geometry.attributes;
    if (!shading) mesh.geometry.setAttribute('_ao', new BufferAttribute(new Uint8Array(position.count).fill(255), 1, true)); // a model without its own shading
    mesh.userData.cabin = CABIN.test(part);
    mesh.material = part === 'ground' ? shadow() : finish(mesh.material, mesh.userData.cabin);
    // Glass last, and the lamp glass after what is behind it.
    if (mesh.material.transparent) mesh.renderOrder = part === 'ground' ? -1 : 1;
    await rest(); // the pictures that a finish needs are drawn here, which takes a moment
  }
  return { car, cabinLight, needles };
}

function partOf(mesh, car) {
  let node = mesh;
  while (node.parent !== car) node = node.parent;
  return node.name;
}

/** The soft shadow on the ground is stored in the model, like the shading on the car. */
function shadow() {
  const material = new MeshBasicMaterial({ color: '#000000', transparent: true, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float _ao; varying float vOpen;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOpen = _ao;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOpen;').replace('#include <color_fragment>', 'diffuseColor.a = pow(saturate(1.0 - vOpen), 0.8) * 0.96 * opacity;');
  };
  return material;
}

async function download(url, onProgress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const total = Number(response.headers.get('content-length'));
  const reader = response.body.getReader();
  const parts = [];
  let loaded = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    loaded += part.value.length;
    if (total) onProgress?.(Math.min(1, loaded / total));
  }
  return new Blob(parts).arrayBuffer();
}
