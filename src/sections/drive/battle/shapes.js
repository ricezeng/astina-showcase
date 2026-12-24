import { Vector3 } from 'three';
import { FINISH, createKit } from '../robot/kit.js';

// What the machines that hold the city look like: hornets, small drones on two fans; striders,
// which walk on two legs with their knees bent back (titans are striders, much bigger); crawlers,
// low and quick on four legs, which carry a charge to where the player is; and gunships, heavy
// drones on four fans with rockets under their wings. Each is built once, out of stiff parts
// that move: see robot/kit.js and robot/pieces.js. Metres, noses to +z.

const RAD = Math.PI / 180;

// ---------------------------------------------------------------- hornets
export const H = { hull: 0, fanL: 1, fanR: 2, bladesL: 3, bladesR: 4, gun: 5, count: 6 };
export const FAN = new Vector3(1.04, 0.02, -0.12);
export const GUN = new Vector3(0, -0.36, 0.36);
export const HORNET_MUZZLE = new Vector3(0, -0.06, 0.68);

export function* buildHornet() {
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

// ---------------------------------------------------------------- striders
/** Joints of a strider: what each hangs on and where, upright. Pairs are written for the left. */
export const STRIDE = {
  pelvis: [null, 0, 2.55, 0],
  body: ['pelvis', 0, 0.42, 0.05],
  gun: ['body', 1.18, 0.55, 0.25],
  hip: ['pelvis', 0.74, -0.08, 0],
  shin: ['hip', 0, -1.3, 0],
  foot: ['shin', 0, -1.38, 0],
};
export const STRIDE_PAIRS = ['gun', 'hip', 'shin', 'foot'];
export const ANKLE = 0.17; // how high the ankle is over the ground
export const STRIDER_MUZZLE = new Vector3(0.16, 0.09, 2.36);

export function* buildStrider(joints, random) {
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

// ---------------------------------------------------------------- crawlers
/** Its parts: the body, then four thighs and four shins, in the order of HIPS. */
export const C = { body: 0, thigh: 1, shin: 5, count: 9 };
/** Where its legs hang on the body: front left, front right, back left, back right. */
export const HIPS = [[0.5, 0.02, 0.55], [-0.5, 0.02, 0.55], [0.54, 0.02, -0.5], [-0.54, 0.02, -0.5]];
export const THIGH = 0.75; // metres from a hip to its knee
export const SHIN = 1.0; // from a knee to the foot
export const RIDE = 0.85; // how high the middle of its body goes over the ground

export function* buildCrawler() {
  const k = createKit({ tile: 1.1 });
  const { frame, armour, accent, chrome, dark, glow } = FINISH;
  k.begin(C.body);
  // A low shell, a head with one long eye, and under it the charge it carries.
  k.loft([[-0.2, 1.0, 1.45, 0.12], [0, 1.18, 1.6, 0.18], [0.16, 1.02, 1.36, 0.16], [0.26, 0.62, 0.86, 0.12]], { finish: armour, bevel: 0.03 });
  k.plate([[-0.26, 0.36], [-0.3, -0.36], [0.3, -0.36], [0.26, 0.36]], 0.04, { at: [0, 0.27, -0.06], turn: [-90, 0, 0], bend: 0.04, finish: accent });
  k.drum(0.34, 0.2, { at: [0, -0.3, -0.05], sides: 18, finish: dark });
  k.drum(0.36, 0.05, { at: [0, -0.3, -0.05], sides: 18, finish: glow });
  k.block([0.52, 0.2, 0.26], { at: [0, 0.02, 0.8], bevel: 0.03, taper: [0.9, 0.85], finish: frame });
  k.block([0.38, 0.05, 0.03], { at: [0, 0.05, 0.935], bevel: 0.01, finish: glow });
  k.both(() => {
    k.block([0.06, 0.06, 0.3], { at: [0.2, -0.1, 0.98], turn: [0, -12, 0], bevel: 0.01, finish: dark });
    k.hinge(0.11, 0.14, { at: [0.5, 0.02, 0.55] });
    k.hinge(0.11, 0.14, { at: [0.54, 0.02, -0.5] });
    k.box([0.012, 0.36, 0.012], { at: [0.25, 0.42, -0.45], turn: [-15, 0, 0], finish: chrome });
    k.vent(0.34, 0.12, 3, { at: [0.5, 0.08, 0], turn: [0, 90, 0], deep: 0.03 });
  });
  yield;
  for (let leg = 0; leg < 4; leg++) {
    const mirror = HIPS[leg][0] < 0;
    k.begin(C.thigh + leg);
    k.within({ mirror }, () => {
      k.within({ turn: [0, 0, -90] }, () => k.loft([[0, 0.2, 0.22, 0.05], [0.4, 0.24, 0.26, 0.06], [0.75, 0.16, 0.18, 0.04]], { finish: frame, bevel: 0.02 }));
      k.block([0.5, 0.05, 0.2], { at: [0.38, 0.13, 0], bevel: 0.012, finish: armour });
      k.drum(0.1, 0.2, { at: [THIGH, 0, 0], turn: [90, 0, 0], finish: dark, sides: 12 });
    });
    k.begin(C.shin + leg);
    k.within({ mirror }, () => {
      k.loft([[-SHIN, 0.06, 0.08, 0.02], [-0.7, 0.14, 0.16, 0.04], [-0.2, 0.18, 0.2, 0.05], [0.06, 0.14, 0.16, 0.04]], { finish: armour, bevel: 0.015 });
      k.block([0.08, 0.14, 0.08], { at: [0, -SHIN - 0.02, 0.04], bevel: 0.01, taper: [0.5, 0.5], finish: dark });
      k.pipe([[0.08, -0.05, 0.06], [0.11, -0.4, 0.08], [0.06, -0.75, 0.05]], 0.016, { rings: 6 });
    });
  }
  return k.build();
}

// ---------------------------------------------------------------- gunships
/** Its parts: the hull, four fan rings, the blades in each, and the gun under its nose. */
export const G = { hull: 0, fan: 1, blades: 5, gun: 9, count: 10 };
export const ROTORS = [new Vector3(2.6, 0.16, 1.2), new Vector3(-2.6, 0.16, 1.2), new Vector3(2.6, 0.16, -1.4), new Vector3(-2.6, 0.16, -1.4)];
export const GUNSHIP_GUN = new Vector3(0, -0.55, 1.75);
export const GUNSHIP_MUZZLE = new Vector3(0, -0.05, 1.05); // in the gun's space
export const PODS = [new Vector3(1.05, -0.34, 0.86), new Vector3(-1.05, -0.34, 0.86)]; // where its rockets leave, in the hull's

export function* buildGunship() {
  const k = createKit({ tile: 1.6 });
  const { frame, armour, accent, chrome, dark, glow } = FINISH;
  k.begin(G.hull);
  // A long body with a visor at the front, fins at the back, and wings that hold the fans and the rockets.
  k.within({ turn: [90, 0, 0] }, () => k.loft([[-2.5, 0.46, 0.5, 0.14], [-1.7, 0.9, 0.82, 0.22], [-0.4, 1.3, 1.1, 0.3], [1.0, 1.24, 1.02, 0.28], [1.9, 0.82, 0.7, 0.2], [2.4, 0.36, 0.34, 0.1]], { finish: armour, bevel: 0.04 }));
  k.block([0.62, 0.09, 0.3], { at: [0, 0.3, 1.72], turn: [-25, 0, 0], bevel: 0.02, finish: glow });
  k.block([0.3, 0.28, 2.4], { at: [0, 0.6, -0.2], bevel: 0.04, taper: [0.7, 0.8], finish: frame });
  k.plate([[-0.36, 0.5], [-0.42, -0.5], [0.42, -0.5], [0.36, 0.5]], 0.05, { at: [0, 0.56, 0.7], turn: [-90, 0, 0], bend: 0.1, finish: accent });
  k.vent(0.5, 0.26, 5, { at: [0, 0.1, -2.42], turn: [0, 180, 0] });
  k.both(() => {
    k.block([0.08, 0.7, 0.7], { at: [0.28, 0.62, -2.0], turn: [0, 0, 20], bevel: 0.02, taper: [1, 0.6], finish: armour });
    k.block([1.6, 0.14, 0.8], { at: [1.15, 0.1, -0.1], bevel: 0.03, taper: [1, 0.8], finish: frame });
    k.block([0.22, 0.18, 3.0], { at: [1.85, 0.14, -0.1], bevel: 0.03, finish: frame });
    for (const z of [1.2, -1.4]) k.block([0.75, 0.1, 0.14], { at: [2.22, 0.16, z], bevel: 0.02, finish: frame });
    k.block([0.4, 0.36, 1.3], { at: [1.05, -0.34, 0.2], bevel: 0.04, finish: dark });
    for (const [dx, dy] of [[-0.09, -0.08], [0.09, -0.08], [-0.09, 0.08], [0.09, 0.08]]) k.drum(0.06, 0.05, { at: [1.05 + dx, -0.34 + dy, 0.85], turn: [90, 0, 0], finish: glow, sides: 10 });
    k.block([0.06, 0.05, 0.9], { at: [0.66, 0.02, 0.2], bevel: 0.01, finish: glow });
  });
  yield;
  const ring = [[0.59, 0.155], [0.59, -0.155], [0.67, -0.19], [0.74, -0.155], [0.76, 0], [0.74, 0.155], [0.67, 0.19], [0.59, 0.155]];
  for (let i = 0; i < 4; i++) {
    k.begin(G.fan + i);
    k.turned(ring, { finish: armour, sides: 30 });
    k.drum(0.15, 0.24, { finish: dark, sides: 14 });
    for (let s = 0; s < 3; s++) {
      const a = s * 120 + 90;
      k.box([0.46, 0.04, 0.07], { at: [Math.cos(a * RAD) * 0.37, -0.08, Math.sin(a * RAD) * 0.37], turn: [0, -a, 0], finish: frame });
    }
    k.begin(G.blades + i);
    for (let b = 0; b < 6; b++) {
      const a = b * 60;
      k.box([0.46, 0.016, 0.11], { at: [Math.cos(a * RAD) * 0.31, 0.02, Math.sin(a * RAD) * 0.31], turn: [0, -a, 16], finish: chrome });
    }
  }
  k.begin(G.gun);
  k.drum(0.2, 0.18, { finish: dark, sides: 16 });
  for (let b = 0; b < 3; b++) {
    const a = (b * 120 + 90) * RAD;
    k.turned([[0.035, 0], [0.035, 0.9], [0.045, 0.92], [0.045, 1.0]], { at: [Math.cos(a) * 0.07, -0.05 + Math.sin(a) * 0.07, 0.08], turn: [90, 0, 0], sides: 8, finish: frame });
  }
  k.turned([[0.05, 0], [0.05, 0.03], [0, 0.04]], { at: [0, -0.05, 1.04], turn: [90, 0, 0], sides: 10, finish: glow });
  return k.build();
}
