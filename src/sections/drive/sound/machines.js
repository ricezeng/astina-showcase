import { RATE, make as makeCar, parts, randomFrom } from './synth.js';

// The robot's and the battle's sounds, worked out from numbers like the car's (see synth.js):
// steps, jets, wheels and motors, the change of shape, guns, cannons and explosions, drones,
// and the wind through a ruined city. A struck piece of metal is a few tones that ring and die
// away, the higher ones sooner; air, fire and grit are noise let through at some pitches. Every
// sound gets its echo from the city when it plays (fight.js), so here they are made nearly dry.

const { bell, clamp, smooth, noise, through, band, lowpass, highpass, sum, size, level, swell, grains, even, tone, once } = parts;

const TAU = 2 * Math.PI;
const top = (signal) => signal.reduce((most, x) => Math.max(most, Math.abs(x)), 1e-9);

/** Noise through a filter, then shaped in time, so that it starts as sharply as it should. */
function shaped(n, random, filter, envelope) {
  const signal = through(noise(n, random), filter);
  for (let i = 0; i < n; i++) signal[i] *= envelope(i / RATE);
  return signal;
}

/** After start seconds, a sudden rise and a fall over long seconds. */
const hit = (start, long) => (t) => (t < start ? 0 : Math.exp(-(t - start) / long) * Math.min(1, (t - start) * 3000));

/** A struck piece of metal: count tones between low and high Hz that ring for about long seconds. */
function modes(n, random, { low, high, count, long, start = 0, tilt = 0.5 }) {
  const track = new Float64Array(n);
  const from = Math.round(start * RATE);
  for (let k = 0; k < count; k++) {
    const pitch = low * (high / low) ** random();
    const fade = long * (0.4 + 0.6 * random()) * (low / pitch) ** tilt;
    const share = (0.3 + random()) * (low / pitch) ** 0.25;
    const step = (TAU * pitch) / RATE;
    const end = Math.min(n, from + Math.ceil(fade * 7 * RATE));
    for (let i = from; i < end; i++) track[i] += share * Math.sin(step * (i - from)) * Math.exp(-(i - from) / (fade * RATE)) * Math.min(1, (i - from) / 8);
  }
  return track;
}

/** A tone that changes pitch: note(t) in Hz, loud(t) from 0 to 1, with overtones as shares. */
function glide(n, note, loud, overtones = [1]) {
  const track = new Float64Array(n);
  let turn = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const pitch = note(t);
    turn += pitch / RATE;
    const amount = loud(t);
    if (amount < 1e-6) continue;
    let x = 0;
    for (let h = 0; h < overtones.length && (h + 1) * pitch < 14000; h++) x += overtones[h] * Math.sin(TAU * turn * (h + 1));
    track[i] = x * amount;
  }
  return track;
}

/** Short knocks scattered between from and to seconds, more of them early: grit, stones, sparks. */
function scatter(n, random, { count, from, to, low, high, long, fade = 0.6 }) {
  const track = new Float64Array(n);
  for (let k = 0; k < count; k++) {
    const at = from + (to - from) * random() ** 1.6;
    const pitch = low * (high / low) ** random();
    const ring = long * (0.4 + random()) * RATE;
    const loud = (0.25 + random()) * Math.exp(-(at - from) / (fade * (to - from) + 1e-6));
    const start = Math.round(at * RATE);
    const step = (TAU * pitch) / RATE;
    for (let i = start, end = Math.min(n, start + Math.ceil(ring * 6)); i < end; i++) track[i] += loud * Math.sin(step * (i - start)) * Math.exp(-(i - start) / ring) * Math.min(1, (i - start) / 6);
  }
  return track;
}

/** Each part of a sound as [signal, share of the whole]: the shares are of strength, not of peaks. */
const blend = (...layers) => sum(...layers.map(([signal, share]) => [signal, share / (size(signal) || 1)]));

// ---------------------------------------------------------------------------------- single sounds

/** Each kind has a few versions, so that it never sounds the same twice in a row. */
const SHOTS = {
  // A foot comes down on broken concrete: the weight of the robot, the grit under the foot, the
  // plates of the leg ringing, and the damper in it letting off air.
  stomp: { versions: 6, make: (random) => {
    const deep = 46 + 14 * random();
    return once(0.9, random, (n) => blend(
      [tone(n, (t) => deep * (1 + 1.4 * Math.exp(-t / 0.016)), 0.09, 0.004), 1.2],
      [shaped(n, random, (f) => band(f, 240, 1.2) + 0.45 * band(f, 1100, 1), hit(0.004, 0.03)), 0.8],
      [scatter(n, random, { count: 14, from: 0.01, to: 0.28, low: 900, high: 4200, long: 0.006 }), 0.25],
      [modes(n, random, { low: 330, high: 3400, count: 8, long: 0.16, start: 0.006 }), 0.42],
      [shaped(n, random, (f) => band(f, 5200, 0.8), (t) => smooth(0.035, 0.05, t) * Math.exp(-Math.max(0, t - 0.05) / 0.09)), 0.12],
    ), { tail: 0.12, wet: 0.14 });
  } },
  // Both feet at once, after a jump or a fall: heavier, with stones thrown about.
  land: { versions: 2, make: (random) => {
    const second = 0.036 + 0.02 * random();
    return once(1.5, random, (n) => blend(
      [sum([tone(n, (t) => 38 * (1 + 1.8 * Math.exp(-t / 0.025)), 0.2, 0.004), 1], [tone(n, (t) => 44 * (1 + 1.5 * Math.exp(-t / 0.02)), 0.15, second), 0.8]), 1.3],
      [shaped(n, random, (f) => band(f, 190, 1.3) + 0.5 * band(f, 850, 1.1), hit(0.004, 0.06)), 0.9],
      [scatter(n, random, { count: 40, from: 0.03, to: 0.9, low: 600, high: 3800, long: 0.009, fade: 0.4 }), 0.3],
      [modes(n, random, { low: 240, high: 3000, count: 10, long: 0.3, start: 0.006 }), 0.4],
      [shaped(n, random, (f) => band(f, 4600, 0.9), (t) => smooth(0.05, 0.07, t) * Math.exp(-Math.max(0, t - 0.07) / 0.2)), 0.14],
    ), { tail: 0.16, wet: 0.16 });
  } },
  // The jets catch: a thump, a rush of hot gas and its crackle, and the legs pushing off.
  jump: { versions: 2, make: (random) => once(1.1, random, (n) => blend(
    [tone(n, (t) => 58 * (1 + 1.6 * Math.exp(-t / 0.035)), 0.16, 0.004), 1],
    [shaped(n, random, (f) => band(f, 480, 1.5) + 0.5 * band(f, 2100, 1) + 0.3 * band(f, 140, 0.8), (t) => smooth(0.002, 0.04, t) * Math.exp(-t / 0.32)), 1],
    [scatter(n, random, { count: 60, from: 0.01, to: 0.7, low: 700, high: 5000, long: 0.0015, fade: 0.5 }), 0.3],
    [modes(n, random, { low: 280, high: 2600, count: 6, long: 0.12, start: 0.004 }), 0.3],
  ), { tail: 0.12, wet: 0.14 }) },
  // The robot's guns, one under each forearm, drive a bolt out with a magnetic field: the crack
  // of the discharge and its sparks, the blast at the muzzle, a short falling buzz as the coils
  // let go, and the breech.
  gun: { versions: 4, make: (random) => {
    const high = 2400 + 900 * random();
    const breech = 0.045 + 0.01 * random();
    return once(0.8, random, (n) => blend(
      [shaped(n, random, (f) => highpass(f, 1800) * band(f, 4800, 1.4), hit(0.003, 0.0018)), 0.9],
      [shaped(n, random, (f) => band(f, 520, 1.4) * highpass(f, 60), hit(0.003, 0.014)), 1],
      [tone(n, (t) => 88 * (1 + 2.2 * Math.exp(-t / 0.006)), 0.04, 0.003), 0.9],
      [glide(n, (t) => 300 + high * Math.exp(-t / 0.02), hit(0.003, 0.03), [1, 0.55, 0.35, 0.22]), 0.18],
      [scatter(n, random, { count: 40, from: 0.003, to: 0.06, low: 3000, high: 9000, long: 0.0008, fade: 0.4 }), 0.25],
      [modes(n, random, { low: 900, high: 5400, count: 6, long: 0.05, start: breech }), 0.2],
    ), { tail: 0.1, wet: 0.12 });
  } },
  // A drone's gun: lighter and higher.
  dart: { versions: 3, make: (random) => {
    const high = 4200 + 1200 * random();
    return once(0.5, random, (n) => blend(
      [shaped(n, random, (f) => highpass(f, 2600) * band(f, 6200, 1.2), hit(0.003, 0.0012)), 0.8],
      [shaped(n, random, (f) => band(f, 1100, 1.3), hit(0.003, 0.008)), 0.9],
      [glide(n, (t) => 700 + high * Math.exp(-t / 0.012), hit(0.003, 0.02), [1, 0.5, 0.3]), 0.22],
      [scatter(n, random, { count: 25, from: 0.003, to: 0.04, low: 4000, high: 10000, long: 0.0006, fade: 0.4 }), 0.2],
    ), { tail: 0.08, wet: 0.1 });
  } },
  // A walker's cannon: a deep blast, the shell leaving the barrel, and the breech.
  cannon: { versions: 3, make: (random) => {
    const breech = 0.06 + 0.02 * random();
    return once(1.6, random, (n) => blend(
      [shaped(n, random, (f) => highpass(f, 400) * lowpass(f, 7000), hit(0.004, 0.003)), 0.8],
      [tone(n, (t) => 44 * (1 + 2.4 * Math.exp(-t / 0.02)), 0.24, 0.004), 1.3],
      [shaped(n, random, (f) => band(f, 300, 1.5) * highpass(f, 40), hit(0.004, 0.06)), 0.9],
      [shaped(n, random, (f) => lowpass(f, 260) * highpass(f, 30), (t) => smooth(0.01, 0.08, t) * Math.exp(-t / 0.5)), 0.6],
      [modes(n, random, { low: 260, high: 2200, count: 7, long: 0.25, start: breech }), 0.25],
    ), { tail: 0.2, wet: 0.16 });
  } },
  // Something blows up: the crack of the blast and its push, a thump felt in the chest, the
  // fireball's roar, the rumble that follows, and pieces coming down, metal and concrete.
  boom: { versions: 3, make: (random) => once(2.5, random, (n) => {
    const flicker = swell(n, 22, 0.45, random);
    const fire = shaped(n, random, (f) => band(f, 170, 1.4) + 0.3 * band(f, 900, 1), (t) => smooth(0.01, 0.12, t) * Math.exp(-t / 0.65));
    return blend(
      [shaped(n, random, (f) => highpass(f, 250) * lowpass(f, 9000), hit(0.004, 0.004)), 0.7],
      [shaped(n, random, (f) => lowpass(f, 1800) * highpass(f, 35), hit(0.004, 0.16)), 1.1],
      [tone(n, (t) => 32 * (1 + 2.2 * Math.exp(-t / 0.045)), 0.4, 0.004), 1.4],
      [fire.map((x, i) => x * flicker[i]), 0.6],
      [shaped(n, random, (f) => lowpass(f, 110, 2) * highpass(f, 22), (t) => smooth(0.03, 0.35, t) * Math.exp(-t / 1)), 0.8],
      [scatter(n, random, { count: 26, from: 0.25, to: 2.1, low: 1400, high: 6500, long: 0.03, fade: 0.5 }), 0.18],
      [scatter(n, random, { count: 16, from: 0.3, to: 1.9, low: 80, high: 260, long: 0.04, fade: 0.6 }), 0.2],
    );
  }, { tail: 0.25, wet: 0.2, peak: 0.95 }) },
  // A bolt against the robot's armour: the thick plate rings only briefly, the frame under it
  // thuds, and the heat sizzles away.
  clang: { versions: 4, make: (random) => once(0.8, random, (n) => blend(
    [modes(n, random, { low: 520, high: 6800, count: 11, long: 0.13, start: 0.003 }), 0.8],
    [modes(n, random, { low: 140, high: 480, count: 3, long: 0.15, start: 0.003, tilt: 0.2 }), 0.6],
    [shaped(n, random, (f) => band(f, 1800, 1.3), hit(0.003, 0.005)), 0.8],
    [shaped(n, random, (f) => band(f, 6500, 0.8), (t) => smooth(0.003, 0.01, t) * Math.exp(-t / 0.12)), 0.22],
  ), { tail: 0.08, wet: 0.12 }) },
  // Too much damage: relays drop out, the motors wind down, sparks fly, and a warning sounds.
  alarm: { versions: 1, make: (random) => once(2.4, random, (n) => {
    const beeps = (t) => {
      const k = Math.floor((t - 0.35) / 0.45);
      const u = t - 0.35 - k * 0.45;
      return t < 0.35 || k > 2 ? 0 : smooth(0, 0.01, u) * smooth(0.32, 0.3, u);
    };
    return blend(
      [sum([modes(n, random, { low: 1800, high: 6000, count: 5, long: 0.008, start: 0.02 }), 1], [modes(n, random, { low: 1500, high: 5000, count: 5, long: 0.01, start: 0.11 }), 1]), 0.3],
      [glide(n, (t) => 60 + 1100 * Math.exp(-t / 0.35), (t) => smooth(0, 0.03, t) * Math.exp(-t / 0.7), [1, 0.5, 0.33, 0.2]), 0.7],
      [scatter(n, random, { count: 70, from: 0, to: 1.1, low: 2000, high: 9000, long: 0.0012, fade: 0.5 }), 0.3],
      [glide(n, (t) => (Math.floor(t / 0.16) % 2 ? 660 : 880), beeps, [1, 0.3]), 0.22],
    );
  }, { tail: 0.05, wet: 0.06, peak: 0.8 }) },
  // Repaired: the motors wind up again, and the joints lock.
  power: { versions: 1, make: (random) => once(1.4, random, (n) => blend(
    [glide(n, (t) => 80 + 1000 * smooth(0, 1, t / 0.9) ** 1.5, (t) => smooth(0, 0.15, t) * smooth(1.05, 0.85, t), [1, 0.45, 0.3, 0.18]), 0.6],
    [sum([modes(n, random, { low: 300, high: 3000, count: 7, long: 0.12, start: 0.95 }), 1], [tone(n, (t) => 80 * (1 + Math.exp(-t / 0.01)), 0.06, 0.95), 0.6]), 0.7],
    [modes(n, random, { low: 2000, high: 6000, count: 4, long: 0.006, start: 0.01 }), 0.2],
  ), { tail: 0.05, wet: 0.06, peak: 0.75 }) },

  // The Astina's rotary gun: a bolt each time a barrel comes round, lighter and quicker than the
  // robot's old guns: the crack, a short push of air, and a buzz as the coils let go.
  rotary: { versions: 4, make: (random) => {
    const high = 2600 + 900 * random();
    return once(0.32, random, (n) => blend(
      [shaped(n, random, (f) => highpass(f, 1600) * band(f, 5200, 1.3), hit(0.002, 0.0015)), 0.9],
      [shaped(n, random, (f) => band(f, 700, 1.4) * highpass(f, 80), hit(0.002, 0.01)), 1],
      [tone(n, (t) => 110 * (1 + 2 * Math.exp(-t / 0.005)), 0.025, 0.002), 0.7],
      [glide(n, (t) => 500 + high * Math.exp(-t / 0.012), hit(0.002, 0.018), [1, 0.5, 0.3]), 0.15],
    ), { tail: 0.06, wet: 0.08 });
  } },
  // A missile leaves its tube: the charge that pushes it out, its motor catching, and the roar as it goes.
  missile: { versions: 3, make: (random) => once(1.8, random, (n) => {
    const roar = shaped(n, random, (f) => (band(f, 420, 1.2) + 0.7 * band(f, 1500, 1.1) + 0.3 * band(f, 4200, 0.9)) * highpass(f, 60), (t) => smooth(0.05, 0.12, t) * Math.exp(-Math.max(0, t - 0.15) / 0.55));
    const flutter = swell(n, 30, 0.4, random);
    return blend(
      [shaped(n, random, (f) => band(f, 260, 1.2) + 0.4 * band(f, 1200, 1), hit(0.003, 0.03)), 1],
      [tone(n, (t) => 70 * (1 + 1.5 * Math.exp(-t / 0.02)), 0.07, 0.003), 0.8],
      [roar.map((x, i) => x * flutter[i]), 1.3],
      [scatter(n, random, { count: 60, from: 0.05, to: 0.9, low: 1500, high: 7000, long: 0.0012, fade: 0.5 }), 0.25],
    );
  }, { tail: 0.2, wet: 0.16 }) },
  // The grenade launcher: a deep, hollow thump as the round leaves, then the next one going in.
  thump: { versions: 3, make: (random) => {
    const clack = 0.16 + 0.04 * random();
    return once(0.7, random, (n) => blend(
      [tone(n, (t) => 62 * (1 + 0.9 * Math.exp(-t / 0.03)), 0.09, 0.003), 1.3],
      [shaped(n, random, (f) => band(f, 180, 1.1) + 0.5 * band(f, 650, 1.2), hit(0.003, 0.045)), 1],
      [glide(n, (t) => 260 - 120 * Math.min(1, t / 0.08), hit(0.004, 0.05), [1, 0.4]), 0.35],
      [modes(n, random, { low: 700, high: 4200, count: 6, long: 0.05, start: clack }), 0.35],
      [modes(n, random, { low: 400, high: 2600, count: 5, long: 0.06, start: clack + 0.07 }), 0.3],
    ), { tail: 0.1, wet: 0.12 });
  } },
  // A nuke: the crack of it, a blow that is felt more than heard, the roar of the fireball, the
  // shock rolling on and coming back off the hills, and a rumble that goes on and on.
  nuke: { versions: 1, make: (random) => once(7.5, random, (n) => {
    const flicker = swell(n, 6, 0.35, random);
    const fire = shaped(n, random, (f) => band(f, 120, 1.2) + 0.4 * band(f, 600, 1.1), (t) => smooth(0.02, 0.4, t) * Math.exp(-t / 2.2));
    const rolls = swell(n, 1.6, 0.5, random);
    const rumble = shaped(n, random, (f) => lowpass(f, 90, 2) * highpass(f, 18), (t) => smooth(0.05, 0.8, t) * Math.exp(-t / 3.2));
    return blend(
      [shaped(n, random, (f) => highpass(f, 200) * lowpass(f, 8000), hit(0.004, 0.012)), 0.9],
      [shaped(n, random, (f) => lowpass(f, 1200) * highpass(f, 25), hit(0.004, 0.5)), 1.3],
      [tone(n, (t) => 24 * (1 + 2 * Math.exp(-t / 0.08)), 0.9, 0.004), 1.6],
      [fire.map((x, i) => x * flicker[i]), 0.9],
      [rumble.map((x, i) => x * rolls[i]), 1.2],
      [scatter(n, random, { count: 40, from: 0.5, to: 6, low: 60, high: 240, long: 0.06, fade: 0.7 }), 0.25],
      [scatter(n, random, { count: 30, from: 1, to: 6, low: 1200, high: 5000, long: 0.03, fade: 0.6 }), 0.1],
    );
  }, { tail: 0.4, wet: 0.25, peak: 0.98 }) },
  // The shock wave going by: a hard gust, and the grit and rubbish it throws about.
  whoosh: { versions: 1, make: (random) => once(3, random, (n) => blend(
    [shaped(n, random, (f) => (band(f, 300, 0.9) + 0.6 * band(f, 1200, 1) + 0.25 * band(f, 4000, 0.9)) * highpass(f, 40), (t) => smooth(0, 0.08, t) * Math.exp(-t / 0.9)), 1.2],
    [shaped(n, random, (f) => lowpass(f, 120) * highpass(f, 20), (t) => smooth(0, 0.05, t) * Math.exp(-t / 0.6)), 1],
    [scatter(n, random, { count: 80, from: 0.05, to: 2.2, low: 900, high: 6000, long: 0.004, fade: 0.5 }), 0.3],
  ), { tail: 0.2, wet: 0.2 }) },
  // The sight has found something for a missile: two quick high notes.
  beep: { versions: 1, make: (random) => once(0.2, random, (n) => glide(n, (t) => (t < 0.055 ? 1760 : 2350), (t) => smooth(0, 0.004, t) * smooth(0.11, 0.1, t) * (1 - smooth(0.042, 0.046, t) * smooth(0.06, 0.056, t)) * Math.exp(-t / 0.25), [1, 0.25]), { tail: 0.02, wet: 0.03, peak: 0.6 }) },

  // The pieces of a change of shape, which fight.js spreads over as long as the change takes.
  // A catch lets go or snaps shut: from a click to a heavy clunk.
  latch: { versions: 6, make: (random) => {
    const heavy = random();
    return once(0.35, random, (n) => blend(
      [modes(n, random, { low: 700 - 400 * heavy, high: 5200 - 2000 * heavy, count: 6, long: 0.03 + 0.06 * heavy, start: 0.003 }), 0.8],
      [tone(n, (t) => (110 + 120 * (1 - heavy)) * (1 + Math.exp(-t / 0.008)), 0.02 + 0.03 * heavy, 0.003), 0.3 + 0.9 * heavy],
    ), { tail: 0.05, wet: 0.08, peak: 0.6 + 0.3 * heavy });
  } },
  // A motor in a joint runs for a moment, up or down in pitch, with its gears.
  whir: { versions: 4, make: (random) => {
    const pitch = 280 + 380 * random();
    const long = 0.45 + 0.3 * random();
    const rising = random() < 0.5;
    const loud = (t) => smooth(0, 0.05, t) * smooth(long, long - 0.08, t);
    return once(long + 0.2, random, (n) => blend(
      [glide(n, (t) => pitch * (rising ? 0.75 + 0.4 * smooth(0, long, t) : 1.15 - 0.4 * smooth(0, long, t)), loud, [1, 0.6, 0.4, 0.25, 0.15]), 0.8],
      [shaped(n, random, (f) => band(f, pitch * 6.5, 0.35) + 0.4 * band(f, 2400, 0.7), loud), 0.35],
    ), { tail: 0.04, wet: 0.06, peak: 0.55 });
  } },
  // Air let out of a ram.
  hiss: { versions: 3, make: (random) => {
    const fade = 0.12 + 0.1 * random();
    return once(0.6, random, (n) => shaped(n, random, (f) => band(f, 4600, 1) + 0.45 * band(f, 9000, 0.6) + 0.2 * band(f, 1500, 0.8), (t) => smooth(0, 0.006, t) * Math.exp(-t / fade)), { tail: 0.03, wet: 0.06, peak: 0.5 });
  } },
  // A panel slides over another.
  slide: { versions: 3, make: (random) => {
    const long = 0.3 + 0.15 * random();
    const pitch = 700 + 600 * random();
    return once(long + 0.15, random, (n) => blend(
      [shaped(n, random, (f) => band(f, pitch, 0.7) + 0.35 * band(f, pitch * 3.1, 0.5), (t) => Math.sin(Math.PI * clamp(t / long)) ** 1.5), 0.8],
      [scatter(n, random, { count: 30, from: 0, to: long, low: 1500, high: 4500, long: 0.002, fade: 3 }), 0.3],
    ), { tail: 0.03, wet: 0.06, peak: 0.45 });
  } },
  // The last joint locks: the change is done.
  lock: { versions: 2, make: (random) => once(0.9, random, (n) => blend(
    [modes(n, random, { low: 200, high: 2800, count: 9, long: 0.22, start: 0.003 }), 0.8],
    [tone(n, (t) => 64 * (1 + 1.5 * Math.exp(-t / 0.015)), 0.09, 0.003), 1],
    [shaped(n, random, (f) => band(f, 4800, 0.9), (t) => smooth(0.04, 0.06, t) * Math.exp(-Math.max(0, t - 0.06) / 0.18)), 0.15],
  ), { tail: 0.1, wet: 0.12 }) },
  // The stomp that ends the coast: the ground gives, metal tears, and a wave runs out through the world.
  wave: { versions: 1, make: (random) => once(2.5, random, (n) => blend(
    [tone(n, (t) => 26 * (1 + 2 * Math.exp(-t / 0.08)), 0.9, 0.004), 1.3],
    [shaped(n, random, (f) => highpass(f, 200) * lowpass(f, 6000), hit(0.004, 0.01)), 0.6],
    [shaped(n, random, (f) => band(f, 260, 1.5) + 0.4 * band(f, 1400, 1), (t) => smooth(0.02, 0.5, t) * Math.exp(-Math.max(0, t - 0.5) / 0.55)), 0.8],
    [glide(n, (t) => 70 - 18 * t, (t) => smooth(0.1, 0.6, t) * smooth(2.2, 1.4, t), [1, 0.6, 0.45, 0.3, 0.2, 0.15]), 0.3],
    [scatter(n, random, { count: 40, from: 0.05, to: 1.8, low: 400, high: 3000, long: 0.01, fade: 0.5 }), 0.25],
  ), { tail: 0.3, wet: 0.25, peak: 0.95 }) },
};

// ---------------------------------------------------------------------------------- loops

/** Loops with two tracks that differ, left and right. Each joins end to end without a seam. */
const LOOPS = {
  // The wind through a ruined city: gusts, whistles in broken frames, metal creaking, and a
  // battle somewhere far off, a rumble with the odd thud. About eight seconds before it repeats.
  ruins: (random) => {
    const n = 262144;
    const gusts = swell(n, 0.3, 0.6, random);
    const wind = through(noise(n, random), (f) => (0.8 * band(f, 300, 1.3) + 0.4 * band(f, 1050, 1) + 0.12 * band(f, 2900, 0.8)) * highpass(f, 60));
    const [a, b] = [560 + 160 * random(), 880 + 220 * random()];
    const whistle = through(noise(n, random), (f) => band(f, a, 0.025) + 0.7 * band(f, b, 0.02));
    const calls = swell(n, 0.18, 1, random); // the whistles come and go
    const far = through(noise(n, random), (f) => (band(f, 50, 0.8) + 0.5 * band(f, 105, 0.7)) * highpass(f, 22));
    const war = swell(n, 0.25, 0.7, random);
    const groans = through(grains(n, 3, random, (r) => {
      const long = (1.2 + r()) * RATE;
      const pitch = 60 + 70 * r();
      const loud = 0.5 + r();
      let turn = 0;
      return { length: Math.ceil(long), value: (i) => {
        const t = i / long;
        turn += (pitch * (1 - 0.18 * t)) / RATE;
        return loud * Math.sin(Math.PI * t) ** 2 * (Math.sin(TAU * turn) + 0.5 * Math.sin(TAU * 2.76 * turn) + 0.25 * Math.sin(TAU * 5.4 * turn));
      } };
    }), (f) => lowpass(f, 700));
    const thuds = through(grains(n, 3, random, (r) => {
      const pitch = 34 + 18 * r();
      const loud = 0.4 + r();
      let turn = 0;
      return { length: Math.ceil(0.5 * RATE * 6), value: (i) => {
        turn += (pitch * (1 + Math.exp(-i / (0.03 * RATE)))) / RATE;
        return loud * Math.sin(TAU * turn) * Math.exp(-i / (0.5 * RATE));
      } };
    }), (f) => lowpass(f, 400));
    const clinks = grains(n, 5, random, (r) => {
      const step = (TAU * (2500 + 4000 * r())) / RATE;
      const loud = 0.2 + 0.5 * r();
      const ring = (0.02 + 0.03 * r()) * RATE;
      return { length: Math.ceil(ring * 6), value: (i) => loud * Math.sin(step * i) * Math.exp(-i / ring) };
    });
    // The odd sounds are given by their peaks, as against the wind's strength of 1.
    const wide = size(wind);
    return level(sum(
      [wind.map((x, i) => x * gusts[i]), 1 / wide],
      [whistle.map((x, i) => x * Math.max(0, calls[i] - 1)), 0.22 / size(whistle)],
      [far.map((x, i) => x * war[i]), 0.55 / size(far)],
      [groans, 0.9 / top(groans)],
      [thuds, 1.4 / top(thuds)],
      [clinks, 0.45 / top(clinks)],
    ));
  },
  // The jets in the robot's feet and back, burning.
  jets: (random) => {
    const n = 65536;
    const roar = even(through(noise(n, random), (f) => (band(f, 150, 1.1) + 0.85 * band(f, 560, 1.2) + 0.5 * band(f, 2300, 1.1) + 0.15 * band(f, 6500, 0.8)) * highpass(f, 35)));
    const crackle = even(grains(n, 500, random, (r) => {
      const long = (0.0005 + 0.0018 * r()) * RATE;
      const loud = r() ** 3 * (r() < 0.5 ? -1 : 1);
      return { length: Math.ceil(long * 6), value: (i) => loud * Math.exp(-i / long) };
    }));
    const flutter = swell(n, 16, 0.3, random);
    return level(roar.map((x, i) => x * flutter[i] + 0.4 * crackle[i]));
  },
  // The wheels in the robot's feet, on broken concrete: a roar, cracks in the slabs, grit.
  wheels: (random) => {
    const n = 65536;
    const roar = even(through(noise(n, random), (f) => (band(f, 520, 1.2) + 0.6 * band(f, 140, 1) + 0.2 * band(f, 2400, 0.8)) * highpass(f, 35)));
    const cracks = even(grains(n, 26, random, (r) => {
      const step = (TAU * (60 + 60 * r())) / RATE;
      const loud = 0.5 + r();
      const ring = 0.02 * RATE;
      return { length: Math.ceil(ring * 6), value: (i) => loud * Math.sin(step * i) * Math.exp(-i / ring) };
    }));
    const grit = even(through(noise(n, random), (f) => band(f, 3400, 0.7)));
    const beat = swell(n, 9, 0.35, random);
    return level(roar.map((x, i) => x * beat[i] + 0.7 * cracks[i] + 0.15 * grit[i]));
  },
  // The motors in the joints, working: a whine, its overtones and the gears' mesh.
  motors: (random) => {
    const n = 32768;
    const base = 400 + 60 * random();
    const whine = through(noise(n, random), (f) => band(f, base, 0.012) + 0.55 * band(f, 2 * base, 0.012) + 0.3 * band(f, 3 * base, 0.014) + 0.16 * band(f, 7.3 * base, 0.02) + 0.04 * band(f, 1700, 0.9));
    const unsteady = swell(n, 7, 0.3, random);
    return level(whine.map((x, i) => x * unsteady[i]));
  },
  // The rotary gun's barrels turning: the motor's whine, higher as they speed up, and their rattle.
  spin: (random) => {
    const n = 32768;
    const base = 520 + 40 * random();
    const whine = through(noise(n, random), (f) => band(f, base, 0.01) + 0.5 * band(f, 2 * base, 0.012) + 0.25 * band(f, 3 * base, 0.014));
    const rattle = even(grains(n, 120, random, (r) => {
      const step = (TAU * (1800 + 2400 * r())) / RATE;
      const loud = 0.3 + r();
      const ring = 0.003 * RATE;
      return { length: Math.ceil(ring * 6), value: (i) => loud * Math.sin(step * i) * Math.exp(-i / ring) };
    }));
    return level(blend([whine, 1], [rattle, 0.4]));
  },
  // The nuke charging: a whine that climbs as it is played faster, and a hum under it.
  charge: (random) => {
    const n = 32768;
    const whine = through(noise(n, random), (f) => band(f, 880, 0.008) + 0.4 * band(f, 1760, 0.01) + 0.2 * band(f, 2640, 0.012));
    const hum = through(noise(n, random), (f) => band(f, 110, 0.02) + 0.5 * band(f, 220, 0.02));
    const pulse = swell(n, 12, 0.3, random);
    return level(blend([whine, 1], [hum, 0.7]).map((x, i) => x * pulse[i]));
  },
  // A drone's fans: the blades beat, the air rushes, the motor whines.
  fans: (random) => {
    const n = 65536;
    const blade = 190 + 30 * random();
    const whine = 4000 + 600 * random();
    const beat = through(noise(n, random), (f) => band(f, blade, 0.02) + 0.6 * band(f, 2 * blade, 0.02) + 0.4 * band(f, 3 * blade, 0.025) + 0.25 * band(f, 4 * blade, 0.03));
    const rush = through(noise(n, random), (f) => band(f, 950, 1.3) * highpass(f, 80));
    const motor = through(noise(n, random), (f) => band(f, whine, 0.01));
    const gust = swell(n, 2.5, 0.2, random);
    return level(blend([beat, 1], [rush, 0.8], [motor, 0.12]).map((x, i) => x * gust[i]));
  },
};

/** The echo of a ruined city, for a ConvolverNode: walls near and far, then a long, dull tail. Two tracks. */
function city(random) {
  const n = Math.round(1.6 * RATE);
  return [0, 1].map((side) => {
    const track = new Float64Array(65536);
    for (let k = 0; k < 16; k++) {
      const late = 0.012 + 0.2 * random() ** 1.3;
      const at = Math.round((late + side * 0.0017 * random()) * RATE);
      const share = 0.55 * Math.exp(-late / 0.12) * (0.4 + random());
      for (let i = 0; i < 120; i++) track[at + i] += share * bell(random) * Math.exp(-i / 30);
    }
    for (let i = 400; i < n; i++) track[i] += 0.06 * bell(random) * Math.exp(-i / (0.45 * RATE)) * smooth(400, 4000, i);
    return Float32Array.from(through(track, (f) => lowpass(f, 2600, 1) * highpass(f, 110, 1)).slice(0, n));
  });
}

/** As make() in synth.js, and for the robot and the battle: { loop }, { shot }, { echo: 'city' }. */
export function make(job) {
  const made = (tracks) => ({ tracks, rate: RATE });
  if (job.loop in LOOPS) return made([101, 202].map((seed) => LOOPS[job.loop](randomFrom(seed))));
  if (job.shot in SHOTS) return made(Array.from({ length: SHOTS[job.shot].versions }, (_, i) => SHOTS[job.shot].make(randomFrom(900 + i * 7))));
  if (job.echo === 'city') return made(city(randomFrom(78)));
  return makeCar(job);
}
export const MACHINE_LOOPS = Object.keys(LOOPS);
export const MACHINE_SHOTS = Object.keys(SHOTS);
