import { REVS } from './revs.js';

// The car's sounds. synth.js works them out, in a worker; this file plays them: which ones, how
// loud, how fast, and how they reach you, from behind the car or in the driver's seat.
//
//   engine ── exhaust ─┬─ in the open, or through the bodywork ─┬─ limiter ── loudspeaker
//          └─ bay ─────┤                                        │
//   road, tyres, wind ─┤                                        │
//   sea, single sounds ┴─ echo ─────────────────────────────────┘

const LOUD = 0.9;
export const CRANKING = 0.74; // seconds the starter turns before the engine catches
const JOINTS = 22; // metres between two joints of the bridge
const [CLIFF, BRIDGE] = [0, 1]; // as in the road's kinds

// How each group of sounds is heard: how loud in the open and in the seat, and which notes the
// bodywork lets through (Hz).
const WAYS = {
  exhaust: { open: 1, seat: 0.5, wall: 520, boom: 7 },
  bay: { open: 0.42, seat: 0.5, wall: 1700 },
  tyres: { open: 0.62, seat: 0.42, wall: 1900 },
  rumble: { open: 0.12, seat: 0.42, wall: 6000 },
  air: { open: 0.5, seat: 0.46, wall: 1300 },
  far: { open: 0.5, seat: 0.16, wall: 900 },
  cabin: { open: 0.3, seat: 0.85, wall: 9000 },
  robot: { open: 0.85, seat: 0.4, wall: 1500 }, // its steps, jets, motors and guns
  battle: { open: 0.8, seat: 0.35, wall: 800 }, // shots and blasts out in the city: see fight.js
};

const engineJob = (revs, exhaust) => ({ engine: revs, exhaust });
/** What is heard first, for the bank to start on while the rest of Drive loads. */
export const FIRST = [{ shot: 'starter' }, ...REVS.map((revs) => engineJob(revs, 'standard')), { loop: 'road' }, { loop: 'rumble' }, { loop: 'wind' }, { loop: 'sea' }];
/** All that an engine on its own needs: see engineOnly. */
export const ENGINE_FIRST = FIRST.slice(0, 1 + REVS.length);

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (from, to, x) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** An echo has to come at the loudspeaker's own rate. It has no high notes, so a straight line between samples will do. */
export function resampled(track, from, to) {
  return Float32Array.from({ length: Math.floor(((track.length - 1) * to) / from) }, (_, i) => {
    const at = (i * from) / to;
    const k = Math.floor(at);
    return track[k] + (track[k + 1] - track[k]) * (at - k);
  });
}

/**
 * bank: from createBank(). recording: a file with the real engine at steady revs, recordedRpm,
 * which plays instead of the made-up exhaust. engineOnly: just the engine, for one on a stand,
 * started and stopped by whoever drives it: with the starter event, and stalled while it is off.
 */
export function createSound(context, bank, { recording, recordedRpm = 3000, engineOnly = false } = {}) {
  const output = new GainNode(context, { gain: 0 });
  const limiter = new DynamicsCompressorNode(context, { threshold: -7, knee: 7, ratio: 12, attack: 0.003, release: 0.16 });
  const mix = new GainNode(context, { gain: 1 });
  // The limiter lets the first milliseconds of a bang through. Their tops are rounded off.
  const soft = new WaveShaperNode(context, {
    curve: Float32Array.from({ length: 1025 }, (_, i) => {
      const x = i / 512 - 1;
      const over = Math.abs(x) - 0.7;
      return over <= 0 ? x : Math.sign(x) * (0.7 + 0.24 * Math.tanh(over / 0.24));
    }),
  });
  mix.connect(output).connect(limiter).connect(soft).connect(context.destination);

  const hall = new ConvolverNode(context);
  const hallShare = new GainNode(context, { gain: 0 });
  hallShare.connect(hall).connect(mix);

  // Settings follow the car smoothly. One that hardly changes is left alone, as every order costs time.
  const orders = new WeakMap();
  function ease(param, value, time = 0.04) {
    const last = orders.get(param);
    if (last !== undefined && Math.abs(last - value) <= 0.004 * Math.abs(last)) return;
    orders.set(param, value);
    param.setTargetAtTime(value, context.currentTime, time);
  }

  const ways = {};
  for (const [name, { open, seat, wall, boom }] of Object.entries(WAYS)) {
    const input = new GainNode(context);
    const outside = new GainNode(context, { gain: open });
    const inside = new GainNode(context, { gain: 0 });
    let through = new BiquadFilterNode(context, { type: 'lowpass', frequency: wall, Q: 0.4 });
    input.connect(outside).connect(mix);
    input.connect(through);
    if (boom) through = through.connect(new BiquadFilterNode(context, { type: 'peaking', frequency: 112, Q: 1.1, gain: boom }));
    through.connect(inside).connect(mix);
    ways[name] = { input, outside: outside.gain, inside: inside.gain, open, seat };
  }
  ways.exhaust.input.connect(hallShare);

  const loops = {}; // by name: { gain, rate }
  const shots = {}; // by name: the versions
  let engine = null; // the engine with one exhaust
  let retired = null; // the one it replaces, while it fades
  let wanted = 'standard';
  let sample = null;
  let on = false;
  let muted = false;
  let running = engineOnly ? -Infinity : Infinity; // when the engine fires up, on the context's clock
  let seated = 0;
  let joint = 0;
  let thumped = 0; // when a bump was last heard, on the context's clock
  let wander = 0; // no engine holds its revs exactly
  let grinding = 0; // until when, on the context's clock
  let elsewhere = false; // in the battle, where there is no sea

  function bufferOf(tracks, rate) {
    const buffer = context.createBuffer(tracks.length, tracks[0].length, rate);
    tracks.forEach((track, i) => buffer.copyToChannel(track, i));
    return buffer;
  }

  /** panned: whether it can come from one side (see steer). */
  async function addLoop(name, way, panned = false) {
    const { tracks, rate } = await bank.make({ loop: name });
    const source = new AudioBufferSourceNode(context, { buffer: bufferOf(tracks, rate), loop: true });
    const gain = new GainNode(context, { gain: 0 });
    const side = panned ? new StereoPannerNode(context) : null;
    (side ? source.connect(gain).connect(side) : source.connect(gain)).connect(ways[way].input);
    source.start(0, Math.random() * (tracks[0].length / rate));
    loops[name] = { gain: gain.gain, rate: source.playbackRate, pan: side?.pan };
  }

  async function addShot(name) {
    const { tracks, rate } = await bank.make({ shot: name });
    shots[name] = { versions: tracks.map((track) => bufferOf([track], rate)), last: -1 };
  }

  /** The engine with one exhaust: a loop for each of REVS, all in step, so that any two can play together. */
  async function makeEngine(exhaust) {
    const parts = await Promise.all(REVS.map((revs) => bank.make(engineJob(revs, exhaust))));
    const start = context.currentTime + 0.08;
    const level = new GainNode(context, { gain: 0 });
    const bayLevel = new GainNode(context, { gain: 0 });
    level.connect(ways.exhaust.input);
    bayLevel.connect(ways.bay.input);
    const revs = new ConstantSourceNode(context, { offset: 900 });
    const voices = parts.map(({ tracks, rate, rpm }) => {
      const source = new AudioBufferSourceNode(context, { buffer: bufferOf(tracks, rate), loop: true, playbackRate: 0 });
      revs.connect(new GainNode(context, { gain: 1 / rpm })).connect(source.playbackRate);
      const split = new ChannelSplitterNode(context, { numberOfOutputs: 4 });
      source.connect(split);
      const gains = [level, level, bayLevel, bayLevel].map((bus, i) => {
        const gain = new GainNode(context, { gain: 0 });
        split.connect(gain, i);
        gain.connect(bus);
        return gain.gain;
      });
      source.start(start);
      return { rpm, gains, source };
    });
    revs.start();
    const sources = [revs, ...voices.map((voice) => voice.source)];
    return {
      exhaust,
      revs: revs.offset,
      voices,
      level: level.gain,
      bayLevel: bayLevel.gain,
      stop(at) {
        for (const source of sources) source.stop(at);
        revs.onended = () => [level, bayLevel].forEach((node) => node.disconnect());
      },
    };
  }

  const extra = {}; // sounds that only some mods need, by name: the promise of each
  const need = (name, load) => (extra[name] ??= load().catch((error) => console.warn('A sound is missing.', error)));

  /** Fits mods: a turbo, or the twin muffler. The old exhaust keeps playing until the new one is ready. */
  async function fit({ turbo, twin }) {
    if (turbo) {
      need('spool', () => addLoop('spool', 'bay'));
      need('blowoff', () => addShot('blowoff'));
    }
    if (twin) {
      need('pop', () => addShot('pop'));
      need('ignite', () => addShot('ignite'));
      need('burner', () => addLoop('burner', 'exhaust'));
    }
    const exhaust = twin ? 'twin' : 'standard';
    if (wanted === exhaust) return;
    wanted = exhaust;
    const next = await makeEngine(exhaust);
    if (wanted !== exhaust) return next.stop(context.currentTime + 0.1);
    retired = engine;
    engine = next;
    retired?.level.setTargetAtTime(0, context.currentTime, 0.05);
    retired?.bayLevel.setTargetAtTime(0, context.currentTime, 0.05);
    retired?.stop(context.currentTime + 0.5);
  }

  async function loadRecording(file) {
    const buffer = await context.decodeAudioData(await (await fetch(file)).arrayBuffer());
    const source = new AudioBufferSourceNode(context, { buffer, loop: true });
    const tone = new BiquadFilterNode(context, { type: 'lowpass', frequency: 1200, Q: 0.5 });
    const gain = new GainNode(context, { gain: 0 });
    source.connect(tone).connect(gain).connect(ways.exhaust.input);
    source.start();
    sample = { rate: source.playbackRate, tone: tone.frequency, gain: gain.gain };
  }

  // What is heard first is asked for first.
  const ready = (async () => {
    const quiet = (promise) => promise.catch((error) => console.warn('A sound is missing.', error));
    const recorded = recording && loadRecording(recording).catch((error) => console.warn('The engine recording did not load, so the made-up sound plays instead.', error));
    const first = [
      quiet(addShot('starter')),
      quiet(makeEngine(wanted).then((made) => {
        if (made.exhaust === wanted) engine ??= made;
        else made.stop(context.currentTime);
      })),
    ];
    const rest = engineOnly ? [] : [
      addLoop('road', 'tyres'), addLoop('rumble', 'rumble'), addLoop('wind', 'air'), addShot('shift'), addLoop('squeal', 'tyres'), addLoop('scrub', 'tyres'),
      addShot('hit'), addLoop('scrape', 'tyres'), addShot('joint'), addLoop('sea', 'far'), addLoop('gravel', 'tyres'), addLoop('grind', 'cabin'),
      bank.make({ echo: true }).then(({ tracks, rate }) => (hall.buffer = bufferOf(tracks.map((track) => resampled(track, rate, context.sampleRate)), context.sampleRate))),
    ].map(quiet);
    await Promise.all([...first, ...rest, recorded]);
  })();

  /** Plays a single sound once. low: what reaches you of the high notes, in Hz, from far off. room: where its echo goes. */
  function play(name, { gain = 1, rate = 1, way = 'tyres', echo = 0, delay = 0, pan = 0, low = 0, room = hallShare } = {}) {
    const kind = shots[name];
    if (!kind || !on || gain < 0.01) return null;
    // Never the same version twice in a row.
    const step = kind.versions.length > 1 ? 1 + Math.floor(Math.random() * (kind.versions.length - 1)) : 0;
    kind.last = (kind.last + step + kind.versions.length) % kind.versions.length;
    const source = new AudioBufferSourceNode(context, { buffer: kind.versions[kind.last], playbackRate: rate });
    const level = new GainNode(context, { gain });
    let end = source.connect(level);
    if (low) end = end.connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: low, Q: 0.5 }));
    if (pan) end = end.connect(new StereoPannerNode(context, { pan }));
    end.connect(ways[way].input);
    if (echo) end.connect(new GainNode(context, { gain: echo })).connect(room);
    source.start(context.currentTime + delay);
    return source;
  }

  /** The car as it is now: see the handling's state. inside: whether you sit in it. away: off the coast, in the battle. */
  function update(car, { inside = false, away = false } = {}) {
    if (!on) return;
    elsewhere = away;
    const now = context.currentTime;
    if (Number(inside) !== seated) {
      seated = Number(inside);
      for (const { outside, inside: seat, open, seat: most } of Object.values(ways)) {
        ease(outside, seated ? 0 : open, 0.06);
        ease(seat, seated ? most : 0, 0.06);
      }
    }
    ease(hallShare.gain, away ? 0 : (car.kind === CLIFF ? 0.3 : car.kind === BRIDGE ? 0.1 : 0.14) * (seated ? 0.3 : 1), 0.4);
    soundEngine(car, now);
    soundTyres(car, now);
    for (const event of car.events) happened[event.type]?.(event, now);
    set('grind', now < grinding ? 0.55 : 0, 1, 0.02);
    set('spool', 0.5 * (car.spool ?? 0) ** 1.6, 0.42 + 0.95 * (car.spool ?? 0), 0.08);
    set('burner', 1.5 * (car.burn ?? 0), 0.85 + 0.25 * (car.burn ?? 0), 0.05);
  }

  /** What the handling reports, once for each time. */
  const happened = {
    // The gear lever, and the gears taking hold.
    shift: () => play('shift', { way: 'cabin', gain: 0.5, rate: 0.95 + 0.1 * Math.random() }),
    grind: (_, now) => (grinding = now + 0.32),
    starter: () => play('starter', { gain: 0.75, way: 'bay' }),
    pop: ({ strength, side }) => play('pop', { gain: 0.25 + 0.75 * strength, rate: 0.85 + 0.35 * Math.random(), way: 'exhaust', echo: 0.5, pan: side * 0.25 }),
    ignite: () => play('ignite', { gain: 1, way: 'exhaust', echo: 0.4 }),
    blowoff: ({ strength }) => play('blowoff', { gain: 0.3 + 0.5 * strength, rate: 0.92 + 0.16 * Math.random(), way: 'bay' }),
  };

  function set(name, level, rate = 1, time = 0.06) {
    const loop = loops[name];
    if (!loop) return;
    ease(loop.gain, level < 0.002 ? 0 : level, time);
    ease(loop.rate, rate, 0.05);
  }
  /** Which side a panned loop comes from, from -1 (left) to 1. */
  function steer(name, pan) {
    const loop = loops[name];
    if (loop?.pan) ease(loop.pan, pan, 0.08);
  }

  /** Sounds that only the robot and the battle need, made in the order given: { shots: [name], loops: { name: way } }. */
  function load({ shots: names = [], loops: wanted = {} }) {
    return Promise.all([
      ...names.map((name) => need(name, () => addShot(name))),
      ...Object.entries(wanted).map(([name, way]) => need(name, () => addLoop(name, way, true))),
    ]);
  }

  function soundEngine(car, now) {
    if (!shots.starter && !engine) return;
    if (running === Infinity && engine) {
      const starter = play('starter', { gain: 0.75, way: 'bay' });
      running = now + (starter ? CRANKING : 0);
    }
    // It catches with a little too much gas, then settles.
    const since = now - running;
    const flare = since > 0 ? 1100 * Math.exp(-since / 0.35) * Math.min(1, since / 0.12) : 0;
    wander += -0.08 * wander + 0.3 * (Math.random() - 0.5);
    const revs = Math.max(300, (car.rpm + flare) * (1 + wander * (car.rpm < 1300 ? 0.016 : 0.004)));
    const share = clamp(revs / 7000, 0, 1.15);
    const pull = car.cut ? 0 : clamp(car.load);
    const quick = car.cut ? 0.006 : 0.03;
    const pulling = smooth(0, 0.55, pull + (since < 0.5 ? 0.4 : 0));
    const live = since > 0 && !car.stalled ? 1 : 0;

    if (engine) {
      ease(engine.revs, revs, 0.018);
      ease(engine.level, live * (0.09 + 0.95 * share ** 1.25) * (wanted === 'twin' ? 1.8 : 1) * (sample ? 0 : 1), 0.05);
      ease(engine.bayLevel, live * (0.16 + 0.95 * share ** 1.2), 0.05);
      const at = REVS.findIndex((next) => revs < next);
      const upper = at < 0 ? REVS.length - 1 : at;
      const lower = Math.max(0, at < 0 ? upper : upper - 1);
      const t = upper === lower ? 0 : clamp(Math.log(revs / REVS[lower]) / Math.log(REVS[upper] / REVS[lower]));
      const load = [0.35 + 0.65 * pull, 0.42, 0.3 + 0.7 * pull, 0.5];
      engine.voices.forEach(({ gains }, i) => {
        const near = i === lower ? (1 - t) ** 0.7 : i === upper ? t ** 0.7 : 0;
        gains.forEach((gain, k) => ease(gain, near * load[k] * (k % 2 ? (1 - pulling) ** 0.6 : pulling ** 0.6), quick));
      });
    }
    if (sample) {
      ease(sample.rate, revs / recordedRpm, 0.02);
      ease(sample.tone, 500 + revs * 0.3 + pull * 4000, 0.05);
      ease(sample.gain, live * (0.3 + 0.35 * share + 0.35 * pull), 0.05);
    }
  }

  function soundTyres(car, now) {
    const speed = Math.hypot(car.vx, car.vy);
    const verge = car.verge ?? smooth(3.15, 3.7, Math.abs(car.d)) * (car.kind === BRIDGE ? 0 : 1); // wheels off the asphalt
    const grounded = car.contact === undefined ? 1 : smooth(0.05, 0.45, car.contact); // in the air, the tyres are quiet
    const rolling = smooth(0, 3, speed) * Math.min(1.25, (speed / 32) ** 1.15) * grounded;
    set('road', 0.62 * rolling * (1 - 0.5 * verge), 0.6 + speed / 62, 0.08);
    set('rumble', Math.min(1, speed / 26) * (0.5 + 0.5 * verge) * grounded, 0.7 + speed / 90, 0.08);
    set('gravel', verge * Math.min(1, speed / 14) * 0.8 * grounded, 0.75 + speed / 70);
    set('wind', Math.min(1.3, (speed / 44) ** 2) * 0.85, 0.72 + speed / 110, 0.15);
    // Rubber: it scrubs near its limit, and sings beyond it.
    const slip = clamp(car.slip);
    const hard = smooth(0.62, 1, Math.abs(car.ay) / 9.81) * smooth(4, 9, speed);
    set('scrub', 0.42 * Math.max(hard, slip) * (1 - verge) * grounded, 0.85 + speed / 90, 0.05);
    set('squeal', 0.85 * smooth(0.12, 0.75, slip) * (1 - 0.85 * verge) * grounded, 0.86 + 0.16 * slip + speed / 260, 0.05);
    set('scrape', Math.min(0.9, car.scrape * 0.06), 0.8 + speed / 90, 0.03);
    const sea = car.sea === undefined ? (car.kind === CLIFF || car.kind === BRIDGE ? 1 : 0.12) : 0.08 + 0.92 * car.sea; // how near the waves are
    set('sea', elsewhere ? 0 : sea * 0.5 * (1 - 0.75 * smooth(3, 22, speed)), 1, 0.6);

    if (car.knock > 1.2) play('hit', { gain: Math.min(1.1, 0.2 + car.knock * 0.09), rate: 0.9 + 0.2 * Math.random(), echo: 0.5 });
    // Joints in the bridge: first under the front wheels, then under the rear ones.
    const over = Math.floor(car.s / JOINTS);
    if (over !== joint && car.kind === BRIDGE && speed > 2) {
      const gain = Math.min(0.9, 0.2 + speed / 50);
      const rate = 0.92 + 0.16 * Math.random();
      play('joint', { gain, rate });
      play('joint', { gain: gain * 0.8, rate: rate * 0.95, delay: Math.min(0.6, 2.6 / speed) });
    }
    joint = over;
    // A wheel hits something: a kerb, a hollow, the ground after a jump. One thump at a time.
    if (car.bump > 0.7 && now - thumped > 0.15) {
      play('joint', { gain: Math.min(1, 0.15 + (car.bump - 0.7) * 0.4), rate: 0.68 + 0.12 * Math.random() });
      thumped = now;
    }
  }

  function resume() {
    on = true;
    context.resume();
    output.gain.setTargetAtTime(muted ? 0 : LOUD, context.currentTime, 0.1);
  }

  function pause() {
    on = false;
    output.gain.cancelScheduledValues(context.currentTime);
    output.gain.value = 0;
    context.suspend();
  }

  function mute(quiet = !muted) {
    muted = quiet;
    if (on) output.gain.setTargetAtTime(muted ? 0 : LOUD, context.currentTime, 0.08);
    return muted;
  }

  return { update, play, set, steer, load, fit, resume, pause, mute, ready, extra, output, ways, context, get muted() { return muted; } };
}
