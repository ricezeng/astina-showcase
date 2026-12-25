// The exhaust side: the cast-iron manifold, and the stamped heat shield in front of it with its
// raised panel, rolled edges and the HOT sign, as in the photos.

import { CatmullRomCurve3, Vector3 } from 'three';
import { box, cylinder, pipe, polygon, union } from '../sdf.mjs';
import { aim, at, bolt, nut, outline, sheet } from '../kit.mjs';
import { CYLINDERS, HEAD, PORTS } from '../dims.mjs';

export function exhaust(model, letters) {
  const part = model.part('exhaust', null, { extras: { cutaway: 'hide' } }); // in front of the cut, so left out when the engine is cut open
  const face = HEAD.z;
  const collector = [0.03, 0.108, 0.152];
  const runners = CYLINDERS.map((x) => pipe([
    [x, PORTS.y, face + 0.004],
    [x * 0.96, PORTS.y - 0.008, face + 0.026],
    [x * 0.82, 0.215, 0.156],
    [x * 0.55, 0.175, 0.164],
    [x * 0.25 + 0.022, 0.14, 0.162],
    collector,
  ], [0.0175, 0.018, 0.0185, 0.019, 0.02, 0.022]));
  const casting = union(0.012,
    box([0, PORTS.y, face + 0.006], [0.198, 0.026, 0.006], 0.003),
    ...CYLINDERS.map((x) => box([x, PORTS.y, face + 0.012], [0.028, 0.024, 0.008], 0.008)),
    ...runners,
    cylinder([collector[0], collector[1] + 0.02, collector[2]], [collector[0] + 0.004, 0.04, collector[2] - 0.012], 0.025, 0.005),
    cylinder([collector[0] + 0.004, 0.046, collector[2] - 0.011], [collector[0] + 0.004, 0.036, collector[2] - 0.013], 0.038, 0.003), // the flange for the downpipe
  );
  part.cast('iron', casting, 0.0026);
  for (const x of [-0.19, -0.092, 0, 0.092, 0.19]) for (const y of [PORTS.y - 0.019, PORTS.y + 0.019]) part.add('steeldark', nut(0.008), aim([x, y, face + 0.012], [0, 0, 1]));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    part.add('steeldark', nut(0.008), aim([collector[0] + 0.004 + Math.cos(a) * 0.03, 0.036, collector[2] - 0.013 + Math.sin(a) * 0.03], [0, -1, 0]));
  }
  shield(part, letters);
  return part;
}

// The shield's side view, from its top lip to its lower edge: [z, y]. Across, it is TOP metres wide
// at the top and BOTTOM at the lower edge.
const PROFILE = [[0.108, 0.346], [0.14, 0.345], [0.172, 0.331], [0.197, 0.299], [0.207, 0.258], [0.208, 0.21], [0.203, 0.16], [0.192, 0.114], [0.178, 0.078], [0.166, 0.058]];
const TOP = 0.4;
const BOTTOM = 0.236;

function shield(part, letters) {
  const curve = new CatmullRomCurve3(PROFILE.map(([z, y]) => new Vector3(0, y, z)), false, 'centripetal');
  const length = curve.getLength();
  const knee = 0.1; // where its sides start to close in
  const half = (t) => {
    const straight = t < knee ? TOP / 2 : TOP / 2 - ((TOP - BOTTOM) / 2) * ((t - knee) / (length - knee)) ** 1.15;
    const r = 0.03, top = 0.012;
    if (t > length - r) return straight - r + Math.sqrt(Math.max(0, r * r - (t - (length - r)) ** 2));
    if (t < top) return straight - top + Math.sqrt(Math.max(0, top * top - (top - t) ** 2));
    return straight;
  };
  // The raised panel in the middle, inset from the edges, and the recess for the bolts
  const inset = 0.03;
  const panel = [];
  for (let t = 0.045; t <= length - 0.03; t += 0.01) panel.push([half(t) - inset, t]);
  for (let t = length - 0.03; t >= 0.045; t -= 0.01) panel.push([-(half(t) - inset), t]);
  const inPanel = polygon(panel);
  const bolts = [[-0.165, 0.012], [0.165, 0.012], [-0.135, 0.15], [0.135, 0.15]];
  const sign = { t: length * 0.7, u: 0, w: 0.04, h: 0.048 };
  const signShape = polygon([[-sign.w / 2, sign.t - sign.h / 2], [sign.w / 2, sign.t - sign.h / 2], [sign.w / 2, sign.t + sign.h / 2], [-sign.w / 2, sign.t + sign.h / 2]]);
  const smooth = (e0, e1, x) => {
    const k = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return k * k * (3 - 2 * k);
  };
  const raised = (s, t) => {
    const edge = Math.min(half(t) - Math.abs(s), t, length - t);
    let e = 0.0045 * smooth(0.005, -0.005, inPanel(s, t));
    e += 0.0011 * Math.exp(-(((edge - 0.0075) / 0.0024) ** 2)); // a bead along the edge
    e -= 0.0028 * smooth(0.005, 0, edge); // the edge rolled in towards the manifold
    for (const [bs, bt] of bolts) e -= 0.003 * smooth(0.014, 0.006, Math.hypot(s - bs, t - bt));
    e -= 0.0012 * smooth(0.003, -0.002, signShape(s, t)); // the square of the sign is pressed in
    return e;
  };
  const frame = (t) => {
    const p = curve.getPointAt(t / length);
    const d = curve.getTangentAt(t / length);
    return [p, [0, d.z, -d.y]];
  };
  const rows = Math.ceil(length / 0.0026);
  const columns = 150;
  const point = (i, j) => {
    const t = (j / rows) * length;
    const s = (i / columns - 0.5) * 2 * half(t);
    const [p, n] = frame(t);
    return [[s, p.y, p.z], n, raised(s, t)];
  };
  part.add('shield', sheet(columns, rows, point, 0.0009));

  // The HOT sign: a hand with the heat rising off it, and the word, pressed out of the square
  const word = outline(letters, 'HOT', { height: 0.0072 });
  const capsule = (x, y, ax, ay, bx, by, r) => {
    const ex = bx - ax, ey = by - ay;
    const k = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
    return Math.hypot(x - ax - ex * k, y - ay - ey * k) - r;
  };
  const hand = (x, y) => Math.min(
    Math.max(Math.abs(x + 0.0005) - 0.0062, Math.abs(y - 0.0045) - 0.0052) - 0.0012, // the palm
    ...[-0.0045, -0.0015, 0.0015, 0.0045].map((fx, k) => capsule(x, y, fx, 0.008, fx, 0.0135 + (k === 1 || k === 2 ? 0.0015 : 0), 0.0012)), // fingers
    capsule(x, y, -0.006, 0.003, -0.0105, 0.0075, 0.0012), // the thumb
  );
  const heat = (x, y) => Math.min(...[-0.006, 0, 0.006].map((hx) => {
    let d = Infinity;
    for (let k = 0; k < 6; k++) {
      const y0 = 0.0175 + k * 0.0012, y1 = y0 + 0.0012;
      d = Math.min(d, capsule(x, y, hx + 0.0012 * Math.sin(k * 1.6), y0, hx + 0.0012 * Math.sin((k + 1) * 1.6), y1, 0.00055));
    }
    return d;
  }));
  const signHeight = (u, v) => {
    // u across, v up the sign from its middle
    const border = Math.abs(Math.max(Math.abs(u) - sign.w / 2 + 0.003, Math.abs(v) - sign.h / 2 + 0.003)) - 0.0006;
    const icon = Math.min(hand(u, v + 0.012), heat(u, v + 0.012));
    const text = word.inside(u, v + 0.0195);
    const d = Math.min(border, icon, text);
    return 0.0009 * smooth(0.00035, -0.00035, d);
  };
  const size = 0.0004;
  const cols = Math.ceil(sign.w / size), lines = Math.ceil(sign.h / size);
  const signPoint = (i, j) => {
    const u = (i / cols - 0.5) * sign.w;
    const v = (0.5 - j / lines) * sign.h;
    const t = sign.t - v;
    const [p, n] = frame(t);
    return [[u, p.y, p.z], n, raised(u, t) + 0.00012 + signHeight(u, v)];
  };
  part.add('shield', sheet(cols, lines, signPoint, 0.0004));

  // Its bolts: two down through the top lip, two into the manifold
  for (const [s, t] of bolts) {
    const [p, n] = frame(t);
    const e = raised(s, t);
    part.add('zinc', bolt(0.007), aim([s, p.y + n[1] * e, p.z + n[2] * e], n));
  }
}
