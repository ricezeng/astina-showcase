import { Matrix4, Quaternion, Vector3 } from 'three';

// The joints of a machine that walks on two legs. A joint's own space: y up, z to the front.
// Limbs hang down along -y. Left is +x, and the right side mirrors it.

/**
 * joints: name: [parent, x, y, z], where it sits in its parent when the machine stands upright.
 * Those with a parent or a place at the side are written once, for the left, as 'arm' and
 * become 'arm.L' and 'arm.R'. pairs: which ones those are.
 */
export function createSkeleton(joints, pairs) {
  const list = [];
  const byName = {};
  const add = (name, parent, x, y, z) => {
    const joint = {
      name, index: list.length, parent: parent ? byName[parent] : null,
      rest: new Vector3(x, y, z), position: new Vector3(x, y, z), turn: new Quaternion(), scale: 1,
      matrix: new Matrix4(), // in the space of the whole machine
    };
    list.push(joint);
    byName[name] = joint;
  };
  for (const [name, [parent, x, y, z]] of Object.entries(joints)) {
    if (!pairs.includes(name)) {
      add(name, parent, x, y, z);
      continue;
    }
    for (const [side, way] of [['.L', 1], ['.R', -1]]) add(name + side, pairs.includes(parent) ? parent + side : parent, x * way, y, z);
  }
  const size = new Vector3();

  /** Works out where every joint is, from the top down. */
  function update() {
    for (const joint of list) {
      joint.matrix.compose(joint.position, joint.turn, size.setScalar(joint.scale));
      if (joint.parent) joint.matrix.premultiply(joint.parent.matrix);
    }
  }
  function stand() {
    for (const joint of list) {
      joint.position.copy(joint.rest);
      joint.turn.identity();
      joint.scale = 1;
    }
    update();
  }
  stand();
  return { list, joints: byName, update, stand };
}

/**
 * Pistons between two joints: a sleeve on one, a rod on the other, always in line.
 * from and to: [joint, x, y, z]. Returns update(), which writes the matrices of both halves.
 */
export function createPistons(rods, joints) {
  const [a, b, x, y, z] = Array.from({ length: 5 }, () => new Vector3());
  const matrix = new Matrix4();
  return rods.map(({ from, to, sleeve, rod }) => ({
    sleeve, rod,
    /** write(index, matrix): called for the sleeve and for the rod. Both are built along +y from their own end. */
    update(write) {
      a.set(from[1], from[2], from[3]).applyMatrix4(joints[from[0]].matrix);
      b.set(to[1], to[2], to[3]).applyMatrix4(joints[to[0]].matrix);
      y.subVectors(b, a).normalize();
      x.set(1, 0, 0).applyMatrix4(matrix.extractRotation(joints[from[0]].matrix));
      z.crossVectors(x, y).normalize();
      x.crossVectors(y, z);
      write(sleeve, matrix.makeBasis(x, y, z).setPosition(a));
      y.negate();
      z.negate();
      write(rod, matrix.makeBasis(x, y, z).setPosition(b));
    },
  }));
}
