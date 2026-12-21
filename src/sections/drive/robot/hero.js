import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { slowly } from '../../../lib/slowly.js';
import { randomFrom } from '../../../three/random.js';
import { buildFrame } from './frame.js';
import { FINISH, shading } from './kit.js';
import { reach } from './limbs.js';
import { createMachineMaterial } from './machine.js';
import { Poses, posed } from './pieces.js';
import { createPistons, createSkeleton } from './skeleton.js';

// The robot that the car turns into. It stands about 5 m tall and wears the car: the nose is its
// chest, the front guards and wheels are its shoulders, the back corners of the car its boots.

const RAD = Math.PI / 180;

/** Joints: the one it hangs on, and where. Upright, y is the height. */
const JOINTS = {
  pelvis: [null, 0, 2.42, 0],
  waist: ['pelvis', 0, 0.24, 0],
  chest: ['waist', 0, 0.62, 0],
  neck: ['chest', 0, 0.88, 0.02],
  head: ['neck', 0, 0.14, 0.02],
  shoulder: ['chest', 0.6, 0.5, -0.06],
  arm: ['shoulder', 0.44, 0, 0],
  fore: ['arm', 0, -0.98, 0],
  hand: ['fore', 0, -0.92, 0],
  hip: ['pelvis', 0.44, -0.06, 0],
  shin: ['hip', 0.02, -1, 0],
  foot: ['shin', 0, -0.96, 0],
};
const PAIRS = ['shoulder', 'arm', 'fore', 'hand', 'hip', 'shin', 'foot'];

/** Pistons: from one joint to another, how long together, how thick. For the left; the right mirrors them. */
const RODS = [
  { from: ['hip', 0, -0.2, -0.24], to: ['shin', 0, -0.26, -0.24], long: 0.95, thick: 0.034 },
  { from: ['shin', 0.1, -0.3, -0.24], to: ['foot', 0.1, 0.02, -0.26], long: 0.78, thick: 0.03 },
  { from: ['shin', -0.1, -0.3, -0.24], to: ['foot', -0.1, 0.02, -0.26], long: 0.78, thick: 0.03 },
  { from: ['shoulder', 0.36, -0.12, -0.16], to: ['arm', 0, -0.6, -0.2], long: 0.62, thick: 0.028 },
  { from: ['arm', 0, -0.3, -0.2], to: ['fore', 0, -0.28, -0.2], long: 0.88, thick: 0.028 },
  { from: ['pelvis', 0.24, 0.1, 0.1], to: ['chest', 0.3, -0.16, 0.12], long: 0.72, thick: 0.03 },
];

const FOOT = [0.48, 0.4, -1.5]; // the place of an ankle, in the car: between the back wheel and the bumper

/**
 * Where the panels go. joint: what they ride on. pivot: a point of the car, at: where it comes to
 * on the joint, turn: in degrees about z, x and y, in this order: [x, y, z], and a fourth number to
 * lean the whole to its side at the end. For the left; the right mirrors it. time: when, of the
 * whole change, 0 to 1. arc: which way they swing out on the way, metres.
 */
const PLACES = {
  bonnet: { joint: 'chest', pivot: [0, 0.5, 1.95], at: [0, -0.2, 0.5], turn: [52, 13, 0], time: [0.24, 0.72], arc: [0.1, 0.5, 0.5] },
  bumperF: { like: 'bonnet' },
  lampF: { like: 'bonnet' },
  badgeF: { joint: 'chest', pivot: [0, 0.5, 1.95], at: [0, -0.2, 0.5], turn: [52, 0, 0], time: [0.24, 0.72], arc: [0, 0.5, 0.5] },
  plateF: { like: 'badgeF' },
  guardF: { joint: 'shoulder', pivot: [0.74, 0.287, 1.3], at: [0.66, 0.06, 0], turn: [-24, 0, 12], time: [0.18, 0.64], arc: [0.45, 0.2, 0.1] },
  wheelF: { like: 'guardF' },
  doorF: { joint: 'chest', pivot: [0.8, 0.6, 0.8], at: [0.46, 0.16, -0.5], turn: [90, 56, 0, -24], time: [0.1, 0.56], arc: [0.6, 0.4, 0] },
  mirror: { joint: 'head', pivot: [0.76, 0.95, 0.57], at: [0.15, 0.25, -0.05], turn: [-10, 34, 38], time: [0.3, 0.9], arc: [0.3, 0.3, 0] },
  window: { joint: 'chest', pivot: [0, 0.8, 0], at: [0, 0, 0], turn: [90, 0, 0], time: [0.02, 0.24], arc: [0, -0.1, 0], gone: true }, // they go down into the doors
  doorR: { joint: 'fore', pivot: [0.78, 0.6, -0.68], at: [0.3, -0.46, -0.02], turn: [-90, 0, 0], time: [0.2, 0.74], arc: [0.5, 0.1, 0] },
  sill: { joint: 'chest', pivot: [0.8, 0.28, -0.06], at: [0.13, 0.12, -0.6], turn: [90, 80, 0, -13], time: [0.34, 0.8], arc: [0.4, 0, -0.3] },
  roof: { joint: 'chest', pivot: [0.2, 1.3, -0.4], at: [0.2, 0.2, -0.42], turn: [-90, 8, 0], time: [0.14, 0.6], arc: [0.1, 0.6, 0] },
  hatch: { joint: 'pelvis', pivot: [0, 1.25, -1.2], at: [0, 0.12, -0.34], turn: [-46, 0, 0], time: [0.08, 0.5], arc: [0, 0.4, -0.6] },
  wing: { joint: 'chest', pivot: [0, 1.1, -1.86], at: [0, 0.7, -0.72], turn: [-12, 0, 0], time: [0.3, 0.78], arc: [0, 0.6, -0.8] },
  badgeR: { joint: 'pelvis', pivot: [0, 0.88, -2.0], at: [0, 0.16, -0.4], turn: [-10, 0, 0], time: [0.1, 0.5], arc: [0, 0.2, -0.5] },
  plateR: { joint: 'pelvis', pivot: [0, 0.56, -2.0], at: [0, -0.06, -0.52], turn: [-6, 0, 0], time: [0.1, 0.5], arc: [0, 0.1, -0.5] },
  quarter: { joint: 'foot', pivot: FOOT, at: [0, 0, 0], turn: [0, 0, 0], time: [0, 0.2], arc: [0.12, 0, 0] },
  wheelR: { like: 'quarter' },
  bumperR: { like: 'quarter' },
  lampR: { like: 'quarter' },
};

/** Panels that carry a part of the frame on their inside: see frame.js. */
const BACKED = ['doorF', 'doorR', 'guardF', 'quarter'];

/** The frame lies folded in the car, on its front, with its head to the front of the car. */
const FOLDED = { pelvis: [0, 0.62, -0.62], spread: 0.45, size: 0.46 };

const PALETTE = {
  [FINISH.frame]: { color: '#565a5f' },
  [FINISH.armour]: { color: '#0b1524', metalness: 0.75, roughness: 0.3, wear: 0.4 },
  [FINISH.accent]: { color: '#b4b8bb', metalness: 0.8, roughness: 0.34, wear: 0.25 },
  [FINISH.glow]: { color: '#a6ff86', glow: 5 },
};

export const smooth = (from, to, value) => {
  const t = MathUtils.clamp((value - from) / (to - from), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** group: the car's, whose space everything is in. apart: from takeApart(). textures: { skin, relief }. rest: see lib/slowly.js. */
export async function createHero(group, apart, textures, rest = async () => {}) {
  const { list, joints, update, stand } = createSkeleton(JOINTS, PAIRS);
  const rods = [];
  for (const { from, to, long, thick } of RODS) {
    for (const [side, way] of [['.L', 1], ['.R', -1]]) {
      const end = ([joint, x, y, z]) => [joints[joint] ? joint : joint + side, x * way, y, z];
      const sleeve = list.length + rods.length * 2;
      rods.push({ from: end(from), to: end(to), long, thick, sleeve, rod: sleeve + 1 });
    }
  }
  const backs = {}; // the places of the parts that ride on a panel
  for (const name of BACKED) for (const side of ['.L', '.R']) backs[name + side] = list.length + rods.length * 2 + Object.keys(backs).length;
  const count = list.length + rods.length * 2 + Object.keys(backs).length;
  const poses = new Poses(count);
  const pistons = createPistons(rods, joints);
  const geometry = await slowly(buildFrame(joints, rods, backs, randomFrom(97)), rest);
  const material = createMachineMaterial({ ...textures, palette: PALETTE });
  const frame = posed(geometry, material, poses);
  frame.castShadow = frame.receiveShadow = true;

  const pieces = [...apart.panels.values()].map((panel) => {
    const [name, side = ''] = panel.name.split('.');
    let place = PLACES[name];
    if (place?.like) place = PLACES[place.like];
    if (!place) throw new Error(`No place for ${panel.name}`);
    const way = side === 'R' ? -1 : 1;
    const { pivot, at, turn, time, arc, gone = false } = place;
    const joint = joints[place.joint] ?? joints[`${place.joint}.${side}`];
    const random = randomFrom(panel.name.length * 131 + panel.fragments.size);
    return {
      panel, name, joint, time, gone, spin: 0, hub: /^wheel/.test(name) ? new Vector3(...panel.middle) : null, back: backs[panel.name],
      pivot: new Vector3(pivot[0] * way, pivot[1], pivot[2]),
      at: new Vector3(at[0] * way, at[1], at[2]),
      turn: new Quaternion().setFromEuler(new Euler(turn[0] * RAD, turn[1] * RAD * way, turn[2] * RAD * way, 'YXZ')).premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (turn[3] ?? 0) * RAD * way)),
      arc: new Vector3(arc[0] * way, arc[1], arc[2]),
      fragments: [...panel.fragments.values()].map(({ index, sum, count }) => ({
        index,
        middle: new Vector3(...sum).divideScalar(count),
        axis: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
        angle: (random() < 0.5 ? -1 : 1) * (0.4 + 1.1 * random()),
        away: new Vector3(random() - 0.5, random() * 0.8, random() - 0.5).multiplyScalar(0.3),
        late: random() * 0.16,
      })),
    };
  });

  const matrix = new Matrix4();
  const [whole, own] = [new Matrix4(), new Matrix4()];
  const [spot, seat] = [new Vector3(), new Vector3()];
  const [turned, spun, jointTurn] = [new Quaternion(), new Quaternion(), new Quaternion()];
  const ONE = new Vector3(1, 1, 1);
  const X = new Vector3(1, 0, 0);
  const none = new Quaternion();
  const swayed = new Matrix4();
  swayed.lerp = function (to, share) {
    for (let i = 0; i < 16; i++) this.elements[i] += (to.elements[i] - this.elements[i]) * share;
    return this;
  };

  /**
   * Writes where every piece and every part of the frame is. change: 0 is the car, 1 the robot.
   * lean: how the car's body leans, as a matrix, which it loses as it changes.
   */
  function write(change, lean = null) {
    const upright = lean && change < 0.12 ? swayed.identity().lerp(lean, 1 - smooth(0, 0.12, change)) : null;
    for (const joint of list) poses.set(joint.index, joint.matrix);
    for (const piston of pistons) piston.update((index, at) => poses.set(index, at));
    for (const piece of pieces) {
      const [start, end] = piece.time;
      const u = smooth(start, end, change);
      if (piece.gone) {
        if (u < 1) whole.makeScale(1, 1 - u, 1).setPosition(0, piece.pivot.y * u - 0.1 * u, 0);
        else whole.makeScale(0, 0, 0);
        for (const { index } of piece.fragments) apart.poses.set(index, whole);
        continue;
      }
      seat.copy(piece.at).applyMatrix4(piece.joint.matrix);
      jointTurn.setFromRotationMatrix(matrix.extractRotation(piece.joint.matrix));
      spot.lerpVectors(piece.pivot, seat, u).addScaledVector(piece.arc, Math.sin(Math.PI * u));
      turned.copy(none).slerp(jointTurn.multiply(piece.turn), u);
      whole.compose(spot, turned, ONE).multiply(matrix.makeTranslation(-piece.pivot.x, -piece.pivot.y, -piece.pivot.z));
      if (piece.hub && piece.spin) {
        const { x, y, z } = piece.hub;
        whole.multiply(own.makeRotationX(piece.spin).setPosition(x, y - y * Math.cos(piece.spin) + z * Math.sin(piece.spin), z - y * Math.sin(piece.spin) - z * Math.cos(piece.spin)).multiply(matrix.makeTranslation(-x, 0, 0)));
      } else if (upright) whole.premultiply(upright);
      if (piece.back) poses.set(piece.back, whole);
      const moving = change > 0 && change < 1;
      for (const fragment of piece.fragments) {
        if (!moving) {
          apart.poses.set(fragment.index, whole);
          continue;
        }
        const s = Math.sin(Math.PI * smooth(start + fragment.late * (end - start), end - 0.04, change));
        spun.setFromAxisAngle(fragment.axis, fragment.angle * s);
        own.compose(spot.copy(fragment.middle).addScaledVector(fragment.away, s), spun, ONE).multiply(matrix.makeTranslation(-fragment.middle.x, -fragment.middle.y, -fragment.middle.z));
        apart.poses.set(fragment.index, own.premultiply(whole));
      }
    }
  }

  const legs = ['L', 'R'].map((side) => ({
    side, way: side === 'L' ? 1 : -1, upper: joints[`hip.${side}`], lower: joints[`shin.${side}`], end: joints[`foot.${side}`],
    target: new Vector3(), level: new Quaternion(), bend: new Vector3(),
  }));
  const arms = ['L', 'R'].map((side) => ({ side, way: side === 'L' ? 1 : -1, shoulder: joints[`shoulder.${side}`], upper: joints[`arm.${side}`], lower: joints[`fore.${side}`], end: joints[`hand.${side}`] }));

  /** Bends the legs so that the feet are at their targets. size: how much of their length the legs have. */
  function plantFeet(size = 1) {
    joints.pelvis.matrix.compose(joints.pelvis.position, joints.pelvis.turn, ONE);
    for (const leg of legs) {
      reach(leg, leg.target, leg.bend, joints.pelvis.matrix, size);
      leg.upper.scale = size;
      leg.end.scale = 1 / size;
      // The foot is flat on the ground, or tilted as its step wants it.
      whole.compose(leg.upper.position, leg.upper.turn, ONE).premultiply(joints.pelvis.matrix);
      whole.multiply(own.compose(leg.lower.position, leg.lower.turn, ONE));
      leg.end.turn.setFromRotationMatrix(matrix.extractRotation(whole)).invert().multiply(leg.level);
    }
  }

  /**
   * Between car and robot, 0 to 1: the frame unfolds as the car stands up on its back corners.
   * Changes the robot's pose, which must be set, as if it stood where these are.
   */
  const lying = new Quaternion().setFromAxisAngle(X, Math.PI / 2);
  function unfold(change) {
    const rise = smooth(0.12, 0.7, change);
    const { pelvis, neck, head } = joints;
    pelvis.position.z += FOOT[2];
    for (const leg of legs) leg.target.z += FOOT[2];
    spot.set(...FOLDED.pelvis);
    pelvis.position.set(MathUtils.lerp(spot.x, pelvis.position.x, rise), MathUtils.lerp(spot.y, pelvis.position.y, smooth(0.16, 0.74, change)), MathUtils.lerp(spot.z, pelvis.position.z, rise));
    pelvis.turn.slerpQuaternions(lying, turned.copy(pelvis.turn), smooth(0.2, 0.72, change));
    const grown = smooth(0.1, 0.52, change);
    joints.chest.scale = MathUtils.lerp(0.66, 1, grown);
    for (const joint of [joints.waist, joints.chest]) joint.position.copy(joint.rest).multiplyScalar(MathUtils.lerp(0.62, 1, grown));
    const up = smooth(0.7, 0.94, change);
    neck.position.set(neck.rest.x, neck.rest.y - 0.5 * (1 - up), neck.rest.z);
    head.scale = MathUtils.lerp(0.4, 1, up);
    const out = smooth(0.18, 0.56, change);
    const drop = smooth(0.34, 0.84, change);
    for (const { way, shoulder, upper, lower } of arms) {
      shoulder.position.copy(shoulder.rest);
      shoulder.position.x *= MathUtils.lerp(FOLDED.spread, 1, out);
      upper.position.copy(upper.rest);
      upper.position.x *= MathUtils.lerp(FOLDED.spread, 1, out);
      upper.turn.slerpQuaternions(turned.setFromAxisAngle(spot.set(0, 0, 1), way * 0.1), spun.copy(upper.turn), drop);
      lower.turn.slerpQuaternions(turned.setFromAxisAngle(X, -2.7), spun.copy(lower.turn), drop);
      upper.scale = MathUtils.lerp(0.7, 1, smooth(0.2, 0.6, change));
    }
    plantFeet(MathUtils.lerp(FOLDED.size, 1, smooth(0.14, 0.6, change)));
    for (const { end } of legs) end.scale *= MathUtils.lerp(0.5, 1, smooth(0.16, 0.46, change));
    update();
  }

  /** Straight up, arms a little out: for trying things out. */
  function pose() {
    stand();
    for (const { way, upper, lower } of arms) {
      upper.turn.setFromEuler(new Euler(0.12, 0, way * 0.16));
      lower.turn.setFromEuler(new Euler(-0.42, 0, way * -0.05));
    }
    for (const leg of legs) {
      leg.target.set(FOOT[0] * leg.way * 1.04, FOOT[1], 0.03 * leg.way);
      leg.level.setFromEuler(new Euler(0, leg.way * 0.1, 0));
      leg.bend.set(leg.way * 0.16, 0, 1);
    }
    joints.pelvis.position.y = 2.34;
    plantFeet();
    update();
  }

  /** Shading where panels lie close to the frame. Worked out once, standing. */
  pose();
  write(1);
  const others = [];
  const point = new Vector3();
  for (const mesh of apart.meshes) {
    const { position, skinIndex } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i += 9) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(matrix.fromArray(apart.poses.boneMatrices, skinIndex.array[i] * 16)).toArray(others, others.length);
    }
  }
  const matrices = Array.from({ length: count }, (_, i) => new Matrix4().fromArray(poses.boneMatrices, i * 16));
  await slowly(shading(geometry, matrices, others), rest);

  return { frame, pieces, joints, legs, arms, poses, material, update, write, unfold, plantFeet, stand, pose, foot: FOOT };
}
