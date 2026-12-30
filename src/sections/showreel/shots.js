import { Color, MathUtils } from 'three';

// What happens in each kind of shot, apart from the camera: the lamps, and what the car does. Each is
// a function of u, the seconds since the shot began, so the film can be run at any speed, backwards
// as well. Around a cut from one shot to the next, both are worked out and mixed: share is how much.

const { clamp, lerp } = MathUtils;
const ease = (x, from = 0, to = 1) => MathUtils.smootherstep(x, from, to);
const bump = (x, a, b, c, d) => MathUtils.smoothstep(x, a, b) * (1 - MathUtils.smoothstep(x, c, d));

/** What a shot can set, as it is when none does. lamps: see studio.js. */
export const plain = () => ({
  lamps: [],
  gate: null, // where the gate of light stands along the car, and how bright it is
  solidFrom: -9, // the car is solid in front of this place along it, in metres, and a hologram behind it
  all: false, // that goes for its wheels and cabin too
  ghost: 0,
  slices: 1,
  flecks: 0,
  gather: 1,
  dust: 1, // flecks that drift about in the light
  apart: 0,
  engine: 0, // 1: the engine is there, and turning
  turning: 0, // radians a second that its crankshaft turns
  heads: 0,
  tails: 0,
  brake: 0,
  steer: 0, // radians, to the left
  speed: 0, // metres a second
  // For the sound: the engine's revs, how hard it pulls and how loud it is, all but the first 0 to 1.
  rpm: 0,
  load: 0,
  loud: 0,
  beats: 0, // how loud its cylinders are one by one, slowed down with the picture
  dial: null, // a number to show on the screen, and how full the line under it is: { number, bar, gear }
  tunnel: 0,
  rush: 0,
  cabin: 0.05,
  haze: 0.9,
  narrow: 3,
  exposure: 1,
  flare: 0.35,
  shake: 0,
  glint: 1, // how bright the flecks in the paint are
  open: 0, // how wide the lens is open, in metres: the wider, the softer all that is nearer or further than the camera looks
});

/**
 * size: how far the car reaches { front, back, wide, high }, in metres. sway: a slow number from -1 to 1 that
 * goes on while the picture is alive, even when the time stands still. triangles: how many the car is made of.
 * gears: { final, ratios } of its gearbox, if they are known. radius: of its wheels.
 */
export const KINDS = {
  /** The flecks of the paint come together as the car, and a gate of light turns them into it. */
  scan(set, u, long, share, { size, sway, triangles }) {
    const [from, to] = [size.front + 0.35, size.back - 0.35];
    const pass = ease(u, long * 0.55, long * 0.94);
    const z = lerp(from, to, pass);
    set.gather = clamp((u + 0.4) / (long * 0.5), 0, 1);
    set.flecks = share * MathUtils.smoothstep(u, -0.6, 0.6);
    set.ghost = Math.max(set.ghost, share * MathUtils.smoothstep(u, long * 0.38, long * 0.56));
    if (u < long) {
      set.solidFrom = z;
      set.all = true;
    }
    set.gate = { z, power: share * bump(u, long * 0.5, long * 0.57, long * 0.93, long * 1.0) };
    const on = MathUtils.smoothstep(u, long * 0.6, long * 0.95) * share;
    set.lamps.push(...strips({ x: 2.5, y: 2.3 + 0.1 * sway, long: 3.2, power: 9 * on }), top({ power: 5 * on }), wall({ side: -1, power: 4 * on }), wall({ side: 1, power: 4 * on }));
    set.haze = lerp(0.35, 1.2, on);
    if (u > long * 0.5) set.dial = { number: triangles * pass, bar: pass };
  },

  /** Long lamps glide over the bodywork, seen from the side. */
  lines(set, u, long, share, { sway }) {
    const s = clamp(u / long, 0, 1);
    // Two on the side of the camera: one comes down as the other follows it, so there is always a line on the move
    for (const part of [0, 0.5]) {
      const at = (s * 1.35 + part + 0.04 * sway) % 1;
      set.lamps.push(tube({ at: [-5.4 + 1.6 * at, lerp(4.6, 0.9, at), 0.2], long: 3.4, power: 18 * share * bump(at, 0, 0.18, 0.8, 1), wide: 0.05 }));
    }
    // And bright bands run along the doors, from nose to tail
    for (const part of [0.1, 0.62]) {
      const at = (s - part) / 0.36;
      if (at > 0 && at < 1) set.lamps.push({ at: [-4.6, 1.3, lerp(6.4, -6.4, at)], along: [0, 1, 0], long: 1.6, across: [0, 0, 1], wide: 0.34, soft: 0.3, power: 9 * share * bump(at, 0, 0.12, 0.88, 1), hidden: true });
    }
    set.lamps.push(top({ power: 4 * share, y: 3.2 }), wall({ side: -1, power: 3 * share, x: 5.6 }), tube({ at: [2.6, 2.2, 0], long: 3.2, power: 8 * share }));
    set.haze = 1.3;
  },

  /** So close to the paint that its flecks show, while a lamp goes over it. */
  paint(set, u, long, share, { sway }) {
    const s = u / long;
    set.lamps.push(
      top({ x: lerp(-1.9, 1.3, s) + 0.05 * sway, y: 2.2, z: 0.5, long: 2.2, wide: 0.045, soft: 0.11, power: 15 * share }),
      top({ power: 2.6 * share, z: 0.4, wide: 0.7 }),
      wall({ side: 1, power: 1.7 * share }),
    );
    set.haze = 1.1;
    set.glint = lerp(1, 5, share);
    set.dust = 1 - 0.7 * share;
    set.open = Math.max(set.open, 0.03 * share);
  },

  /** Close to its lamps, wheels and tail. */
  details(set, u, long, share, { sway }) {
    const s = clamp(u / long, 0, 1);
    // The headlights: a flicker, then they are on. The tail-lights after them, and brighter as the camera gets there
    const lit = u < long * 0.13 ? 0 : u < long * 0.145 ? 0.5 : u < long * 0.16 ? 0.12 : 1;
    set.heads = Math.max(set.heads, lit * share);
    set.tails = Math.max(set.tails, lit * share * 0.55);
    set.brake = bump(u, long * 0.8, long * 0.82, long * 0.97, long * 1.02) * share;
    set.steer = -0.42 * bump(s, 0.28, 0.45, 0.6, 0.74) * share;
    set.lamps.push(
      ...strips({ x: 2.7, y: 1.9 + 0.12 * sway, long: 3.2, power: 8 * share }),
      { at: [-4.4, 1.3 + 0.1 * sway, lerp(4.4, -4.6, s)], along: [0, 1, 0], long: 1.6, across: [0, 0, 1], wide: 0.3, soft: 0.35, power: 7 * share, hidden: true }, // a soft light that follows the camera along the side
      top({ power: 4 * share }),
      wall({ side: -1, power: 4 * share }),
      { at: [-1.5, 1.7, -5.6], along: [1, 0, 0], long: 2.4, across: [0, 1, 0], wide: 0.7, soft: 0.8, power: 2.2 * share, hidden: true }, // behind it, for the tail
    );
    set.haze = 1.1;
    set.open = Math.max(set.open, 0.03 * share);
  },

  /** The gate goes back over the car and leaves the bodywork as clear as glass, with the engine running inside. */
  xray(set, u, long, share, { size, sway }) {
    const z = lerp(size.back - 0.35, size.front + 0.35, ease(u, long * 0.07, long * 0.36));
    if (u >= 0) set.solidFrom = z;
    set.gate = { z, power: share * bump(u, 0.1, long * 0.07, long * 0.33, long * 0.38) };
    set.ghost = Math.max(set.ghost, share * MathUtils.smoothstep(u, 0, 0.5));
    set.slices = lerp(1, 0.35, MathUtils.smoothstep(u, long * 0.4, long * 0.6));
    set.engine = 1;
    set.beats = share;
    set.turning = SLOWED;
    set.cabin = lerp(0.05, 0.3, share);
    set.lamps.push(
      ...strips({ x: 2.2, y: 2.2 + 0.1 * sway, long: 2.6, power: 9 * share }),
      top({ power: 7 * share, z: 0.9, wide: 1 }),
      wall({ side: 1, power: 3 * share, z: 1 }),
      { at: [0.4 + 0.3 * sway, 1.5, 5.4], along: [1, 0, 0], long: 1.8, across: [0, 1, 0], wide: 0.5, soft: 0.4, power: 7 * share, hidden: true },
    );
    set.haze = 0.8;
  },

  /** The paint comes back, and the panels lift off, hang in the air and close up again. */
  apart(set, u, long, share, { size, sway }) {
    const z = lerp(size.front + 0.35, size.back - 0.35, ease(u, 0, long * 0.26));
    if (u < long * 0.3 && u >= 0) set.solidFrom = z;
    set.gate = { z, power: share * bump(u, 0, long * 0.04, long * 0.2, long * 0.27) };
    set.ghost = Math.max(set.ghost, u < long * 0.3 ? share : 0);
    set.slices = 0.35;
    set.apart = clamp((u - long * 0.12) / (long * 0.26), 0, 1) * (1 - clamp((u - long * 0.72) / (long * 0.2), 0, 1));
    set.engine = u < long * 0.96 ? 1 : 0;
    set.beats = Math.max(set.beats, 0.5 * share * (1 - MathUtils.smoothstep(u, long * 0.7, long * 0.8)));
    // Whole again, it starts up, and warms to a fast idle
    const since = u - long * STARTS - CRANKING;
    if (since > 0) Object.assign(set, { rpm: 1050 + 900 * Math.exp(-(((since - 0.3) / 0.3) ** 2)), load: 0.25 * Math.exp(-since / 0.2), loud: 0.7 });
    set.turning = SLOWED;
    set.cabin = lerp(0.05, 0.3, bump(u, -1, 0, long * 0.8, long * 0.95) * share);
    set.lamps.push(
      ...strips({ x: 2.8, y: 2.9 + 0.12 * sway, long: 3.4, power: 12 * share }),
      top({ power: 13 * share, y: 3.9, wide: 1.4 }),
      wall({ side: -1, power: 8 * share }),
      { at: [0, 1.6, 6], along: [1, 0, 0], long: 2.4, across: [0, 1, 0], wide: 0.7, soft: 0.6, power: 9 * share, hidden: true },
    );
    set.haze = 1.2;
  },

  /** On the move, through a row of lamps overhead. */
  motion(set, u, long, share, { gears, radius }) {
    const [up, down] = [long * 0.2, long * 0.93];
    // It rolls into the picture and pulls steadily through one change of gear
    const [slow, change, fast] = [11, 19.5, 28]; // metres a second
    const pull = clamp((u - 0.3) / (long * 0.86), 0, 1);
    const speed = lerp(slow, fast, pull);
    set.speed = speed * ease(u, -0.7, 0.7);
    const wheels = (speed / (2 * Math.PI * radius)) * 60; // turns a minute
    const higher = MathUtils.smoothstep(speed, change - 0.25, change + 0.35); // 0 in the lower gear, 1 in the higher
    const [low, high] = gears?.ratios.slice(1, 3) ?? [1.8, 1.3];
    set.rpm = lerp(set.rpm || 1050, wheels * (gears?.final ?? 4) * lerp(low, high, higher), MathUtils.smoothstep(u, -0.6, 0.3));
    set.loud = Math.max(set.loud, 1) * (1 - MathUtils.smoothstep(u, down, long + 0.4));
    set.load = share * (1 - 4 * higher * (1 - higher)) * MathUtils.smoothstep(u, -0.2, 0.6) * (1 - MathUtils.smoothstep(u, down, long));
    set.dial = { number: set.speed * 3.6, bar: set.rpm / 7000, gear: higher < 0.5 ? 2 : 3 };
    set.tunnel = 9 * share * MathUtils.smoothstep(u, 0, long * 0.12) * (1 - MathUtils.smoothstep(u, down, long));
    set.rush = share * MathUtils.smoothstep(u, 0.2, up) * (1 - MathUtils.smoothstep(u, down, long));
    set.heads = Math.max(set.heads, share);
    set.tails = Math.max(set.tails, share * 0.6);
    set.shake = share * ease(u, 0, up);
    set.lamps.push(...strips({ x: 3.2, y: 0.9, long: 4.5, power: 5 * share, wide: 0.02 }), wall({ side: -1, power: 4 * share, y: 1.9, hidden: false }), wall({ side: 1, power: 3 * share, y: 1.9, hidden: false }));
    set.haze = 0.9;
    set.flare = 0.5;
  },

  /** The lamps come on one after the other over the car as it stands, ready to be looked at. */
  end(set, u, long, share, { sway }) {
    const on = (k) => share * MathUtils.smoothstep(u, 0.25 + 0.55 * k, 0.4 + 0.55 * k);
    set.lamps.push(
      tube({ at: [-2.6, 2.1 + 0.12 * sway, 0], long: 3.2, power: 10 * on(0) }),
      wall({ side: -1, power: 4.5 * on(0) }),
      tube({ at: [2.6, 2.1 + 0.12 * sway, 0], long: 3.2, power: 10 * on(1) }),
      top({ power: 7 * on(2) }),
      { at: [-1.2 + 0.4 * sway, 1.4, 6], along: [1, 0, 0], long: 2, across: [0, 1, 0], wide: 0.6, soft: 0.6, power: 3 * on(2), hidden: true },
    );
    set.heads = Math.max(set.heads, 0.55 * on(3));
    set.tails = Math.max(set.tails, 0.5 * on(3));
    set.haze = 1.2 * on(1);
  },
};

/**
 * The single sounds of each kind of shot, for when the film is played: [seconds into it, which, how].
 * long: how many seconds the shot is. The sounds are made in src/sound/synth.js.
 */
export const CUES = {
  scan: (long) => [[0.05, 'boom', { gain: 0.45, rate: 0.75 }], [long * 0.49, 'strike', { gain: 0.6 }], [long * 0.6, 'whoosh', { gain: 0.4, rate: 0.55 }], [long * 0.9, 'boom', { gain: 0.6 }]],
  lines: (long) => [[0.5, 'whoosh', { gain: 0.35, rate: 0.7, pan: -0.5 }], [long * 0.38, 'whoosh', { gain: 0.3, rate: 0.6, pan: 0.4 }], [long * 0.75, 'whoosh', { gain: 0.35, rate: 0.7, pan: -0.3 }]],
  paint: () => [[0.2, 'whoosh', { gain: 0.4, rate: 0.5 }]],
  details: (long) => [
    [long * 0.13, 'relay', { gain: 0.9 }], [long * 0.16, 'relay', { gain: 1 }], [long * 0.16, 'boom', { gain: 0.4, rate: 1.1 }],
    [long * 0.33, 'whoosh', { gain: 0.35, pan: -0.3 }], [long * 0.62, 'whoosh', { gain: 0.35, pan: 0.4 }], [long * 0.8, 'relay', { gain: 0.8 }], [long * 0.81, 'boom', { gain: 0.35 }],
  ],
  xray: (long) => [[0.1, 'strike', { gain: 0.6 }], [long * 0.12, 'whoosh', { gain: 0.45, rate: 0.55 }], [long * 0.36, 'boom', { gain: 0.45 }]],
  apart: (long) => [
    [0.1, 'strike', { gain: 0.5 }], [long * 0.02, 'whoosh', { gain: 0.35, rate: 0.8 }],
    ...[0, 0.21, 0.37, 0.6, 0.74, 1.02, 1.21, 1.5].map((late, i) => [long * 0.12 + late, 'latch', { gain: 0.75, pan: i % 2 ? 0.45 : -0.45 }]),
    [long * 0.15, 'whoosh', { gain: 0.5, rate: 0.75 }], [long * 0.7, 'whoosh', { gain: 0.5, rate: 0.7 }],
    ...[0, 0.12, 0.3, 0.4].map((late, i) => [long * 0.86 + late, 'latch', { gain: 0.8, rate: 0.85, pan: i % 2 ? -0.4 : 0.4 }]),
    [long * STARTS, 'starter', { gain: 0.45 }],
  ],
  motion: () => [[0, 'boom', { gain: 0.6 }], [0.1, 'whoosh', { gain: 0.45, rate: 0.6 }]],
  end: () => [...[0, 1, 2, 3].map((k) => [0.22 + 0.55 * k, 'strike', { gain: 0.45, pan: [-0.6, 0.6, 0, 0.1][k], rate: 0.95 + 0.05 * k }]), [1.95, 'boom', { gain: 0.7, rate: 0.85 }]],
};
const STARTS = 0.885; // the share of the shot after which the engine is started
const CRANKING = 0.74; // seconds that takes

// Only the car mirrors these lamps. In the floor they would show right behind the words
const tube = ({ at, along = [0, 0, 1], long, power, wide = 0.035 }) => ({ at, along, long, wide, power, hidden: true });
/** One along each side of the car. */
const strips = ({ x, y, long, power, wide = 0.035 }) => [tube({ at: [-x, y, 0], long, power, wide }), tube({ at: [x, y, 0], long, power, wide })];
/** A wide, soft one overhead, which shows as a smooth fade on the roof and the bonnet. */
const top = ({ power, x = 0, y = 3.4, z = 0.1, long = 2.4, wide = 0.9, soft = 0.8 }) => ({ at: [x, y, z], along: [0, 0, 1], long, across: [1, 0, 0], wide, soft, power, hidden: true });
const BLUE = new Color('#7db2ff');
/** A wall of blue light beside the car, for its doors and guards to mirror. side: -1 is its right. */
const wall = ({ side, power, x = 4.6, y = 1.5, z = 0, long = 3.4, high = 0.9, soft = 0.9, colour = BLUE, hidden = true }) => ({ at: [side * x, y, z], along: [0, 0, 1], long, across: [0, 1, 0], wide: high, soft, power, colour, hidden });

const SLOWED = (2 * Math.PI * 850) / 60 / 25; // radians a second: the engine idling, 25 times slower than it really turns
