// Every sound in Drive is worked out from numbers, so there are no recordings to download and
// none to license. This file only does the sums: it runs in a worker (worker.js), and in Node
// for tests. Nothing here knows about Web Audio.
//
// The engine is made the way it happens in the car. Each cylinder lets out a pulse of gas when
// its exhaust valve opens, a little different each time. The pulses travel through the pipes and
// boxes of the exhaust, which let some pitches through and hold others back, and what leaves the
// tailpipe is what you hear. The intake works the same way in the other direction, and the valve
// gear ticks on top. All loops join end to end without a seam, because they are worked out as
// circles: whatever runs over the end comes in again at the start.

export const RATE = 32000; // samples a second

// ---------------------------------------------------------------------------------- basics

/** Numbers from 0 to 1 that look random but come out the same every time. */
export function randomFrom(seed) {
  let a = (seed * 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const bell = (random) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (from, to, x) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

const plans = new Map();
/** What the transform of n samples needs: the order to visit them in, and the turns. */
function plan(n) {
  if (!plans.has(n)) {
    const order = new Uint32Array(n);
    for (let i = 1; i < n; i++) order[i] = (order[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
    const cos = new Float64Array(n / 2);
    const sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      cos[i] = Math.cos((2 * Math.PI * i) / n);
      sin[i] = -Math.sin((2 * Math.PI * i) / n);
    }
    plans.set(n, { order, cos, sin });
  }
  return plans.get(n);
}

/** The Fourier transform, in place. The length must be a power of two. */
export function fft(re, im, back = false) {
  const n = re.length;
  const { order, cos, sin } = plan(n);
  for (let i = 1; i < n; i++) {
    const j = order[i];
    if (j <= i) continue;
    const a = re[i];
    re[i] = re[j];
    re[j] = a;
    const b = im[i];
    im[i] = im[j];
    im[j] = b;
  }
  const way = back ? -1 : 1;
  for (let half = 1; half < n; half *= 2) {
    const stride = n / (2 * half);
    for (let start = 0; start < n; start += 2 * half) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * stride];
        const wi = way * sin[k * stride];
        const a = start + k;
        const b = a + half;
        const x = re[b] * wr - im[b] * wi;
        const y = re[b] * wi + im[b] * wr;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
  if (back) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

/**
 * A filter as a table for circular signals of n samples, from a function of frequency.
 * shape(f, out, k) returns a plain number, or puts its two parts in out and returns nothing.
 */
function table(n, shape, most = RATE / 2) {
  const re = new Float64Array(n / 2 + 1);
  const im = new Float64Array(n / 2 + 1);
  const out = [0, 0];
  for (let k = 1, end = Math.min(n / 2, Math.floor((most * n) / RATE)); k <= end; k++) {
    const value = shape((k * RATE) / n, out, k);
    if (value !== undefined) re[k] = value;
    else {
      re[k] = out[0];
      im[k] = out[1];
    }
  }
  return { re, im };
}

/**
 * Sends circular signals through a filter each, and adds them up. pairs: [signal, table].
 * Two signals at a time go through one transform, as its two parts.
 */
function filtered(...pairs) {
  const n = pairs[0][0].length;
  const sumRe = new Float64Array(n);
  const sumIm = new Float64Array(n);
  const none = { re: new Float64Array(n / 2 + 1), im: new Float64Array(n / 2 + 1) };
  for (let p = 0; p < pairs.length; p += 2) {
    const re = Float64Array.from(pairs[p][0]);
    const im = pairs[p + 1] ? Float64Array.from(pairs[p + 1][0]) : new Float64Array(n);
    const { re: ar, im: ai } = pairs[p][1];
    const { re: br, im: bi } = pairs[p + 1]?.[1] ?? none;
    fft(re, im);
    for (let k = 1; k < n / 2; k++) {
      const xr = (re[k] + re[n - k]) / 2;
      const xi = (im[k] - im[n - k]) / 2;
      const yr = (im[k] + im[n - k]) / 2;
      const yi = (re[n - k] - re[k]) / 2;
      sumRe[k] += xr * ar[k] - xi * ai[k] + yr * br[k] - yi * bi[k];
      sumIm[k] += xr * ai[k] + xi * ar[k] + yr * bi[k] + yi * br[k];
    }
  }
  for (let k = 1; k < n / 2; k++) {
    sumRe[n - k] = sumRe[k];
    sumIm[n - k] = -sumIm[k];
  }
  fft(sumRe, sumIm, true);
  return sumRe;
}
const through = (signal, shape) => filtered([signal, table(signal.length, shape)]);

const noise = (n, random) => Float64Array.from({ length: n }, () => bell(random));
/** Adds up signals, each given as [signal, share]. */
function sum(...parts) {
  const total = new Float64Array(parts[0][0].length);
  for (const [signal, share] of parts) for (let i = 0; i < total.length; i++) total[i] += signal[i] * share;
  return total;
}

/** A bell-shaped band: how much of frequency f gets through round a middle, in octaves. */
const band = (f, middle, octaves) => Math.exp(-((Math.log2(f / middle) / octaves) ** 2));
const lowpass = (f, corner, order = 2) => 1 / Math.sqrt(1 + (f / corner) ** (2 * order));
const highpass = (f, corner, order = 2) => 1 / Math.sqrt(1 + (corner / f) ** (2 * order));

/** How loud a signal seems. Ears, and small loudspeakers even more so, make little of the lowest notes. */
function loudness(signal) {
  const deep = 1 - Math.exp((-2 * Math.PI * 170) / RATE);
  const high = 1 - Math.exp((-2 * Math.PI * 7000) / RATE);
  let low = 0;
  let heard = 0;
  let power = 0;
  for (const value of signal) {
    low += (value - low) * deep;
    heard += (value - low - heard) * high;
    power += heard * heard;
  }
  return Math.sqrt(power / signal.length);
}

/** The same loudness for everything, so that the mix in player.js works with plain numbers. */
function level(signal, loud = 0.12, limit = 0.95) {
  const gain = loud / (loudness(signal) || 1);
  // Tops that would clip are rounded off, as in a microphone.
  return Float32Array.from(signal, (value) => {
    const x = value * gain;
    return Math.abs(x) < 0.5 * limit ? x : Math.sign(x) * limit * (0.5 + 0.5 * Math.tanh((Math.abs(x) / limit - 0.5) * 2));
  });
}

/** Slow, uneven swelling between 1 - depth and 1 + depth that closes on itself. rate: about how many swells a second. */
function swell(n, rate, depth, random) {
  const count = Math.max(4, Math.round((n / RATE) * rate * 2));
  const points = Float64Array.from({ length: count }, () => bell(random));
  const result = new Float64Array(n);
  let most = 1e-9;
  for (let i = 0; i < n; i++) {
    const at = (i / n) * count;
    const k = Math.floor(at);
    const t = at - k;
    const before = points[(k + count - 1) % count];
    const a = points[k];
    const b = points[(k + 1) % count];
    const after = points[(k + 2) % count];
    result[i] = a + 0.5 * t * (b - before + t * (2 * before - 5 * a + 4 * b - after + t * (3 * (a - b) + after - before)));
    most = Math.max(most, Math.abs(result[i]));
  }
  return result.map((value) => 1 + (depth * value) / most);
}

// ---------------------------------------------------------------------------------- pipes

const AIR = 1.2;

/**
 * A row of pipes and boxes as one filter, worked out with transfer matrices: pressure and flow at
 * one end of each piece follow from those at the other end. pieces: [length, diameter, lining] in
 * metres; the lining is how much of the high notes it soaks up each metre. speed: of sound in the
 * gas, at both ends. branches: other pipes at the start, such as the other three of a manifold.
 * Returns shape(f, out): the flow out of the open end for a flow into the first piece.
 */
function pipes(pieces, { speed = [560, 420], branches = [], source = 0.35, leak = 0 } = {}) {
  const area = (d) => (Math.PI * d * d) / 4;
  const total = pieces.reduce((length, [l]) => length + l, 0);
  let gone = 0;
  const row = pieces.map(([length, wide, lining = 0]) => {
    const c = speed[0] + ((speed[1] - speed[0]) * (gone + length / 2)) / total;
    gone += length;
    return { length, wide, lining, c, z: (AIR * c) / area(wide) };
  });
  const last = row.at(-1);
  return (f, out) => {
    const w = 2 * Math.PI * f;
    // The open end: a little of the pressure is spent on moving the air outside.
    const ka = (w / last.c) * (last.wide / 2);
    let pr = last.z * Math.min(1, (ka * ka) / 4);
    let pi = last.z * Math.min(0.6, 0.6 * ka);
    let ur = 1;
    let ui = 0;
    const root = 0.00032 * Math.sqrt(f);
    const soaked = Math.min(1, (f / 900) ** 0.9);
    for (let i = row.length - 1; i >= 0; i--) {
      const { length, wide, lining, c, z } = row[i];
      const a = (root / wide + 0.00004 * f + lining * soaked) * length;
      const b = (w / c) * length;
      // cosh and sinh of a + jb
      const up = Math.exp(a);
      const ch = (up + 1 / up) / 2;
      const sh = (up - 1 / up) / 2;
      const co = Math.cos(b);
      const si = Math.sin(b);
      const cr = ch * co;
      const ci = sh * si;
      const sr = sh * co;
      const sj = ch * si;
      const nextPr = pr * cr - pi * ci + z * (ur * sr - ui * sj);
      const nextPi = pr * ci + pi * cr + z * (ur * sj + ui * sr);
      const nextUr = ur * cr - ui * ci + (pr * sr - pi * sj) / z;
      ui = ur * ci + ui * cr + (pr * sj + pi * sr) / z;
      ur = nextUr;
      pr = nextPr;
      pi = nextPi;
      if (i === 1) {
        // The other branches of the manifold hang on the end of the first piece, closed at their valves.
        for (let k = 0; k < branches.length; k++) {
          const y = Math.tan((w / row[0].c) * branches[k]);
          const damped = y / (1 + (0.12 * y) ** 2) / row[0].z;
          ur -= pi * damped;
          ui += pr * damped;
        }
      }
    }
    // The valve gives way a little, which keeps the notes of the pipes from ringing on.
    const give = source / row[0].z;
    const dr = ur + pr * give;
    const di = ui + pi * give;
    const size = dr * dr + di * di;
    const leaked = leak * lowpass(f, 2400, 1);
    const late = w * 0.0031;
    out[0] = dr / size + leaked * Math.cos(late);
    out[1] = -di / size - leaked * Math.sin(late);
  };
}

/** Echoes from the road and the car itself, and a short dull tail, as a filter. */
function surroundings(n, random, { tail = 0.09, wet = 0.16, first = [[0.0011, 0.5], [0.0032, 0.34], [0.0074, 0.26], [0.0127, 0.2], [0.0211, 0.13]] } = {}) {
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re[0] = 1;
  for (const [late, share] of first) re[Math.round(late * RATE)] += share * (random() < 0.5 ? -1 : 1);
  const length = Math.min(n, Math.round(tail * 5 * RATE));
  for (let i = 0; i < length; i++) re[i] += (wet * bell(random) * Math.exp(-i / (tail * RATE)) * Math.min(1, i / 200)) / Math.sqrt(tail * RATE * 0.5);
  fft(re, im);
  return { re, im };
}

/** Two filters one after the other. */
function chained(first, second) {
  const n = first.re.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    re[k] = first.re[k] * second.re[k] - first.im[k] * second.im[k];
    im[k] = first.re[k] * second.im[k] + first.im[k] * second.re[k];
  }
  return { re, im };
}

/** A table for signals twice as long: the steps in between are filled in. */
function finer({ re, im }) {
  const halfway = (list) => Float64Array.from({ length: 2 * list.length - 1 }, (_, k) => (k % 2 ? (list[k >> 1] + list[(k >> 1) + 1]) / 2 : list[k >> 1]));
  return { re: halfway(re), im: halfway(im) };
}

// ---------------------------------------------------------------------------------- the engine

// The exhausts to choose from. pieces: down pipe, catalyst, pipe, middle box, pipe, rear box in two
// chambers, tailpipe. leak: how much gets out through the thin walls of the boxes. rasp: how far the pulses steepen on their way. hiss: the rush of gas.
const EXHAUSTS = {
  standard: {
    pieces: [[0.9, 0.046], [0.14, 0.08, 0.4], [1.0, 0.046], [0.32, 0.062, 1], [0.75, 0.044], [0.17, 0.092, 0.4], [0.1, 0.044], [0.23, 0.092, 0.6], [0.31, 0.041]],
    leak: 0.06, rasp: 0.6, hiss: 0.14, tail: 0.05,
  },
  twin: {
    pieces: [[0.75, 0.056], [0.1, 0.08, 0.2], [1.15, 0.057], [0.3, 0.072, 0.5], [0.8, 0.057], [0.36, 0.088, 0.7], [0.22, 0.07]],
    leak: 0.12, rasp: 1.6, hiss: 0.26, tail: 0.09,
  },
};
const RUNNERS = [0.42, 0.36, 0.34, 0.4]; // metres from each cylinder to where the pipes join
const ORDER = [0, 2, 3, 1]; // cylinders 1, 3, 4, 2

const SHORT = 32768; // samples in most loops. Those for low revs are twice as long
const known = new Map();
/** Works a thing out once and keeps it. */
function keep(key, work) {
  if (!known.has(key)) known.set(key, work());
  return known.get(key);
}

/** What each cylinder sounds like through the whole exhaust. The same at any revs. */
function plumbing(exhaust, n) {
  return keep(`${exhaust} ${n}`, () => {
    const { tail } = EXHAUSTS[exhaust];
    const room = surroundings(n, randomFrom(5), { tail });
    return { room, cylinders: exhaustPipes(exhaust).map((pipe) => chained(n === SHORT ? pipe : finer(pipe), room)) };
  });
}
function exhaustPipes(exhaust) {
  return keep(exhaust, () => {
    const { pieces, leak } = EXHAUSTS[exhaust];
    return RUNNERS.map((own, i) => toAir(pipes([[own, 0.036], ...pieces], { branches: RUNNERS.filter((_, k) => k !== i), leak }), (f) => lowpass(f, 6500, 1.5) * highpass(f, 22)));
  });
}
/** From the flow at an opening to the sound in the air: a small opening sends out high notes better. */
function toAir(pipe, tone) {
  return table(SHORT, (f, out) => {
    pipe(f, out);
    const strong = (f / 200) * tone(f);
    const real = out[0];
    out[0] = -out[1] * strong;
    out[1] = real * strong;
  }, 9500);
}

/** The intake, with the throttle open or nearly closed. */
function airways(pulling, n, room) {
  return keep(`intake ${pulling} ${n}`, () => {
    const pipe = keep(`intake ${pulling}`, () => toAir(
      pipes([[0.33, 0.042], [0.26, 0.12, 0.3], [0.09, pulling ? 0.055 : 0.02], [0.55, 0.06], [0.28, 0.2, 0.9], [0.38, 0.055]], { speed: [345, 340], source: 0.5 }),
      (f) => lowpass(f, 2600, 1.5) * highpass(f, 25),
    ));
    return chained(n === SHORT ? pipe : finer(pipe), room);
  });
}

/**
 * One loop of the engine at steady revs, as four tracks: exhaust pulling, exhaust coasting,
 * engine bay pulling, engine bay coasting. All loops start at the same moment of the engine's
 * cycle. Returns { tracks, rpm }: the revs are adjusted so that a whole number of cycles fits.
 */
export function engineLoop(about, exhaust = 'standard') {
  const { rasp, hiss } = EXHAUSTS[exhaust];
  const n = about < 1500 ? 2 * SHORT : SHORT;
  const cycles = Math.max(4, Math.round((n / RATE) * (about / 120)));
  const rpm = (cycles * 120 * RATE) / n;
  const cycle = n / cycles; // samples in two turns of the crank
  const degree = cycle / 720;
  const speed = clamp(rpm / 7000, 0, 1.1);

  const { cylinders, room } = plumbing(exhaust, n);

  const exhaustTrack = (pulling) => {
    const random = randomFrom(pulling ? 21 : 22);
    const flows = RUNNERS.map(() => new Float64Array(n));
    const rush = new Float64Array(n);
    // Cylinders are never quite alike, and no two bangs are. At idle they differ most.
    const uneven = pulling ? 0.035 + 0.1 * (1 - smooth(900, 2600, rpm)) : 0.16 + 0.12 * (1 - smooth(900, 3000, rpm));
    const own = RUNNERS.map(() => 1 + 0.05 * bell(random));
    const blow = 0.00035 * RATE + 11 * degree; // the first burst as the valve opens
    const push = 195 * degree; // then the piston pushes out the rest
    for (let c = 0; c < cycles; c++) {
      ORDER.forEach((cylinder, k) => {
        const strength = own[cylinder] * Math.max(0.1, 1 + uneven * bell(random));
        const start = c * cycle + (k * 180 + 130 + 0.8 * bell(random)) * degree;
        const [burst, rest] = pulling ? [1, 0.17 + 0.05 * speed] : [-0.2 + 0.24 * (random() < 0.25 ? random() : 0), 0.1];
        const flow = flows[cylinder];
        for (let i = Math.ceil(start), end = start + push * 1.02; i < end; i++) {
          const t = i - start;
          const x = t / blow;
          const value = strength * (burst * x * Math.exp(1 - x) + rest * Math.sin(Math.PI * clamp(t / push)));
          flow[i % n] += value;
          rush[i % n] += Math.abs(value);
        }
      });
    }
    // Strong pulses steepen on their way through the pipes, which adds the rasp of high revs.
    const sharpen = pulling ? rasp * (0.25 + 0.75 * speed) : 0.1;
    const heard = filtered(...flows.map((flow, i) => [flow.map((x) => x + sharpen * 0.5 * x * Math.abs(x)), cylinders[i]]));
    // Gas rushing out of the pipe, stronger with each pulse.
    const breath = through(noise(n, random), (f) => band(f, 1300 + 1500 * speed, 1.5) * lowpass(f, 7000, 1));
    const flow = through(rush, (f) => lowpass(f, 900, 1));
    let steady = 0;
    for (const value of rush) steady += value / n;
    const air = breath.map((x, i) => x * Math.max(0, flow[i] + steady) ** 1.4);
    const airy = (hiss * loudness(heard) * (pulling ? 0.7 + 0.8 * speed : 0.8)) / (loudness(air) || 1);
    return level(sum([heard, 1], [air, airy]));
  };

  // The engine bay: air drawn in, the valve gear, and the knock of each bang through the block.
  const modes = (list, sharp) => table(n, (f, out) => {
    out[0] = out[1] = 0;
    for (const [middle, share] of list) {
      const off = sharp * (f / middle - middle / f);
      const size = share / (1 + off * off);
      out[0] += size;
      out[1] -= size * off;
    }
  });
  const block = keep(`block ${n}`, () => modes([[410, 1], [690, 0.9], [1020, 0.8], [1480, 0.7], [2150, 0.5], [2900, 0.35]], 5));
  const metal = keep(`metal ${n}`, () => modes([[1250, 0.4], [1900, 0.6], [2700, 0.9], [3600, 1], [4700, 0.8], [6100, 0.5]], 9));

  const bayTrack = (pulling) => {
    const random = randomFrom(pulling ? 31 : 32);
    const drawn = new Float64Array(n);
    const ticks = new Float64Array(n);
    const knocks = new Float64Array(n);
    const hit = (track, at, strength) => {
      const place = ((at % n) + n) % n;
      const i = Math.floor(place);
      track[i] += strength * (1 - (place - i));
      track[(i + 1) % n] += strength * (place - i);
    };
    for (let c = 0; c < cycles; c++) {
      ORDER.forEach((cylinder, k) => {
        const start = c * cycle + (k * 180 + 352) * degree;
        const draw = 235 * degree;
        const strength = (pulling ? 1 : 0.13) * (1 + 0.04 * bell(random));
        for (let i = Math.ceil(start); i < start + draw; i++) drawn[i % n] -= strength * Math.sin((Math.PI * (i - start)) / draw) ** 1.3;
        for (const [when, hard] of [[-12, 0.35], [118, 1], [-8, 0.4], [225, 0.9]]) {
          for (const pair of [0, 1.6]) hit(ticks, start + (when + pair + 0.6 * bell(random)) * degree, hard * (0.55 + 0.45 * random()));
        }
        hit(knocks, start + (370 + 1.5 * bell(random)) * degree, (pulling ? 1 : 0.18) * (1 + 0.12 * bell(random)));
      });
    }
    const growl = filtered([drawn, airways(pulling, n, room)]);
    const click = filtered([ticks, metal]);
    const knock = filtered([knocks, block]);
    const rush = through(noise(n, random), (f) => band(f, pulling ? 900 : 2600, 1.4));
    const share = (signal, amount) => [signal, amount / (loudness(signal) || 1)];
    return level(sum(share(growl, pulling ? 1 : 0.35), share(click, 0.3 - 0.08 * speed), share(knock, pulling ? 0.4 : 0.25), share(rush, pulling ? 0.08 + 0.12 * speed : 0.14)));
  };

  return { rpm, tracks: [exhaustTrack(true), exhaustTrack(false), bayTrack(true), bayTrack(false)] };
}

function size(signal) {
  let power = 0;
  for (const value of signal) power += value * value;
  return Math.sqrt(power / signal.length);
}

// ---------------------------------------------------------------------------------- loops

/** A signal brought to a size of 1, so that shares are easy to choose. */
const even = (signal) => {
  const most = size(signal) || 1;
  return signal.map((x) => x / most);
};
const grains = (n, count, random, make) => {
  const track = new Float64Array(n);
  for (let k = 0; k < count; k++) {
    const { length, value } = make(random);
    const start = Math.floor(random() * n);
    for (let i = 0; i < length; i++) track[(start + i) % n] += value(i);
  }
  return track;
};

/** Loops with two tracks that differ, left and right, so that they seem to come from all round. */
const LOOPS = {
  // Tyres rolling on asphalt: a roar round 800 Hz, and the rumble of the road underneath.
  road: (random) => {
    const n = 65536;
    const roar = through(noise(n, random), (f) => (band(f, 780, 1.1) + 0.5 * band(f, 210, 1.3) + 0.1 * band(f, 2600, 0.8)) * highpass(f, 40));
    const beat = swell(n, 14, 0.35, random);
    return level(roar.map((x, i) => x * beat[i]));
  },
  // The rumble that comes in through the body, and is felt more than heard.
  rumble: (random) => {
    const n = 65536;
    const low = through(noise(n, random), (f) => (band(f, 62, 0.7) + 0.6 * band(f, 118, 0.5) + 0.25 * band(f, 210, 0.7)) * highpass(f, 24));
    const beat = swell(n, 5, 0.45, random);
    return level(low.map((x, i) => x * beat[i]));
  },
  // Grass and small stones: many tiny knocks.
  gravel: (random) => {
    const n = 65536;
    const stones = grains(n, 5200, random, (r) => {
      const f = 900 * 5 ** r();
      const long = 0.0015 + 0.006 * r();
      const loud = 0.06 + r() ** 5;
      const [w, late] = [(2 * Math.PI * f) / RATE, long * RATE];
      return { length: Math.ceil(late * 6), value: (i) => loud * Math.sin(w * i) * Math.exp(-i / late) };
    });
    const under = through(noise(n, random), (f) => band(f, 260, 1) + 0.4 * band(f, 90, 0.7));
    return level(sum([stones, 1 / size(stones)], [under, 0.7 / size(under)]));
  },
  // A tyre that slides sings: it sticks and slips several hundred times a second, never quite evenly.
  squeal: (random) => {
    const n = 65536;
    const voices = [742, 811].map((note) => {
      const drift = swell(n, 5, 0.05, random);
      const shiver = swell(n, 38, 0.012, random);
      const hold = swell(n, 9, 0.55, random);
      let turn = 0;
      let total = 0;
      for (let i = 0; i < n; i++) total += note * drift[i] * shiver[i];
      const exact = Math.round(total / RATE) / (total / RATE); // so that it ends where it began
      return Float64Array.from({ length: n }, (_, i) => {
        turn += (note * drift[i] * shiver[i] * exact) / RATE;
        const x = turn % 1;
        return (2 * x - 1 + 0.7 * Math.sin(2 * Math.PI * turn)) * hold[i];
      });
    });
    const sung = through(sum([voices[0], 1], [voices[1], 0.8]), (f) => band(f, 860, 0.55) + 0.55 * band(f, 1720, 0.4) + 0.3 * band(f, 2900, 0.4) + 0.04);
    const scrub = through(noise(n, random), (f) => band(f, 1100, 0.9));
    return level(sum([sung, 1 / size(sung)], [scrub, 0.3 / size(scrub)]));
  },
  // Rubber that scrubs, before it sings and when a wheel is locked.
  scrub: (random) => {
    const n = 65536;
    const base = through(noise(n, random), (f) => band(f, 520, 1.1) + 0.35 * band(f, 1500, 0.8));
    const judder = swell(n, 90, 0.8, random);
    return level(base.map((x, i) => x * judder[i]));
  },
  // Air round the body: a low roar, and a hiss at the pillars and mirrors that comes and goes.
  wind: (random) => {
    const n = 131072;
    const roar = even(through(noise(n, random), (f) => band(f, 130, 1.5) * highpass(f, 30)));
    const edge = even(through(noise(n, random), (f) => band(f, 1500, 1.3) + 0.35 * band(f, 620, 0.25) + 0.25 * band(f, 940, 0.2)));
    const gusts = swell(n, 1.6, 0.5, random);
    const flutter = swell(n, 11, 0.4, random);
    return level(roar.map((x, i) => x * gusts[i] + 0.42 * edge[i] * gusts[(i + 9000) % n] * flutter[i]));
  },
  // The sea below the road: waves that build up, break and run out.
  sea: (random) => {
    const n = 262144;
    const base = noise(n, random);
    const deep = even(through(base, (f) => band(f, 170, 1.4)));
    const foam = even(through(noise(n, random), (f) => band(f, 1900, 1.4) * lowpass(f, 4500, 1)));
    const waves = new Float64Array(n).fill(0.25);
    for (let k = 0; k < 4; k++) {
      const start = ((k + 0.3 * random()) / 4) * n;
      const strong = 0.6 + 0.5 * random();
      for (let i = 0; i < n * 0.6; i++) {
        const t = i / RATE;
        waves[Math.floor(start + i) % n] += strong * smooth(0, 1.1, t) * Math.exp(-Math.max(0, t - 1) / 1.5);
      }
    }
    return level(deep.map((x, i) => 0.7 * x * waves[i] + 0.75 * foam[i] * waves[(i + n - 11000) % n] ** 2));
  },
  // Sheet metal along a barrier.
  scrape: (random) => {
    const n = 65536;
    const bite = noise(n, random).map((x) => x * (Math.abs(x) > 1.3 ? 1 : 0.22));
    const rings = [430, 780, 1160, 1690, 2380, 3140, 4270, 5600].map((f) => [f * (0.95 + 0.1 * random()), 0.4 + 0.6 * random()]);
    const metal = through(bite, (f) => rings.reduce((total, [middle, share]) => total + share / (1 + (22 * (f / middle - middle / f)) ** 2), 0.05));
    const beat = swell(n, 17, 0.6, random);
    return level(metal.map((x, i) => x * beat[i]));
  },
  // Gears that don't mesh.
  grind: (random) => {
    const n = 32768;
    const teeth = new Float64Array(n);
    for (let i = 0; i < n; i += 182 + Math.floor(40 * random())) teeth[i] = 0.4 + random();
    const crunch = through(teeth, (f) => band(f, 640, 0.6) + 0.8 * band(f, 1900, 0.5) + 0.4 * band(f, 3600, 0.5));
    return level(crunch);
  },
  // The turbine: a high note with weaker ones beside it. It is played faster as the turbo speeds up.
  spool: (random) => {
    const n = 32768;
    const turns = Math.round((3000 * n) / RATE);
    const note = Float64Array.from({ length: n }, (_, i) => {
      const x = (2 * Math.PI * turns * i) / n;
      return Math.sin(x + 0.25 * Math.sin((2 * Math.PI * 9 * i) / n)) + 0.25 * Math.sin((x * (turns - 340)) / turns) + 0.2 * Math.sin((x * (turns + 340)) / turns);
    });
    const breath = through(noise(n, random), (f) => band(f, 3000, 0.22) + 0.3 * band(f, 1500, 0.8));
    return level(sum([note, 0.55 / size(note)], [breath, 1 / size(breath)]));
  },
  // The boost: burning gas that roars out of both pipes.
  burner: (random) => {
    const n = 65536;
    const roar = even(through(noise(n, random), (f) => (band(f, 95, 1) + 0.7 * band(f, 330, 1.1) + 0.28 * band(f, 1500, 1.2)) * highpass(f, 28)));
    const crackle = even(grains(n, 700, random, (r) => {
      const long = (0.0006 + 0.0022 * r()) * RATE;
      const loud = r() ** 3 * (r() < 0.5 ? -1 : 1);
      return { length: Math.ceil(long * 6), value: (i) => loud * Math.exp(-i / long) * (i < 2 ? 0.5 : 1) };
    }));
    const flicker = swell(n, 26, 0.45, random);
    return level(roar.map((x, i) => x * flicker[i] + 0.5 * crackle[i]));
  },
};

// ---------------------------------------------------------------------------------- single sounds

const seconds = (long) => {
  let n = 1024;
  while (n < long * RATE) n *= 2;
  return n;
};

/** A single sound: made(n, random) in the open air, with an echo. */
function once(long, random, made, { peak = 0.9, tail = 0.12, wet = 0.2 } = {}) {
  const n = seconds(long * 1.6); // with room, so that nothing runs over the end into the start
  const dry = made(n, random);
  const heard = filtered([dry, surroundings(n, random, { tail, wet })]);
  const length = Math.round(long * RATE);
  let most = 1e-9;
  for (let i = 0; i < length; i++) most = Math.max(most, Math.abs(heard[i]));
  return Float32Array.from({ length }, (_, i) => (heard[i] / most) * peak * smooth(length, length * 0.86, i));
}
const burst = (n, start, long, random) => Float64Array.from({ length: n }, (_, i) => (i < start * RATE ? 0 : bell(random) * Math.exp(-(i / RATE - start) / long)));
const tone = (n, note, long, start = 0) => {
  let turn = 0;
  return Float64Array.from({ length: n }, (_, i) => {
    const t = i / RATE - start;
    if (t < 0) return 0;
    turn += note(t) / RATE;
    return Math.sin(2 * Math.PI * turn) * Math.exp(-t / long) * Math.min(1, t * 900);
  });
};

/** Each kind has a few versions, so that it never sounds the same twice in a row. */
const SHOTS = {
  // Fuel that catches fire in the exhaust.
  pop: { versions: 6, make: (random) => {
    const deep = 95 + 75 * random();
    return once(0.55, random, (n) => {
      const crack = through(burst(n, 0.001, 0.0022 + 0.003 * random(), random), (f) => band(f, 1300, 1.7));
      const body = through(burst(n, 0.001, 0.016 + 0.014 * random(), random), (f) => band(f, 380, 1.2));
      const thump = tone(n, (t) => deep * (1 + 1.2 * Math.exp(-t / 0.012)), 0.034);
      return sum([crack, 0.75 / size(crack)], [body, 0.9 / size(body)], [thump, 0.8 / size(thump)]);
    }, { tail: 0.16, wet: 0.3 });
  } },
  // The boost catching fire.
  ignite: { versions: 2, make: (random) => once(1.1, random, (n) => {
    const thump = tone(n, (t) => 46 + 120 * Math.exp(-t / 0.05), 0.22);
    const whoosh = through(noise(n, random), (f) => band(f, 420, 1.5)).map((x, i) => x * smooth(0, 0.05, i / RATE) * Math.exp(-i / RATE / 0.3));
    const crack = through(burst(n, 0.002, 0.004, random), (f) => band(f, 1700, 1.4));
    return sum([thump, 1 / size(thump)], [whoosh, 0.9 / size(whoosh)], [crack, 0.4 / size(crack)]);
  }, { tail: 0.2, wet: 0.3 }) },
  // The turbo lets off steam when the throttle closes: a sneeze, with a flutter.
  blowoff: { versions: 3, make: (random) => {
    const flutter = 23 + 9 * random();
    return once(0.62, random, (n) => {
      const air = noise(n, random);
      const high = through(air, (f) => band(f, 4300, 0.8));
      const low = through(air, (f) => band(f, 2100, 0.8));
      return high.map((x, i) => {
        const t = i / RATE;
        const fall = smooth(0, 0.012, t) * Math.exp(-t / 0.15);
        const beat = 0.62 + 0.38 * Math.cos(2 * Math.PI * flutter * t * (1 - 0.35 * t));
        return (x * Math.exp(-t / 0.12) + 1.3 * low[i]) * fall * beat;
      });
    }, { tail: 0.04, wet: 0.08, peak: 0.8 });
  } },
  // The gear lever, and the gears taking hold.
  shift: { versions: 3, make: (random) => once(0.24, random, (n) => {
    const clack = through(sum([burst(n, 0.002, 0.003, random), 1], [burst(n, 0.052 + 0.01 * random(), 0.004, random), 1.3]), (f) => band(f, 1500 + 400 * random(), 0.8) + 0.5 * band(f, 420, 0.7));
    const thud = tone(n, () => 96, 0.03, 0.055);
    return sum([clack, 1 / size(clack)], [thud, 0.7 / size(thud)]);
  }, { tail: 0.03, wet: 0.12, peak: 0.7 }) },
  // The starter motor turns the engine over until it catches.
  starter: { versions: 1, make: (random) => once(0.95, random, (n) => {
    const whine = Float64Array.from({ length: n }, (_, i) => {
      const t = i / RATE;
      const slow = 1 - 0.16 * Math.max(0, Math.sin(2 * Math.PI * 9.5 * t)) ** 2; // slower against each compression
      return (Math.sin(2 * Math.PI * 300 * t * slow) + 0.6 * Math.sin(2 * Math.PI * 610 * t * slow) + 0.35 * Math.sin(2 * Math.PI * 1240 * t * slow)) * (0.55 + 0.45 * Math.sin(2 * Math.PI * 9.5 * t) ** 2) * smooth(0, 0.03, t) * smooth(0.86, 0.72, t);
    });
    const grit = through(noise(n, random), (f) => band(f, 1700, 1)).map((x, i) => x * (0.4 + 0.6 * Math.sin(Math.PI * 19 * (i / RATE)) ** 2) * smooth(0.86, 0.72, i / RATE));
    const catches = through(sum([burst(n, 0.7, 0.03, random), 1], [burst(n, 0.79, 0.03, random), 1.3], [burst(n, 0.86, 0.025, random), 1.4]), (f) => band(f, 160, 1.2));
    return sum([whine, 0.8 / size(whine)], [grit, 0.5 / size(grit)], [catches, 0.9 / size(catches)]);
  }, { tail: 0.04, wet: 0.15, peak: 0.6 }) },
  // The body against a barrier.
  hit: { versions: 4, make: (random) => {
    const rings = Array.from({ length: 7 }, () => [320 * 12 ** random(), 0.3 + random()]);
    return once(0.7, random, (n) => {
      const crunch = through(burst(n, 0.001, 0.03, random), (f) => rings.reduce((total, [middle, share]) => total + share / (1 + (16 * (f / middle - middle / f)) ** 2), 0.12 * band(f, 900, 1.6)));
      const thump = tone(n, (t) => 58 + 60 * Math.exp(-t / 0.02), 0.07);
      const bits = through(sum([burst(n, 0.06 + 0.05 * random(), 0.012, random), 1], [burst(n, 0.14 + 0.09 * random(), 0.01, random), 0.6]), (f) => band(f, 2600, 0.9));
      return sum([crunch, 1 / size(crunch)], [thump, 1.1 / size(thump)], [bits, 0.3 / size(bits)]);
    }, { tail: 0.09, wet: 0.2 });
  } },
  // A tyre over a joint of the bridge.
  joint: { versions: 3, make: (random) => once(0.2, random, (n) => {
    const slap = through(burst(n, 0.001, 0.008, random), (f) => band(f, 340, 1.1) + 0.3 * band(f, 1200, 0.8));
    const thud = tone(n, (t) => 62 + 40 * Math.exp(-t / 0.015), 0.035);
    return sum([slap, 1 / size(slap)], [thud, 1.1 / size(thud)]);
  }, { tail: 0.03, wet: 0.15 }) },
};

/** The echo between the cliff and the sea, for a ConvolverNode: two tracks. */
function echo(random) {
  const n = Math.round(1.1 * RATE);
  const dull = (signal, corner) => {
    const padded = new Float64Array(65536);
    padded.set(signal);
    return through(padded, (f) => lowpass(f, corner, 1) * highpass(f, 90, 1)).slice(0, n);
  };
  return [0, 1].map((side) => {
    const track = new Float64Array(n);
    for (const [late, share] of [[0.031, 0.5], [0.052, 0.42], [0.083, 0.4], [0.127, 0.34], [0.181, 0.22], [0.262, 0.15]]) {
      const at = Math.round((late * (1 + 0.06 * random()) + side * 0.0013) * RATE);
      for (let i = 0; i < 90; i++) track[at + i] += share * bell(random) * Math.exp(-i / 26);
    }
    for (let i = 600; i < n; i++) track[i] += 0.075 * bell(random) * Math.exp(-i / (0.24 * RATE)) * smooth(600, 2600, i);
    return Float32Array.from(dull(track, 2300));
  });
}

/**
 * Makes one thing: { engine: revs, exhaust } a loop with four tracks, { loop: name } two tracks,
 * { shot: name } one track for each version, { echo: true } two tracks.
 */
export function make({ engine, exhaust, loop, shot, echo: hall }) {
  const made = (tracks) => ({ tracks, rate: RATE });
  if (engine) return { ...engineLoop(engine, exhaust), rate: RATE };
  if (loop) return made([101, 202].map((seed) => LOOPS[loop](randomFrom(seed))));
  if (shot) return made(Array.from({ length: SHOTS[shot].versions }, (_, i) => SHOTS[shot].make(randomFrom(900 + i * 7))));
  if (hall) return made(echo(randomFrom(77)));
  throw new Error('Nothing to make');
}
export const LOOP_NAMES = Object.keys(LOOPS);
export const SHOT_NAMES = Object.keys(SHOTS);

/** The pieces that the robot's and the battle's sounds are made of too: see machines.js. */
export const parts = { bell, clamp, smooth, noise, through, band, lowpass, highpass, sum, size, level, swell, grains, even, burst, tone, once };
