import { Vector3 } from 'three';

// How the insides of an engine move: the crankshaft and camshafts turn, the pistons and rods go up and
// down, and the valves open as the cams push them. The model says of each part how it moves, in its
// userData (see scripts/model/engine/parts/inside.mjs). Used by the engine on its stand and the film.

/** Sorts the parts inside an engine by how they move, and notes where each one is at rest. */
export function sortInsides(parts) {
  const found = { moving: [], turning: [], pistons: [], rods: [], valves: [], springs: [] };
  for (const part of parts) {
    const { turns, piston, rod, valve, spring } = part.userData;
    part.userData.rest = part.position.clone();
    if (piston || rod || valve) found.moving.push(part);
    if (turns) found.turning.push(part);
    if (piston) found.pistons.push(part);
    if (rod) found.rods.push(part);
    if (spring) found.springs.push(part);
    if (valve) {
      part.userData.axis = new Vector3(0, 1, 0).applyQuaternion(part.quaternion); // up the valves, towards the camshaft
      found.valves.push(part);
    }
  }
  return found;
}

/** Puts every part where it is with the crankshaft at angle, in radians from cylinder 1 firing. */
export function poseInsides({ moving, turning, pistons, rods, valves, springs }, angle) {
  for (const node of turning) node.rotation.x = angle * node.userData.turns;
  for (const node of moving) node.position.copy(node.userData.rest);
  for (const node of pistons) node.position.y += rise(node.userData.piston, angle);
  for (const node of rods) {
    const { throw: start, stroke, rod } = node.userData.rod;
    node.position.y += rise(node.userData.rod, angle);
    node.rotation.x = Math.asin((-stroke * Math.sin(angle + start)) / rod);
  }
  for (const node of valves) node.position.addScaledVector(node.userData.axis, -lift(node.userData.valve, angle));
  for (const node of springs) node.scale.y = 1 - lift(node.userData.spring, angle) / node.userData.spring.length;
}

/** How far a piston, or the top of its rod, is above where it was made: at the top or bottom of its stroke. */
function rise({ throw: start, stroke, rod }, angle) {
  const height = (a) => stroke * Math.cos(a) + Math.sqrt(rod * rod - (stroke * Math.sin(a)) ** 2);
  return height(angle + start) - height(start);
}

/** How far a cam has pushed its valves open: a flat tappet on a lobe made of two circles. phase: when it is open widest. */
function lift({ phase, base, nose, reach }, angle) {
  return Math.max(0, reach * Math.cos((angle - phase) / 2) + nose - base);
}
