// Inside the gearbox, for the engine in pieces. The 1.8 litre BP engine has Mazda's G25M-R: five
// speeds and reverse, with the differential in the same case. Two shafts side by side: the primary,
// in line with the crankshaft, turned by the clutch, and the secondary below and behind it, which
// turns the differential through the pinion on its clutch end. Each forward speed is a pair of
// gears, always in mesh: one of each pair is fixed to its shaft and the other turns freely on the
// other, until the synchromesh beside it matches their speeds and locks it on. For reverse, a third
// gear slides in between the two shafts, so that the secondary turns the other way.
//
// The layout is the workshop manual's (Mitchell, Mazda F25M-R, G15M-R and G25M-R overhaul). From the
// clutch end, the primary carries 1st, reverse and 2nd, fixed, then 3rd, the 3-4 synchromesh and
// 4th, free, then its second bearing in the end of the case and 5th, fixed, under the end cover.
// The secondary carries the pinion, then 1st, free, the 1-2 synchromesh, with the reverse teeth on its
// sleeve, 2nd, free, 3rd and 4th, fixed, its bearing, and 5th, free, with the 5th synchromesh, under
// the end cover. The ratios are Mazda's. The numbers of teeth are chosen to give them, and are not
// Mazda's own. Sizes are in metres, in the engine's axes: x along the crankshaft to the gearbox, y up,
// z to the front.

import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Matrix4, Shape, Vector2 } from 'three';
import { aim, at, bolt, creased, cylinder as plainCylinder, lathe } from '../kit.mjs';
import { below, box, cylinder, intersect, polygon, shape, subtract, union } from '../sdf.mjs';

const { PI, sin, cos, tan, atan, atan2, acos, hypot, max, min, ceil, round, abs } = Math;
const TAU = 2 * PI;

// ---- Where everything is

/** The differential: its axis, round which the drive shafts turn, and the housing round it. */
export const DIFF = { y: -0.07, z: -0.165, r: 0.09, x0: 0.214, x1: 0.405 };
export const PRIMARY = { y: 0, z: 0 }; // in line with the crankshaft
const A1 = 0.082; // from the primary shaft to the secondary
const A2 = 0.098; // from the secondary shaft to the differential
export const SECONDARY = meeting(PRIMARY, A1, DIFF, A2, (p, q) => (p.y > q.y ? p : q));
const HELIX = (25 * PI) / 180; // the angle the teeth lean at

// The forward speeds: the teeth on the primary's gear and the secondary's, and where along the shafts they are
export const RATIOS = { first: 3.307, second: 1.833, third: 1.31, fourth: 1.03, fifth: 0.795, final: 4.105, reverse: 3.166 };
const PAIRS = {
  first: { teeth: [13, 43], x: [0.3265, 0.3405] },
  second: { teeth: [24, 44], x: [0.3755, 0.3885] },
  third: { teeth: [29, 38], x: [0.3915, 0.4035] },
  fourth: { teeth: [33, 34], x: [0.4355, 0.4475] },
  fifth: { teeth: [44, 35], x: [0.4665, 0.4785] },
};
for (const pair of Object.values(PAIRS)) Object.assign(pair, sizes(A1, pair.teeth));
const FINAL = { teeth: [19, 78], x: [0.3, 0.32], ...sizes(A2, [19, 78]) }; // the pinion and the ring gear
// Reverse: straight teeth, the primary's 12, the 1-2 sleeve's 38, and the idler's 25 between them
const REVERSE = { module: 0.0025, x: [0.354, 0.364] };
const pitch = (teeth) => (REVERSE.module * teeth) / 2;
export const IDLER = { ...meeting(PRIMARY, pitch(12) + pitch(25), SECONDARY, pitch(38) + pitch(25), (p, q) => (p.z > q.z ? p : q)), x: [0.342, 0.352] }; // slid out of mesh, in neutral

// The case's joints and walls
export const J1 = 0.305; // the clutch housing meets the gear case
export const J2 = 0.463; // the gear case meets the end cover
const BULKHEAD = 0.28; // the clutch housing's wall between the clutch and the gears, from here to 0.3
const END_WALL = 0.449; // the gear case's, from here to J2, with the shafts' second bearings in it
const COVER_END = 0.521; // the inside of the end of the end cover

// The shift rods, above the shafts, and the forks on them
const RODS = { low: { y: 0.058, z: -0.092 }, high: { y: 0.066, z: 0.022 }, fifth: { y: 0.08, z: -0.035 } };

// The differential's case: the middle of the gears inside it
const XC = 0.272;

// The bevel gears in it: the teeth on the side gears, and on the pinions between them
const SIDE = { teeth: [14, 10] };

// ---- How it works, for the site to show it working: see src/sections/viewer/gearbox.js

/**
 * The axes everything turns round (y and z), the teeth, and how far what slides goes from neutral,
 * in metres along x. teeth: of each forward speed, the primary's gear and the secondary's; of
 * reverse, the primary's, the idler's and the 1-2 sleeve's; of final, the pinion and the ring
 * gear; of side, the differential's side gears and pinions. middle: where the differential's pinions
 * are along x. shafts: where the drive shafts start, right and left, and their radius.
 */
export const WORKS = {
  axes: { primary: [PRIMARY.y, PRIMARY.z], secondary: [SECONDARY.y, SECONDARY.z], idler: [IDLER.y, IDLER.z], differential: [DIFF.y, DIFF.z] },
  middle: XC,
  teeth: { ...Object.fromEntries(Object.entries(PAIRS).map(([name, pair]) => [name, pair.teeth])), reverse: [12, 25, 38], final: FINAL.teeth, side: SIDE.teeth },
  slides: { first: { low: -0.0055 }, second: { low: 0.006 }, third: { high: -0.006 }, fourth: { high: 0.006 }, fifth: { end: -0.006 }, reverse: { end: 0.006, idler: 0.012 } },
  shafts: { right: DIFF.x0, left: DIFF.x1 + 0.005, r: 0.0122 },
};
/**
 * What each part does when it works. turns: what it turns with (a shaft, or the gear of a speed
 * that is free on one); round: the axis, its shaft's if not given; slides: which of the slides moves it;
 * shaded 'whole': with the soft shading it has among the parts beside it, not the one it has by itself.
 */
export const DOES = {
  flywheel: { turns: 'engine', round: 'primary' },
  pressurePlate: { turns: 'engine', round: 'primary', slides: 'plate', shaded: 'whole' },
  clutchFingers: { turns: 'engine', round: 'primary', bends: true, shaded: 'whole' },
  clutchDisc: { turns: 'primary', slides: 'disc', shaded: 'whole' },
  ...Object.fromEntries(['primaryShaft', 'primaryBearingClutch', 'primaryBearingEnd', 'synchro34', 'fifthGears', 'lockNuts'].map((name) => [name, { turns: 'primary' }])),
  sleeve34: { turns: 'primary', slides: 'high' },
  thirdGear: { turns: 'third', round: 'primary' },
  fourthGear: { turns: 'fourth', round: 'primary' },
  ...Object.fromEntries(['secondaryShaft', 'secondaryBearingClutch', 'secondaryBearingEnd', 'thirdDriven', 'fourthDriven', 'synchro12', 'fifthSynchro', 'lockNutDriven'].map((name) => [name, { turns: 'secondary' }])),
  sleeve12: { turns: 'secondary', slides: 'low' },
  sleeve5: { turns: 'secondary', slides: 'end' },
  firstGear: { turns: 'first', round: 'secondary' },
  secondGear: { turns: 'second', round: 'secondary' },
  fifthDriven: { turns: 'fifth', round: 'secondary' },
  reverseIdler: { turns: 'idler', slides: 'idler' },
  reverseShaft: {},
  shiftForks: { slides: 'low' },
  shiftFork34: { slides: 'high' },
  shiftRod5: { slides: 'end' },
  fifthFork: { slides: 'end' },
  differential: { turns: 'differential' },
  sideGearRight: { turns: 'right', round: 'differential' },
  sideGearLeft: { turns: 'left', round: 'differential' },
  pinionUpper: { turns: 'differential', spins: 1 },
  pinionLower: { turns: 'differential', spins: -1 },
};

/** Where a circle ra round a meets one rb round b, in y and z: pick chooses one of the two. */
function meeting(a, ra, b, rb, pick) {
  const dy = b.y - a.y, dz = b.z - a.z, d = hypot(dy, dz);
  const along = (ra * ra - rb * rb + d * d) / (2 * d), across = Math.sqrt(ra * ra - along * along);
  const my = a.y + (dy * along) / d, mz = a.z + (dz * along) / d;
  return pick({ y: my - (dz * across) / d, z: mz + (dy * across) / d }, { y: my + (dz * across) / d, z: mz - (dy * across) / d });
}

/** A pair of gears a apart with these teeth: their pitch radii, and the size of their teeth. */
function sizes(a, [z1, z2], helix = HELIX) {
  const mn = ((2 * a) / (z1 + z2)) * cos(helix);
  return { r: [(a * z1) / (z1 + z2), (a * z2) / (z1 + z2)], tip: [(a * z1) / (z1 + z2) + mn, (a * z2) / (z1 + z2) + mn] };
}

/** The angle from one axis to another, from up towards the front, as the gears measure it. */
const toward = (a, b) => atan2(b.z - a.z, b.y - a.y);

// ---- The room inside the case

/**
 * A solid of revolution round the line through y, z along x: outline, a list of [x, radius]. Where
 * the outline runs along the axis, that is no surface: the solid goes on across it.
 */
function around({ y, z }, outline) {
  const inside = polygon(outline);
  const edges = outline.map((p, i) => [p, outline[(i + 1) % outline.length]]).filter(([a, b]) => a[1] > 1e-9 || b[1] > 1e-9);
  const reach = max(...outline.map(([, r]) => r));
  const xs = outline.map(([x]) => x);
  return shape((px, py, pz) => {
    const r = hypot(py - y, pz - z);
    let d = Infinity;
    for (const [[ax, ar], [bx, br]] of edges) {
      const ex = bx - ax, er = br - ar, wx = px - ax, wr = r - ar;
      const t = Math.min(Math.max((wx * ex + wr * er) / (ex * ex + er * er), 0), 1);
      d = min(d, hypot(wx - ex * t, wr - er * t));
    }
    return (inside(px, r + 1e-7) < 0 ? -1 : 1) * d; // the sign from just off the axis, where the outline's own edge along it can't hide it
  }, [min(...xs), y - reach, z - reach], [max(...xs), y + reach, z + reach]);
}
const along = ({ y, z }, x0, x1, r, round = 0) => cylinder([x0, y, z], [x1, y, z], r, round);

/**
 * The rooms inside the case, as solids: round the clutch, round the gears and the forks, and round
 * the differential, each with a little room to spare. Each room in the gear case and the end cover
 * is as wide at the open end as anywhere further in, so that the case lifts off over what it holds,
 * and so are the clutch housing's, the other way, so that what it holds lifts out.
 */
export function rooms() {
  const { first, second, third, fourth, fifth } = PAIRS;
  const room = 0.0035;
  const gearEnd = END_WALL;
  // Round the clutch, with a wall round the differential beside it
  const bell = subtract(0.002, around(PRIMARY, [[0.19, 0], [0.19, 0.152], [0.207, 0.147], [0.235, 0.137], [0.25, 0.131], [0.262, 0.125], [0.272, 0.122], [0.278, 0.112], [BULKHEAD, 0.105], [BULKHEAD, 0]]), around(DIFF, [[0.214, 0], [0.214, 0.0395], [0.242, 0.0395], [0.242, 0.058], [0.2935, 0.058], [0.2935, 0]]));
  const gears = [
    along(PRIMARY, 0.3, gearEnd, 0.055), // round the primary's gears and the 3-4 fork
    along(SECONDARY, 0.3, 0.3525, first.tip[1] + room),
    along(SECONDARY, 0.3, 0.3915, second.tip[1] + room),
    along(SECONDARY, 0.3, 0.408, third.tip[1] + room),
    along(SECONDARY, 0.3, gearEnd, fourth.tip[1] + room),
    along(IDLER, 0.3, 0.361, pitch(25) + REVERSE.module + room),
    box([(0.3 + gearEnd) / 2, 0.0475, -0.035], [(gearEnd - 0.3) / 2, 0.0475, 0.07]), // the forks' arms and their rods, above the shafts
    // The differential: its case, the ring gear with its bolts, the hub beyond, and the left bearing's seat
    around(DIFF, [[0.214, 0], [0.214, 0.0365], [0.242, 0.0365], [0.242, 0.054], [0.2905, 0.054], [0.2905, FINAL.tip[1] + 0.004], [0.3285, FINAL.tip[1] + 0.004], [0.3285, 0.031], [0.388, 0.031], [0.388, 0.0365], [0.41, 0.0365], [0.41, 0]]),
  ];
  // In the end cover, rounded at the far end, and cut off square at the joint
  const cover = intersect(0, union(0, along(PRIMARY, J2 - 0.012, COVER_END, fifth.tip[0] + room, 0.008), along(SECONDARY, J2 - 0.012, COVER_END, 0.046, 0.008), box([(J2 - 0.012 + COVER_END) / 2, 0.0475, -0.035], [(COVER_END - J2 + 0.012) / 2, 0.0475, 0.07], 0.008)), below([J2 - 0.0001, 0, 0], [-1, 0, 0]));
  return [bell, ...gears, cover];
}

/** The holes the bearings, the shift rods and the reverse idler's shaft sit in, in the case's walls. */
export function bores() {
  const list = [];
  for (const axis of [PRIMARY, SECONDARY]) {
    list.push(along(axis, 0.284, 0.301, 0.0315)); // the first bearing, in the clutch housing
    list.push(along(axis, END_WALL - 0.001, J2 + 0.001, 0.0305)); // the second, in the end of the gear case
  }
  list.push(along(PRIMARY, BULKHEAD - 0.002, 0.286, 0.016)); // where the primary comes through from the clutch
  for (const rod of Object.values(RODS)) list.push(along(rod, 0.287, 0.301, 0.0085), along(rod, END_WALL - 0.001, rod === RODS.fifth ? J2 + 0.001 : 0.457, 0.0085));
  list.push(along(IDLER, 0.289, 0.301, 0.0092));
  return list;
}

// ---- Gears

/**
 * A gear round the x axis, from x0 to x1: teeth, its pitch radius r, the angle its teeth lean at
 * (helix, in radians; a pair that mesh lean opposite ways), the angle of the middle of a tooth half way
 * along (phase, from up towards the front), and the radius of its bore, or of the inside of its rim
 * (inner). A bevel gear gets smaller towards one end: shrink is the share it loses by x1, or if it is
 * negative, by x0. The teeth are involutes, a little thinner than half the pitch, so that a pair in
 * mesh don't quite touch.
 */
export function gear({ teeth, r, x0, x1, helix = 0, phase = 0, inner, shrink = 0 }) {
  const mn = ((2 * r) / teeth) * cos(helix);
  const ra = r + mn, rf = r - 1.25 * mn;
  const pressure = atan(tan((20 * PI) / 180) / cos(helix));
  const rb = r * cos(pressure);
  const inv = (a) => tan(a) - a;
  const half = (PI / (2 * teeth)) * 0.94 + inv(pressure);
  const psi = (rho) => max(half - (rho > rb ? inv(acos(rb / rho)) : 0), (0.08 * PI) / teeth);
  const start = max(rf, min(rb, ra));
  const radii = [rf, ...(start > rf + 1e-6 ? [start] : []), ...[0.34, 0.68, 1].map((t) => start + (ra - start) * t)];
  // One tooth, round angle 0: the middle of the gap before it, then up one flank and down the other
  const outline = [[rf, -PI / teeth], ...radii.map((rho) => [rho, -psi(rho)]), ...[...radii].reverse().map((rho) => [rho, psi(rho)])];
  for (let i = 1; i < outline.length; i++) if (outline[i][1] < outline[i - 1][1]) throw new Error(`gear: a tooth of a ${teeth}-tooth gear folds over itself`);
  if (inner >= rf * (1 - abs(shrink)) - 0.0002) throw new Error(`gear: the bore of a ${teeth}-tooth gear is wider than its teeth`);
  const P = outline.length * teeth;
  const twist = tan(helix) / r; // radians per metre along
  const S = max(1, ceil(abs(twist * (x1 - x0)) / 0.045), shrink ? 3 : 1);
  const mid = (x0 + x1) / 2;
  const scale = (t) => (shrink >= 0 ? 1 - shrink * t : 1 + shrink * (1 - t));
  const position = [];
  const first = []; // the angle the outline starts at, on each row
  for (let j = 0; j <= S; j++) {
    const x = x0 + ((x1 - x0) * j) / S, s = scale(j / S), spin = phase + twist * (x - mid);
    first.push(spin - PI / teeth);
    for (let k = 0; k < teeth; k++) {
      for (const [rho, a] of outline) {
        const angle = spin + (TAU * k) / teeth + a;
        position.push(x, rho * s * cos(angle), rho * s * sin(angle));
      }
    }
  }
  const N = max(16, min(96, round((TAU * inner) / 0.0025)));
  const bore = position.length / 3;
  for (const [c, x] of [[0, x0], [S, x1]]) {
    for (let k = 0; k < N; k++) {
      const a = first[c] + (TAU * k) / N;
      position.push(x, inner * cos(a), inner * sin(a));
    }
  }
  const index = [];
  const o = (j, p) => j * P + (p % P);
  const b = (c, k) => bore + c * N + (k % N);
  for (let j = 0; j < S; j++) for (let p = 0; p < P; p++) index.push(o(j, p), o(j, p + 1), o(j + 1, p + 1), o(j, p), o(j + 1, p + 1), o(j + 1, p));
  for (let k = 0; k < N; k++) index.push(b(0, k), b(1, k + 1), b(0, k + 1), b(0, k), b(1, k), b(1, k + 1));
  // The faces: from the teeth in to the bore, round together
  const rel = [];
  for (let k = 0; k < teeth; k++) for (const [, a] of outline) rel.push((TAU * k) / teeth + a + PI / teeth);
  rel.push(TAU);
  const face = (j, c, out) => {
    let p = 0, k = 0;
    while (p < P || k < N) {
      const tri = (p < P ? rel[p + 1] : Infinity) <= (k < N ? (TAU * (k + 1)) / N : Infinity) ? [o(j, p), o(j, ++p), b(c, k)] : [o(j, p), b(c, k + 1), b(c, k++)];
      index.push(...(out ? tri : [tri[0], tri[2], tri[1]]));
    }
  };
  face(S, 1, true);
  face(0, 0, false);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  g.setIndex(index);
  return creased(g, 40);
}

/** A gear's web and hub inside its toothed rim: from the bore out to the rim, thinner in the middle. */
function web(x0, x1, bore, rim, { hub = bore + 0.008, thin = 0.45 } = {}) {
  const w = x1 - x0, t = (w * thin) / 2;
  return lathe([[bore, 0], [hub, 0], [hub + 0.002, w / 2 - t], [rim + 0.001, w / 2 - t], [rim + 0.001, w / 2 + t], [hub + 0.002, w / 2 + t], [hub, w], [bore, w], [bore, 0]], 64);
}

/** A ring round the x axis from x0 to x1, inner to outer radius, with its edges a little rounded off. */
function ring(x0, x1, inner, outer, edge = 0.0006) {
  const w = x1 - x0, e = min(edge, w / 3, (outer - inner) / 3);
  return lathe([[inner, 0], [outer - e, 0], [outer, e], [outer, w - e], [outer - e, w], [inner, w], [inner, 0]], 64);
}

/** Puts a piece made along +y on the axis at x, pointing along +x (or -x). */
const onAxis = (axis, x, way = 1) => aim([x, axis.y, axis.z], [way, 0, 0]);

/**
 * What every free gear has beside it, where the synchromesh locks it on: a ring of small teeth that
 * the sleeve slides over, and the cone that the synchromesh ring grips first. side: +1 if they are
 * on the gear's +x side. Returns [material, geometry] pairs, round the x axis.
 */
function dogs(axis, x, side, { tip, cone: coneR, bore }) {
  const teeth = 36, r = tip / (1 + 2 / teeth);
  const [a0, a1] = side > 0 ? [x, x + 0.003] : [x - 0.003, x];
  const [c0, c1] = side > 0 ? [x + 0.003, x + 0.0075] : [x - 0.0075, x - 0.003];
  const l = c1 - c0;
  const cone = side > 0 ? [[bore, 0], [coneR, 0], [coneR - 0.0015, l], [bore, l], [bore, 0]] : [[bore, 0], [coneR - 0.0015, 0], [coneR, l], [bore, l], [bore, 0]];
  return [['gear', gear({ teeth, r, x0: a0, x1: a1, inner: bore }).applyMatrix4(at(0, axis.y, axis.z))], ['gear', lathe(cone, 64).applyMatrix4(onAxis(axis, c0))]];
}

/**
 * The synchromesh between two gears, from x0 to x1: the hub splined to the shaft, the sleeve round it
 * with the groove the fork runs in, and a brass ring either side, which grips the gear's cone and
 * stops the sleeve until the speeds match. bore: the shaft's radius; hubR: the hub's; outer: the
 * sleeve's; groove: [x0, x1, radius]. The sleeve slides, so it comes apart from the rest: { hub, sleeve }.
 */
function synchro(axis, x0, x1, { bore, hubR, outer, groove, rings = [true, true], coneR }) {
  const list = [], sleeve = [];
  const w = x1 - x0, h = w - 0.001;
  list.push(['gear', lathe([[bore, 0], [bore + 0.005, 0], [bore + 0.005, 0.0025], [hubR - 0.003, 0.0025], [hubR - 0.003, 0], [hubR, 0], [hubR, h], [hubR - 0.003, h], [hubR - 0.003, h - 0.0025], [bore + 0.005, h - 0.0025], [bore + 0.005, h], [bore, h], [bore, 0]], 64).applyMatrix4(onAxis(axis, x0 + 0.0005))]);
  const [g0, g1, gr] = groove;
  sleeve.push(['gear', lathe([[hubR, 0], [outer - 0.001, 0], [outer, 0.001], [outer, g0 - x0], [gr, g0 - x0], [gr, g1 - x0], [outer, g1 - x0], [outer, w - 0.001], [outer - 0.001, w], [hubR, w], [hubR, 0]], 64).applyMatrix4(onAxis(axis, x0))]);
  // The brass rings, on the cones either side, each with teeth like the gear's
  const teeth = 36, r = hubR / (1 + 2 / teeth);
  for (const [side, on] of [[-1, rings[0]], [1, rings[1]]]) {
    if (!on) continue;
    const [a, bEnd] = side < 0 ? [x0 - 0.0045, x0 - 0.0002] : [x1 + 0.0002, x1 + 0.0045];
    const l = bEnd - a, wide = coneR + 0.0002, narrow = coneR - 0.0013, out = hubR - 0.0035;
    const lip = side < 0 ? [[wide, 0], [out, 0], [out, l], [narrow, l], [wide, 0]] : [[narrow, 0], [out, 0], [out, l], [wide, l], [narrow, 0]];
    list.push(['brass', lathe(lip, 64).applyMatrix4(onAxis(axis, a))]);
    const [t0, t1] = side < 0 ? [bEnd - 0.002, bEnd] : [a, a + 0.002];
    list.push(['brass', gear({ teeth, r, x0: t0, x1: t1, inner: hubR - 0.0045 }).applyMatrix4(at(0, axis.y, axis.z))]);
  }
  return { hub: list, sleeve };
}

/** A tapered roller bearing round the x axis: its wide end at x, the rest towards way (+1 or -1). */
function taperBearing(axis, x, way, w, bore, outer) {
  const mid = (bore + outer) / 2;
  const put = aim([x, axis.y, axis.z], [way, 0, 0]);
  const list = [];
  // the cone, on the shaft, with a rib at its wide end; the cup, in the case; the rollers between
  list.push(['steel', lathe([[bore, 0], [mid - 0.0015, 0], [mid - 0.0015, 0.0025], [mid - 0.0038, 0.003], [mid - 0.0058, w - 0.001], [mid - 0.0052, w - 0.001], [mid - 0.0052, w], [bore, w], [bore, 0]], 64).applyMatrix4(put)]);
  list.push(['steel', lathe([[mid + 0.0038, 0.0004], [outer, 0.0004], [outer, w], [mid + 0.0018, w], [mid + 0.0038, 0.0004]], 64).applyMatrix4(put)]);
  const n = Math.floor((TAU * mid) / 0.0072);
  const length = w - 0.0045;
  const roller = lathe([[0, 0], [0.0027, 0], [0.0029, 0.0004], [0.0025, length - 0.0004], [0.0023, length], [0, length]], 12);
  for (let k = 0; k < n; k++) {
    const a = (TAU * k) / n, e = [sin(a), 0, cos(a)];
    list.push(['gear', roller.clone().applyMatrix4(put.clone().multiply(aim([e[0] * mid, 0.0024, e[2] * mid], [-e[0] * 0.002, length, -e[2] * 0.002])))]);
  }
  return list;
}

/** A shaft round the x axis from x0, its radius r up to each x in steps: [[x, r], ...]. */
function shaft(axis, x0, steps) {
  const profile = [[0, 0]];
  let from = x0;
  for (const [x, r] of steps) {
    profile.push([r, from - x0], [r, x - x0]);
    from = x;
  }
  profile.push([0, from - x0], [0, 0]);
  return lathe(profile, 48).applyMatrix4(onAxis(axis, x0));
}

/** A six-sided lock nut round the x axis, from x0 to x1, staked into the slot in its shaft. */
function lockNut(axis, x0, x1, bore, across) {
  const r = across / Math.sqrt(3);
  const g = new ExtrudeGeometry(hexagon(r, bore), { depth: x1 - x0, bevelEnabled: true, bevelThickness: 0.0006, bevelSize: 0.0006, bevelSegments: 1, curveSegments: 16 });
  g.translate(0, 0, 0.0006).scale(1, 1, (x1 - x0) / (x1 - x0 + 0.0012));
  return creased(g.rotateY(PI / 2).translate(x0, axis.y, axis.z), 30);
}
function hexagon(r, hole) {
  const s = new Shape();
  for (let k = 0; k < 6; k++) s[k ? 'lineTo' : 'moveTo'](r * cos((k * PI) / 3 + PI / 6), r * sin((k * PI) / 3 + PI / 6));
  const h = new Shape().absarc(0, 0, hole, 0, TAU, true);
  s.holes.push(h);
  return s;
}

/**
 * A shift fork: the half ring that sits in a sleeve's groove (pads from radius groove to outer),
 * the arm up to its rod, and the boss it is pinned to the rod by. around: the sleeve's axis; x: the
 * middle of the groove; pad: how thick its pads are along x; web: how thick the ring is outside the
 * sleeve; sleeve: the sleeve's radius; boss: [x0, x1] along the rod.
 */
function fork(around, rod, { x, groove, sleeve, outer, pad, web: thick, boss }) {
  const up = toward(around, rod), spread = 1.32;
  const flat = (rho, a) => [-(around.z + rho * sin(a)), around.y + rho * cos(a)]; // into the plane extruded along x: see below
  const sector = (r0, r1, n = 28) => {
    const points = [];
    for (let i = 0; i <= n; i++) points.push(flat(r1, up - spread + (2 * spread * i) / n));
    for (let i = n; i >= 0; i--) points.push(flat(r0, up - spread + (2 * spread * i) / n));
    return new Shape(points.map(([u, v]) => new Vector2(u, v)));
  };
  const reach = hypot(rod.y - around.y, rod.z - around.z);
  const arm = (() => {
    const side = 0.0055;
    const ends = [outer - 0.002, reach];
    const s = new Shape();
    const corner = (rho, d) => {
      const [u, v] = flat(rho, up);
      return new Vector2(u - d * cos(up), v - d * sin(up)); // across the arm: up is turned a quarter round in the plane
    };
    s.setFromPoints([corner(ends[0], side), corner(ends[1], side), corner(ends[1], -side), corner(ends[0], -side)]);
    return s;
  })();
  const slab = (s, x0, x1) => new ExtrudeGeometry(s, { depth: x1 - x0, bevelEnabled: false, curveSegments: 1 }).rotateY(PI / 2).translate(x0, 0, 0);
  return [
    ['forged', creased(slab(sector(groove + 0.0004, sleeve + 0.0012), x - pad / 2, x + pad / 2), 40)],
    ['forged', creased(slab(sector(sleeve + 0.001, outer), x - thick / 2, x + thick / 2), 40)],
    ['forged', creased(slab(arm, x - thick / 2, x + thick / 2), 40)],
    ['forged', plainCylinder(0.012, boss[1] - boss[0], 28).applyMatrix4(onAxis(rod, boss[0]))],
  ];
}

// ---- The parts

/**
 * Everything inside the case, each into the part get(name) gives: see PLAN in pieces.mjs for what
 * each is and how it comes off.
 */
export function insides(get) {
  const add = (name, list, m = null) => {
    for (const [material, g] of list) get(name).add(material, g, m);
  };
  const addSynchro = (hub, sleeve, made) => {
    add(hub, made.hub);
    add(sleeve, made.sleeve);
  };
  const P = PRIMARY, S = SECONDARY;
  const { first, second, third, fourth, fifth } = PAIRS;
  const across = toward(P, S); // from the primary to the secondary
  const onP = (pair, inner, extra = {}) => gear({ teeth: pair.teeth[0], r: pair.r[0], x0: pair.x[0], x1: pair.x[1], helix: HELIX, phase: across, inner, ...extra }).applyMatrix4(at(0, P.y, P.z));
  const onS = (pair, inner, extra = {}) => gear({ teeth: pair.teeth[1], r: pair.r[1], x0: pair.x[0], x1: pair.x[1], helix: -HELIX, phase: across + PI + PI / pair.teeth[1], inner, ...extra }).applyMatrix4(at(0, S.y, S.z));
  // A gear with a web: its toothed rim, and the web and hub inside it
  const webbed = (axis, pair, side, bore) => {
    const [r, teeth] = [pair.r[side], pair.teeth[side]];
    const rim = r - 1.25 * ((2 * r) / teeth) * cos(HELIX) - 0.005;
    const g = side ? onS(pair, rim) : onP(pair, rim);
    return [['gear', g], ['gear', web(pair.x[0], pair.x[1], bore, rim).applyMatrix4(onAxis(axis, pair.x[0]))]];
  };

  // The primary shaft: the splines the clutch disc slides on, its first bearing's seat, 1st, reverse
  // and 2nd cut into it, then the journals 3rd and 4th turn on, and the end 5th and the nut go on
  add('primaryShaft', [['gear', shaft(P, 0.226, [[0.2265, 0.0085], [0.262, 0.009], [0.284, 0.0115], [0.3, 0.0125], [0.3265, 0.0145], [0.3405, 0.0155], [0.354, 0.0115], [0.364, 0.0115], [0.3755, 0.0145], [0.3885, 0.0255], [0.3915, 0.019], [0.4475, 0.017], [0.463, 0.0145], [0.4805, 0.0135], [0.4915, 0.011]])]]);
  add('primaryShaft', [['gear', gear({ teeth: 20, r: 0.0105, x0: 0.2265, x1: 0.262, inner: 0.0088 })]]);
  add('primaryShaft', [['gear', onP(first, 0.0135)], ['gear', onP(second, 0.024)], ['gear', gear({ teeth: 12, r: pitch(12), x0: REVERSE.x[0], x1: REVERSE.x[1], inner: 0.011 })]]);
  add('primaryBearingClutch', taperBearing(P, 0.299, -1, 0.014, 0.0125, 0.031));
  add('primaryBearingEnd', taperBearing(P, 0.4495, 1, 0.013, 0.0145, 0.03));
  // 3rd and 4th, free on the primary, each with its cone and teeth for the 3-4 synchromesh
  add('thirdGear', [['gear', onP(third, 0.017)], ...dogs(P, third.x[1], 1, { tip: 0.031, cone: 0.026, bore: 0.017 })]);
  add('fourthGear', [['gear', onP(fourth, 0.017)], ...dogs(P, fourth.x[0], -1, { tip: 0.031, cone: 0.026, bore: 0.017 })]);
  addSynchro('synchro34', 'sleeve34', synchro(P, 0.4115, 0.4275, { bore: 0.017, hubR: 0.031, outer: 0.038, groove: [0.4175, 0.4205, 0.0345], coneR: 0.026 }));

  // The secondary shaft: its first bearing's seat, the pinion cut into it, the journals for 1st, the
  // 1-2 hub and 2nd, the splines 3rd and 4th are pressed onto, its second bearing's seat, and the end
  add('secondaryShaft', [['gear', shaft(S, 0.284, [[0.3, 0.0125], [0.32, 0.016], [0.3265, 0.019], [0.4475, 0.019], [0.463, 0.0145], [0.5045, 0.014], [0.515, 0.012]])]]);
  add('secondaryShaft', [['gear', gear({ teeth: FINAL.teeth[0], r: FINAL.r[0], x0: FINAL.x[0], x1: FINAL.x[1], helix: HELIX, phase: toward(S, DIFF), inner: 0.0145 }).applyMatrix4(at(0, S.y, S.z))]]);
  add('secondaryBearingClutch', taperBearing(S, 0.299, -1, 0.014, 0.0125, 0.031));
  add('secondaryBearingEnd', taperBearing(S, 0.4495, 1, 0.013, 0.0145, 0.03));
  add('firstGear', [...webbed(S, first, 1, 0.019), ...dogs(S, first.x[1], 1, { tip: 0.033, cone: 0.028, bore: 0.019 })]);
  add('secondGear', [...webbed(S, second, 1, 0.019), ...dogs(S, second.x[0], -1, { tip: 0.033, cone: 0.028, bore: 0.019 })]);
  add('thirdDriven', webbed(S, third, 1, 0.019));
  add('fourthDriven', [...webbed(S, fourth, 1, 0.019), ['gear', ring(0.4045, fourth.x[0] + 0.001, 0.019, 0.024).applyMatrix4(onAxis(S, 0.4045))]]); // with the spacer between them
  // The 1-2 synchromesh, its sleeve with the reverse teeth round it
  addSynchro('synchro12', 'sleeve12', synchro(S, 0.3485, 0.3675, { bore: 0.019, hubR: 0.033, outer: 0.04, groove: [0.3495, 0.3525, 0.037], coneR: 0.028 }));
  add('sleeve12', [['gear', gear({ teeth: 38, r: pitch(38), x0: REVERSE.x[0], x1: REVERSE.x[1], inner: 0.0392, phase: toward(S, IDLER) }).applyMatrix4(at(0, S.y, S.z))]]);

  // Fifth gear, under the end cover: fixed on the primary; on the secondary, free on its sleeve, with
  // the 5th synchromesh beyond it, and the fork that slides that, on the 5th-reverse rod
  add('fifthGears', [...webbed(P, fifth, 0, 0.0135)]);
  add('fifthDriven', [['gear', onS(fifth, 0.0175)], ['steel', ring(0.4655, 0.4865, 0.014, 0.0175).applyMatrix4(onAxis(S, 0.4655))], ...dogs(S, fifth.x[1], 1, { tip: 0.029, cone: 0.024, bore: 0.0175 })]);
  addSynchro('fifthSynchro', 'sleeve5', synchro(S, 0.4865, 0.5025, { bore: 0.014, hubR: 0.029, outer: 0.036, groove: [0.493, 0.496, 0.0325], rings: [true, false], coneR: 0.024 }));
  add('fifthFork', fork(S, RODS.fifth, { x: 0.4945, groove: 0.0325, sleeve: 0.036, outer: 0.043, pad: 0.0026, web: 0.005, boss: [0.488, 0.502] }));
  add('lockNuts', [['steeldark', lockNut(P, 0.4805, 0.4885, 0.011, 0.027)]]);
  add('lockNutDriven', [['steeldark', lockNut(S, 0.5045, 0.5125, 0.012, 0.03)]]);

  // The reverse idler, slid back out of mesh, on its stub shaft from the clutch housing: the collar
  // on its side has the groove the reverse lever moves it by
  const I = IDLER;
  add('reverseIdler', [['gear', gear({ teeth: 25, r: pitch(25), x0: I.x[0], x1: I.x[1], inner: 0.0095 }).applyMatrix4(at(0, I.y, I.z))]]);
  add('reverseIdler', [['gear', lathe([[0.0095, 0], [0.02, 0], [0.02, 0.0015], [0.0165, 0.0015], [0.0165, 0.004], [0.02, 0.004], [0.02, 0.0055], [0.0095, 0.0055], [0.0095, 0]], 48).applyMatrix4(onAxis(I, I.x[1]))]]);
  add('reverseShaft', [['steel', plainCylinder(0.009, 0.07, 28).applyMatrix4(onAxis(I, 0.29))]]);

  // The shift forks on their rods: 1-2 and 3-4, and the 5th-reverse rod, whose fork comes off with fifth gear
  add('shiftForks', fork(S, RODS.low, { x: 0.351, groove: 0.037, sleeve: 0.04, outer: 0.048, pad: 0.0026, web: 0.0045, boss: [0.3435, 0.3535] }));
  add('shiftFork34', fork(P, RODS.high, { x: 0.419, groove: 0.0345, sleeve: 0.038, outer: 0.046, pad: 0.0026, web: 0.005, boss: [0.411, 0.427] }));
  for (const [name, rod, x1] of [['shiftForks', RODS.low, 0.4565], ['shiftFork34', RODS.high, 0.4565], ['shiftRod5', RODS.fifth, 0.505]]) add(name, [['steel', plainCylinder(0.008, x1 - 0.2875, 24).applyMatrix4(onAxis(rod, 0.2875))]]);

  // The differential: its case, the ring gear bolted to it, the bevel gears inside, and its bearings
  diffCase(get('differential'));
  add('differential', [['gear', gear({ teeth: FINAL.teeth[1], r: FINAL.r[1], x0: 0.301, x1: 0.319, helix: -HELIX, phase: toward(DIFF, S) + PI / FINAL.teeth[1], inner: 0.0575 }).applyMatrix4(at(0, DIFF.y, DIFF.z))]]);
  for (let k = 0; k < 8; k++) {
    const a = (TAU * k) / 8 + 0.2;
    get('differential').add('zinc', bolt(0.007, { flange: true }), aim([0.319, DIFF.y + 0.0635 * cos(a), DIFF.z + 0.0635 * sin(a)], [1, 0, 0]));
  }
  // The side gears the drive shafts are splined into, either side, and the two pinions between them on their shaft
  for (const [name, x0, x1, shrink, hub] of [['sideGearRight', XC - 0.026, XC - 0.013, 0.3, [XC - 0.033, XC - 0.026]], ['sideGearLeft', XC + 0.013, XC + 0.026, -0.3, [XC + 0.026, XC + 0.033]]]) {
    get(name).add('gear', gear({ teeth: SIDE.teeth[0], r: 0.0215, x0, x1, shrink, inner: 0.0105 }), at(0, DIFF.y, DIFF.z));
    get(name).add('gear', ring(hub[0], hub[1], 0.0105, 0.016), onAxis(DIFF, hub[0]));
  }
  const upright = new Matrix4().makeRotationZ(PI / 2); // their axis is the pinion shaft's, which is upright
  for (const [name, x0, x1, shrink] of [['pinionLower', -0.026, -0.0145, 0.25], ['pinionUpper', 0.0145, 0.026, -0.25]]) {
    get(name).add('gear', gear({ teeth: SIDE.teeth[1], r: 0.0155, x0, x1, shrink, inner: 0.0078 }), at(XC, DIFF.y, DIFF.z).multiply(upright));
  }
  get('differential').add('steel', plainCylinder(0.0075, 0.104, 24), aim([XC, DIFF.y - 0.052, DIFF.z], [0, 1, 0]));
  add('differential', taperBearing(DIFF, 0.24, -1, 0.018, 0.0225, 0.036));
  add('differential', taperBearing(DIFF, 0.392, 1, 0.018, 0.0225, 0.036));
}

/** The differential's cast iron case: round in the middle, with windows each side and the pinion shaft through it. */
function diffCase(part) {
  const body = around(DIFF, [[0.221, 0.0125], [0.221, 0.0225], [0.24, 0.0225], [0.24, 0.034], [0.248, 0.045], [0.26, 0.0495], [0.28, 0.05], [0.2905, 0.0475], [0.2935, 0.063], [0.301, 0.063], [0.301, 0.0575], [0.306, 0.0575], [0.306, 0.027], [0.39, 0.025], [0.392, 0.0225], [0.41, 0.0225], [0.41, 0.0125]]);
  const room = around(DIFF, [[0.243, 0], [0.243, 0.028], [0.25, 0.038], [XC, 0.0425], [0.294, 0.038], [0.3005, 0.026], [0.3005, 0]]);
  const bosses = cylinder([XC, DIFF.y - 0.054, DIFF.z], [XC, DIFF.y + 0.054, DIFF.z], 0.0115, 0.002);
  const windows = [-1, 1].map((side) => box([XC, DIFF.y, DIFF.z + side * 0.046], [0.0165, 0.02, 0.014], 0.005));
  const shaftHole = cylinder([XC, DIFF.y - 0.06, DIFF.z], [XC, DIFF.y + 0.06, DIFF.z], 0.0078);
  part.cast('iron', subtract(0.0015, union(0.005, body, bosses), room, ...windows, shaftHole), 0.0018);
}
