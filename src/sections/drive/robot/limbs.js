import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

// Two-part limbs: where the knee or elbow has to be for the foot or hand to reach its place.

const [from, to, way, side, pole, x, y, z] = Array.from({ length: 8 }, () => new Vector3());
const [basis, back] = [new Matrix4(), new Matrix4()];
const world = new Quaternion();
const parent = new Quaternion();

/**
 * upper, lower, end: joints, each hanging down along -y from the one before. target: where the end
 * should be, in the machine's space. bend: the direction the knee or elbow points. base: matrix of
 * the joint the limb hangs on. size: how much of its length it has, while it unfolds. Sets the
 * turns of upper and lower. Returns how far it was stretched, 0 to 1.
 */
export function reach({ upper, lower, end }, target, bend, base, size = 1) {
  const a = Math.hypot(lower.rest.x, lower.rest.y, lower.rest.z) * size;
  const b = Math.hypot(end.rest.x, end.rest.y, end.rest.z) * size;
  from.copy(upper.position).applyMatrix4(base);
  way.subVectors(target, from);
  const wanted = way.length();
  const far = MathUtils.clamp(wanted, Math.abs(a - b) + 0.02, (a + b) * 0.9985);
  way.normalize();
  // The plane the limb bends in.
  side.crossVectors(bend, way);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  pole.crossVectors(way, side).normalize();
  const at = Math.acos(MathUtils.clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1));
  to.copy(from).addScaledVector(way, Math.cos(at) * a).addScaledVector(pole, Math.sin(at) * a); // the knee
  aim(upper, from, to, side, base, lower.rest);
  back.multiplyMatrices(base, basis.compose(upper.position, upper.turn, x.setScalar(size)));
  y.copy(from).addScaledVector(way, far); // where the end comes to
  aim(lower, to.copy(lower.position).applyMatrix4(back), y.clone(), side, back, end.rest);
  return wanted / (a + b);
}

/** Turns a joint so that rest, the place of the next joint, points from start to finish, and its x axis along side. */
function aim(joint, start, finish, across, base, rest) {
  y.subVectors(start, finish).normalize();
  z.crossVectors(across, y).normalize();
  x.crossVectors(y, z);
  world.setFromRotationMatrix(basis.makeBasis(x, y, z));
  // The next joint sits a little to the side in some limbs.
  const lean = Math.atan2(rest.x, -rest.y);
  if (lean) world.multiply(parent.setFromAxisAngle(z.set(0, 0, 1), -lean));
  parent.setFromRotationMatrix(back.copy(base).setPosition(0, 0, 0)).invert();
  joint.turn.copy(parent.multiply(world));
}
