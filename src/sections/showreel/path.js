import { MathUtils } from 'three';

// Where the film's camera is at any moment. content.json gives a few places for each shot; the
// camera goes through them in one smooth move, round the car and never through it. A shot with
// cut starts somewhere new.

const FIELDS = 8; // the turn round the car, how far out, how high, the three of what it looks at, the lens, and how much of it a tall screen shows

/** shots: [{ seconds, cut, camera: [{ at, from, to, lens, tall }] }], at in seconds from the start of the shot. */
export function createPath(shots) {
  const runs = []; // each from one cut to the next
  let start = 0;
  for (const { seconds, cut, camera } of shots) {
    if (cut || !runs.length) runs.push({ from: start, times: [], places: [] });
    const run = runs.at(-1);
    for (const { at, from: [x, y, z], to, lens = 28, tall = 0.8 } of camera) {
      const before = run.places.at(-1)?.[0];
      let turn = Math.atan2(x, z);
      if (before !== undefined) turn = before + MathUtils.euclideanModulo(turn - before + Math.PI, 2 * Math.PI) - Math.PI; // the shorter way round
      run.times.push(start + at);
      run.places.push([turn, Math.hypot(x, z), y, ...to, lens, tall]);
    }
    start += seconds;
  }
  for (const run of runs) run.slopes = run.places.map((_, i) => slopeAt(run, i));

  const now = { position: [0, 0, 0], target: [0, 0, 0], lens: 28, tall: 1 };
  /** The camera at t seconds. The same object each time. */
  return function look(t) {
    let run = runs[0];
    for (const other of runs) if (t >= other.from) run = other;
    const { times, places, slopes } = run;
    let i = 0;
    while (i < times.length - 2 && t > times[i + 1]) i++;
    const [a, b] = [places[i], places[i + 1] ?? places[i]];
    const long = (times[i + 1] ?? times[i] + 1) - times[i];
    const s = MathUtils.clamp((t - times[i]) / long, 0, 1);
    const value = (k) => {
      if (a === b) return a[k];
      const [s2, s3] = [s * s, s * s * s];
      return (2 * s3 - 3 * s2 + 1) * a[k] + (s3 - 2 * s2 + s) * long * slopes[i][k] + (3 * s2 - 2 * s3) * b[k] + (s3 - s2) * long * slopes[i + 1][k];
    };
    const [turn, out] = [value(0), value(1)];
    now.position = [out * Math.sin(turn), value(2), out * Math.cos(turn)];
    now.target = [value(3), value(4), value(5)];
    now.lens = value(6);
    now.tall = value(7);
    return now;
  };
}

/** How fast each number changes at the i-th place: smooth through it, and never so fast that it swings past the next. */
function slopeAt({ times, places }, i) {
  return Array.from({ length: FIELDS }, (_, k) => {
    const before = i > 0 && (places[i][k] - places[i - 1][k]) / (times[i] - times[i - 1]);
    const after = i < places.length - 1 && (places[i + 1][k] - places[i][k]) / (times[i + 1] - times[i]);
    if (before === false || after === false) return (before || after || 0) * 0.6; // it comes in moving, and goes out moving
    if (before * after <= 0) return 0;
    const [h, g] = [times[i] - times[i - 1], times[i + 1] - times[i]];
    const mean = (before * g + after * h) / (h + g);
    return Math.sign(mean) * Math.min(Math.abs(mean), 3 * Math.min(Math.abs(before), Math.abs(after)));
  });
}
