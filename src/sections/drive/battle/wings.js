import { MathUtils, Matrix4, Vector3 } from 'three';
import { slowly } from '../../../lib/slowly.js';
import { lens } from '../cameras.js';
import { createFlame } from '../flame.js';
import { angleTo, ease } from '../rig.js';
import { smooth } from '../robot/hero.js';
import { FINISH, createKit, shading } from '../robot/kit.js';
import { createMachineMaterial } from '../robot/machine.js';
import { Poses, posed } from '../robot/pieces.js';
import { missileInto } from './arsenal.js';
import { EDGE } from './plan.js';

// Wings for the car in the battle. Each slides out of a sill in three pieces that sit one inside
// the other, and a jet on each carries the car over the roofs. It flies where its driver looks:
// the mouse, a thumb or the arrow keys turn the view, and the car turns after it, leaning into the
// turn. The gun fires from under the wings, the missiles leave from them, and bombs and the nuke
// drop from underneath. Coming down, it lands on its wheels and drives on, and the wings go in.

/** Where the front of the left wing's root is, on the sill between the wheels: metres, in the car. */
const ROOT = new Vector3(0.8, 0.4, 0.85);
const DIHEDRAL = 0.07; // radians that the wings rise towards their tips
const SPAN = 2.7; // metres from root to tip
const SWEEP = 0.593; // how much further back the leading edge is, for each metre out
const CHORD = 1.7; // front to back at the root
const TAPER = 0.222; // how much further back the trailing edge is, for each metre out
const lead = (x) => -SWEEP * x;
const trail = (x) => -CHORD - TAPER * x;
/** The three pieces of a wing, from the root out: where each begins and ends, and how thick it is. */
const PIECES = [[0, 1.02, 0.09], [0.94, 1.9, 0.072], [1.82, SPAN, 0.056]];
/** The parts that move, on the left wing; the right one's come SIDE later. Two missiles: under the root and under the middle piece. */
const PART = { root: 0, mid: 1, tip: 2, winglet: 3, barrels: 4, missiles: 5 };
const SIDE = 7;
// In a wing's own space: its root at the origin, out along x, forward along z.
const ENGINE = new Vector3(0.56, 0.275, -1.02); // the middle of the jet on top of the root
const NOZZLE = new Vector3(0.56, 0.275, -1.85); // where its fire comes out
const GUN = new Vector3(0.24, -0.13, 0); // the middle of the gun under the root
const MUZZLE = new Vector3(0.24, -0.13, 0.55);
const MISSILES = [new Vector3(0.74, -0.165, -1.15), new Vector3(1.42, -0.152, -1.45)];
const HINGE = [SPAN - 0.025, 0.026]; // the winglet folds in about a line through here, along the tip: x and y
const BAY = new Vector3(0, 0.05, -0.3); // in the car: where bombs drop from
const UNFOLD = 1.1; // seconds for the wings to come out
const FOLD = 0.75; // and to go back in
const PAINT = {
  [FINISH.frame]: { color: '#4d5156' },
  [FINISH.armour]: { color: '#0b1524', metalness: 0.75, roughness: 0.3, wear: 0.3 }, // the car's own blue
  [FINISH.accent]: { color: '#b4b8bb', metalness: 0.8, roughness: 0.34, wear: 0.25 },
  [FINISH.glow]: { color: '#ff8a3c', glow: 4 }, // inside the jets
  [FINISH.brass]: { color: '#ff2a1c', metalness: 0, roughness: 0.4, glow: 7 }, // the lamp on the left wingtip
  [FINISH.rubber]: { color: '#2aff5a', metalness: 0, roughness: 0.4, glow: 7 }, // and on the right
};

/** How it flies: metres, seconds and radians. */
const AIR = {
  cruise: 52, slow: 30, fast: 78, boost: 112, least: 22, most: 140, // m/s
  pick: 0.75, // how quickly it takes up a new speed
  turn: 1.35, // radians a second round the vertical, at most
  climb: 1.15, // and up or down
  bank: 1.2, // the most it leans into a turn
  steep: 1.2, // the steepest it climbs or dives
  top: 240, // metres up: above that it is let down again
  clear: 1.5, // metres it keeps from what it flies at
  wide: 2.1, // from its middle to what scrapes its wings at the side
  roll: 0.7, // seconds for a roll, once round
};
const G = 9.8;
const DEG = 180 / Math.PI;
const MIRROR = new Matrix4().makeScale(-1, 1, 1);
const { clamp, lerp } = MathUtils;

/** A round bar from a to b with rounded ends, in the kit k. */
function rod(k, a, b, radius, finish, sides = 10) {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = Math.hypot(dx, dy, dz);
  const [h, r] = [long / 2, radius];
  const outline = [[0, -h], [r * 0.6, -h], [r * 0.92, -h + r * 0.4], [r, -h + r], [r, h - r], [r * 0.92, h - r * 0.4], [r * 0.6, h], [0, h]];
  k.turned(outline, { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], turn: [Math.acos(dy / long) * DEG, Math.atan2(dx, dz) * DEG, 0], sides, finish });
}

/** Both wings as they are when they are out, with their jets, guns and missiles: parts as in PART. */
function wingShape() {
  const k = createKit({ tile: 0.9 });
  const { frame, armour, accent, chrome, dark, glow, brass, rubber } = FINISH;
  k.both((side) => {
    const own = side > 0 ? 0 : SIDE;
    PIECES.forEach(([from, to, thick], i) => {
      k.begin(own + i);
      // Its skin, top up: the outline as seen from above, the way round that the kit wants.
      k.plate([[from, -lead(from)], [from, -trail(from)], [to, -trail(to)], [to, -lead(to)]], thick, { at: [0, -thick / 2, 0], turn: [-90, 0, 0], bevel: Math.min(0.022, thick * 0.3), finish: armour });
      // A round leading edge of bare metal, and the line in front of the flaps.
      rod(k, [from, 0, lead(from)], [to, 0, lead(to)], thick * 0.5, accent);
      const middle = (from + to) / 2;
      k.block([to - from - 0.08, 0.006, 0.014], { at: [middle, thick / 2 + 0.002, trail(middle) + 0.24], turn: [0, Math.atan(TAPER) * DEG, 0], bevel: 0.002, finish: dark });
    });

    k.begin(own + PART.root);
    // The jet on top of the root, on a pylon: its glowing nozzle at the back, its intake in front.
    k.turned([[0, -0.83], [0.115, -0.83], [0.15, -0.81], [0.165, -0.74], [0.198, -0.5], [0.215, -0.1], [0.214, 0.3], [0.205, 0.55], [0.19, 0.7], [0.17, 0.78], [0.14, 0.775], [0.128, 0.7], [0, 0.7]], {
      at: [ENGINE.x, ENGINE.y, ENGINE.z], turn: [90, 0, 0], sides: 24,
      finishes: [glow, dark, dark, frame, armour, armour, armour, accent, accent, chrome, dark, dark],
    });
    k.block([0.06, 0.05, 1.1], { at: [ENGINE.x, 0.07, ENGINE.z], bevel: 0.01, finish: frame });
    // The gun's housing, under the root.
    k.turned([[0, -0.36], [0.05, -0.36], [0.072, -0.3], [0.078, -0.1], [0.078, 0.16], [0.07, 0.24], [0.052, 0.29], [0, 0.29]], { at: [GUN.x, GUN.y, GUN.z], turn: [90, 0, 0], sides: 14, finishes: [frame, frame, armour, armour, accent, chrome, chrome] });
    k.block([0.04, 0.07, 0.42], { at: [GUN.x, -0.075, GUN.z - 0.05], bevel: 0.008, finish: frame });

    // Its six barrels, which turn.
    k.begin(own + PART.barrels);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      k.drum(0.011, 0.27, { at: [GUN.x + Math.cos(angle) * 0.033, GUN.y + Math.sin(angle) * 0.033, MUZZLE.z - 0.135], turn: [90, 0, 0], sides: 8, bevel: 0.003, finish: dark });
    }
    k.drum(0.052, 0.024, { at: [GUN.x, GUN.y, MUZZLE.z - 0.05], turn: [90, 0, 0], sides: 14, bevel: 0.006, finish: frame });
    k.drum(0.03, 0.05, { at: [GUN.x, GUN.y, MUZZLE.z - 0.24], turn: [90, 0, 0], sides: 12, bevel: 0.006, finish: chrome });

    // A missile under the root and one under the middle piece, each on a pylon of its piece.
    MISSILES.forEach((at, i) => {
      k.begin(own + i);
      const [bottom, top] = [-PIECES[i][2] / 2, at.y + 0.068];
      k.block([0.034, bottom - top + 0.01, 0.55], { at: [at.x, (bottom + top) / 2, at.z + 0.05], bevel: 0.006, finish: frame });
      k.begin(own + PART.missiles + i);
      k.within({ at: [at.x, at.y, at.z] }, () => missileInto(k));
    });

    // The winglet at the tip, canted out, which lies folded on the tip until the end.
    k.begin(own + PART.winglet);
    k.plate([[0.04, 0], [0.42, 0.46], [0.6, 0.48], [0.7, 0]], 0.03, { at: [HINGE[0], HINGE[1], lead(SPAN)], turn: [12, 90, 0], bevel: 0.008, finish: armour });
    // A lamp at the tip: red on the left, green on the right, as on any aeroplane.
    k.begin(own + PART.tip);
    k.drum(0.026, 0.05, { at: [SPAN - 0.04, 0, lead(SPAN) + 0.01], turn: [90, 0, 0], sides: 10, bevel: 0.008, finish: side > 0 ? brass : rubber });
  });
  return k.build();
}

/**
 * rig: the car's (rig.js). plan: the city's. pictures: its surfaces. rest: see lib/slowly.js.
 * Returns the flight's state (air), the view it flies by (look) and what fires from it (mounts).
 */
export async function createWings({ rig, plan, pictures, rest }) {
  const material = createMachineMaterial({ skin: pictures.metal, relief: pictures.metalRelief, palette: PAINT });
  const geometry = wingShape();
  const matrices = Array.from({ length: SIDE * 2 }, () => new Matrix4());
  const shown = [true, true, true, true]; // the missiles on the wings, in the order they are fired
  const [slide, turn, back] = [new Matrix4(), new Matrix4(), new Matrix4()];
  arrange(1, 0);
  await slowly(shading(geometry, matrices, [], 0.06), rest);
  const poses = new Poses(SIDE * 2);
  const mesh = posed(geometry, material, poses);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.visible = false;
  mesh.name = 'wings';
  const flames = [0, 1].map(() => {
    const flame = createFlame({ rings: 1.4 });
    flame.mesh.matrixAutoUpdate = false;
    return flame;
  });
  rig.group.add(mesh, ...flames.map(({ mesh: fire }) => fire));

  const air = {
    out: 0, // how far the wings are out: 0 to 1
    goal: 0, // which of the two they are on their way to
    flying: false,
    landing: false, // on its way down to drive again
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, yawRate: 0, speed: 0, // pitch: up is +; roll: the left wing up is +
    velocity: new Vector3(),
    thrust: 0, // how hard the jets burn: about 1 at cruising speed
    flip: 0, // a roll, once round: from 1 to 0
    way: 1, // which way it rolls
    safe: 0, // seconds until a knock can hurt it again
  };
  const look = { yaw: 0, pitch: 0, idle: 0 }; // where it is told to go, and seconds since the view was last turned
  const glance = { at: new Vector3(), time: 0, long: 0, share: 0 }; // something worth turning the camera to: the nuke going off
  const result = { damage: 0, landed: false };
  const hit = { nx: 0, ny: 1, nz: 0, wall: null };
  const [forward, toward, middle, target, out, muzzle, there] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const spot = { x: 0, y: 0, z: 0 };
  let spin = 0;
  let time = 0;
  let jolt = 0;
  let kick = 0;

  // ---------------------------------------------------------------- the wings, in and out
  /** Each part where it is when the wings are this far out, 0 to 1, and the barrels turned this far. */
  function arrange(open, turned) {
    const u = [smooth(0, 0.42, open), smooth(0.28, 0.66, open), smooth(0.5, 0.86, open), smooth(0.82, 1, open)];
    const L = matrices;
    // The root comes straight out of the sill; the other pieces slide out of it along the leading edge.
    L[PART.root].makeRotationZ(DIHEDRAL).setPosition(ROOT).multiply(slide.makeTranslation(-(1 - u[0]) * 1.1, 0, 0));
    L[PART.mid].copy(L[PART.root]).multiply(slide.makeTranslation(-(1 - u[1]) * 0.97, 0, SWEEP * (1 - u[1]) * 0.97));
    L[PART.tip].copy(L[PART.mid]).multiply(slide.makeTranslation(-(1 - u[2]) * 0.9, 0, SWEEP * (1 - u[2]) * 0.9));
    L[PART.winglet].copy(L[PART.tip]).multiply(about(HINGE[0], HINGE[1], (1 - u[3]) * 1.75));
    L[PART.barrels].copy(L[PART.root]).multiply(about(GUN.x, GUN.y, turned));
    // The missiles ride on their pieces until they are fired.
    for (let i = 0; i < 2; i++) {
      if (shown[2 * i]) L[PART.missiles + i].copy(L[i]);
      else L[PART.missiles + i].makeScale(0, 0, 0);
    }
    // The right wing is the left one's mirror.
    for (let p = 0; p < SIDE; p++) {
      const right = matrices[SIDE + p];
      const missile = p - PART.missiles;
      if (missile >= 0 && !shown[1 + 2 * missile]) right.makeScale(0, 0, 0);
      else right.multiplyMatrices(MIRROR, missile >= 0 ? L[missile] : L[p]).multiply(MIRROR);
    }
  }
  /** Turning by angle about a line along z through x and y. */
  function about(x, y, angle) {
    return turn.makeTranslation(x, y, 0).multiply(back.makeRotationZ(angle)).multiply(slide.makeTranslation(-x, -y, 0));
  }

  /**
   * Once for each frame, flying or not. spin: how fast the gun's barrels turn, 0 to 1. reloaded:
   * whether the missiles on the wings are back.
   */
  function update(seconds, { spin: barrels = 0, reloaded = true } = {}) {
    time += seconds;
    air.out = air.goal > air.out ? Math.min(air.goal, air.out + seconds / UNFOLD) : Math.max(air.goal, air.out - seconds / FOLD);
    mesh.visible = air.out > 0.002;
    const burn = air.flying ? air.thrust : 0;
    for (const flame of flames) flame.mesh.visible = false;
    if (!mesh.visible) return;
    material.uniforms.power.value = 0.25 + 0.75 * Math.min(1, burn); // the jets glow as they burn
    spin += barrels * 40 * seconds;
    if (reloaded) shown.fill(true);
    arrange(air.out, spin);
    for (let i = 0; i < SIDE * 2; i++) poses.set(i, matrices[i]);
    if (burn < 0.02) return;
    flames.forEach((flame, side) => {
      flame.mesh.matrix.copy(matrices[SIDE * side]).multiply(slide.makeTranslation(side ? -NOZZLE.x : NOZZLE.x, NOZZLE.y, NOZZLE.z)).multiply(turn.makeRotationY(Math.PI));
      flame.set({ width: 0.11, length: 0.9 + 1.9 * burn, strength: Math.min(1.4, 0.25 + 0.75 * burn), torn: 0.3 + 0.2 * burn, time });
    });
  }

  // ---------------------------------------------------------------- in the air
  /** The wings are out: it leaves the ground from where the car is, as fast as it goes. view: which way the camera looks. */
  function takeOff({ x, y, z, heading, speed, view }) {
    Object.assign(air, { flying: true, landing: false, x, y, z, yaw: heading, pitch: 0, roll: 0, yawRate: 0, speed: Math.max(speed, AIR.least + 6), thrust: 0.4, flip: 0, safe: 0.6 });
    Object.assign(look, { yaw: view, pitch: 0.3, idle: 0 });
    rig.body.rotation.set(0, 0, 0); // no more leaning on its springs
    rig.body.position.set(0, 0, 0);
    place();
  }

  /** The view turns: from the mouse, a finger or the arrow keys. */
  function turnBy(across, up) {
    look.yaw -= across;
    look.pitch = clamp(look.pitch + up, -AIR.steep, AIR.steep);
    look.idle = 0;
  }

  /**
   * Flies on for this many seconds. want: what the hands want (hands.js). down: whether it is out
   * of action. Returns the damage it took from what it flew into, and whether it has landed.
   */
  function fly(seconds, want, { down = false } = {}) {
    result.damage = 0;
    result.landed = false;
    air.safe -= seconds;
    // Where to: the view, which A and D or the thumb turn too. Left alone, it levels out.
    if (!down) look.yaw -= want.right * 1.5 * seconds;
    look.idle = Math.abs(want.right) > 0.1 ? 0 : look.idle + seconds;
    if (look.idle > 2.5 && !air.landing) look.pitch *= Math.exp(-seconds * 0.4);
    // Near the edge of the city it is turned back in.
    const far = Math.hypot(air.x, air.z);
    if (far > EDGE - 70) look.yaw += angleTo(look.yaw, Math.atan2(-air.x, -air.z)) * Math.min(1, (far - EDGE + 70) / 50) * ease(seconds, 2);
    let climb = clamp(look.pitch, -AIR.steep, AIR.steep);
    let fast = want.fast ? AIR.boost : want.ahead >= 0 ? lerp(AIR.cruise, AIR.fast, want.ahead) : lerp(AIR.cruise, AIR.slow, -want.ahead);
    const ground = plan.ground(air.x, air.z);
    const high = air.y - ground;
    if (air.landing) {
      // Down at a slope, then levelling off just over the street.
      climb = high > 14 ? clamp(-high / 50, -0.55, -0.16) : lerp(-0.03, -0.16, high / 14);
      if (high < 70) fast = Math.min(fast, lerp(AIR.least + 4, 34, Math.min(1, high / 14))); // slower still for the last of it
      look.pitch += (air.pitch - look.pitch) * ease(seconds, 3);
    }
    if (down) [climb, fast] = [0.04, AIR.cruise];
    if (air.y > AIR.top) climb = Math.min(climb, -(air.y - AIR.top) / 40);

    // It turns after the view, leaning into the turn as far as the turn needs.
    const turning = clamp(angleTo(air.yaw, look.yaw) * 2.4, -AIR.turn, AIR.turn);
    air.yawRate += (turning - air.yawRate) * ease(seconds, 5);
    air.yaw += air.yawRate * seconds;
    air.pitch += clamp((climb - air.pitch) * 2.6, -AIR.climb, AIR.climb) * seconds;
    air.roll += (clamp(Math.atan((-air.yawRate * air.speed) / G) * 0.9, -AIR.bank, AIR.bank) - air.roll) * ease(seconds, 5);
    // The jets, and the climb or the dive, set its speed.
    air.speed = clamp(air.speed + (fast - air.speed) * ease(seconds, AIR.pick) - G * Math.sin(air.pitch) * 0.55 * seconds, AIR.least, AIR.most);
    air.thrust += ((down ? 0.4 : fast / AIR.cruise) - air.thrust) * ease(seconds, 4);
    if (want.jump && air.flip <= 0 && !down) Object.assign(air, { flip: 1, way: air.yawRate < -0.05 ? 1 : -1 });
    air.flip = Math.max(0, air.flip - seconds / AIR.roll);
    move(seconds, ground);
    place();
    return result;
  }

  /** On along its way, unless something is in the way: the ground, a roof or a wall. */
  function move(seconds, ground) {
    const [cp, sp] = [Math.cos(air.pitch), Math.sin(air.pitch)];
    forward.set(Math.sin(air.yaw) * cp, sp, Math.cos(air.yaw) * cp);
    air.velocity.copy(forward).multiplyScalar(air.speed);
    const step = air.speed * seconds;
    const free = plan.flight(air.x, air.y + 0.4, air.z, forward.x, forward.y, forward.z, step + AIR.clear, hit);
    const moved = clamp(free - AIR.clear, 0, step);
    air.x += forward.x * moved;
    air.y += forward.y * moved;
    air.z += forward.z * moved;
    if (free < step + AIR.clear && !(air.landing && !hit.wall && hit.ny > 0.5)) bump(free);
    // On the street, or over what it flies over.
    const floor = plan.floorAt(air.x, air.z, air.y + 1);
    if (air.landing && air.y - ground < 0.5 && floor - ground < 0.3) {
      air.y = ground;
      result.landed = true;
      return;
    }
    if (air.y < floor + 0.1) {
      const into = Math.max(0, -forward.y * air.speed);
      air.y = floor + 0.1;
      air.pitch = Math.max(air.pitch, 0.12);
      look.pitch = Math.max(look.pitch, 0.2);
      if (into > 3) hurt(4 + into * 1.3, into / 25);
    }
    // Its wings scrape what is at its sides.
    const edge = Math.hypot(air.x, air.z) > EDGE - 1;
    Object.assign(spot, { x: air.x, y: air.y, z: air.z });
    if (plan.keepOut(spot, AIR.wide, 1.4) && !edge) {
      [air.x, air.z] = [spot.x, spot.z];
      hurt(5, 0.25);
    }
  }

  /** What it flew into: off a roof or the ground it goes up again, off a wall it glances away, slower. free: how far ahead it was. */
  function bump(free) {
    if (hit.ny > 0.5) {
      const into = Math.max(0, -forward.y * air.speed);
      air.y += Math.max(0, AIR.clear - free) * 0.5;
      air.pitch = Math.max(air.pitch, 0.18);
      look.pitch = Math.max(look.pitch, 0.25);
      hurt(4 + into * 1.3, Math.min(1, 0.2 + into / 25));
      return;
    }
    if (hit.ny < -0.5) {
      air.pitch = Math.min(air.pitch, -0.1);
      look.pitch = Math.min(look.pitch, -0.1);
      hurt(6, 0.3);
      return;
    }
    const along = forward.x * hit.nx + forward.z * hit.nz; // how straight into it: -1 head on
    air.yaw = Math.atan2(forward.x - 2 * along * hit.nx, forward.z - 2 * along * hit.nz);
    Object.assign(look, { yaw: air.yaw, idle: 0 });
    air.yawRate = 0;
    air.speed = Math.max(AIR.least, air.speed * lerp(1, 0.55, -along));
    hurt(6 + -along * air.speed * 0.55, Math.min(1, 0.25 - along * 0.6));
  }

  function hurt(damage, strength) {
    knock(strength);
    if (air.safe > 0) return;
    air.safe = 0.35;
    result.damage += damage;
  }

  /** The car where the flight has got to. */
  function place() {
    rig.group.position.set(air.x, air.y, air.z);
    const flip = air.flip > 0 ? air.way * Math.PI * 2 * smooth(0, 1, 1 - air.flip) : 0;
    rig.group.rotation.set(-air.pitch, air.yaw, air.roll + flip);
  }

  /** Comes straight back to the ground: the wings in, at once. */
  function stow() {
    Object.assign(air, { out: 0, goal: 0, flying: false, landing: false, thrust: 0, flip: 0 });
    glance.long = 0;
    mesh.visible = false;
    for (const flame of flames) flame.mesh.visible = false;
    shown.fill(true);
  }

  // ---------------------------------------------------------------- the camera
  /**
   * Behind the car, along the way it is told to go, so it is seen turning to where the driver looks;
   * for a moment after the nuke has gone off, towards that, past the car.
   */
  function follow(seconds, camera) {
    const [cp, sp] = [Math.cos(look.pitch), Math.sin(look.pitch)];
    toward.set(Math.sin(look.yaw) * cp, sp, Math.cos(look.yaw) * cp);
    glance.share = 0;
    if (glance.long > 0) {
      glance.time += seconds;
      glance.share = smooth(0, 0.8, glance.time) * (1 - smooth(glance.long - 1, glance.long, glance.time));
      if (glance.time >= glance.long) glance.long = 0;
      there.subVectors(glance.at, rig.group.position);
      const level = Math.hypot(there.x, there.z);
      const pitch = clamp(Math.atan2(there.y, level), -0.75, 0.2); // not from straight above
      there.set((there.x / (level || 1)) * Math.cos(pitch), Math.sin(pitch), (there.z / (level || 1)) * Math.cos(pitch));
      toward.lerp(there, glance.share).normalize();
    }
    kick += ((air.speed > AIR.fast + 6 ? 1 : 0) - kick) * ease(seconds, kick < 1 ? 2.5 : 1.5);
    const away = 9.5 + air.speed * 0.03 + kick * 2;
    const { position } = rig.group;
    middle.set(position.x, position.y + 0.9, position.z);
    camera.position.copy(middle).addScaledVector(toward, -away);
    camera.position.y += 2.4;
    // In front of any wall between it and the car, and over the ground.
    out.subVectors(camera.position, middle);
    const length = out.length();
    out.divideScalar(length);
    const free = plan.flight(middle.x, middle.y, middle.z, out.x, out.y, out.z, length + 0.5) - 0.5;
    if (free < length) camera.position.copy(middle).addScaledVector(out, Math.max(1.5, free));
    camera.position.y = Math.max(camera.position.y, plan.floorAt(camera.position.x, camera.position.z, camera.position.y + 1) + 0.8);
    camera.up.set(0, 1, 0);
    camera.lookAt(target.copy(middle).addScaledVector(toward, 60));
    camera.rotateZ(air.roll * 0.15);
    camera.near = 0.1;
    camera.fov = lens(camera.aspect) + 8 + 10 * kick;
    jolt *= Math.exp(-seconds * 3.5);
    if (kick > 0.01 || jolt > 0.004) {
      const shake = kick * 0.003 + jolt * jolt * 0.03 + jolt * 0.004;
      camera.rotateX(shake * (Math.sin(time * 71) + Math.sin(time * 113)));
      camera.rotateY(shake * (Math.sin(time * 83) + Math.sin(time * 97)));
    }
    camera.updateProjectionMatrix();
  }
  /** Shaking after something heavy: strength 0 to 1. */
  const knock = (strength) => (jolt = Math.min(1, Math.max(jolt, strength)));
  /** The camera turns to see this for a few seconds, while the car flies on. */
  function watch(at, long = 3.4) {
    glance.at.copy(at);
    Object.assign(glance, { time: 0, long });
  }

  // ---------------------------------------------------------------- what fires from it
  /** A point on a part, in a wing's own space as seen on the left wing, in the world. */
  function onPart(part, local, into) {
    rig.group.updateMatrix();
    into.copy(local);
    if (part >= SIDE) into.x = -into.x;
    return into.applyMatrix4(matrices[part]).applyMatrix4(rig.group.matrix);
  }
  const mounts = {
    /** side: 0 the left, 1 the right. */
    gun: (side) => onPart(SIDE * side + PART.root, MUZZLE, muzzle),
    /** k: which missile of a salvo: the left and the right in turn, the inner pair first. out: the way it goes, a little down from the car's. */
    pod(k, way) {
      const [side, which] = [k % 2, (k >> 1) % 2];
      shown[side + 2 * which] = false;
      const pitch = air.pitch - 0.06;
      way.set(Math.sin(air.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(air.yaw) * Math.cos(pitch));
      return onPart(SIDE * side + PART.missiles + which, MISSILES[which], muzzle);
    },
    launcher() {
      rig.group.updateMatrix();
      return muzzle.copy(BAY).applyMatrix4(rig.group.matrix);
    },
    carry: air.velocity,
    drop: true,
  };

  return {
    air, look, forward, mesh, flames, mounts, update, takeOff, fly, follow, stow, knock, watch, turn: turnBy,
    get flying() { return air.flying; },
    /** Whether the camera is turned away from where the car goes. */
    get glancing() { return glance.share > 0.15; },
    /** How hard the jets burn, for their sound: 0 to about 2. */
    get thrust() { return air.flying ? air.thrust : 0; },
  };
}
