import { Euler, Group, MathUtils, Matrix4, Quaternion, Sphere, Vector3 } from 'three';
import { randomFrom } from '../../../three/random.js';
import { slowly } from '../../../lib/slowly.js';
import { FINISH, createKit, shading } from '../robot/kit.js';
import { reach } from '../robot/limbs.js';
import { createMachineMaterial } from '../robot/machine.js';
import { Poses, posed } from '../robot/pieces.js';
import { createSkeleton } from '../robot/skeleton.js';
import { EDGE } from './plan.js';
import { angleTo } from './shoulder.js';

// The machines that hold the city: hornets, which fly in circles round whoever comes and shoot,
// and striders, which walk on two legs with their knees bent back and fire their cannons in
// bursts. Each is one mesh, whose parts move as stiff pieces. They come from where they can't be
// seen, and more come as they fall.

const RAD = Math.PI / 180;
const { clamp, lerp } = MathUtils;
const between = (low, high) => low + Math.random() * (high - low);
const smooth = (t) => t * t * (3 - 2 * t);

/** How many of each at once, and how they fight. */
export const KINDS = {
  hornet: { most: 7, phone: 4, life: 30, every: 3.2, speed: 15, range: 85, damage: 4, bolt: 62, size: 0.42 },
  strider: { most: 3, phone: 2, life: 220, every: 8, speed: 4.2, range: 80, damage: 6, bolt: 70, size: 1.15 },
};
const COLOURS = { hornet: [3.4, 0.75, 0.32], strider: [3.6, 0.55, 0.28], shell: [3.2, 1.5, 0.4] };

// ---------------------------------------------------------------- what they look like
const PAINT = {
  hornet: { [FINISH.frame]: { color: '#3c3e41' }, [FINISH.armour]: { color: '#4b4139', wear: 0.6 }, [FINISH.accent]: { color: '#77706a', wear: 0.4 }, [FINISH.glow]: { color: '#ff4a22', glow: 7 } },
  strider: { [FINISH.frame]: { color: '#36393c' }, [FINISH.armour]: { color: '#3f3b37', wear: 0.65 }, [FINISH.accent]: { color: '#6b5d4c', wear: 0.5 }, [FINISH.glow]: { color: '#ff3d1c', glow: 7 } },
};

const H = { hull: 0, fanL: 1, fanR: 2, bladesL: 3, bladesR: 4, gun: 5, count: 6 };
const FAN = new Vector3(1.04, 0.02, -0.12);
const GUN = new Vector3(0, -0.36, 0.36);
const HORNET_MUZZLE = new Vector3(0, -0.06, 0.68);

function* buildHornet() {
  const k = createKit({ tile: 1.3 });
  const { frame, armour, accent, chrome, dark, glow } = FINISH;
  k.begin(H.hull);
  // A low, rounded hull with its nose to the front.
  k.within({ turn: [90, 0, 0] }, () => k.loft([[-0.8, 0.4, 0.28, 0.12], [-0.52, 0.84, 0.5, 0.2], [0.02, 0.98, 0.6, 0.24], [0.46, 0.8, 0.48, 0.2], [0.8, 0.42, 0.3, 0.13]], { finish: armour, bevel: 0.03 }));
  k.plate([[-0.2, -0.52], [-0.3, -0.1], [-0.24, 0.42], [0.24, 0.42], [0.3, -0.1], [0.2, -0.52]], 0.04, { at: [0, 0.29, 0.02], turn: [-90, 0, 0], bend: 0.05, finish: accent });
  k.drum(0.16, 0.1, { at: [0, 0, 0.83], turn: [90, 0, 0], finish: dark });
  k.turned([[0.12, 0], [0.11, 0.03], [0.07, 0.055], [0, 0.062]], { at: [0, 0, 0.87], turn: [90, 0, 0], finish: glow, sides: 18 });
  k.block([0.32, 0.14, 0.42], { at: [0, -0.28, 0.3], finish: frame });
  k.both(() => {
    k.block([0.58, 0.1, 0.24], { at: [0.72, 0.02, -0.12], finish: frame, taper: [1, 0.8] });
    k.vent(0.32, 0.12, 4, { at: [0.48, 0.02, -0.2], turn: [0, 90, 0] });
    k.drum(0.09, 0.16, { at: [0.2, 0.02, -0.84], turn: [90, 0, 0], finish: dark });
    k.turned([[0.07, 0], [0.06, 0.02], [0, 0.025]], { at: [0.2, 0.02, -0.93], turn: [-90, 0, 0], finish: glow, sides: 12 });
    k.box([0.015, 0.3, 0.015], { at: [0.16, 0.42, -0.42], turn: [-20, 0, 0], finish: chrome });
  });
  yield;
  // Two fans in rings, and the blades that spin in them.
  for (const [ring, blades] of [[H.fanL, H.bladesL], [H.fanR, H.bladesR]]) {
    k.begin(ring);
    k.turned([[0.38, 0.1], [0.38, -0.1], [0.43, -0.125], [0.475, -0.1], [0.49, 0], [0.475, 0.1], [0.43, 0.125], [0.38, 0.1]], { finish: armour, sides: 26 });
    k.drum(0.1, 0.16, { finish: dark, sides: 14 });
    for (let i = 0; i < 3; i++) {
      const a = i * 120 + 90;
      k.box([0.3, 0.03, 0.045], { at: [Math.cos(a * RAD) * 0.24, -0.05, Math.sin(a * RAD) * 0.24], turn: [0, -a, 0], finish: frame });
    }
    k.begin(blades);
    for (let i = 0; i < 5; i++) {
      const a = i * 72;
      k.box([0.3, 0.012, 0.075], { at: [Math.cos(a * RAD) * 0.2, 0.02, Math.sin(a * RAD) * 0.2], turn: [0, -a, 16], finish: chrome });
    }
  }
  // The gun under its nose.
  k.begin(H.gun);
  k.drum(0.12, 0.1, { finish: dark, sides: 14 });
  k.turned([[0.05, 0], [0.05, 0.42], [0.036, 0.46], [0.036, 0.58]], { at: [0, -0.06, 0.06], turn: [90, 0, 0], finish: frame, sides: 10 });
  k.turned([[0.03, 0], [0.03, 0.03], [0, 0.03]], { at: [0, -0.06, 0.64], turn: [90, 0, 0], finish: glow, sides: 10 });
  return k.build();
}

/** Joints of a strider: what each hangs on and where, upright. Pairs are written for the left. */
const STRIDE = {
  pelvis: [null, 0, 2.55, 0],
  body: ['pelvis', 0, 0.42, 0.05],
  gun: ['body', 1.18, 0.55, 0.25],
  hip: ['pelvis', 0.74, -0.08, 0],
  shin: ['hip', 0, -1.3, 0],
  foot: ['shin', 0, -1.38, 0],
};
const STRIDE_PAIRS = ['gun', 'hip', 'shin', 'foot'];
const ANKLE = 0.17; // how high the ankle is over the ground
const STRIDER_MUZZLE = new Vector3(0.16, 0.09, 2.36);

function* buildStrider(joints, random) {
  const k = createKit({ tile: 1.8 });
  const { frame, armour, accent, dark, glow } = FINISH;
  const one = (name, fn) => {
    k.begin(joints[name].index);
    fn();
  };
  const pair = (name, fn) => {
    for (const [side, mirror] of [['.L', false], ['.R', true]]) {
      k.begin(joints[name + side].index);
      k.within({ mirror }, fn);
    }
  };
  one('pelvis', () => {
    k.block([1.15, 0.5, 0.95], { at: [0, 0, -0.05], bevel: 0.06, taper: [1.08, 1], finish: frame });
    k.block([0.7, 0.3, 0.6], { at: [0, -0.34, -0.05], bevel: 0.05, taper: [0.8, 0.8], finish: dark });
    k.both(() => k.hinge(0.3, 0.26, { at: [0.62, -0.08, 0], bolts: 8 }));
    k.vent(0.5, 0.22, 5, { at: [0, 0, -0.53], turn: [0, 180, 0] });
  });
  one('body', () => {
    // A wide hull, narrower at the top, with a low head at the front and a slit that glows.
    k.loft([[0, 1.5, 1.6, 0.3, 0, -0.05], [0.42, 2.05, 1.95, 0.4, 0, 0.05], [0.95, 1.95, 1.75, 0.38, 0, 0], [1.3, 1.35, 1.25, 0.26, 0, -0.1]], { finish: armour, bevel: 0.05 });
    k.block([0.85, 0.44, 0.6], { at: [0, 0.78, 1.02], bevel: 0.05, taper: [0.85, 0.85], finish: frame });
    k.block([0.62, 0.07, 0.05], { at: [0, 0.83, 1.33], bevel: 0.01, finish: glow });
    k.plate([[-0.42, 0.18], [-0.46, -0.12], [-0.3, -0.24], [0.3, -0.24], [0.46, -0.12], [0.42, 0.18]], 0.06, { at: [0, 0.6, 1.3], bend: 0.08, finish: accent });
    k.plate([[-0.8, 0.3], [-0.9, -0.2], [-0.5, -0.4], [0.5, -0.4], [0.9, -0.2], [0.8, 0.3]], 0.07, { at: [0, 0.36, 0.97], turn: [-12, 0, 0], bend: 0.18, finish: armour });
    k.block([1.1, 0.7, 0.5], { at: [0, 0.7, -1.0], bevel: 0.05, finish: frame });
    k.vent(0.8, 0.4, 6, { at: [0, 0.7, -1.26], turn: [0, 180, 0] });
    k.both(() => {
      k.turned([[0.12, 0], [0.12, 0.8], [0.1, 0.85], [0.1, 0.95]], { at: [0.42, 1.0, -0.95], finish: dark, sides: 12 });
      k.hinge(0.24, 0.22, { at: [1.02, 0.55, 0.25] });
      k.plate([[-0.3, 0.3], [-0.34, -0.3], [0.3, -0.34], [0.36, 0.26]], 0.05, { at: [0.98, 0.5, -0.2], turn: [0, 90, 0], bend: 0.06, finish: accent });
      k.block([0.08, 0.06, 0.4], { at: [0.55, 1.33, 0.2], finish: glow });
    });
    k.clutter(1.1, 0.8, 22, random, { at: [0, 1.31, -0.1], turn: [-90, 0, 0] });
  });
  yield;
  pair('gun', () => {
    k.block([0.36, 0.42, 1.2], { at: [0.16, 0, 0.35], bevel: 0.04, taper: [0.9, 0.85], finish: frame });
    k.plate([[-0.55, 0.18], [-0.5, -0.2], [0.55, -0.2], [0.5, 0.2]], 0.04, { at: [0.35, 0, 0.35], turn: [0, 90, 0], finish: armour });
    for (const y of [0.09, -0.09]) {
      k.turned([[0.07, 0], [0.07, 1.15], [0.056, 1.2], [0.056, 1.48]], { at: [0.16, y, 0.85], turn: [90, 0, 0], sides: 12, finish: dark });
      k.turned([[0.05, 0], [0.05, 0.03], [0, 0.035]], { at: [0.16, y, 2.33], turn: [90, 0, 0], sides: 10, finish: glow });
    }
    k.vent(0.24, 0.3, 4, { at: [0.16, 0, -0.26], turn: [0, 180, 0] });
  });
  pair('hip', () => {
    k.loft([[-1.3, 0.26, 0.32, 0.06], [-0.9, 0.38, 0.48, 0.1], [-0.3, 0.42, 0.54, 0.1], [0.08, 0.3, 0.4, 0.08]], { finish: frame, bevel: 0.025 });
    k.plate([[-0.2, 0.36], [-0.24, -0.3], [0, -0.42], [0.24, -0.3], [0.2, 0.36]], 0.05, { at: [0, -0.62, 0.27], bend: 0.06, finish: armour });
  });
  pair('shin', () => {
    k.hinge(0.2, 0.42, { bolts: 6 });
    k.loft([[-1.38, 0.2, 0.24, 0.05], [-0.8, 0.28, 0.34, 0.07], [-0.15, 0.3, 0.38, 0.08]], { finish: frame, bevel: 0.022 });
    k.plate([[-0.14, 0.4], [-0.16, -0.36], [0.16, -0.36], [0.14, 0.4]], 0.045, { at: [0, -0.6, -0.2], turn: [0, 180, 0], bend: 0.04, finish: armour });
    k.pipe([[0.12, -0.1, 0.1], [0.16, -0.6, 0.14], [0.1, -1.2, 0.08]], 0.025, { rings: 10 });
  });
  pair('foot', () => {
    k.hinge(0.15, 0.3, { bolts: 5 });
    for (const a of [-28, 0, 28]) k.within({ turn: [0, a, 0] }, () => k.block([0.16, 0.12, 0.62], { at: [0, -0.1, 0.33], bevel: 0.025, taper: [0.8, 0.7], finish: frame }));
    k.block([0.16, 0.12, 0.42], { at: [0, -0.1, -0.24], bevel: 0.025, taper: [0.8, 0.7], finish: dark });
    k.block([0.36, 0.1, 0.36], { at: [0, -0.06, 0.02], bevel: 0.03, finish: accent });
  });
  return k.build();
}

// ---------------------------------------------------------------- all of them
/**
 * plan: the city. pictures: its surfaces. shots, blasts: see shots.js and blasts.js.
 * on.destroyed(kind): one fell. rest: see lib/slowly.js.
 */
export async function createFoes({ plan, pictures, phone = false, shots, blasts, on = {}, rest = async () => {} }) {
  const group = new Group();
  const textures = { skin: pictures.metal, relief: pictures.metalRelief };

  // Each kind is built once, and shaded where its parts are close together.
  const hornet = await slowly(buildHornet(), rest);
  const fans = [new Matrix4(), new Matrix4().makeTranslation(FAN.x, FAN.y, FAN.z), new Matrix4().makeTranslation(-FAN.x, FAN.y, FAN.z)];
  await slowly(shading(hornet, [fans[0], fans[1], fans[2], fans[1], fans[2], new Matrix4().makeTranslation(GUN.x, GUN.y, GUN.z)], [], 0.06), rest);
  const frame = createSkeleton(STRIDE, STRIDE_PAIRS);
  const strider = await slowly(buildStrider(frame.joints, randomFrom(311)), rest);
  await slowly(shading(strider, frame.list.map((joint) => joint.matrix), [], 0.09), rest);

  const all = [];
  for (const [kind, geometry, parts] of [['hornet', hornet, H.count], ['strider', strider, frame.list.length]]) {
    for (let i = 0; i < KINDS[kind][phone ? 'phone' : 'most']; i++) {
      const poses = new Poses(parts);
      const material = createMachineMaterial({ ...textures, palette: PAINT[kind] });
      const mesh = posed(geometry, material, poses);
      mesh.boundingSphere = new Sphere(new Vector3(), kind === 'hornet' ? 2.2 : 4.5);
      mesh.frustumCulled = true;
      mesh.castShadow = true;
      mesh.visible = false;
      group.add(mesh);
      const foe = { kind, mesh, material, poses, live: false, dead: false, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, seed: Math.random() * 100 };
      if (kind === 'strider') {
        const skeleton = createSkeleton(STRIDE, STRIDE_PAIRS);
        foe.skeleton = skeleton;
        foe.legs = ['L', 'R'].map((side) => ({
          side: side === 'L' ? 1 : -1, upper: skeleton.joints[`hip.${side}`], lower: skeleton.joints[`shin.${side}`], end: skeleton.joints[`foot.${side}`],
          at: new Vector3(), from: new Vector3(), to: new Vector3(), t: 1, landed: 0, target: new Vector3(),
        }));
      }
      all.push(foe);
    }
  }

  const spheres = []; // what shots can hit: see shots.js
  const [spot, way, eye, aim] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const [toward, aside, over] = [new Vector3(), new Vector3(), new Vector3()];
  const [world, matrix, back, part] = [new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()];
  const [turn, level] = [new Quaternion(), new Quaternion()];
  const e = new Euler(0, 0, 0, 'YXZ');
  const ONE = new Vector3(1, 1, 1);
  const BEND = new Vector3(0, 0, -1); // their knees point back
  const waiting = { hornet: 2, strider: 5 };
  let time = 0;
  let destroyed = 0;

  // ---------------------------------------------------------------- coming and going
  /** A place out of sight of the player, between near and far from them, in the city. */
  function hideout(player, near, far, ahead = null) {
    let best = null;
    for (let tries = 0; tries < 8; tries++) {
      const angle = ahead === null ? Math.random() * Math.PI * 2 : ahead + between(-0.9, 0.9);
      const r = between(near, far);
      spot.set(player.x + Math.sin(angle) * r, 0, player.z + Math.cos(angle) * r);
      const out = Math.hypot(spot.x, spot.z);
      if (out > EDGE - 30) spot.multiplyScalar((EDGE - 30) / out);
      spot.y = plan.ground(spot.x, spot.z);
      plan.keepOut(spot, 2.2, 6);
      spot.y = plan.ground(spot.x, spot.z);
      if (Math.hypot(spot.x - player.x, spot.z - player.z) < near * 0.7 && tries < 7) continue; // pulled in from the edge of the map
      const seen = plan.sees(eye.set(spot.x, spot.y + 4, spot.z), player);
      if (!seen || ahead !== null) return spot;
      best ??= spot.clone();
    }
    return best ?? spot;
  }

  function arrive(foe, where) {
    const stats = KINDS[foe.kind];
    Object.assign(foe, {
      live: true, dead: false, life: stats.life, x: where.x, y: where.y, z: where.z, vx: 0, vy: 0, vz: 0,
      heading: Math.random() * Math.PI * 2, sees: false, seeIn: Math.random() * 0.4, fireIn: between(1.5, 3), burst: 0, bursts: 0,
      flash: 0, smoke: 0, ring: foe.kind === 'hornet' ? between(17, 32) : between(30, 46), high: between(5, 10), way: Math.random() < 0.5 ? -1 : 1,
      wander: 0, stuck: 0, moved: 0, look: 0, pitch: 0, roll: 0, spin: 0, wreck: 0, gone: 0, blowIn: 0, aimPitch: 0, aimYaw: 0,
      hold: 0, darting: true, bearing: null,
    });
    if (foe.kind === 'hornet') foe.y = Math.max(where.y, plan.floorAt(where.x, where.z, 1e4)) + between(22, 32);
    else {
      for (const leg of foe.legs) {
        leg.at.set(foe.x + Math.cos(foe.heading) * 0.95 * leg.side, foe.y, foe.z - Math.sin(foe.heading) * 0.95 * leg.side);
        leg.t = 1;
      }
    }
    foe.material.uniforms.power.value = 1;
    foe.material.uniforms.flash.value = 0;
    foe.mesh.visible = true;
  }

  /** The first of them, ahead of where the player looks, so that there is something to see. */
  function begin(player, yaw) {
    clear();
    let n = 0;
    for (const foe of all) {
      if (foe.kind === 'hornet' && n < 3) arrive(foe, hideout(player, 95, 140, yaw + (n++ - 1) * 0.35));
    }
    const walker = all.find((foe) => foe.kind === 'strider');
    if (walker) arrive(walker, hideout(player, 115, 145, yaw));
    Object.assign(waiting, { hornet: 4, strider: 9 });
  }

  /** How many of a kind may fight at once: more, the more of them have been destroyed. */
  function allowed(kind) {
    let pool = 0;
    for (const foe of all) if (foe.kind === kind) pool++;
    return Math.min(pool, kind === 'hornet' ? 3 + Math.floor(destroyed / 4) : 1 + Math.floor(destroyed / 7));
  }

  /** More come, a while after one has gone, while there are fewer than there may be. */
  function reinforce(seconds, player) {
    for (const kind of ['hornet', 'strider']) {
      let fighting = 0;
      for (const foe of all) if (foe.kind === kind && foe.live && !foe.dead) fighting++;
      if (fighting >= allowed(kind)) {
        waiting[kind] = Math.max(waiting[kind], KINDS[kind].every);
        continue;
      }
      waiting[kind] -= seconds;
      if (waiting[kind] > 0) continue;
      waiting[kind] = KINDS[kind].every * between(0.8, 1.3);
      const free = all.find((foe) => foe.kind === kind && !foe.live);
      if (free) arrive(free, kind === 'hornet' ? hideout(player, 120, 210) : hideout(player, 110, 170));
    }
  }

  function clear() {
    for (const foe of all) {
      foe.live = false;
      foe.mesh.visible = false;
    }
    spheres.length = 0;
  }

  // ---------------------------------------------------------------- being hit
  /** damage at a place. Returns 'destroyed', 'hit' or null. */
  function hit(foe, damage) {
    if (!foe.live || foe.dead) return null;
    foe.life -= damage;
    foe.flash = Math.max(foe.flash, 0.2);
    foe.sees = true; // it knows where it came from
    foe.seeIn = 1;
    if (foe.life > 0) return 'hit';
    destroyed++;
    foe.dead = true;
    if (foe.kind === 'hornet') {
      blasts.explode(spot.set(foe.x, foe.y, foe.z), KINDS.hornet.size);
      foe.live = false;
      foe.mesh.visible = false;
    } else {
      blasts.explode(spot.set(foe.x, foe.y + 3.6, foe.z), KINDS.strider.size);
      foe.blowIn = 0.4;
      foe.wreck = 0;
      foe.material.uniforms.power.value = 0;
    }
    on.destroyed?.(foe.kind, foe);
    return 'destroyed';
  }

  // ---------------------------------------------------------------- once for each frame
  /** player: { x, y, z } of the middle of it, vx and vz, and alive. */
  function update(seconds, player) {
    time += seconds;
    reinforce(seconds, player);
    spheres.length = 0;
    for (const foe of all) {
      if (!foe.live) continue;
      const far = Math.hypot(foe.x - player.x, foe.z - player.z);
      if (far > 330 && !foe.dead) {
        // Too far behind to matter: it comes again somewhere nearer.
        foe.live = false;
        foe.mesh.visible = false;
        continue;
      }
      foe.flash *= Math.exp(-seconds * 20);
      foe.material.uniforms.flash.value = foe.flash;
      if (foe.kind === 'hornet') fly(foe, seconds, player, far);
      else walk(foe, seconds, player, far);
      if (!foe.dead) {
        // A damaged machine smokes.
        foe.smoke -= seconds;
        if (foe.life < KINDS[foe.kind].life * 0.4 && foe.smoke < 0) {
          foe.smoke = 0.12;
          const top = foe.kind === 'hornet' ? 0.2 : 4.2;
          blasts.smoke(spot.set(foe.x, foe.y + top, foe.z));
        }
      }
    }
  }

  function seeing(foe, seconds, player, far, high) {
    foe.seeIn -= seconds;
    if (foe.seeIn > 0) return foe.sees;
    foe.seeIn = between(0.3, 0.5);
    foe.sees = player.alive && far < KINDS[foe.kind].range * 1.4 && plan.sees(eye.set(foe.x, foe.y + high, foe.z), player);
    return foe.sees;
  }

  /** Shoots from a muzzle at the player, a little off. */
  /**
   * A shot at where the player will be, if it goes on as it is going, more or less: miss is how far
   * off it may go, in metres, at the player. Not every shot hits something that stands still.
   */
  function shoot(foe, from, player, { speed, damage, colour, splash = 0, wide = 0.15, long = 2.6, miss = 1.5 }) {
    const flying = Math.hypot(player.x - from.x, player.y - from.y, player.z - from.z) / speed;
    aim.set(player.x + player.vx * flying * 0.6, player.y, player.z + player.vz * flying * 0.6);
    toward.subVectors(aim, from).normalize();
    aside.set(toward.z, 0, -toward.x).normalize();
    over.crossVectors(aside, toward);
    const [angle, off] = [Math.random() * Math.PI * 2, miss * Math.sqrt(Math.random())];
    aim.addScaledVector(aside, Math.cos(angle) * off).addScaledVector(over, Math.sin(angle) * off * 0.7).sub(from);
    shots.fire({ from, way: aim.normalize(), speed, side: 1, damage, splash, range: 260, long, wide, colour });
    on.fired?.(foe, from);
  }

  // ---------------------------------------------------------------- hornets
  function fly(foe, seconds, player, far) {
    const stats = KINDS.hornet;
    const sees = seeing(foe, seconds, player, far, 0);
    // Round the player, at its own distance and height: it holds a place for a while, firing, then
    // darts to another. Until it sees the player, it comes closer.
    const here = Math.atan2(foe.x - player.x, foe.z - player.z);
    foe.hold -= seconds;
    if (foe.bearing === null || (foe.hold <= 0 && !foe.darting)) {
      if (Math.random() < 0.3) foe.way = -foe.way;
      foe.bearing = here + foe.way * between(0.6, 1.3);
      foe.darting = true;
    }
    const bearing = sees ? foe.bearing : here + foe.way * 0.3;
    const ring = sees ? foe.ring : Math.min(foe.ring, 14);
    const [tx, tz] = [player.x + Math.sin(bearing) * ring, player.z + Math.cos(bearing) * ring];
    const ty = Math.max(player.y + foe.high, plan.floorAt(tx, tz, player.y + foe.high) + 3.5) + Math.sin(time * 1.7 + foe.seed) * 0.6;
    way.set(tx - foe.x, ty - foe.y, tz - foe.z);
    if (foe.darting && way.length() < 4) {
      foe.darting = false;
      foe.hold = between(2.2, 4.2);
    }
    const want = Math.min(foe.darting || !sees ? stats.speed : 6, way.length() * 0.8);
    way.normalize().multiplyScalar(want);
    // Over what is in the way.
    const fast = Math.hypot(foe.vx, foe.vy, foe.vz);
    if (fast > 1) {
      const free = plan.flight(foe.x, foe.y, foe.z, foe.vx / fast, foe.vy / fast, foe.vz / fast, 12);
      if (free < 12) {
        way.y += 14 * (1 - free / 12);
        way.x *= 0.5;
        way.z *= 0.5;
      }
    }
    const share = 1 - Math.exp(-seconds * 2.6);
    const [ax, az] = [(way.x - foe.vx) * share, (way.z - foe.vz) * share];
    foe.vx += ax;
    foe.vy += (way.y - foe.vy) * share;
    foe.vz += az;
    foe.x += foe.vx * seconds;
    foe.y += foe.vy * seconds;
    foe.z += foe.vz * seconds;
    spot.set(foe.x, foe.y - 0.5, foe.z);
    if (plan.keepOut(spot, 1.3, 1.2)) [foe.x, foe.z] = [spot.x, spot.z];
    foe.y = Math.max(foe.y, plan.floorAt(foe.x, foe.z, foe.y) + 1.4);
    // It faces the player once it has seen them, and leans into its turns.
    const facing = sees ? Math.atan2(player.x - foe.x, player.z - foe.z) : Math.atan2(foe.vx, foe.vz);
    foe.heading += angleTo(foe.heading, facing) * (1 - Math.exp(-seconds * 3));
    const [s, c] = [Math.sin(foe.heading), Math.cos(foe.heading)];
    const ahead = s * foe.vx + c * foe.vz;
    const across = c * foe.vx - s * foe.vz;
    foe.pitch += (clamp(ahead * 0.035, -0.5, 0.5) - foe.pitch) * share;
    foe.roll += (clamp(-across * 0.045, -0.6, 0.6) - foe.roll) * share;
    foe.spin += seconds * 55;
    if (foe.dead) return;

    // The gun turns to the player.
    poseHornet(foe);
    spot.copy(GUN).applyMatrix4(world);
    foe.aimYaw = clamp(angleTo(foe.heading, Math.atan2(player.x - spot.x, player.z - spot.z)), -1.2, 1.2);
    foe.aimPitch = clamp(Math.atan2(player.y - spot.y, Math.hypot(player.x - spot.x, player.z - spot.z)) + foe.pitch, -1.2, 0.5);
    poseHornet(foe);
    foe.fireIn -= seconds;
    if (sees && far < stats.range && foe.fireIn < 0) {
      foe.fireIn = between(1.2, 2.1);
      shoot(foe, spot.copy(HORNET_MUZZLE).applyMatrix4(part), player, { speed: stats.bolt, damage: stats.damage, colour: COLOURS.hornet, miss: 1.3 + far * 0.045 });
    }
    spheres.push({ x: foe.x, y: foe.y, z: foe.z, r: 1.45, side: 1, what: foe }); // its fans' width, and a little: fair to a quick shot
  }

  function poseHornet(foe) {
    world.compose(spot.set(foe.x, foe.y, foe.z), turn.setFromEuler(e.set(foe.pitch, foe.heading, foe.roll)), ONE);
    foe.poses.set(H.hull, world);
    for (const [ring, blades, x] of [[H.fanL, H.bladesL, FAN.x], [H.fanR, H.bladesR, -FAN.x]]) {
      matrix.compose(spot.set(x, FAN.y, FAN.z), turn.setFromEuler(e.set(-foe.pitch * 0.6, 0, 0)), ONE).premultiply(world);
      foe.poses.set(ring, matrix);
      part.makeRotationY(foe.spin * (x > 0 ? 1 : -1)).premultiply(matrix);
      foe.poses.set(blades, part);
    }
    part.compose(GUN, turn.setFromEuler(e.set(-foe.aimPitch, foe.aimYaw, 0)), ONE).premultiply(world);
    foe.poses.set(H.gun, part);
    foe.mesh.boundingSphere.center.set(foe.x, foe.y, foe.z);
  }

  // ---------------------------------------------------------------- striders
  function walk(foe, seconds, player, far) {
    const stats = KINDS.strider;
    if (foe.dead) return fall(foe, seconds);
    const sees = seeing(foe, seconds, player, far, 3.8);
    const toward = Math.atan2(player.x - foe.x, player.z - foe.z);
    // Closer while it can't see them or is too far; back a little when too near; else to the side.
    let [go, speed] = [toward, stats.speed];
    if (sees && far < foe.ring + 6) {
      if (far < foe.ring - 12) [go, speed] = [toward + Math.PI, 1.6];
      else [go, speed] = [toward + foe.way * Math.PI * 0.5, 1.1];
    }
    foe.wander -= seconds;
    if (foe.wander > 0) [go, speed] = [foe.detour, stats.speed];
    if (foe.wander < -5 && Math.random() < seconds * 0.15) foe.way = -foe.way;
    // Stuck against a wall: round it for a while.
    foe.stuck += seconds;
    if (foe.stuck > 2) {
      if (foe.moved < 0.6 && speed > 2) {
        foe.detour = go + (Math.random() < 0.5 ? -1.3 : 1.3);
        foe.wander = 2.5;
      }
      foe.stuck = 0;
      foe.moved = 0;
    }
    const facing = speed > 1.5 ? go : toward;
    foe.heading += clamp(angleTo(foe.heading, facing), -1.2 * seconds, 1.2 * seconds);
    const lined = Math.max(0, Math.cos(angleTo(foe.heading, go)));
    const share = 1 - Math.exp(-seconds * 2);
    foe.vx += (Math.sin(go) * speed * lined - foe.vx) * share;
    foe.vz += (Math.cos(go) * speed * lined - foe.vz) * share;
    const [x, z] = [foe.x, foe.z];
    spot.set(foe.x + foe.vx * seconds, foe.y, foe.z + foe.vz * seconds);
    plan.keepOut(spot, 1.7, 4.4);
    [foe.x, foe.z] = [spot.x, spot.z];
    foe.moved += Math.hypot(foe.x - x, foe.z - z);
    step(foe, seconds);
    // Its body and guns turn to the player.
    foe.look += (clamp(angleTo(foe.heading, toward), -1.4, 1.4) - foe.look) * (1 - Math.exp(-seconds * 3));
    foe.aimPitch += (clamp(Math.atan2(player.y - (foe.y + 3.5), far), -0.5, 0.6) - foe.aimPitch) * (1 - Math.exp(-seconds * 3));
    poseStrider(foe, 0);

    foe.fireIn -= seconds;
    if (sees && far < stats.range && foe.fireIn < 0) {
      const heavy = foe.burst === 0 && foe.bursts % 3 === 2;
      const side = foe.burst % 2 ? 'R' : 'L';
      const joint = foe.skeleton.joints[`gun.${side}`];
      spot.set(STRIDER_MUZZLE.x * (side === 'L' ? 1 : -1), STRIDER_MUZZLE.y * (foe.burst % 4 < 2 ? 1 : -1), STRIDER_MUZZLE.z).applyMatrix4(joint.matrix).applyMatrix4(world);
      if (heavy) {
        shoot(foe, spot, player, { speed: 34, damage: 14, splash: 4.5, colour: COLOURS.shell, wide: 0.38, long: 1.2, miss: 1.8 + far * 0.05 });
        foe.burst = 0;
        foe.bursts++;
        foe.fireIn = between(2.6, 3.6);
      } else {
        shoot(foe, spot, player, { speed: stats.bolt, damage: stats.damage, colour: COLOURS.strider, wide: 0.17, long: 3.2, miss: 1.1 + far * 0.035 });
        foe.burst++;
        foe.fireIn = 0.14;
        if (foe.burst >= 4) {
          foe.burst = 0;
          foe.bursts++;
          foe.fireIn = between(2.2, 3.2);
        }
      }
    }
    spheres.push({ x: foe.x, y: foe.y + 3.75, z: foe.z, r: 1.45, side: 1, what: foe }, { x: foe.x, y: foe.y + 2.45, z: foe.z, r: 0.95, side: 1, what: foe });
  }

  /** Its feet: one steps while the other stands, when it has got too far from where it should be. */
  function step(foe, seconds) {
    const [s, c] = [Math.sin(foe.heading), Math.cos(foe.heading)];
    let worst = null;
    let gap = 0;
    for (const leg of foe.legs) {
      leg.landed += seconds;
      if (leg.t < 1) {
        leg.t = Math.min(1, leg.t + seconds / 0.44);
        const u = smooth(leg.t);
        leg.at.lerpVectors(leg.from, leg.to, u);
        leg.at.y += Math.sin(Math.PI * leg.t) * 0.55;
        if (leg.t === 1) {
          leg.landed = 0;
          on.stomp?.(foe, leg.at);
        }
        continue;
      }
      // Where it should stand: beside the body, a little ahead of where it is going.
      leg.target.set(foe.x + c * 0.95 * leg.side + foe.vx * 0.42, 0, foe.z - s * 0.95 * leg.side + foe.vz * 0.42);
      const off = Math.hypot(leg.target.x - leg.at.x, leg.target.z - leg.at.z);
      if (off > gap) [gap, worst] = [off, leg];
    }
    const other = foe.legs.find((leg) => leg !== worst);
    if (worst && gap > 0.75 && other.t === 1 && other.landed > 0.12) {
      worst.from.copy(worst.at);
      worst.to.copy(worst.target);
      worst.to.x += foe.vx * 0.2;
      worst.to.z += foe.vz * 0.2;
      worst.to.y = plan.floorAt(worst.to.x, worst.to.z, foe.y + 1);
      worst.t = 0;
    }
    const ground = (foe.legs[0].at.y + foe.legs[1].at.y - Math.max(...foe.legs.map((leg) => (leg.t < 1 ? Math.sin(Math.PI * leg.t) * 0.55 : 0)))) * 0.5;
    foe.y += (ground - foe.y) * (1 - Math.exp(-seconds * 8));
  }

  /** After it is destroyed: a second blast, then it sinks to its knees and burns, and at last goes. */
  function fall(foe, seconds) {
    foe.wreck += seconds;
    if (foe.blowIn > 0) {
      foe.blowIn -= seconds;
      if (foe.blowIn <= 0) {
        blasts.explode(spot.set(foe.x, foe.y + 1.8, foe.z), 0.6);
        blasts.burn(spot.set(foe.x, foe.y + 2.1, foe.z), 26, 1.3); // out of the top of its body, once it is down
      }
    }
    for (const leg of foe.legs) {
      if (leg.t < 1) {
        leg.t = 1;
        leg.at.y = plan.floorAt(leg.at.x, leg.at.z, foe.y + 1);
      }
    }
    poseStrider(foe, smooth(Math.min(1, foe.wreck / 0.9)));
    if (foe.wreck > 26) {
      foe.gone += seconds;
      if (foe.gone > 3) {
        foe.live = false;
        foe.mesh.visible = false;
      }
    }
  }

  /** down: 0 standing, 1 a wreck on its knees. */
  function poseStrider(foe, down) {
    const { joints, list, update: settle } = foe.skeleton;
    const sink = foe.gone * 0.6;
    world.compose(spot.set(foe.x, foe.y - sink, foe.z), turn.setFromAxisAngle(eye.set(0, 1, 0), foe.heading), ONE);
    back.copy(world).invert();
    const bob = foe.legs.some((leg) => leg.t < 1) ? Math.sin(Math.PI * Math.max(...foe.legs.map((leg) => (leg.t < 1 ? leg.t : 0)))) * 0.08 : 0;
    joints.pelvis.position.set(0, lerp(STRIDE.pelvis[2] - 0.12 - bob, 1.05, down), lerp(0, -0.35, down));
    joints.pelvis.turn.setFromEuler(e.set(lerp(0, 0.38, down), 0, lerp(Math.sin(time * 2.6 + foe.seed) * 0.02, 0.22 * foe.way, down)));
    joints.body.turn.setFromEuler(e.set(lerp(0, 0.3, down), foe.look * (1 - down), 0));
    for (const side of ['L', 'R']) joints[`gun.${side}`].turn.setFromEuler(e.set(lerp(-foe.aimPitch, 0.7, down), 0, 0));
    joints.pelvis.matrix.compose(joints.pelvis.position, joints.pelvis.turn, ONE);
    for (const leg of foe.legs) {
      spot.copy(leg.at).setY(leg.at.y + ANKLE - sink).applyMatrix4(back);
      reach(leg, spot, BEND, joints.pelvis.matrix);
      // The foot flat, or its toes down while it is in the air.
      matrix.compose(leg.upper.position, leg.upper.turn, ONE).premultiply(joints.pelvis.matrix);
      matrix.multiply(part.compose(leg.lower.position, leg.lower.turn, ONE));
      level.setFromEuler(e.set(leg.t < 1 ? Math.sin(Math.PI * leg.t) * 0.5 : 0, 0, 0));
      leg.end.turn.setFromRotationMatrix(part.extractRotation(matrix)).invert().multiply(level);
    }
    settle();
    for (const joint of list) foe.poses.set(joint.index, matrix.multiplyMatrices(world, joint.matrix));
    foe.mesh.boundingSphere.center.set(foe.x, foe.y + 2.4, foe.z);
  }

  const pushed = { x: 0, z: 0 };
  /** Keeps something round out of the striders: moves spot, and returns the way it was pushed, or null. */
  function push(spot, radius) {
    let moved = null;
    for (const foe of all) {
      if (!foe.live || foe.kind !== 'strider' || spot.y > foe.y + 4.4) continue;
      const [dx, dz] = [spot.x - foe.x, spot.z - foe.z];
      const far = Math.hypot(dx, dz);
      const least = radius + 1.4;
      if (far >= least || far < 1e-4) continue;
      spot.x = foe.x + (dx / far) * least;
      spot.z = foe.z + (dz / far) * least;
      moved = Object.assign(pushed, { x: dx / far, z: dz / far });
    }
    return moved;
  }

  return {
    group, all, spheres, update, hit, begin, clear, push,
    get destroyed() { return destroyed; },
  };
}
