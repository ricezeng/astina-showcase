import { Box3, BufferGeometry, Group, Matrix4, Mesh, MathUtils, Sphere, Vector3 } from 'three';

// Takes the bodywork of a car apart into its panels. In the model, everything of one material is one
// mesh, but bonnet, doors and bumpers don't touch each other in it, so they can be told apart.

const WELD = 4000; // points per metre: corners closer than that are one

/**
 * car: from loadCar(). parts: the names of its parts to take apart. panels: a list of
 * { box: [[x, y, z], [x, y, z]], to: [x, y, z], turn: [x, y, z] }, in metres and degrees, with x
 * measured outwards from the middle of the car. A piece whose middle is in the box belongs to the
 * panel, the first one that fits. to is how far it moves when the car comes apart, outwards and to the right
 * side for x, and turn how it tilts. Each panel becomes a group in the car, one for each side.
 * Pieces that belong to none stay where they are. rest() is called in between, so the page can go on.
 * Returns pose(share), with share from 0, together, to 1; each panel's own start and end can differ (time).
 * As long as the car is together it is drawn in whole meshes, as before, which is much less work.
 */
export async function splitPanels(car, parts, panels, { rest = async () => {} } = {}) {
  car.updateWorldMatrix(true, true);
  const toCar = car.matrixWorld.clone().invert();
  const groups = new Map();
  const wholes = []; // the meshes as they were
  const lefts = []; // and what is left of them without the panels
  for (const name of parts) {
    const part = car.getObjectByName(name);
    const meshes = [];
    part?.traverse((mesh) => mesh.isMesh && !mesh.userData.ghost && meshes.push(mesh));
    for (const mesh of meshes) {
      split(mesh, new Matrix4().multiplyMatrices(toCar, mesh.matrixWorld));
      await rest();
    }
  }

  function split(mesh, matrix) {
    const { geometry } = mesh;
    const { position } = geometry.attributes;
    const index = geometry.index.array;
    const place = new Float32Array(position.count * 3);
    const v = new Vector3();
    for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(place, i * 3);
    const root = together(place, index, position.count);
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
    // Which panel each piece belongs to, and on which side
    const owner = new Map();
    for (const [r, box] of boxes) {
      const middle = [0, 1, 2].map((k) => (box[k] + box[k + 3]) / 2);
      const at = [Math.abs(middle[0]), middle[1], middle[2]];
      const which = panels.findIndex(({ box: [low, high], not }) => at.every((n, k) => n >= low[k] && n <= high[k]) && !not?.includes(mesh.material.name));
      if (which >= 0) owner.set(r, which * 2 + (middle[0] > 0 ? 1 : 0));
    }
    if (!owner.size) return;
    const lists = new Map();
    const left = [];
    for (let t = 0; t < index.length; t += 3) {
      const to = owner.get(root[index[t]]);
      let list = left;
      if (to !== undefined && !(list = lists.get(to))) lists.set(to, (list = []));
      list.push(index[t], index[t + 1], index[t + 2]);
    }
    const shape = (list) => {
      const some = new BufferGeometry().setIndex(list);
      for (const [name, attribute] of Object.entries(geometry.attributes)) some.setAttribute(name, attribute); // shared, not copied
      const box = new Box3();
      for (const i of list) box.expandByPoint(v.fromBufferAttribute(position, i));
      some.boundingSphere = box.getBoundingSphere(new Sphere()); // so that it is skipped when it is out of the picture
      return some;
    };
    const pieceOf = (list) => {
      const piece = new Mesh(shape(list), mesh.material);
      piece.name = mesh.name;
      piece.renderOrder = mesh.renderOrder;
      piece.layers.mask = mesh.layers.mask;
      Object.assign(piece.userData, mesh.userData, { panel: true });
      return piece;
    };
    for (const [key, list] of lists) {
      const piece = pieceOf(list);
      matrix.decompose(piece.position, piece.quaternion, piece.scale);
      groupOf(key).add(piece);
    }
    if (left.length) {
      const piece = pieceOf(left);
      piece.position.copy(mesh.position);
      piece.quaternion.copy(mesh.quaternion);
      piece.scale.copy(mesh.scale);
      mesh.parent.add(piece);
      lefts.push(piece);
    }
    wholes.push(mesh);
  }

  function groupOf(key) {
    let group = groups.get(key);
    if (!group) {
      const { box, to, turn = [0, 0, 0], time = [0, 1] } = panels[key >> 1];
      const side = key & 1 ? 1 : -1;
      group = new Group();
      group.name = `panel ${key}`;
      const pivot = new Vector3(side * (box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2, (box[0][2] + box[1][2]) / 2);
      if (box[0][0] <= 0) pivot.x = 0; // it goes over the middle of the car: both halves turn as one
      Object.assign(group.userData, { pivot, to: new Vector3(to[0] * side, to[1], to[2]), turn: turn.map((n, k) => MathUtils.degToRad(k ? n * side : n)), time });
      groups.set(key, group);
      car.add(group);
    }
    return group;
  }

  const [off, turned] = [new Vector3(), new Vector3()];
  let open = null;
  const panelled = {
    groups: [...groups.values()],
    /** share: how far apart, 0 to 1. ease: how each panel moves within its own time. */
    pose(share, ease = (x) => x) {
      if (open !== share > 0) {
        open = share > 0;
        for (const mesh of wholes) mesh.visible = !open;
        for (const mesh of [...lefts, ...groups.values()]) mesh.visible = open;
      }
      if (!open) return;
      for (const group of groups.values()) {
        const { pivot, to, turn, time: [from, until] } = group.userData;
        const own = ease(MathUtils.clamp((share - from) / (until - from), 0, 1));
        group.rotation.set(turn[0] * own, turn[1] * own, turn[2] * own);
        // It turns round the middle of its box
        turned.copy(pivot).applyEuler(group.rotation);
        group.position.copy(off.copy(to).multiplyScalar(own)).add(pivot).sub(turned);
      }
    },
  };
  panelled.pose(0);
  return panelled;
}

/** For each corner, a number shared by all that hang together. */
function together(place, index, count) {
  const size = 2 ** Math.ceil(Math.log2(count * 2));
  const table = new Int32Array(size).fill(-1);
  const up = new Int32Array(count);
  const whole = new Int32Array(count * 3);
  for (let i = 0; i < count * 3; i++) whole[i] = Math.round(place[i] * WELD);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [whole[i * 3], whole[i * 3 + 1], whole[i * 3 + 2]];
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    while (table[h] >= 0 && (whole[table[h] * 3] !== x || whole[table[h] * 3 + 1] !== y || whole[table[h] * 3 + 2] !== z)) h = (h + 1) & (size - 1);
    if (table[h] < 0) table[h] = i;
    up[i] = table[h];
  }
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
