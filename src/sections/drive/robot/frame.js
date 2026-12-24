import { createKit, FINISH } from './kit.js';

// The robot's own body: what is under the panels of the car. Joints are listed in hero.js.

const { frame, armour, accent, chrome, rubber, glow, brass, dark } = FINISH;

/** A generator: see lib/slowly.js. random: 0 to 1, always the same row of numbers. joints: by name, with their index. rods and backs: see hero.js. */
export function* buildFrame(joints, rods, backs, random) {
  const k = createKit();
  const pair = (name, fn) => {
    for (const side of ['L', 'R']) {
      k.begin(joints[`${name}.${side}`].index);
      k.within({ mirror: side === 'R' }, () => fn(side));
    }
  };

  // ---------------------------------------------------------------- hips and waist
  k.begin(joints.pelvis.index);
  k.loft([[-0.26, 0.26, 0.26], [-0.06, 0.52, 0.4], [0.1, 0.6, 0.44], [0.2, 0.46, 0.38]], { finish: dark, bevel: 0.03 });
  k.block([0.5, 0.1, 0.5], { at: [0, 0.08, 0], bevel: 0.02 });
  k.plate([[-0.17, 0.16], [-0.21, 0.02], [-0.07, -0.3], [0.07, -0.3], [0.21, 0.02], [0.17, 0.16]], 0.07, { at: [0, 0, 0.2], turn: [6, 0, 0], bend: 0.05, finish: armour });
  k.plate([[-0.08, 0.1], [-0.05, -0.16], [0.05, -0.16], [0.08, 0.1]], 0.03, { at: [0, 0, 0.27], turn: [6, 0, 0], finish: accent });
  k.block([0.05, 0.02, 0.02], { at: [0, 0.06, 0.305], bevel: 0.004, finish: glow });
  k.both(() => {
    k.hinge(0.19, 0.2, { at: [0.33, -0.06, 0] });
    k.plate([[-0.14, 0.14], [-0.16, -0.1], [-0.04, -0.26], [0.12, -0.2], [0.14, 0.12]], 0.045, { at: [0.33, 0.06, 0.2], turn: [-14, 26, 0], bend: 0.03, finish: armour });
    k.block([0.1, 0.2, 0.3], { at: [0.24, 0.12, -0.12], turn: [12, 0, -14], finish: frame });
    k.pipe([[0.14, 0.12, -0.2], [0.24, 0.02, -0.28], [0.3, -0.12, -0.2]], 0.022, { rings: 14, steps: 22 });
  });
  k.clutter(0.36, 0.2, 9, random, { at: [0, 0.02, -0.21], turn: [0, 180, 0], high: 0.06 });

  k.begin(joints.waist.index);
  const rings = [];
  for (let i = 0; i < 6; i++) rings.push([0.17, i * 0.075 - 0.06], [0.2, i * 0.075 - 0.045], [0.2, i * 0.075 - 0.02], [0.17, i * 0.075 - 0.005]);
  k.turned(rings, { finish: dark, sides: 18 });
  for (let i = 0; i < 3; i++) k.plate([[-0.2 - i * 0.03, 0.055], [-0.18 - i * 0.03, -0.05], [0.18 + i * 0.03, -0.05], [0.2 + i * 0.03, 0.055]], 0.045, { at: [0, 0.02 + i * 0.13, 0.17 + i * 0.02], turn: [-6, 0, 0], bend: 0.09, finish: i === 1 ? accent : armour });
  k.both(() => {
    k.pipe([[0.16, -0.06, 0.1], [0.25, 0.1, 0.12], [0.2, 0.34, 0.1]], 0.026, { rings: 16, steps: 24 });
    k.pipe([[0.12, -0.06, -0.14], [0.2, 0.12, -0.2], [0.18, 0.36, -0.16]], 0.03, { rings: 16, steps: 24 });
  });
  for (let i = 0; i < 4; i++) k.block([0.15, 0.07, 0.12], { at: [0, -0.02 + i * 0.105, -0.2 - i * 0.012], bevel: 0.015, taper: [0.8, 0.8], finish: i % 2 ? frame : accent });

  yield;
  // ---------------------------------------------------------------- chest
  k.begin(joints.chest.index);
  k.loft([[-0.36, 0.5, 0.4], [-0.16, 0.84, 0.5], [0.3, 1.06, 0.54], [0.6, 0.98, 0.46], [0.74, 0.56, 0.36]], { finish: dark, bevel: 0.03 });
  k.both(() => {
    k.vent(0.3, 0.34, 6, { at: [0.45, -0.02, 0.18], turn: [0, 62, 8], deep: 0.07 });
    k.block([0.2, 0.5, 0.42], { at: [0.42, 0.42, -0.06], turn: [0, 0, -16], bevel: 0.03, finish: frame });
    k.plate([[-0.18, -0.12], [0.2, -0.16], [0.24, 0.08], [-0.12, 0.14]], 0.06, { at: [0.35, 0.68, -0.02], turn: [-76, 0, -16], finish: armour }); // beside the neck
    k.pipe([[0.2, 0.62, 0.2], [0.18, 0.84, 0.17], [0.09, 0.98, 0.06]], 0.03, { rings: 14, steps: 20 });
    k.block([0.07, 0.24, 0.05], { at: [0.27, 0.05, 0.31], turn: [10, 0, 6], finish: frame });
    // What carries it off the ground: jets on the back, over the roof.
    k.block([0.2, 0.16, 0.34], { at: [0.34, -0.04, -0.44], turn: [10, 0, 0], bevel: 0.02, finish: frame });
    k.within({ at: [0.36, -0.14, -0.66], turn: [16, 0, 8] }, () => {
      k.turned([[0.0, 0.34], [0.09, 0.33], [0.135, 0.26], [0.15, 0.12], [0.15, 0.02], [0.125, -0.03], [0.13, -0.08], [0.172, -0.27], [0.165, -0.28], [0.115, -0.1], [0.0, -0.08]].reverse(), { sides: 24, finishes: [glow, dark, frame, brass, dark, armour, armour, armour, accent, accent] });
      for (let i = 0; i < 10; i++) k.within({ turn: [0, i * 36, 0] }, () => k.block([0.018, 0.18, 0.02], { at: [0, -0.18, 0.157], turn: [-12, 0, 0], bevel: 0.004, finish: frame }));
    });
    k.block([0.14, 0.4, 0.16], { at: [0.3, 0.42, -0.3], bevel: 0.03, finish: frame });
  });
  // Its core shines through the gap in the bonnet.
  k.block([0.1, 0.8, 0.05], { at: [0, 0.16, 0.36], turn: [-24, 0, 0], bevel: 0.01, finish: glow });
  for (let i = 0; i < 6; i++) k.block([0.2, 0.05, 0.08], { at: [0, -0.16 + i * 0.13, 0.5 - i * 0.055], turn: [-24, 0, 0], bevel: 0.01, finish: frame });
  for (let i = 0; i < 7; i++) k.block([0.2 - i * 0.008, 0.11, 0.13], { at: [0, -0.28 + i * 0.145, -0.29 - Math.sin((i / 6) * Math.PI) * 0.05], turn: [(i - 3) * 5, 0, 0], bevel: 0.02, taper: [0.8, 0.75], finish: i % 2 ? accent : frame });
  k.clutter(0.6, 0.46, 16, random, { at: [0, 0.3, 0.27], high: 0.06 });
  k.turned([[0.21, 0.7], [0.23, 0.72], [0.23, 0.8], [0.19, 0.84], [0.13, 0.84]], { sides: 18, finish: frame });

  k.begin(joints.neck.index);
  k.turned([[0.12, -0.12], [0.12, -0.06], [0.1, -0.05], [0.1, 0], [0.12, 0.01], [0.12, 0.06], [0.1, 0.07], [0.1, 0.16]], { sides: 16, finish: dark });
  k.both(() => k.pipe([[0.11, -0.12, 0.06], [0.14, 0.02, 0.09], [0.09, 0.15, 0.08]], 0.018, { rings: 10, steps: 14 }));

  yield;
  // ---------------------------------------------------------------- head
  // A driver's helmet with one bright visor right round. The mirrors of the car are its ears.
  k.begin(joints.head.index);
  k.loft([[-0.03, 0.17, 0.2, 0.04, 0, -0.03], [0.08, 0.27, 0.32, 0.06, 0, -0.02], [0.2, 0.3, 0.36, 0.08, 0, -0.02]], { finish: dark, bevel: 0.015 });
  k.loft([[0.27, 0.35, 0.42, 0.09, 0, -0.015], [0.36, 0.33, 0.4, 0.1, 0, -0.025], [0.45, 0.2, 0.27, 0.07, 0, -0.045]], { finish: armour, bevel: 0.022 });
  k.block([0.05, 0.03, 0.34], { at: [0, 0.452, -0.03], turn: [-3, 0, 0], bevel: 0.01, taper: [0.6, 0.9], finish: accent }); // a ridge over the top
  k.block([0.016, 0.018, 0.12], { at: [0, 0.462, 0.07], turn: [12, 0, 0], bevel: 0.004, finish: glow });
  k.both(() => {
    k.block([0.13, 0.036, 0.03], { at: [0.063, 0.238, 0.178], turn: [0, 22, 5], bevel: 0.006, finish: glow }); // the visor
    k.block([0.13, 0.034, 0.03], { at: [0.152, 0.244, 0.098], turn: [0, 68, 2], bevel: 0.006, finish: glow });
    k.plate([[0, 0.005], [0.17, 0.028], [0.17, 0.1], [0, 0.085]], 0.045, { at: [0, 0.262, 0.172], turn: [-12, 24, 0], finish: armour, bevel: 0.012 }); // the peak over it
    k.plate([[0, -0.02], [0, -0.19], [0.05, -0.17], [0.15, -0.03], [0.15, 0.0]], 0.04, { at: [0, 0.214, 0.166], turn: [10, 26, 0], finish: accent, bevel: 0.01 }); // jaw
    k.plate([[-0.1, 0.07], [-0.12, -0.03], [-0.02, -0.15], [0.06, -0.1], [0.08, 0.07]], 0.035, { at: [0.142, 0.14, 0.01], turn: [0, 82, 0], finish: armour, bevel: 0.01 });
    for (let i = 0; i < 3; i++) k.block([0.055, 0.008, 0.02], { at: [0.075, 0.15 - i * 0.03, 0.186 - i * 0.01], turn: [10, 26, 16], bevel: 0.002, finish: dark });
    k.drum(0.062, 0.07, { at: [0.165, 0.2, -0.05], turn: [0, 0, 90], finish: frame, sides: 16 });
    k.pipe([[0.1, 0.02, -0.1], [0.15, 0.1, -0.17], [0.1, 0.22, -0.2]], 0.014, { rings: 10, steps: 14 });
  });
  k.vent(0.16, 0.12, 4, { at: [0, 0.14, -0.205], turn: [0, 180, 0], deep: 0.03 });

  yield;
  // ---------------------------------------------------------------- arms
  pair('shoulder', () => {
    k.block([0.42, 0.24, 0.3], { at: [0.06, -0.02, 0], bevel: 0.03, finish: frame });
    k.turned([[0.03, -0.24], [0.15, -0.2], [0.23, -0.07], [0.23, 0.07], [0.15, 0.2], [0.03, 0.24]], { at: [0.44, 0, 0], turn: [90, 0, 0], sides: 22, finish: accent });
    k.drum(0.1, 0.5, { at: [0.44, 0, 0], turn: [90, 0, 0], finish: dark });
    k.pipe([[0.02, 0.1, 0.13], [0.2, 0.2, 0.18], [0.4, 0.22, 0.1]], 0.024, { rings: 16, steps: 22 });
    k.block([0.24, 0.1, 0.16], { at: [0.56, 0.1, 0], finish: frame }); // holds the wheel
    k.drum(0.07, 0.3, { at: [0.62, 0.06, 0], turn: [0, 0, 90], finish: dark });
    // A pod of four missiles on top, its tubes open to the sky: see battle/index.js.
    k.block([0.27, 0.2, 0.34], { at: [0.05, 0.3, -0.17], bevel: 0.03, taper: [0.92, 0.92], finish: armour });
    k.block([0.29, 0.05, 0.36], { at: [0.05, 0.22, -0.17], bevel: 0.012, finish: accent });
    for (const [x, z] of [[0.12, -0.1], [-0.02, -0.1], [0.12, -0.24], [-0.02, -0.24]]) {
      k.drum(0.048, 0.05, { at: [x, 0.41, z], finish: dark, sides: 12, bevel: 0.006 });
      k.drum(0.03, 0.052, { at: [x, 0.412, z], finish: glow, sides: 10, bevel: 0.004 });
    }
    k.pipe([[0.0, 0.2, -0.32], [-0.06, 0.1, -0.34], [-0.04, -0.02, -0.2]], 0.016, { rings: 8, steps: 12 });
  });
  pair('arm', () => {
    k.turned([[0.13, -0.88], [0.13, -0.1], [0.17, -0.04]], { finish: dark, sides: 16 });
    k.loft([[-0.76, 0.27, 0.29, 0.05], [-0.62, 0.34, 0.36, 0.06], [-0.3, 0.33, 0.36, 0.06], [-0.2, 0.26, 0.28, 0.05]], { finish: armour, bevel: 0.02 });
    k.plate([[-0.1, 0.2], [-0.12, -0.12], [0, -0.22], [0.12, -0.12], [0.1, 0.2]], 0.04, { at: [0, -0.46, 0.17], finish: accent, bend: 0.03 });
    k.turned([[0.158, -0.86], [0.17, -0.85], [0.17, -0.8], [0.158, -0.79]], { finish: brass, sides: 20 });
    k.block([0.05, 0.3, 0.08], { at: [-0.17, -0.46, 0], finish: frame });
  });
  pair('fore', (side) => {
    k.hinge(0.165, 0.32, {});
    k.loft([[-0.82, 0.28, 0.3, 0.05], [-0.68, 0.38, 0.4, 0.07], [-0.3, 0.36, 0.4, 0.07], [-0.08, 0.2, 0.22, 0.04]], { finish: frame, bevel: 0.025 });
    k.plate([[-0.13, 0.26], [-0.16, -0.22], [-0.06, -0.32], [0.1, -0.32], [0.14, -0.2], [0.11, 0.26]], 0.05, { at: [0, -0.46, 0.19], bend: 0.04, finish: armour });
    k.vent(0.16, 0.24, 5, { at: [0, -0.5, -0.2], turn: [0, 180, 0], deep: 0.05 });
    // The gun: two barrels in a housing under the arm.
    k.block([0.2, 0.5, 0.13], { at: [0, -0.5, 0.27], bevel: 0.03, taper: [0.7, 0.6], finish: dark });
    for (const x of [-0.045, 0.045]) k.turned([[0.0, -0.86], [0.02, -0.86], [0.022, -1.0], [0.036, -1.0], [0.038, -0.99], [0.038, -0.9], [0.03, -0.88], [0.03, -0.7]], { at: [x, 0, 0.29], sides: 12, finishes: [glow, dark, chrome, chrome, chrome, frame, frame] });
    k.block([0.02, 0.26, 0.02], { at: [0, -0.46, 0.345], bevel: 0.004, finish: glow });
    k.pipe([[-0.1, -0.12, 0.12], [-0.17, -0.3, 0.2], [-0.08, -0.5, 0.26]], 0.018, { rings: 12, steps: 18 });
    if (side !== 'R') return;
    // The grenade launcher, along the outside of the right forearm, with its magazine.
    k.turned([[0, -0.84], [0.045, -0.84], [0.045, -0.97], [0.07, -0.97], [0.08, -0.94], [0.08, -0.36], [0.06, -0.32], [0, -0.3]], { at: [0.27, 0, 0.05], sides: 16, finishes: [glow, dark, chrome, chrome, frame, frame, frame] });
    for (const y of [-0.5, -0.78]) k.turned([[0.083, y - 0.03], [0.086, y - 0.02], [0.086, y + 0.02], [0.083, y + 0.03]], { at: [0.27, 0, 0.05], sides: 16, finish: brass });
    k.block([0.12, 0.22, 0.14], { at: [0.27, -0.58, 0.17], bevel: 0.02, finish: armour });
    k.block([0.1, 0.36, 0.06], { at: [0.2, -0.62, 0.05], bevel: 0.015, finish: frame });
  });
  pair('hand', () => {
    k.turned([[0.09, 0.14], [0.1, 0.1], [0.1, 0], [0.08, -0.02]].reverse(), { finish: dark, sides: 14 });
    k.block([0.11, 0.2, 0.24], { at: [0, -0.12, 0], bevel: 0.02, taper: [0.85, 0.8], finish: frame });
    k.plate([[-0.1, 0.08], [-0.11, -0.08], [0.11, -0.08], [0.1, 0.08]], 0.03, { at: [0.055, -0.12, 0], turn: [0, 90, 0], finish: armour, bevel: 0.01 });
    for (let i = 0; i < 4; i++) {
      const z = 0.09 - i * 0.06;
      k.block([0.055, 0.12, 0.05], { at: [0.0, -0.27, z], turn: [0, 0, -16], bevel: 0.01, finish: accent });
      k.block([0.05, 0.11, 0.046], { at: [-0.05, -0.35, z], turn: [0, 0, -62], bevel: 0.01, finish: frame });
      k.drum(0.03, 0.054, { at: [0.012, -0.21, z], turn: [90, 0, 0], finish: dark, sides: 10 });
      k.drum(0.027, 0.054, { at: [-0.02, -0.325, z], turn: [90, 0, 0], finish: dark, sides: 10 });
    }
    k.block([0.055, 0.13, 0.055], { at: [-0.05, -0.16, 0.15], turn: [-24, 0, -20], bevel: 0.01, finish: accent }); // thumb
  });

  yield;
  // ---------------------------------------------------------------- legs
  pair('hip', () => {
    k.hinge(0.2, 0.3, { at: [0.02, 0, 0], finish: dark });
    k.loft([[-0.86, 0.26, 0.3, 0.05], [-0.7, 0.34, 0.4, 0.07], [-0.3, 0.4, 0.46, 0.08], [-0.1, 0.3, 0.34, 0.06]], { finish: frame, bevel: 0.025 });
    k.plate([[-0.15, 0.24], [-0.17, -0.06], [-0.09, -0.36], [0.09, -0.36], [0.17, -0.06], [0.15, 0.24]], 0.07, { at: [0, -0.42, 0.21], bend: 0.05, finish: armour });
    k.plate([[-0.05, 0.16], [-0.06, -0.2], [0.06, -0.2], [0.05, 0.16]], 0.03, { at: [0, -0.42, 0.275], finish: accent });
    k.plate([[-0.17, 0.2], [-0.19, -0.18], [-0.08, -0.32], [0.1, -0.32], [0.18, -0.16], [0.16, 0.2]], 0.05, { at: [0.19, -0.42, -0.02], turn: [0, 90, 0], finish: armour });
    k.block([0.02, 0.24, 0.025], { at: [0.245, -0.42, 0.02], bevel: 0.004, finish: glow });
    k.pipe([[-0.12, -0.12, -0.16], [-0.19, -0.4, -0.22], [-0.1, -0.78, -0.17]], 0.026, { rings: 22, steps: 30 });
    k.vent(0.2, 0.26, 5, { at: [0, -0.44, -0.23], turn: [0, 180, 0], deep: 0.05 });
  });
  pair('shin', () => {
    k.hinge(0.19, 0.36, {});
    k.plate([[-0.12, 0.17], [-0.15, 0.03], [-0.08, -0.17], [0.08, -0.17], [0.15, 0.03], [0.12, 0.17]], 0.08, { at: [0, 0.02, 0.16], turn: [-6, 0, 0], bend: 0.06, finish: accent }); // kneecap
    k.loft([[-0.84, 0.3, 0.34, 0.05], [-0.66, 0.42, 0.46, 0.08], [-0.3, 0.36, 0.42, 0.07], [-0.1, 0.22, 0.26, 0.05]], { finish: frame, bevel: 0.025 });
    k.plate([[-0.13, 0.3], [-0.19, -0.12], [-0.16, -0.34], [0.16, -0.34], [0.19, -0.12], [0.13, 0.3]], 0.07, { at: [0, -0.5, 0.2], turn: [5, 0, 0], bend: 0.08, finish: armour });
    k.plate([[-0.03, 0.22], [-0.04, -0.2], [0.04, -0.2], [0.03, 0.22]], 0.03, { at: [0, -0.48, 0.27], turn: [5, 0, 0], finish: dark });
    k.block([0.022, 0.26, 0.02], { at: [0, -0.48, 0.305], turn: [5, 0, 0], bevel: 0.004, finish: glow });
    k.pipe([[0.14, -0.1, -0.12], [0.2, -0.36, -0.2], [0.12, -0.74, -0.2]], 0.026, { rings: 18, steps: 26 });
    k.clutter(0.26, 0.4, 8, random, { at: [0, -0.46, -0.21], turn: [0, 180, 0], high: 0.05 });
  });
  pair('foot', () => {
    k.hinge(0.13, 0.34, {});
    k.loft([[-0.26, 0.62, 0.86, 0.08, 0, -0.03], [0.0, 0.56, 0.8, 0.1, 0, -0.04], [0.22, 0.4, 0.52, 0.08, 0, -0.04]], { finish: dark, bevel: 0.03 });
    k.block([0.56, 0.08, 0.5], { at: [0, -0.35, 0.2], bevel: 0.02, finish: dark }); // sole
    k.block([0.44, 0.1, 0.3], { at: [0, -0.34, -0.34], bevel: 0.025, taper: [1.1, 1.1], finish: dark }); // heel
    k.plate([[-0.3, 0.26], [-0.34, -0.16], [0.34, -0.16], [0.3, 0.26]], 0.06, { at: [0, -0.08, 0.42], turn: [-44, 0, 0], finish: frame }); // over the instep
    k.block([0.3, 0.05, 0.1], { at: [0, 0.02, 0.41], turn: [-44, 0, 0], finish: accent });
    for (const x of [-0.18, 0.18]) {
      k.within({ at: [x, -0.28, 0.5], turn: [90, 0, 0] }, () => k.loft([[-0.08, 0.32, 0.22, 0.04], [0.16, 0.31, 0.2, 0.04, 0, 0.005], [0.4, 0.24, 0.09, 0.03, 0, 0.05]], { finish: armour, bevel: 0.02 })); // toes
      k.block([0.2, 0.03, 0.12], { at: [x, -0.155, 0.6], turn: [14, 0, 0], bevel: 0.008, finish: accent });
      k.drum(0.05, 0.3, { at: [x, -0.24, 0.42], turn: [0, 0, 90], finish: frame, sides: 14 });
    }
    k.within({ at: [-0.33, 0, 0], turn: [0, -90, 0] }, () => { // the inside of the boot
      k.plate([[-0.4, 0.3], [-0.46, -0.18], [-0.4, -0.28], [0.36, -0.28], [0.44, -0.16], [0.36, 0.2], [0.2, 0.34]].map(([x, y]) => [-x, y]).reverse(), 0.04, { finish: armour });
      k.vent(0.3, 0.16, 5, { at: [-0.06, 0.12, 0.045], deep: 0.03 });
      k.clutter(0.6, 0.18, 7, random, { at: [0, -0.12, 0.04], high: 0.03 });
    });
  });

  yield;
  // ---------------------------------------------------------------- what rides on the car's panels
  // In the car's own places: x to the side, z to the front.
  const back = (name, fn) => {
    for (const side of ['L', 'R']) {
      k.begin(backs[`${name}.${side}`]);
      k.within({ mirror: side === 'R' }, fn);
    }
  };
  const ribs = (middle, width) => () => {
    k.block([0.035, 0.44, width], { at: [0.735, 0.6, middle], bevel: 0.01, finish: dark });
    k.block([0.03, 0.05, width * 0.94], { at: [0.712, 0.77, middle], bevel: 0.008, finish: frame });
    k.block([0.03, 0.05, width * 0.94], { at: [0.712, 0.43, middle], bevel: 0.008, finish: frame });
    for (let i = 0; i < 4; i++) k.block([0.035, 0.36, 0.045], { at: [0.71, 0.6, middle + (i / 3 - 0.5) * width * 0.82], turn: [i % 2 ? 9 : -9, 0, 0], bevel: 0.008, finish: frame });
    k.drum(0.09, 0.05, { at: [0.71, 0.6, middle], turn: [0, 0, 90], finish: accent, sides: 18 });
    k.block([0.012, 0.018, width * 0.5], { at: [0.696, 0.7, middle], bevel: 0.003, finish: glow });
    k.pipe([[0.7, 0.45, middle - width * 0.4], [0.69, 0.52, middle], [0.7, 0.44, middle + width * 0.38]], 0.014, { rings: 12, steps: 18 });
  };
  back('doorF', ribs(0.3, 0.92));
  back('doorR', ribs(-0.64, 0.7));
  back('guardF', () => {
    k.block([0.05, 0.05, 0.62], { at: [0.66, 0.66, 1.3], bevel: 0.01, finish: frame });
    for (const z of [1.06, 1.3, 1.54]) k.block([0.12, 0.03, 0.04], { at: [0.7, 0.69, z], bevel: 0.006, finish: frame });
    k.drum(0.05, 0.16, { at: [0.6, 0.287, 1.3], turn: [0, 0, 90], finish: frame, sides: 14 });
    k.block([0.04, 0.38, 0.06], { at: [0.62, 0.47, 1.3], bevel: 0.01, finish: frame });
  });
  back('quarter', () => {
    k.drum(0.06, 0.2, { at: [0.6, 0.288, -1.3], turn: [0, 0, 90], finish: frame, sides: 14 });
    k.block([0.05, 0.05, 0.6], { at: [0.62, 0.66, -1.3], bevel: 0.01, finish: frame });
  });

  yield;
  // ---------------------------------------------------------------- pistons
  for (const { sleeve, rod, long, thick: r } of rods) {
    k.begin(sleeve);
    k.turned([[r * 1.25, -r], [r * 1.25, r * 1.6], [r, r * 2], [r, long * 0.62], [r * 1.15, long * 0.63], [r * 1.15, long * 0.67], [r * 0.6, long * 0.68]], { finish: frame, sides: 12 });
    k.drum(r * 1.5, r * 2.6, { turn: [0, 0, 90], finish: dark, sides: 12, bevel: 0.004 });
    k.begin(rod);
    k.turned([[r * 0.62, 0], [r * 0.62, long * 0.75]], { finish: chrome, sides: 12 });
    k.drum(r * 1.3, r * 2.4, { turn: [0, 0, 90], finish: dark, sides: 12, bevel: 0.004 });
  }
  return k.build();
}
