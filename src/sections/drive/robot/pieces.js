import { Box3, BufferAttribute, BufferGeometry, DataTexture, FloatType, Matrix3, Matrix4, RGBAFormat, SkinnedMesh, Sphere, Vector3 } from 'three';

// Takes the car apart. Its model is one mesh for each material, but bonnet, doors, guards and
// bumpers don't touch each other in it, so they can be told apart. Each panel is cut once more
// into small fragments, which can move on their own while the car changes shape and close up
// again without a seam. Left and right are pieces of their own: 'doorF.L' and 'doorF.R'.

const WELD = 4000; // points per metre: corners closer than that are one
const CELL = [0.42, 0.3, 0.38]; // size of the fragments, metres
const SMALL = 0.5; // something smaller than this stays in one fragment
// What is big enough to be seen in the robot's shadow. Lamps, badges, brakes and the like aren't,
// nor are the wheels' rims inside their tyres, and drawing them into it again only costs time.
const OUTLINE = /^(paint|paintdark|tyre|rubber|black|blackgloss|spoiler)$/;

/**
 * The panel that something belongs to. part: of the model, made of: the name of its material.
 * (x, y, z): the middle of it in the car, x always to the right. Windows and what is round them are
 * 'window', and things that can't be seen from outside are 'inside'.
 */
function panelOf(part, made, x, y, z) {
  const panel = sort(part, made, x, y, z);
  return panel === 'inside' && y > 0.84 && z > -1.7 && z < 1.3 && !/^(spring|steeldark|heater)$/.test(made) ? 'window' : panel;
}

function sort(part, made, x, y, z) {
  if (/^(cabin|dash|steering)/.test(part)) return 'inside';
  if (part === 'centre') {
    if (/^(exhaust|soot|well|steeldark|rubber|blackgloss)$/.test(made) || (made === 'steel' && y < 0.4)) return 'inside';
    if (z > 1.6) return y > 0.51 ? 'badgeF' : 'plateF';
    if (z < -1.94) return y > 0.7 ? 'badgeR' : 'plateR';
    return 'inside';
  }
  if (x > 0.72 && z > 0.45 && z < 0.7 && y > 0.86) return 'mirror';
  if (/^(glassF|spring|heater|steeldark|mirror)$/.test(made)) return 'inside';
  if (made === 'frit') return z > 0 ? 'inside' : 'hatch';
  if (made === 'glassR') return 'hatch';
  if (made === 'glassS' || made === 'blackgloss' && y > 1) return 'inside';
  if (made === 'rubber' && y > 0.85 && z < 0.8 && z > -1.45) return 'inside'; // round the side windows
  if (z > 0.86) {
    if (made === 'liner' || made === 'flap' || made === 'orange') return 'guardF';
    if (/^(rubber|steel|black)$/.test(made) && y < 0.4 && z < 1.6) return 'inside';
    if (x > 0.62 && z < 1.75 && y > 0.3) return 'guardF';
    if (y > 0.5 && z > 1.8 && x > 0.3) return made === 'well' ? 'inside' : 'lampF';
    if (y > 0.57) return z > 0.9 && z < 1.3 && made !== 'paint' && made !== 'gap' ? 'inside' : 'bonnet';
    return z > 1.7 ? 'bumperF' : 'inside';
  }
  if (y < 0.34 && z > -1.1 && made !== 'paint' && made !== 'gap') return 'inside';
  if (y < 0.34 && z > -1.1) return 'sill';
  if (z < -1.45 && !(made === 'liner')) {
    if (y > 1.02 || (x > 0.45 && x < 0.66 && y > 0.97 && z < -1.7)) return z > -1.62 ? 'roof' : 'wing';
    if (x < 0.6 && y > 0.93) return 'hatch';
    if (/^(panelred|red|amber|revlens|reflex|brakelamp|blackgloss)$/.test(made)) return 'lampR';
    if (y > 0.66 && z < -1.62) return 'lampR';
    return 'bumperR';
  }
  if (made === 'liner') return z < 0 ? 'quarter' : 'guardF';
  if (y > 1.17) return 'roof';
  if (y > 0.93) return 'inside'; // pillars
  if (z < -1.02 || made === 'steel') return x > 0.6 ? 'quarter' : 'inside';
  if (z < -0.23) return 'doorR';
  return z < 0.86 ? 'doorF' : 'guardF';
}

/** Which single middle to use for the rules, for things that hang together: the big body side is cut up, the rest isn't. */
const whole = (box) => box[3] - box[0] < 0.95 && box[5] - box[2] < 1.9 && !(box[5] - box[2] > 1.25 && box[4] - box[1] > 0.3);

/**
 * Parts of the same material as one geometry, with the matrix that takes it into the car. list:
 * [{ geometry, matrix }], each geometry in its own space, which its matrix takes into the car's.
 * Places and normals stay 16 bits, as in the model, in a space round all of them; the rest is copied.
 * A part whose matrix mirrors it (one side of the car made from the other) has its triangles turned
 * round, which the renderer did by itself while it was a mesh of its own.
 */
function joined(list) {
  const v = new Vector3();
  const box = new Box3();
  for (const { geometry, matrix } of list) {
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++) box.expandByPoint(v.fromBufferAttribute(position, i).applyMatrix4(matrix));
  }
  const middle = box.getCenter(new Vector3());
  const half = Math.max(...box.getSize(v).toArray()) / 2 || 1;
  const into = new Matrix4().makeScale(half, half, half).setPosition(middle);
  const total = list.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0);
  const result = new BufferGeometry();
  for (const [name, a] of Object.entries(list[0].geometry.attributes)) {
    result.setAttribute(name, new BufferAttribute(new a.array.constructor(total * a.itemSize), a.itemSize, a.normalized));
  }
  const index = new (total > 65535 ? Uint32Array : Uint16Array)(list.reduce((sum, { geometry }) => sum + geometry.index.count, 0));
  const turn = new Matrix3();
  let [base, at] = [0, 0];
  for (const { geometry, matrix } of list) {
    turn.getNormalMatrix(matrix);
    const { attributes } = geometry;
    const count = attributes.position.count;
    for (const [name, a] of Object.entries(attributes)) {
      const out = result.attributes[name];
      if (name === 'position') {
        for (let i = 0; i < count; i++) {
          v.fromBufferAttribute(a, i).applyMatrix4(matrix).sub(middle).divideScalar(half);
          out.setXYZ(base + i, v.x, v.y, v.z);
        }
      } else if (name === 'normal') {
        for (let i = 0; i < count; i++) {
          v.fromBufferAttribute(a, i).applyMatrix3(turn).normalize();
          out.setXYZ(base + i, v.x, v.y, v.z);
        }
      } else out.array.set(a.array.subarray(0, count * a.itemSize), base * a.itemSize);
    }
    const from = geometry.index.array;
    const mirrored = matrix.determinant() < 0;
    for (let i = 0; i < from.length; i += 3) {
      index[at + i] = from[i] + base;
      index[at + i + 1] = from[mirrored ? i + 2 : i + 1] + base;
      index[at + i + 2] = from[mirrored ? i + 1 : i + 2] + base;
    }
    at += from.length;
    base += count;
  }
  result.setIndex(new BufferAttribute(index, 1));
  return [result, into];
}

/** Where every fragment is, for the graphics chip. Stands in for a three.js Skeleton. */
export class Poses {
  constructor(count) {
    const size = Math.max(4, Math.ceil(Math.sqrt(count * 4) / 4) * 4);
    this.boneMatrices = new Float32Array(size * size * 4);
    this.boneTexture = new DataTexture(this.boneMatrices, size, size, RGBAFormat, FloatType);
    for (let i = 0; i < count; i++) this.set(i, new Matrix4());
  }
  set(index, matrix) {
    matrix.toArray(this.boneMatrices, index * 16);
    this.boneTexture.needsUpdate = true;
  }
  update() {} // called by the renderer; everything is set by hand
  computeBoneTexture() {}
}

/** A mesh whose vertices follow the poses. */
export function posed(geometry, material, poses, matrix = new Matrix4()) {
  const mesh = new SkinnedMesh(geometry, material);
  mesh.skeleton = poses;
  mesh.bindMode = 'detached';
  mesh.bindMatrix.copy(matrix);
  mesh.bindMatrixInverse.copy(matrix).invert();
  mesh.matrix.copy(matrix);
  mesh.matrixAutoUpdate = false;
  mesh.boundingSphere = new Sphere(new Vector3(), 1e4); // never worked out from the vertices, which would take long
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * car: the loaded model, in its place in group, whose space the pieces are in. Works on one mesh
 * after the other and calls rest() in between, so that a running game doesn't stall. Where
 * everything is, is noted before the first rest: the car has to be straight only until then.
 * Returns { panels, meshes, count }: panels by name, each with its box and its fragments.
 */
export async function takeApart(group, { rest = async () => {} } = {}) {
  group.updateWorldMatrix(true, true);
  const toCar = new Matrix4().copy(group.matrixWorld).invert();
  const panels = new Map();
  const fragments = [];
  const found = [];
  const work = [];
  group.traverse((mesh) => {
    if (!mesh.isMesh || mesh.userData.apart === false) return;
    let node = mesh;
    let part = '';
    while (node && node !== group) {
      if (/^(body(?!work)|centre|cabin|dash|steering|wheel|brake|ground)/.test(node.name)) part = node.name; // not the group that leans in Drive
      node = node.parent;
    }
    if (/^(body(?!work)|centre|wheel|brake)/.test(part)) work.push([mesh, part, new Matrix4().multiplyMatrices(toCar, mesh.matrixWorld)]);
  });
  for (const [mesh, part, matrix] of work) {
    const geometry = split(mesh, part, matrix);
    if (geometry) found.push({ mesh, geometry, matrix });
    await rest();
  }
  const poses = new Poses(fragments.length);
  // One mesh for each material, not one for each part of the model (four wheels, eight brake
  // callipers...): far fewer draws, for the same picture.
  const alike = new Map();
  for (const item of found) {
    const { mesh, geometry } = item;
    const key = [mesh.material.uuid, mesh.renderOrder, ...Object.entries(geometry.attributes).map(([name, a]) => `${name}:${a.array.constructor.name}:${a.itemSize}:${a.normalized}`).sort()].join();
    if (!alike.has(key)) alike.set(key, []);
    alike.get(key).push(item);
  }
  const meshes = [];
  for (const list of alike.values()) {
    const { mesh } = list[0];
    const [geometry, matrix] = list.length > 1 ? joined(list) : [list[0].geometry, list[0].matrix];
    const copy = posed(geometry, mesh.material, poses, matrix);
    copy.renderOrder = mesh.renderOrder;
    copy.castShadow = (mesh.castShadow || mesh.userData.shadowCopied) && OUTLINE.test(mesh.material.name); // the car's own shadow may be a copy's (rig.js)
    meshes.push(copy);
    await rest();
  }
  for (const panel of panels.values()) panel.middle = [0, 1, 2].map((k) => (panel.box[k] + panel.box[k + 3]) / 2);
  return { panels, fragments, meshes, poses };

  function fragmentOf(name, x, y, z, single) {
    let panel = panels.get(name);
    if (!panel) panels.set(name, (panel = { name, box: [9, 9, 9, -9, -9, -9], fragments: new Map() }));
    const cell = single ? 0 : (Math.floor(x / CELL[0]) + 8) * 256 + (Math.floor(y / CELL[1]) + 8) * 16 + Math.floor(z / CELL[2] + 0.35) + 8;
    let fragment = panel.fragments.get(cell);
    if (!fragment) {
      fragment = { index: fragments.length, panel, sum: [0, 0, 0], count: 0 };
      fragments.push(fragment);
      panel.fragments.set(cell, fragment);
    }
    return fragment;
  }

  function split(mesh, part, matrix) {
    const { geometry, material } = mesh;
    const { position } = geometry.attributes;
    const index = geometry.index.array;
    const count = position.count;
    const place = new Float32Array(count * 3);
    const v = new Vector3();
    for (let i = 0; i < count; i++) v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(place, i * 3);
    const triangles = index.length / 3;
    const owner = new Int32Array(count).fill(-1);
    const rolling = /^(wheel|brake)/.test(part);
    let of; // the fragment of each triangle
    if (rolling) {
      const name = `wheel${part.replace(/^(wheel|brake)/, '')[0]}.${v.x > 0 ? 'L' : 'R'}`;
      const one = fragmentOf(name, 0, 0, 0, true);
      for (let i = 0; i < count; i++) grow(one, place, i);
      of = () => one.index;
    } else {
      const root = together(place, index, count);
      const boxes = new Map();
      for (let t = 0; t < index.length; t++) {
        const r = root[index[t]];
        let box = boxes.get(r);
        if (!box) boxes.set(r, (box = [9, 9, 9, -9, -9, -9]));
        for (let k = 0; k < 3; k++) {
          const at = place[index[t] * 3 + k];
          if (at < box[k]) box[k] = at;
          if (at > box[k + 3]) box[k + 3] = at;
        }
      }
      const known = new Map();
      for (const [r, box] of boxes) {
        if (!whole(box)) continue;
        const [x, y, z] = [0, 1, 2].map((k) => (box[k] + box[k + 3]) / 2);
        const panel = panelOf(part, material.name, Math.abs(x), y, z);
        const small = Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]) < SMALL;
        known.set(r, { panel, middle: small ? [x, y, z] : null });
      }
      of = (t) => {
        const [a, b, c] = [index[t * 3] * 3, index[t * 3 + 1] * 3, index[t * 3 + 2] * 3];
        const at = [0, 1, 2].map((k) => (place[a + k] + place[b + k] + place[c + k]) / 3);
        const it = known.get(root[index[t * 3]]);
        const panel = it?.panel ?? panelOf(part, material.name, Math.abs(at[0]), at[1], at[2]);
        if (panel === 'inside') return -1;
        const side = part === 'centre' && panel !== 'window' ? '' : at[0] > 0 ? '.L' : '.R';
        const fragment = fragmentOf(panel + side, ...(it?.middle ?? at), /^(plate|badge)/.test(panel));
        for (let k = 0; k < 3; k++) grow(fragment, place, index[t * 3 + k]);
        return fragment.index;
      };
    }

    // Corners that two fragments share are doubled.
    const more = [];
    const doubles = new Map();
    const kept = [];
    for (let t = 0; t < triangles; t++) {
      const f = of(t);
      if (f < 0) continue;
      for (let k = 0; k < 3; k++) {
        const i = index[t * 3 + k];
        if (owner[i] < 0) owner[i] = f;
        if (owner[i] === f) {
          kept.push(i);
          continue;
        }
        const key = i * 512 + f;
        let copy = doubles.get(key);
        if (copy === undefined) {
          copy = count + more.length;
          more.push([i, f]);
          doubles.set(key, copy);
        }
        kept.push(copy);
      }
    }
    if (!kept.length) return null;
    const result = new BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      const size = attribute.itemSize;
      const source = attribute.isInterleavedBufferAttribute ? attribute.data : attribute;
      const [array, stride, offset] = attribute.isInterleavedBufferAttribute ? [source.array, source.stride, attribute.offset] : [source.array, size, 0];
      const step = Math.ceil((size * array.BYTES_PER_ELEMENT) / 4) * (4 / array.BYTES_PER_ELEMENT); // graphics chips like multiples of 4 bytes
      const copy = new array.constructor((count + more.length) * step);
      for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) copy[i * step + k] = array[offset + i * stride + k];
      more.forEach(([from], n) => {
        for (let k = 0; k < size; k++) copy[(count + n) * step + k] = array[offset + from * stride + k];
      });
      result.setAttribute(name, new BufferAttribute(copy, step, attribute.normalized));
    }
    const follows = new Uint16Array(count + more.length);
    for (let i = 0; i < count; i++) follows[i] = Math.max(0, owner[i]);
    more.forEach(([, f], n) => (follows[count + n] = f));
    result.setAttribute('skinIndex', new BufferAttribute(follows, 1));
    result.setIndex(new BufferAttribute(count + more.length > 65535 ? new Uint32Array(kept) : new Uint16Array(kept), 1));
    return result;
  }
}

function grow(fragment, place, i) {
  const { box } = fragment.panel;
  for (let k = 0; k < 3; k++) {
    const at = place[i * 3 + k];
    if (at < box[k]) box[k] = at;
    if (at > box[k + 3]) box[k + 3] = at;
    fragment.sum[k] += at;
  }
  fragment.count++;
}

/** For each vertex, a number shared by all that hang together. */
function together(place, index, count) {
  const size = 2 ** Math.ceil(Math.log2(count * 2));
  const table = new Int32Array(size).fill(-1);
  const same = new Int32Array(count);
  const whole = new Int32Array(count * 3);
  for (let i = 0; i < count * 3; i++) whole[i] = Math.round(place[i] * WELD);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [whole[i * 3], whole[i * 3 + 1], whole[i * 3 + 2]];
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    while (table[h] >= 0 && (whole[table[h] * 3] !== x || whole[table[h] * 3 + 1] !== y || whole[table[h] * 3 + 2] !== z)) h = (h + 1) & (size - 1);
    if (table[h] < 0) table[h] = i;
    same[i] = table[h];
  }
  const up = same.slice();
  const top = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = top(index[t]);
    up[top(index[t + 1])] = a;
    up[top(index[t + 2])] = a;
  }
  for (let i = 0; i < count; i++) up[i] = top(i);
  return up;
}
