import { REVS } from './revs.js';

// The sounds of an engine, and single sounds beside it. synth.js works them out, in a worker; this
// file plays them: which ones, how loud and how fast.
//
//   engine ── exhaust ─┬─ limiter ── loudspeaker
//          └─ bay ─────┤
//   loops, single ones ┘

const LOUD = 0.9;
export const CRANKING = 0.74; // seconds the starter turns before the engine catches
const BAY = 0.42; // how loud the engine bay is beside the exhaust

/** What an engine needs, for the bank to start on ahead of time. */
export const ENGINE_FIRST = [{ shot: 'starter' }, ...REVS.map((engine) => ({ engine }))];

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (from, to, x) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/**
 * bank: from createBank(). loops and shots: the names of other sounds to have ready besides the
 * engine's, see synth.js. The engine is started and stopped by whoever runs it: with the starter
 * event, and stalled while it is off.
 */
export function createSound(context, bank, { loops: wantedLoops = [], shots: wantedShots = [] } = {}) {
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
  const bay = new GainNode(context, { gain: BAY });
  bay.connect(mix);

  // Settings follow what they show smoothly. One that hardly changes is left alone, as every order costs time.
  const orders = new WeakMap();
  function ease(param, value, time = 0.04) {
    const last = orders.get(param);
    if (last !== undefined && Math.abs(last - value) <= 0.004 * Math.abs(last)) return;
    orders.set(param, value);
    param.setTargetAtTime(value, context.currentTime, time);
  }

  const loops = {}; // by name: { gain, rate }
  const shots = {}; // by name: the versions
  let engine = null;
  let on = false;
  let muted = false;
  let wander = 0; // no engine holds its revs exactly

  function bufferOf(tracks, rate) {
    const buffer = context.createBuffer(tracks.length, tracks[0].length, rate);
    tracks.forEach((track, i) => buffer.copyToChannel(track, i));
    return buffer;
  }

  async function addLoop(name) {
    const { tracks, rate } = await bank.make({ loop: name });
    const source = new AudioBufferSourceNode(context, { buffer: bufferOf(tracks, rate), loop: true });
    const gain = new GainNode(context, { gain: 0 });
    source.connect(gain).connect(mix);
    source.start(0, Math.random() * (tracks[0].length / rate));
    loops[name] = { gain: gain.gain, rate: source.playbackRate };
  }

  async function addShot(name) {
    const { tracks, rate } = await bank.make({ shot: name });
    shots[name] = { versions: tracks.map((track) => bufferOf([track], rate)), last: -1 };
  }

  /** The engine: a loop for each of REVS, all in step, so that any two can play together. */
  async function makeEngine() {
    const parts = await Promise.all(REVS.map((revs) => bank.make({ engine: revs })));
    const start = context.currentTime + 0.08;
    const level = new GainNode(context, { gain: 0 });
    const bayLevel = new GainNode(context, { gain: 0 });
    level.connect(mix);
    bayLevel.connect(bay);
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
      return { gains };
    });
    revs.start();
    engine = { revs: revs.offset, voices, level: level.gain, bayLevel: bayLevel.gain };
  }

  // What is heard first is asked for first. One that fails is left out.
  const quiet = (promise) => promise.catch((error) => console.warn('A sound is missing.', error));
  const ready = Promise.all([quiet(addShot('starter')), quiet(makeEngine()), ...wantedShots.map((name) => quiet(addShot(name))), ...wantedLoops.map((name) => quiet(addLoop(name)))]);

  /** Plays a single sound once. pan: from -1, left, to 1. delay: in seconds. */
  function play(name, { gain = 1, rate = 1, pan = 0, delay = 0 } = {}) {
    const kind = shots[name];
    if (!kind || !on || gain < 0.01) return null;
    // Never the same version twice in a row.
    const step = kind.versions.length > 1 ? 1 + Math.floor(Math.random() * (kind.versions.length - 1)) : 0;
    kind.last = (kind.last + step + kind.versions.length) % kind.versions.length;
    const source = new AudioBufferSourceNode(context, { buffer: kind.versions[kind.last], playbackRate: rate });
    let end = source.connect(new GainNode(context, { gain }));
    if (pan) end = end.connect(new StereoPannerNode(context, { pan }));
    end.connect(mix);
    source.start(context.currentTime + delay);
    return source;
  }

  /** How loud a loop is, and how fast it plays. */
  function set(name, level, rate = 1, time = 0.08) {
    const loop = loops[name];
    if (!loop) return;
    ease(loop.gain, level < 0.002 ? 0 : level, time);
    ease(loop.rate, rate, 0.05);
  }

  /** The engine as it is now. load: how hard it pulls, 0 to 1. cut: its fuel is cut. stalled: it isn't running. events: what has just happened, such as { type: 'starter' }. */
  function update({ rpm, load = 0, cut = false, stalled = false, events = [], loud = 1 }) {
    if (!on) return;
    for (const { type } of events) if (type === 'starter') play('starter', { gain: 0.75 * BAY * loud });
    if (!engine) return;
    wander += -0.08 * wander + 0.3 * (Math.random() - 0.5);
    const revs = Math.max(300, rpm * (1 + wander * (rpm < 1300 ? 0.016 : 0.004)));
    const share = clamp(revs / 7000, 0, 1.15);
    const pull = cut ? 0 : clamp(load);
    const quick = cut ? 0.006 : 0.03;
    const pulling = smooth(0, 0.55, pull);
    const live = stalled ? 0 : loud;
    ease(engine.revs, revs, 0.018);
    ease(engine.level, live * (0.09 + 0.95 * share ** 1.25), 0.05);
    ease(engine.bayLevel, live * (0.16 + 0.95 * share ** 1.2), 0.05);
    const at = REVS.findIndex((next) => revs < next);
    const upper = at < 0 ? REVS.length - 1 : at;
    const lower = Math.max(0, at < 0 ? upper : upper - 1);
    const t = upper === lower ? 0 : clamp(Math.log(revs / REVS[lower]) / Math.log(REVS[upper] / REVS[lower]));
    const share4 = [0.35 + 0.65 * pull, 0.42, 0.3 + 0.7 * pull, 0.5]; // of the four tracks: see engineLoop in synth.js
    engine.voices.forEach(({ gains }, i) => {
      const near = i === lower ? (1 - t) ** 0.7 : i === upper ? t ** 0.7 : 0;
      gains.forEach((gain, k) => ease(gain, near * share4[k] * (k % 2 ? (1 - pulling) ** 0.6 : pulling ** 0.6), quick));
    });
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

  return { update, play, set, resume, pause, mute, ready, context, get muted() { return muted; } };
}
