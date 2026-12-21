// The car's sounds, made in the browser: engine, tyres, wind and barriers. A four-cylinder
// fires twice every turn of the crank, so its note follows the revs. A recording of the
// real engine can stand in for the made-up one: content.json drive.engineSound.

const LOUD = 0.8;

export function createSound(context, { recording, recordedRpm = 3000 } = {}) {
  const output = context.createGain();
  output.gain.value = 0;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 6;
  output.connect(limiter).connect(context.destination);
  const hiss = noise(context);

  // The engine: a few waves at the firing rate and its harmonics, roughened and muffled.
  const engine = context.createGain();
  const tone = filter(context, 'lowpass', 400, 0.8);
  const rough = context.createWaveShaper();
  rough.curve = softClip(2.2);
  rough.oversample = '2x';
  rough.connect(tone).connect(engine).connect(output);
  const voices = [
    ['sawtooth', 1, 0.42],
    ['sawtooth', 1.006, 0.22], // a little out of tune with the first, so the note beats
    ['square', 0.5, 0.16], // half the firing rate: the lumpy idle
    ['triangle', 2, 0.12],
  ].map(([type, multiple, level]) => {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    const gain = context.createGain();
    gain.gain.value = recording ? 0 : level;
    oscillator.connect(gain).connect(rough);
    oscillator.start();
    return { oscillator, multiple, gain, level };
  });
  let sample = null;
  if (recording) loadRecording(recording);

  // Air through the intake and exhaust, louder with the throttle open.
  const roar = layer(hiss, filter(context, 'bandpass', 200, 1.4));
  // Tyres squealing, wind, and scraping along a barrier.
  const squeal = layer(hiss, filter(context, 'bandpass', 1100, 7));
  const squealTone = context.createOscillator(); // the whistle in a squeal
  squealTone.type = 'triangle';
  const whistle = context.createGain();
  whistle.gain.value = 0.05;
  squealTone.connect(whistle).connect(squeal.node);
  squealTone.start();
  const wind = layer(hiss, filter(context, 'lowpass', 400, 0.5));
  const scrape = layer(hiss, filter(context, 'bandpass', 2600, 2.5));
  const thud = layer(hiss, filter(context, 'lowpass', 160, 1));

  let muted = false;
  let on = false;
  let wobble = 0;

  function layer(source, shape) {
    const gain = context.createGain();
    gain.gain.value = 0;
    const player = context.createBufferSource();
    player.buffer = source;
    player.loop = true;
    player.connect(shape).connect(gain).connect(output);
    player.start(0, Math.random() * source.duration);
    return { node: gain, level: gain.gain, shape };
  }

  async function loadRecording(file) {
    try {
      const data = await (await fetch(file)).arrayBuffer();
      const buffer = await context.decodeAudioData(data);
      sample = context.createBufferSource();
      sample.buffer = buffer;
      sample.loop = true;
      sample.connect(rough);
      sample.start();
    } catch (error) {
      console.warn('The engine recording did not load, so the made-up sound plays instead.', error);
      for (const { gain, level } of voices) gain.gain.value = level;
      sample = null;
    }
  }

  /** The car as it is now: see the handling's state. */
  function update(car, seconds) {
    if (!on) return;
    const now = context.currentTime;
    const ease = (param, value, time = 0.04) => param.setTargetAtTime(value, now, time);
    const fire = (car.rpm / 60) * 2;
    const open = car.throttle;
    const share = car.rpm / 7000;
    if (sample) ease(sample.playbackRate, car.rpm / recordedRpm, 0.03);
    else for (const { oscillator, multiple } of voices) ease(oscillator.frequency, fire * multiple, 0.02);
    ease(tone.frequency, 180 + car.rpm * 0.14 + open * (900 + car.rpm * 0.25), 0.05);
    ease(engine.gain, 0.2 + 0.25 * open + 0.12 * share, 0.06);
    ease(roar.shape.frequency, fire * 2.5 + 120);
    ease(roar.level, open * (0.03 + 0.12 * share), 0.08);

    wobble += seconds * 9;
    const squealing = car.slip * Math.min(1, Math.hypot(car.vx, car.vy) / 8);
    ease(squeal.shape.frequency, 950 + 180 * Math.sin(wobble) + 120 * squealing);
    ease(squealTone.frequency, 820 + 60 * Math.sin(wobble * 0.7));
    ease(squeal.level, squealing * 0.32, 0.05);

    const speed = Math.hypot(car.vx, car.vy);
    ease(wind.shape.frequency, 250 + speed * 22, 0.2);
    ease(wind.level, Math.min(0.4, (speed / 55) ** 2 * 0.32), 0.2);
    ease(scrape.level, Math.min(0.35, car.scrape * 0.04), 0.03);
    if (car.knock > 1.2) {
      thud.level.cancelScheduledValues(now);
      thud.level.setValueAtTime(Math.min(1, car.knock * 0.18), now);
      thud.level.setTargetAtTime(0, now + 0.02, 0.08);
    }
  }

  function resume() {
    on = true;
    context.resume();
    output.gain.setTargetAtTime(muted ? 0 : LOUD, context.currentTime, 0.15);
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

  return { update, resume, pause, mute, get muted() { return muted; } };
}

function filter(context, type, frequency, q) {
  const node = context.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

/** Two seconds of white noise, played in a loop by every layer that needs it. */
function noise(context) {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Rounds off the tops of the waves, which adds the rasp of an engine. */
function softClip(amount) {
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}
