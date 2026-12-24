import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FAR_SHADOW, REFLECTED } from '../layers.js';
import { breathe } from './air.js';
import { FOOTPATH } from './land.js';
import { hash } from './noise.js';

// The town by the beach: houses of brick and weatherboard under tiled and steel roofs, set back
// from the streets behind their front gardens, and timber power poles along the footpaths. Simple
// shapes for now; gardens and fences come later. The houses and poles stop the car.

const LOT = 17; // metres of street to each house
const WALLS = ['#9a5a45', '#8a4b3a', '#a86a50', '#7d4a3c', '#d9d0bb', '#e7e3d8', '#b9c3c3', '#cbb08a', '#c8c1b0'];
const ROOFS = ['#9a4a32', '#a85a3c', '#8c3f2c', '#3e4144', '#5f6366', '#56645a', '#7b7f80'];

/** land: see land.js. obstacles: see obstacles.js; each house and pole goes in it. */
export function createTown(land, obstacles) {
  const { network } = land;
  const houses = [];
  const poles = [];
  const p = {};
  const q = {};
  const clear = (x, z, room) => {
    const road = network.nearest(x, z, 40, q);
    return !road || road.edge > FOOTPATH + room;
  };
  for (const road of network.roads) {
    if (!road.kerbs) continue;
    for (const side of [1, -1]) {
      // Not on the ring's side facing the beach.
      for (let s = LOT / 2, k = 0; s < road.length - LOT / 2; s += LOT, k++) {
        road.at(s, p);
        const seed = road.index * 7919 + k * 31 + (side > 0 ? 0 : 17);
        const wide = 9 + 4 * hash(seed, 1);
        const deep = 10 + 5 * hash(seed, 2);
        const set = road.half + FOOTPATH + 5 + 3 * hash(seed, 3); // the front garden
        const d = side * (set + deep / 2);
        const x = p.x + p.tz * d;
        const z = p.z - p.tx * d;
        if (land.shoreX(z) - x < 120) continue; // the beach side
        // Room all round: no road, no car park, no other house.
        const corners = [[wide / 2, deep / 2], [-wide / 2, deep / 2], [wide / 2, -deep / 2], [-wide / 2, -deep / 2], [0, 0]];
        const heading = Math.atan2(p.tx, p.tz);
        if (!corners.every(([a, b]) => clear(x + p.tx * a + p.tz * b * side, z + p.tz * a - p.tx * b * side, 1.5))) continue;
        if (land.pads.some((pad) => Math.abs(x - pad.x) < pad.half[0] + 20 && Math.abs(z - pad.z) < pad.half[1] + 20)) continue;
        if (obstacles.near(x, z, Math.max(wide, deep) * 0.62)) continue;
        if (hash(seed, 4) < 0.08) continue; // an empty lot
        const y = land.height(x, z);
        const tall = hash(seed, 5) < 0.18 ? 5.7 : 2.8 + 0.4 * hash(seed, 6);
        const house = { x, y, z, heading, wide, deep, tall, roof: 1.6 + 1.2 * hash(seed, 7), wall: WALLS[Math.floor(hash(seed, 8) * WALLS.length)], tiles: ROOFS[Math.floor(hash(seed, 9) * ROOFS.length)] };
        houses.push(house);
        obstacles.box(x, z, deep / 2, wide / 2, heading, y - 1, y + tall + house.roof); // wide along the street, deep across it
      }
      // Poles along the left side of each street, at the back of the footpath.
      if (side < 0) continue;
      for (let s = 20; s < road.length - 10; s += 38) {
        road.at(s, p);
        const d = road.half + FOOTPATH - 0.5;
        const x = p.x + p.tz * d;
        const z = p.z - p.tx * d;
        if (!clear(x, z, -0.6) || poles.some((pole) => (pole.x - x) ** 2 + (pole.z - z) ** 2 < 15 ** 2)) continue;
        poles.push({ x, y: land.height(x, z), z, heading: Math.atan2(p.tx, p.tz) });
        obstacles.circle(x, z, 0.17);
      }
    }
  }

  const group = new Group();
  group.name = 'town';
  group.add(walls(houses), roofs(houses), poleMeshes(poles));
  return { group, houses, poles };
}

const matrix = new Matrix4();
const turn = new Quaternion();
const up = new Vector3(0, 1, 0);

/** The walls: one box for each house, with rows of windows drawn on. */
function walls(houses) {
  const geometry = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const material = new MeshStandardMaterial({ roughness: 0.85 });
  const size = new Float32Array(houses.length * 3);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 size; varying vec3 vSize, vLocal; varying vec3 vSide;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSize = size; vLocal = position; vSide = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSize, vLocal, vSide;')
      .replace(
        '#include <map_fragment>',
        `// Windows: along each wall every few metres, from sill to head height, on each storey.
        float along = abs(vSide.x) > 0.5 ? vLocal.z * vSize.z : vLocal.x * vSize.x;
        float wall = abs(vSide.x) > 0.5 ? vSize.z : vSize.x;
        float high = vLocal.y * vSize.y;
        float storey = mod(high, 2.85);
        float bay = mod(along + wall * 0.5, 3.4);
        float glass = step(0.5, abs(vSide.y) < 0.5 ? 1.0 : 0.0) * step(0.95, storey) * step(storey, 2.2) * step(0.9, bay) * step(bay, 2.5)
          * step(1.0, along + wall * 0.5) * step(along + wall * 0.5, wall - 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.025, 0.03, 0.035), glass);
        float wallRough = mix(0.85, 0.08, glass);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = wallRough;');
  };
  material.customProgramCacheKey = () => 'walls';
  breathe(material);
  const mesh = new InstancedMesh(geometry, material, Math.max(1, houses.length));
  houses.forEach((house, i) => {
    // Turned to face along the street: its own z runs along it, its x across.
    matrix.compose(new Vector3(house.x, house.y - 0.4, house.z), turn.setFromAxisAngle(up, house.heading), new Vector3(house.deep, house.tall + 0.4, house.wide));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new Color(house.wall));
    size.set([house.deep, house.tall + 0.4, house.wide], i * 3);
  });
  geometry.setAttribute('size', new InstancedBufferAttribute(size, 3));
  mesh.count = houses.length;
  mesh.name = 'houses';
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.layers.enable(FAR_SHADOW);
  mesh.layers.enable(REFLECTED);
  mesh.computeBoundingSphere();
  return mesh;
}

/** The roofs: hipped, a little wider than the walls, with the ridge along the longer side. */
function roofs(houses) {
  // From (-0.5, 0, -0.5) to (0.5, 1, 0.5), the ridge along z.
  const r = 0.28;
  const faces = [
    [[-0.5, 0, -0.5], [0, 1, -r], [0, 1, r], [-0.5, 0, 0.5]], // west
    [[0.5, 0, 0.5], [0, 1, r], [0, 1, -r], [0.5, 0, -0.5]], // east
    [[-0.5, 0, 0.5], [0, 1, r], [0.5, 0, 0.5]], // south
    [[0.5, 0, -0.5], [0, 1, -r], [-0.5, 0, -0.5]], // north
  ];
  const positions = [];
  for (const face of faces) {
    const triangles = face.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]];
    for (const t of triangles) for (const k of t) positions.push(...face[k]);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
  shape.computeVertexNormals();
  const material = breathe(new MeshStandardMaterial({ roughness: 0.7, flatShading: true }));
  const mesh = new InstancedMesh(shape, material, Math.max(1, houses.length));
  houses.forEach((house, i) => {
    const long = house.deep >= house.wide; // the ridge runs back from the street
    const size = long ? new Vector3(house.wide + 0.9, house.roof, house.deep + 0.9) : new Vector3(house.deep + 0.9, house.roof, house.wide + 0.9);
    matrix.compose(new Vector3(house.x, house.y + house.tall, house.z), turn.setFromAxisAngle(up, house.heading + (long ? Math.PI / 2 : 0)), size);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new Color(house.tiles));
  });
  mesh.count = houses.length;
  mesh.name = 'roofs';
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.layers.enable(FAR_SHADOW);
  mesh.layers.enable(REFLECTED);
  mesh.computeBoundingSphere();
  return mesh;
}

/** Timber poles with a cross-arm at the top. */
function poleMeshes(poles) {
  const pole = new CylinderGeometry(0.11, 0.15, 9.6, 7).translate(0, 4.8 - 0.3, 0);
  const arm = new BoxGeometry(2.2, 0.1, 0.1).translate(0, 8.9, 0);
  const shape = mergeGeometries([pole.toNonIndexed(), arm.toNonIndexed()]);
  const mesh = new InstancedMesh(shape, breathe(new MeshStandardMaterial({ color: '#6e5a45', roughness: 0.9 })), Math.max(1, poles.length));
  poles.forEach((p, i) => {
    matrix.compose(new Vector3(p.x, p.y, p.z), turn.setFromAxisAngle(up, p.heading), new Vector3(1, 1, 1));
    mesh.setMatrixAt(i, matrix);
  });
  mesh.count = poles.length;
  mesh.name = 'poles';
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}
