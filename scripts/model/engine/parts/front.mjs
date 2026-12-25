// The timing belt end: the black timing belt covers, the crankshaft pulley, the water pump's pulley,
// the alternator, the air conditioning compressor and the power steering pump, and the three ribbed
// belts that drive them. The pulleys are parts of their own, so that they can turn.

import { below, box, cylinder, intersect, prism, subtract, union } from '../sdf.mjs';
import { aim, at, bolt, chain, cylinder as plainCylinder, hose, lathe, roundBox, turn } from '../kit.mjs';
import { BufferAttribute, BufferGeometry } from 'three';
import { BELT_PLANES, CAMS, HEAD, beltCircles } from '../dims.mjs';

const OUT = [-1, 0, 0]; // away from the engine, along the crankshaft
export const PULLEYS = {
  crank: { y: 0, z: 0, r: 0.07 },
  alternator: { y: 0.074, z: 0.168, r: 0.03 },
  compressor: { y: -0.088, z: 0.176, r: 0.058 },
  steering: { y: 0.13, z: -0.165, r: 0.054 },
  water: { y: 0.125, z: 0.012, r: 0.045 }, // the water pump's, on the alternator's belt, as in the manual's drawing
};
// The timing covers: where they meet the engine, their faces (the lower one is set back), the back
// of the lower one, just clear of the oil pump, the line between them and the walls' thickness.
const COVER = { x0: -0.224, upper: -0.268, lower: -0.259, back: -0.2335 };
const SPLIT = 0.192;
const WALL = 0.003;

export function timingCovers(model, { hollow = false } = {}) {
  const part = model.part('timing', null, { extras: { cutaway: 'hide' } }); // off in the cutaway, to show the timing belt
  // Outlines in the end view: x is the engine's z, y its y. Pushed out from the engine towards -x.
  const plane = { origin: [COVER.x0, 0, 0], x: [0, 0, 1], y: [0, 1, 0] };
  // Round the timing belt and all it runs on, with room for the belt and the cover's wall.
  const outline = (inset) => convexHull(beltCircles().flatMap(({ z, y, r }, i) => {
    const out = r + (i === 0 ? 0.0125 : r > 0.04 ? 0.012 : 0.01) - inset;
    return Array.from({ length: 24 }, (_, k) => [z + out * Math.cos((k / 24) * Math.PI * 2), y + out * Math.sin((k / 24) * Math.PI * 2)]);
  }));
  // The upper cover stands out further than the lower, which the crankshaft's pulley sits in front of.
  // Hollow, as a cover taken off shows it, each is open towards the engine.
  const covers = (inset, open) => union(0,
    intersect(0, prism(outline(inset), { ...plane, from: open ? -0.02 : 0, to: COVER.x0 - COVER.upper - inset, round: 0.007 - inset }), below([0, SPLIT, 0], [0, -1, 0])),
    intersect(0, prism(outline(inset), { ...plane, from: open ? -0.02 : COVER.x0 - COVER.back, to: COVER.x0 - COVER.lower - inset, round: 0.007 - inset }), below([0, SPLIT, 0], [0, 1, 0])),
  );
  // Moulded ribs across the upper one's face: the lower one's is behind the pulleys
  const ribs = [];
  for (const y of [0.24, 0.28]) ribs.push(box([COVER.upper - 0.001, y, 0], [0.003, 0.003, 0.05], 0.0015));
  ribs.push(box([COVER.upper - 0.001, CAMS.y, 0], [0.003, 0.05, 0.003], 0.0015));
  let shell = subtract(0.002, union(0.004, covers(0, false), ...ribs), box([COVER.x0 - 0.03, SPLIT, 0], [0.06, 0.0025, 0.2])); // a gap where the two covers meet
  if (hollow) {
    const { water } = PULLEYS;
    shell = subtract(0.001, shell, covers(WALL, true),
      cylinder([COVER.x0, 0, 0], [COVER.lower - 0.01, 0, 0], 0.021), // the crankshaft's nose
      cylinder([COVER.x0, water.y, water.z], [COVER.lower - 0.01, water.y, water.z], 0.011)); // the water pump's shaft
  }
  part.cast('plastic', shell, hollow ? 0.0015 : 0.002);
  // Bolts round the edges, into the head, the block and the oil pump
  const edge = outline(0.007);
  for (const [z, y] of [[0.14, 0.37], [-0.14, 0.37], [0.11, 0.24], [-0.11, 0.24], [0.09, 0.12], [-0.095, 0.115]]) {
    const [bz, by] = nearestOn(edge, [z, y]);
    part.add('zinc', bolt(0.006), aim([by > SPLIT ? COVER.upper : COVER.lower, by, bz], OUT));
  }
  return part;
}

/** The nearest point to p on the outline of a polygon. */
function nearestOn(polygon, [px, py]) {
  let best = null;
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon[(i + 1) % polygon.length];
    const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    const q = [ax + t * (bx - ax), ay + t * (by - ay)];
    const d = Math.hypot(q[0] - px, q[1] - py);
    if (!best || d < best[0]) best = [d, q];
  });
  return best[1];
}

/** A pulley with grooves for ribbed belts, made along +y from its back face. */
function pulley(r, width, ribs, { hub = 0.02, depth = 0.002 } = {}) {
  const profile = [[0, 0], [hub, 0], [hub, -0.006], [r * 0.55, -0.004], [r - 0.004, 0], [r, 0.001]];
  const pitch = width / ribs;
  for (let k = 0; k < ribs; k++) profile.push([r, 0.002 + k * pitch], [r - depth, 0.002 + (k + 0.5) * pitch]);
  profile.push([r, 0.002 + width], [r + 0.002, 0.004 + width], [r - 0.003, 0.006 + width], [r * 0.5, 0.006 + width], [hub * 0.8, 0.008 + width], [0, 0.008 + width]);
  return lathe(profile, 72);
}

// How fast each pulley turns for one turn of the crankshaft, kept in the file for the site: the
// size of the crank pulley's groove for its belt over the pulley's own.
const turns = (groove, r) => ({ extras: { turns: groove / r } });

export function pulleys(model) {
  const { crank, alternator, compressor, steering, water } = PULLEYS;
  const crankPart = model.part('crankPulley', [BELT_PLANES[0] + 0.012, crank.y, crank.z], turns(1, 1));
  crankPart.add('pulley', pulley(crank.r, 0.012, 3, { hub: 0.024 }), aim([BELT_PLANES[0] + 0.01, crank.y, crank.z], OUT));
  crankPart.add('pulley', pulley(crank.r - 0.004, 0.015, 4, { hub: 0.024 }), aim([BELT_PLANES[1] + 0.01, crank.y, crank.z], OUT));
  crankPart.add('pulley', pulley(crank.r - 0.012, 0.012, 3, { hub: 0.024 }), aim([BELT_PLANES[2] + 0.008, crank.y, crank.z], OUT));
  crankPart.add('steeldark', bolt(0.014), aim([BELT_PLANES[2] - 0.01, crank.y, crank.z], OUT));
  crankPart.add('label', roundBox(0.002, 0.012, 0.0025, 0.0006), at(BELT_PLANES[0] + 0.005, crank.y + crank.r - 0.004, crank.z)); // the timing mark

  const alt = model.part('alternatorPulley', [BELT_PLANES[0], alternator.y, alternator.z], turns(crank.r, alternator.r));
  alt.add('pulley', pulley(alternator.r, 0.012, 3, { hub: 0.012 }), aim([BELT_PLANES[0] + 0.01, alternator.y, alternator.z], OUT));
  alt.add('steeldark', bolt(0.01), aim([BELT_PLANES[0] - 0.008, alternator.y, alternator.z], OUT));
  // The fan behind the pulley
  for (let k = 0; k < 10; k++) {
    alt.add('pulley', roundBox(0.002, 0.024, 0.012, 0.0006), chain(at(BELT_PLANES[0] + 0.018, alternator.y, alternator.z), turn('x', (k / 10) * Math.PI * 2), at(0, 0.034, 0), turn('y', 0.5)));
  }
  alt.add('pulley', lathe([[0.014, 0], [0.052, 0], [0.052, 0.002], [0.014, 0.002]], 48), aim([BELT_PLANES[0] + 0.024, alternator.y, alternator.z], OUT));

  const comp = model.part('compressorPulley', [BELT_PLANES[1], compressor.y, compressor.z], turns(crank.r - 0.004, compressor.r));
  comp.add('pulley', pulley(compressor.r, 0.015, 4, { hub: 0.03 }), aim([BELT_PLANES[1] + 0.01, compressor.y, compressor.z], OUT));
  comp.add('steeldark', lathe([[0, 0], [0.045, 0], [0.047, 0.004], [0.04, 0.006], [0, 0.007]], 48), aim([BELT_PLANES[1] - 0.012, compressor.y, compressor.z], OUT)); // the clutch plate
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    comp.add('steel', plainCylinder(0.004, 0.003, 12), aim([BELT_PLANES[1] - 0.019, compressor.y + Math.cos(a) * 0.028, compressor.z + Math.sin(a) * 0.028], OUT));
  }
  comp.add('steeldark', bolt(0.008), aim([BELT_PLANES[1] - 0.018, compressor.y, compressor.z], OUT));

  const pump = model.part('waterPumpPulley', [BELT_PLANES[0], water.y, water.z], turns(crank.r, water.r));
  pump.add('pulley', pulley(water.r, 0.012, 3, { hub: 0.016 }), aim([BELT_PLANES[0] + 0.01, water.y, water.z], OUT));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4;
    pump.add('steeldark', bolt(0.006), aim([BELT_PLANES[0] - 0.008, water.y + Math.cos(a) * 0.011, water.z + Math.sin(a) * 0.011], OUT));
  }

  const ps = model.part('steeringPulley', [BELT_PLANES[2], steering.y, steering.z], turns(crank.r - 0.012, steering.r));
  ps.add('pulley', pulley(steering.r, 0.012, 3, { hub: 0.018 }), aim([BELT_PLANES[2] + 0.008, steering.y, steering.z], OUT));
  ps.add('steeldark', bolt(0.01), aim([BELT_PLANES[2] - 0.01, steering.y, steering.z], OUT));
}

export function accessories(model) {
  const part = model.part('accessories');
  const { alternator: a, compressor: c, steering: s } = PULLEYS;
  // The alternator: cast ends with vents, the steel band of the stator between them, and the plug at the back
  const altBody = union(0.004,
    cylinder([BELT_PLANES[0] + 0.03, a.y, a.z], [-0.218, a.y, a.z], 0.061, 0.01),
    cylinder([-0.22, a.y, a.z], [-0.196, a.y, a.z], 0.063, 0.003),
    cylinder([-0.198, a.y, a.z], [-0.16, a.y, a.z], 0.058, 0.012),
    box([-0.235, a.y - 0.062, a.z], [0.018, 0.012, 0.014], 0.004), // the lower ear, round the pivot bolt
    box([-0.175, a.y - 0.062, a.z], [0.014, 0.012, 0.014], 0.004),
    box([-0.21, a.y + 0.062, a.z + 0.005], [0.012, 0.01, 0.012], 0.004), // the ear for the adjusting arm
  );
  const vents = [];
  for (let k = 0; k < 14; k++) {
    const ang = (k / 14) * Math.PI * 2;
    vents.push(box([-0.226, a.y + Math.cos(ang) * 0.055, a.z + Math.sin(ang) * 0.055], [0.006, 0.0035, 0.0035], 0.001));
  }
  part.cast('casting', subtract(0.001, altBody, ...vents), 0.0018);
  part.add('steeldark', plainCylinder(0.0635, 0.022, 64), aim([-0.218, a.y, a.z], [1, 0, 0]));
  part.add('plastic', lathe([[0, 0], [0.04, 0], [0.042, 0.01], [0.036, 0.016], [0, 0.017]], 40), aim([-0.162, a.y, a.z], [1, 0, 0]));
  part.add('plastic', roundBox(0.016, 0.02, 0.016, 0.003), at(-0.15, a.y + 0.02, a.z + 0.018));
  part.add('steel', bolt(0.008), aim([-0.15, a.y - 0.015, a.z - 0.012], [1, 0, 0]));
  part.add('steeldark', plainCylinder(0.006, 0.1, 16), aim([-0.255, a.y - 0.062, a.z], [1, 0, 0])); // the pivot bolt
  // The adjusting arm: a slotted strap up to the block
  part.add('steeldark', roundBox(0.006, 0.075, 0.018, 0.002), chain(at(-0.21, a.y + 0.09, a.z - 0.025), turn('x', 0.7)));
  part.add('zinc', bolt(0.008), aim([-0.215, a.y + 0.062, a.z + 0.005], OUT));
  part.add('steeldark', roundBox(0.012, 0.03, 0.05, 0.003), at(-0.218, a.y - 0.08, a.z - 0.02)); // its bracket on the block

  // The air conditioning compressor, with its pipes capped
  const comp = union(0.006,
    cylinder([BELT_PLANES[1] + 0.024, c.y, c.z], [-0.13, c.y, c.z], 0.058, 0.012),
    box([-0.2, c.y + 0.05, c.z], [0.04, 0.012, 0.02], 0.004),
    box([-0.16, c.y - 0.055, c.z - 0.02], [0.03, 0.012, 0.012], 0.004),
    box([-0.16, c.y + 0.055, c.z - 0.02], [0.03, 0.012, 0.012], 0.004),
  );
  part.cast('casting', comp, 0.0022);
  for (const dx of [-0.22, -0.18]) {
    part.add('steel', plainCylinder(0.01, 0.02, 24), aim([dx, c.y + 0.06, c.z], [0, 1, 0]));
    part.add('plastic', plainCylinder(0.012, 0.008, 24), aim([dx, c.y + 0.08, c.z], [0, 1, 0]));
  }
  for (const dy of [-0.055, 0.055]) part.add('zinc', bolt(0.01), aim([-0.13, c.y + dy, c.z - 0.02], [1, 0, 0]));
  part.add('steeldark', roundBox(0.09, 0.15, 0.012, 0.004), at(-0.165, c.y, c.z - 0.065)); // its bracket on the block

  // The power steering pump, with the hoses cut short and capped
  const pump = union(0.006,
    cylinder([BELT_PLANES[2] + 0.022, s.y, s.z], [-0.19, s.y, s.z], 0.044, 0.01),
    box([-0.215, s.y + 0.04, s.z], [0.02, 0.012, 0.018], 0.004),
    box([-0.2, s.y - 0.03, s.z + 0.04], [0.016, 0.03, 0.01], 0.004),
  );
  part.cast('casting', pump, 0.002);
  part.add('hose', hose([[-0.215, s.y + 0.05, s.z], [-0.214, s.y + 0.08, s.z - 0.01], [-0.205, s.y + 0.1, s.z - 0.04]], 0.009));
  part.add('plastic', plainCylinder(0.0105, 0.01, 24), aim([-0.205, s.y + 0.1, s.z - 0.04], [0.2, 0.5, -1]));
  part.add('steel', hose([[-0.2, s.y - 0.06, s.z + 0.04], [-0.17, s.y - 0.08, s.z + 0.05], [-0.13, s.y - 0.085, s.z + 0.045]], 0.005));
  part.add('steeldark', roundBox(0.012, 0.11, 0.07, 0.004), at(-0.214, s.y - 0.01, s.z + 0.055));
  return part;
}

/** The three ribbed belts, each from the crank to what it drives. */
export function belts(model) {
  const part = model.part('belts');
  const { crank, alternator, compressor, steering, water } = PULLEYS;
  part.add('vbelt', belt([crank, water, alternator], BELT_PLANES[0] - 0.004, 0.0115, 0.0016));
  part.add('vbelt', belt([{ ...crank, r: crank.r - 0.004 }, compressor], BELT_PLANES[1] - 0.005, 0.0145, 0.0016));
  part.add('vbelt', belt([{ ...crank, r: crank.r - 0.012 }, steering], BELT_PLANES[2] - 0.004, 0.0115, 0.0016));
  return part;
}

/** A ribbed belt in the plane x, round circles {y, z, r}: the outline that hugs them all. */
function belt(circles, x, width, lift) {
  const points = [];
  for (const { y, z, r } of circles) for (let k = 0; k < 400; k++) points.push([z + (r + lift) * Math.cos((k / 400) * Math.PI * 2), y + (r + lift) * Math.sin((k / 400) * Math.PI * 2)]);
  const hull = convexHull(points);
  // Evenly spaced points round it
  const lengths = [0];
  for (let i = 1; i <= hull.length; i++) lengths.push(lengths[i - 1] + Math.hypot(...[0, 1].map((k) => hull[i % hull.length][k] - hull[i - 1][k])));
  const total = lengths[lengths.length - 1];
  const steps = Math.ceil(total / 0.003);
  const path = [];
  for (let s = 0, i = 0; s < steps; s++) {
    const d = (s / steps) * total;
    while (lengths[i + 1] < d) i++;
    const t = (d - lengths[i]) / (lengths[i + 1] - lengths[i]);
    const a = hull[i], b = hull[(i + 1) % hull.length];
    path.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  // Its section: the flat back outwards, the ribs on the inside
  const thick = 0.0045;
  const ribs = Math.round(width / 0.00356);
  const section = [[-width / 2, thick], [width / 2, thick]];
  for (let k = 0; k <= 2 * ribs; k++) section.push([width / 2 - (k * width) / (2 * ribs), k % 2 ? 0 : 0.0014]);
  const positions = [];
  const n = section.length;
  for (let s = 0; s < steps; s++) {
    const [pz, py] = path[s];
    const [qz, qy] = path[(s + 1) % steps];
    const [oz, oy] = path[(s - 1 + steps) % steps];
    const tz = qz - oz, ty = qy - oy, l = Math.hypot(tz, ty);
    const out = [ty / l, -tz / l]; // the hull runs anticlockwise, so this points away from the pulleys
    for (const [across, up] of section) positions.push(x + across, py + out[1] * up, pz + out[0] * up);
  }
  const index = [];
  for (let s = 0; s < steps; s++) {
    for (let k = 0; k < n; k++) {
      const a = s * n + k, b = s * n + ((k + 1) % n), c = ((s + 1) % steps) * n + k, d = ((s + 1) % steps) * n + ((k + 1) % n);
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function convexHull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (const p of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

