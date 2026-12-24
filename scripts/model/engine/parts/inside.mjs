// The inside of the engine, for the cutaway: the castings cut open, with the bores, ports,
// combustion chambers and the camshafts' room in them, and the parts that move. The cut faces are
// painted red, as on a show cutaway. Everything here goes in a file of its own, which the site
// only loads when someone asks to see inside. Each part says in its extras how it moves: see
// src/sections/viewer/inside.js.
//
// Where it is cut: the block and the sump straight down the middle, through the bores; the head
// along the exhaust valves, so that they show whole in their guides; the cam cover down the middle.

import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Path, Shape, Vector3 } from 'three';
import { below, box, cylinder, intersect, mesh as triangles, offset, pipe, prism, roundRect, subtract, union } from '../sdf.mjs';
import { aim, at, bolt, chain, cylinder as plainCylinder, lathe, tube, turn } from '../kit.mjs';
import { APART, BLOCK, BORE, CAMS, COVER, CYLINDERS, DECK, HEAD, PAN, ROD, STROKE } from '../dims.mjs';
import { blockPieces, blockShape, panBody, sumpPieces, sumpShape } from './block.mjs';
import { convexHull } from './front.mjs';
import { coverPieces, coverShape, headPieces, headShape } from './top.mjs';

const R = STROKE / 2; // the crank's throw
const MAINS = [-0.184, -0.092, 0, 0.092, 0.184]; // the main bearings, between the cylinders
const THROWS = [0, Math.PI, Math.PI, 0]; // which way each crankpin points with number 1 at the top
const FIRES = [0, 3, 1, 2].map((k) => k * Math.PI); // when each cylinder fires, in crankshaft radians: 1-3-4-2
const TILT = (22 * Math.PI) / 180; // the valves lean this far out from upright
const REACH = 0.098; // from a valve's face up to its camshaft's axis
// The cam lobes: a base circle and a nose circle, and the outline that hugs both. With a flat
// tappet that gives 8 mm of lift for 240° of the crankshaft.
export const LOBE = { base: 0.018, nose: 0.01, reach: 0.016 };
// Each side's valves: which way z is, their size, how far apart a cylinder's two are, and when they
// are open furthest, in crankshaft degrees after the cylinder fires.
const SIDES = {
  intake: { sign: -1, r: 0.0155, apart: 0.0165, widest: 470 },
  exhaust: { sign: 1, r: 0.0135, apart: 0.0155, widest: 250 },
};
const BELT_X = -0.243; // the timing belt's middle, inside the covers
const SPRING = { seat: 0.037, top: 0.068 }; // up a valve from its face: the spring's seat and its top, under the retainer
const BUCKET = { bottom: 0.056, top: REACH - LOBE.base };
const STEM = 0.077; // the valve's length, face to tip
const CUT = 'cut'; // the paint on the cut faces

const up = ({ sign }) => [0, Math.cos(TILT), sign * Math.sin(TILT)]; // up a valve, towards its camshaft
const faceOf = (x, { sign }) => [x, CAMS.y - REACH * Math.cos(TILT), sign * (CAMS.z - REACH * Math.sin(TILT))];
const along = (p, way, d) => p.map((v, k) => v + way[k] * d);
const inside = (extras = {}) => ({ extras: { inside: true, ...extras } });

// What stays of each casting when it is cut: the shapes of what is kept.
const FRONT = below([0, 0, 0], [0, 0, 1]); // everything behind the middle
const exhaustFace = faceOf(0, SIDES.exhaust);
const ALONG_VALVES = subtract(0,
  union(0, // behind the exhaust valves' plane, but the end walls whole
    below(exhaustFace, [0, -Math.sin(TILT), Math.cos(TILT)]),
    below([HEAD.x0 + 0.012, 0, 0], [1, 0, 0]),
    below([HEAD.x1 - 0.012, 0, 0], [-1, 0, 0]),
  ),
  // and a slot down the middle of each cylinder, between its exhaust valves, so that its spark plug shows whole
  ...CYLINDERS.map((x) => box([x, (DECK + HEAD.top) / 2 + 0.01, 0.1], [0.0115, (HEAD.top - DECK) / 2 + 0.009, 0.1])),
);

export function insideParts(model, letters) {
  castings(model, letters);
  crankshaft(model);
  CYLINDERS.forEach((x, i) => pistonAndRod(model, x, i));
  camshafts(model);
  valves(model);
  plugs(model);
  timingBelt(model);
}

// ---- The castings, cut open

function castings(model, letters) {
  const block = model.part('blockCut', null, inside());
  const honed = (p) => p.y > 0.072 && p.y < DECK - 0.0008 && CYLINDERS.some((x) => Math.abs(Math.hypot(p.x - x, p.z) - BORE / 2) < 0.0005);
  cast(block, 'iron', subtract(0.001, blockShape(), ...blockRooms()), FRONT, 0.0022, (p) => (honed(p) ? 'bore' : 'iron'));
  blockPieces(only(block, (c) => c.z < 0));

  const sump = model.part('sumpCut', null, inside({ apart: APART.sump }));
  cast(sump, 'pan', subtract(0, sumpShape(), offset(panBody(), -0.0025), box([0, BLOCK.bottom - 0.01, 0], [0.19, 0.014, 0.0985], 0.01)), FRONT, 0.0018);
  sumpPieces(only(sump, (c) => c.z < 0));
  oilPickup(sump);

  const head = model.part('headCut', null, inside({ apart: APART.head }));
  const chamber = (p, n) => n.y < -0.2 && p.y > DECK + 0.0003 && p.y < DECK + 0.03 && CYLINDERS.some((x) => Math.hypot(p.x - x, p.z) < BORE / 2 - 0.0002);
  cast(head, 'casting', subtract(0.0008, headShape(), ...headRooms()), ALONG_VALVES, 0.0018, (p, n) => (chamber(p, n) ? 'soot' : 'casting'));
  headPieces(only(head, (c) => ALONG_VALVES.d(c.x, c.y, c.z) < 0), { gasket: false });
  head.add('gasket', gasketSheet());

  const cover = model.part('coverCut', null, inside({ apart: APART.cover }));
  cast(cover, 'casting', subtract(0.001, coverShape(), ...coverRooms()), FRONT, 0.0016);
  coverPieces(only(cover, (c, size, material) => c.z < 0.001 || material === 'lead' || material === 'boot'), letters); // the leads stay whole
}

/** The block's bores, water jacket and crankcase, and the holes for the crankshaft's ends. */
function blockRooms() {
  const bores = CYLINDERS.map((x) => cylinder([x, 0.07, 0], [x, DECK + 0.01, 0], BORE / 2));
  const jacket = subtract(0,
    union(0, ...CYLINDERS.map((x) => cylinder([x, 0.118, 0], [x, DECK - 0.005, 0], BORE / 2 + 0.0125, 0.003))),
    ...CYLINDERS.map((x) => cylinder([x, 0.1, 0], [x, DECK, 0], BORE / 2 + 0.0055)),
  );
  // Between the cylinders, walls hold the main bearings: the crankcase is cut away round them.
  const walls = MAINS.slice(1, -1).map((x) => subtract(0, box([x, -0.005, 0], [0.0105, 0.085, 0.09]), cylinder([x - 0.02, 0, 0], [x + 0.02, 0, 0], 0.0262)));
  const crankcase = subtract(0, union(0.004,
    cylinder([MAINS[0] - 0.0115, 0, 0], [MAINS[4] + 0.0115, 0, 0], 0.08, 0.004),
    box([0, -0.075, 0], [MAINS[4] + 0.0115, 0.02, 0.08], 0.004), // open below, into the sump
  ), ...walls);
  return [
    ...bores,
    jacket,
    crankcase,
    cylinder([BLOCK.x0 - 0.03, 0, 0], [MAINS[0], 0, 0], 0.0262), // the oil pump and the front main bearing
    cylinder([MAINS[4], 0, 0], [BLOCK.x1 + 0.01, 0, 0], 0.0262),
    cylinder([BLOCK.x1 - 0.016, 0, 0], [BLOCK.x1 + 0.01, 0, 0], 0.043), // the oil seal round the flange
  ];
}

/** The head's combustion chambers, ports, valve guides, tappet bores, camshafts' room and plug holes. */
function headRooms() {
  const rooms = [];
  for (const x of CYLINDERS) {
    // A pent roof over each cylinder, square to the valves on either side
    rooms.push(intersect(0,
      cylinder([x, DECK - 0.002, 0], [x, DECK + 0.03, 0], BORE / 2),
      intersect(0, below(faceOf(x, SIDES.intake), up(SIDES.intake)), below(faceOf(x, SIDES.exhaust), up(SIDES.exhaust))),
    ));
    for (const side of Object.values(SIDES)) {
      const way = up(side);
      const face = (dx) => faceOf(x + dx, side);
      const s = side.sign;
      // A port from the side of the head that splits for the two valves, low enough to pass under the springs
      for (const dx of [-side.apart, side.apart]) {
        const f = face(dx);
        rooms.push(pipe([[x, 0.262, s * (HEAD.z + 0.01)], [x, 0.245, s * 0.085], [x + dx * 0.6, 0.226, s * 0.05], along(f, way, 0.016), along(f, way, 0.002)], [0.016, 0.015, 0.013, side.r - 0.003, side.r - 0.0035]));
        rooms.push(cylinder(along(f, way, 0.012), along(f, way, SPRING.seat + 0.001), 0.0034)); // the guide
        rooms.push(cylinder(along(f, way, SPRING.seat), along(f, way, BUCKET.top + 0.02), 0.0153)); // the spring and the tappet
      }
    }
    // The plug's hole, threaded into the top of the chamber
    rooms.push(cylinder([x, DECK + 0.005, 0], [x, 0.242, 0], 0.0073), cylinder([x, 0.24, 0], [x, HEAD.top + 0.02, 0], 0.0125));
  }
  // The camshafts' room, with a bearing for each camshaft between the cylinders and tubes for the plugs
  const bearings = [];
  for (const z of [CAMS.z, -CAMS.z]) {
    for (const x of MAINS) {
      bearings.push(subtract(0, box([x, (0.27 + CAMS.y + 0.023) / 2, z], [0.008, (CAMS.y + 0.023 - 0.27) / 2, 0.022], 0.002), cylinder([x - 0.01, CAMS.y, z], [x + 0.01, CAMS.y, z], 0.0132)));
    }
  }
  const tubes = CYLINDERS.map((x) => cylinder([x, 0.26, 0], [x, HEAD.top + 0.01, 0], 0.0175));
  rooms.push(subtract(0.002, box([(HEAD.x0 + HEAD.x1) / 2 - 0.001, (0.27 + HEAD.top + 0.012) / 2, 0], [(HEAD.x1 - HEAD.x0) / 2 - 0.015, (HEAD.top + 0.012 - 0.27) / 2, HEAD.z - 0.009], 0.003), ...bearings, ...tubes));
  // The camshafts' ends: out to their pulleys, and the exhaust camshaft on to the distributor
  for (const z of [CAMS.z, -CAMS.z]) rooms.push(cylinder([HEAD.x0 - 0.03, CAMS.y, z], [HEAD.x0 + 0.03, CAMS.y, z], 0.0132));
  rooms.push(cylinder([HEAD.x1 - 0.03, CAMS.y, CAMS.z], [HEAD.x1 + 0.03, CAMS.y, CAMS.z], 0.012));
  return rooms;
}

/** The cam cover's hollow, with the plug tubes through it. */
function coverRooms() {
  const base = HEAD.top;
  const len = COVER.x1 - COVER.x0, mid = (COVER.x0 + COVER.x1) / 2, w = COVER.z * 2;
  const hollow = prism(roundRect(mid, 0, len - 0.032, w - 0.032, 0.014), { origin: [0, base, 0], x: [1, 0, 0], y: [0, 0, -1], from: -0.01, to: 0.03, round: 0.004 });
  const tubes = CYLINDERS.map((x) => cylinder([x, base - 0.02, 0], [x, base + 0.05, 0], 0.0168));
  return [subtract(0.002, hollow, ...tubes), ...CYLINDERS.map((x) => cylinder([x, base - 0.02, 0], [x, base + 0.08, 0], 0.0128))];
}

/** The oil pump's pickup: a pipe down from the pump into the deep end of the sump, and its strainer. */
function oilPickup(part) {
  const end = [-0.09, PAN.bottom + 0.016, -0.02];
  part.add('steeldark', tube([[BLOCK.x0 + 0.008, -0.045, -0.035], [-0.16, -0.075, -0.035], [-0.11, -0.12, -0.028], [end[0], end[1] + 0.02, end[2]]], 0.0075, { radial: 14 }));
  part.add('steeldark', lathe([[0, 0], [0.034, 0], [0.036, 0.004], [0.03, 0.012], [0.009, 0.018], [0, 0.018]], 40), at(...end));
}

// ---- The crankshaft, pistons and rods

function crankshaft(model) {
  const part = model.part('crank', [0, 0, 0], inside({ turns: 1, apart: APART.crank }));
  const pin = (i) => [R * Math.cos(THROWS[i]), R * Math.sin(THROWS[i])]; // y, z
  const pieces = [
    ...MAINS.map((x) => cylinder([x - 0.012, 0, 0], [x + 0.012, 0, 0], 0.025, 0.0008)),
    ...CYLINDERS.map((x, i) => cylinder([x - 0.0125, ...pin(i)], [x + 0.0125, ...pin(i)], 0.0225, 0.0008)),
    ...CYLINDERS.flatMap((x, i) => [web(x - 0.0345, x - 0.0115, THROWS[i]), web(x + 0.0115, x + 0.0345, THROWS[i])]),
    cylinder([-0.215, 0, 0], [MAINS[0] - 0.01, 0, 0], 0.021, 0.001), // the nose, for the oil pump, the timing belt's sprocket and the pulley
    cylinder([-0.27, 0, 0], [-0.213, 0, 0], 0.0165, 0.001),
    cylinder([MAINS[4] + 0.01, 0, 0], [0.2085, 0, 0], 0.041, 0.002), // the flange the flywheel is bolted to
  ];
  const turned = (p) => {
    // The journals are ground bright; the rest stays as it was forged.
    const onMain = MAINS.some((x) => Math.abs(p.x - x) < 0.0112 && Math.abs(Math.hypot(p.y, p.z) - 0.025) < 0.0005);
    const onPin = CYLINDERS.some((x, i) => Math.abs(p.x - x) < 0.0117 && Math.abs(Math.hypot(p.y - pin(i)[0], p.z - pin(i)[1]) - 0.0225) < 0.0005);
    return onMain || onPin ? 'steel' : 'forged';
  };
  castSplit(part, union(0.003, ...pieces), 0.0011, turned);
  part.add('steeldark', sprocket(0.0275, 20, 0.02), at(BELT_X + 0.01, 0, 0));
}

/** One of the crank's webs, from x0 to x1: round the crankpin at angle a, with a counterweight opposite. */
function web(x0, x1, a) {
  const points = [];
  const add = (cz, cy, r, from, to, steps) => {
    for (let k = 0; k <= steps; k++) {
      const t = from + ((to - from) * k) / steps;
      points.push([cz + r * Math.sin(t), cy + r * Math.cos(t)]);
    }
  };
  add(R * Math.sin(a), R * Math.cos(a), 0.027, 0, Math.PI * 2, 40); // round the crankpin
  add(0, 0, 0.031, 0, Math.PI * 2, 40); // round the main journal
  add(0, 0, 0.061, a + Math.PI - 1.1, a + Math.PI + 1.1, 30); // the counterweight
  return prism(convexHull(points), { origin: [x1, 0, 0], x: [0, 0, 1], y: [0, 1, 0], from: 0, to: x1 - x0, round: 0.0012 });
}

const pinHeight = (a) => R * Math.cos(a) + Math.sqrt(ROD * ROD - (R * Math.sin(a)) ** 2); // the gudgeon pin, above the crankshaft
let made = null; // the piston and rod are worked out once and copied

function pistonAndRod(model, x, i) {
  made ??= { piston: pistonShape(), rod: rodShape() };
  const pinAt = [x, pinHeight(THROWS[i]), 0];
  const motion = { throw: THROWS[i], stroke: R, rod: ROD };
  const piston = model.part(`piston${i + 1}`, pinAt, inside({ piston: motion, apart: APART.pistons }));
  for (const [material, g] of made.piston) piston.add(material, g, at(...pinAt));
  // Its rings, and the gudgeon pin through it
  for (const [y, h] of [[0.0245, 0.0011], [0.0205, 0.0011], [0.0158, 0.0024]]) piston.add('steeldark', lathe([[0.0391, y - h / 2], [0.04145, y - h / 2], [0.04145, y + h / 2], [0.0391, y + h / 2], [0.0391, y - h / 2]], 72), at(...pinAt));
  piston.add('steel', lathe([[0.006, -0.034], [0.0101, -0.034], [0.0101, 0.034], [0.006, 0.034], [0.006, -0.034]], 32), chain(at(...pinAt), turn('z', Math.PI / 2)));
  const rod = model.part(`rod${i + 1}`, pinAt, inside({ rod: motion, apart: APART.pistons }));
  rod.add('forged', made.rod, at(...pinAt));
  for (const s of [1, -1]) rod.add('steel', bolt(0.008), aim([x, pinAt[1] - ROD - 0.0185, s * 0.0262], [0, -1, 0]));
}

/** A piston round its gudgeon pin: crown, ring grooves, a skirt cut back on the pin's sides, and hollow below. */
function pistonShape() {
  const top = 0.031, low = -0.016, r = 0.0414;
  const valveCuts = [];
  for (const side of Object.values(SIDES)) for (const dx of [-side.apart, side.apart]) valveCuts.push(cylinder([dx, top - 0.0011, side.sign * 0.0193], [dx, top + 0.01, side.sign * 0.0193], side.r + 0.001));
  const bosses = [-1, 1].map((s) => cylinder([s * 0.0105, 0, 0], [s * 0.034, 0, 0], 0.0142, 0.001));
  const hollow = subtract(0.002, cylinder([0, low - 0.01, 0], [0, top - 0.0085, 0], r - 0.0048, 0.003), ...bosses);
  const flats = [-1, 1].map((s) => box([s * 0.06, (low + 0.0115) / 2 - 0.005, 0], [0.0255, (0.0115 - low) / 2 + 0.005, 0.05]));
  const grooves = [[0.0245, 0.0013], [0.0205, 0.0013], [0.0158, 0.0026]].map(([y, h]) => subtract(0, cylinder([0, y - h / 2, 0], [0, y + h / 2, 0], r + 0.002), cylinder([0, y - h, 0], [0, y + h, 0], r - 0.0022)));
  const shape = subtract(0, subtract(0.0008, cylinder([0, low, 0], [0, top, 0], r, 0.0012), ...valveCuts, ...flats, hollow), ...grooves, cylinder([-0.05, 0, 0], [0.05, 0, 0], 0.0102));
  const { positions, normals, indices } = triangles(shape, 0.00055);
  // The crown and its valve pockets are black with carbon; the rest is bare aluminium.
  return split(positions, normals, indices, (p, n) => (n.y > 0.6 && p.y > top - 0.0016 ? 'soot' : 'piston'));
}

/** A connecting rod, the gudgeon pin at the origin and the crankpin ROD below. */
function rodShape() {
  const w = 0.0105;
  const body = union(0.004,
    cylinder([-w, 0, 0], [w, 0, 0], 0.0145, 0.001),
    cylinder([-w, -ROD, 0], [w, -ROD, 0], 0.033, 0.0015),
    prism([[-0.0088, -0.01], [0.0088, -0.01], [0.0135, -ROD + 0.02], [-0.0135, -ROD + 0.02]], { origin: [w, 0, 0], x: [0, 0, 1], y: [0, 1, 0], from: 0, to: 2 * w, round: 0.001 }),
    ...[1, -1].map((s) => box([0, -ROD - 0.003, s * 0.026], [w, 0.0155, 0.0068], 0.002)), // where the cap's bolts go
  );
  const channels = [1, -1].map((s) => box([s * w, -ROD / 2 - 0.004, 0], [0.0028, ROD / 2 - 0.036, 0.0062], 0.002));
  const shape = subtract(0, subtract(0.0012, body, ...channels), cylinder([-0.02, 0, 0], [0.02, 0, 0], 0.0101), cylinder([-0.02, -ROD, 0], [0.02, -ROD, 0], 0.0226));
  return geometry(triangles(shape, 0.0007));
}

// ---- The camshafts and the valves

function camshafts(model) {
  for (const [name, side] of Object.entries(SIDES)) {
    const z = side.sign * CAMS.z;
    const part = model.part(`${name}Cam`, [0, CAMS.y, z], inside({ turns: 0.5, apart: APART.cams }));
    const towards = Math.atan2(-side.sign * Math.sin(TILT), -Math.cos(TILT)); // from the camshaft down to its tappets
    const end = name === 'exhaust' ? HEAD.x1 + 0.028 : HEAD.x1 - 0.02;
    const pieces = [
      cylinder([BELT_X + 0.004, CAMS.y, z], [end, CAMS.y, z], 0.0105, 0.001),
      cylinder([HEAD.x0 - 0.012, CAMS.y, z], [HEAD.x0 + 0.004, CAMS.y, z], 0.0132, 0.001), // where it leaves the head
      ...MAINS.map((x) => cylinder([x - 0.008, CAMS.y, z], [x + 0.008, CAMS.y, z], 0.013, 0.0008)),
    ];
    CYLINDERS.forEach((x, i) => {
      const a = towards - (((side.widest * Math.PI) / 180 + FIRES[i]) / 2);
      for (const dx of [-side.apart, side.apart]) pieces.push(lobe(x + dx, z, a));
    });
    if (name === 'exhaust') pieces.push(box([end + 0.002, CAMS.y, z], [0.004, 0.0035, 0.009], 0.001)); // the tang that turns the distributor
    part.cast('camshaft', union(0.0025, ...pieces), 0.0008);
    part.add('steeldark', sprocket(0.054, 40, 0.02, true), at(BELT_X + 0.01, CAMS.y, z));
    part.add('steel', bolt(0.01), aim([BELT_X - 0.011, CAMS.y, z], [-1, 0, 0]));
  }
}

/** A cam lobe 14 mm wide round x, on the camshaft at z, its nose at angle a: the hull of its two circles. */
function lobe(x, z, a) {
  const { base, nose, reach } = LOBE;
  const tip = Math.acos((base - nose) / reach); // where the flanks leave the base circle
  const points = [];
  for (let k = 0; k <= 48; k++) {
    const t = a + tip + ((2 * Math.PI - 2 * tip) * k) / 48;
    points.push([base * Math.sin(t), base * Math.cos(t)]);
  }
  for (let k = 0; k <= 16; k++) {
    const t = a - tip + (2 * tip * k) / 16;
    points.push([reach * Math.sin(a) + nose * Math.sin(t), reach * Math.cos(a) + nose * Math.cos(t)]);
  }
  return prism(points, { origin: [x + 0.007, CAMS.y, z], x: [0, 0, 1], y: [0, 1, 0], from: 0, to: 0.014, round: 0.0006 });
}

function valves(model) {
  for (const [name, side] of Object.entries(SIDES)) {
    const way = up(side);
    CYLINDERS.forEach((x, i) => {
      const motion = { phase: (side.widest * Math.PI) / 180 + FIRES[i], ...LOBE };
      const face = faceOf(x, side);
      const group = model.part(`${name}Valves${i + 1}`, face, { way, ...inside({ valve: motion, apart: APART.head }) });
      for (const dx of [-side.apart, side.apart]) {
        const f = faceOf(x + dx, side);
        const v = side.r;
        group.add('soot', lathe([[0, 0], [v - 0.0009, 0], [v, 0.0007], [v, 0.0016], [v - 0.0034, 0.0046], [0.0062, 0.0085], [0.0042, 0.013], [0, 0.013]], 48), aim(f, way));
        group.add('valve', lathe([[0, 0.0125], [0.0042, 0.0125], [0.0031, 0.02], [0.003, STEM - 0.006], [0.0025, STEM - 0.0055], [0.0025, STEM - 0.0045], [0.003, STEM - 0.004], [0.003, STEM - 0.0004], [0.0026, STEM], [0, STEM]], 20), aim(f, way));
        group.add('steel', lathe([[0.0034, SPRING.top], [0.0112, SPRING.top + 0.0012], [0.0112, SPRING.top + 0.0026], [0.0068, SPRING.top + 0.0042], [0.0034, SPRING.top + 0.0042], [0.0034, SPRING.top]], 32), aim(f, way)); // the retainer
        group.add('steel', lathe([[0, BUCKET.top - 0.003], [0.0137, BUCKET.top - 0.003], [0.0137, BUCKET.bottom + 0.0005], [0.0143, BUCKET.bottom], [0.0149, BUCKET.bottom + 0.0006], [0.0149, BUCKET.top - 0.0006], [0.0143, BUCKET.top], [0, BUCKET.top]], 48), aim(f, way)); // the tappet
      }
      // The exhaust springs show, cut through; the intake ones never do.
      if (name !== 'exhaust') return;
      const seat = along(face, way, SPRING.seat);
      const springs = model.part(`exhaustSprings${i + 1}`, seat, { way, ...inside({ spring: { ...motion, length: SPRING.top - SPRING.seat }, apart: APART.head }) });
      for (const dx of [-side.apart, side.apart]) springs.add('spring', coil(SPRING.top - SPRING.seat), aim(along(faceOf(x + dx, side), way, SPRING.seat), way));
    });
  }
}

/** A valve spring of this length along +y, its end turns closed up. Short enough not to bind at full lift. */
function coil(length) {
  const turns = 5.5, r = 0.0105, wire = 0.0017, closed = 0.75;
  const tight = 2 * wire; // a closed turn rises by the wire's thickness
  const open = (length - 2 * wire - 2 * closed * tight) / (turns - 2 * closed);
  const height = (n) => wire + Math.min(n, closed) * tight + Math.max(0, Math.min(n, turns - closed) - closed) * open + Math.max(0, n - (turns - closed)) * tight;
  const points = [];
  const steps = Math.round(turns * 14);
  for (let k = 0; k <= steps; k++) {
    const n = (k / steps) * turns;
    points.push([r * Math.cos(n * Math.PI * 2), height(n), r * Math.sin(n * Math.PI * 2)]);
  }
  return tube(points, wire, { radial: 7, step: 0.0028 });
}

function plugs(model) {
  const tip = DECK + 0.0105; // the electrodes, just into the top of the chamber
  // Where each cylinder's flame shows, a little in front of the plug, and when it fires
  const flames = CYLINDERS.map((x, i) => [x, DECK + 0.006, 0.009, FIRES[i]]);
  const part = model.part('plugs', null, inside({ flames, apart: APART.head }));
  for (const x of CYLINDERS) {
    part.add('steel', plainCylinder(0.0011, 0.004, 8), at(x, tip, 0)); // the centre electrode
    part.add('steel', lathe([[0, 0], [0.0072, 0], [0.0072, 0.019], [0, 0.019]], 24), at(x, tip + 0.004, 0)); // the thread
    part.add('zinc', plainCylinder(0.0092, 0.011, 6), at(x, tip + 0.023, 0)); // the hex
    part.add('ceramic', lathe([[0, 0], [0.0074, 0], [0.0074, 0.004], [0.0058, 0.006], [0.0058, 0.044], [0.0052, 0.047], [0, 0.047]], 32), at(x, tip + 0.034, 0));
    part.add('steel', lathe([[0, 0], [0.0028, 0], [0.0028, 0.009], [0, 0.009]], 12), at(x, tip + 0.081, 0)); // the terminal
    part.add('boot', lathe([[0, 0], [0.0094, 0], [0.0094, HEAD.top + 0.026 - (tip + 0.075)], [0, HEAD.top + 0.026 - (tip + 0.075)]], 28), at(x, tip + 0.075, 0)); // the long boot down the tube
  }
}

/** The toothed timing belt round the crankshaft's sprocket, the camshafts' pulleys and the tensioner. */
function timingBelt(model) {
  const part = model.part('timingBelt', null, inside({ apart: APART.belt }));
  const tensioner = { z: -0.064, y: 0.15, r: 0.018 };
  const circles = [{ z: 0, y: 0, r: 0.0275 }, { z: CAMS.z, y: CAMS.y, r: 0.054 }, { z: -CAMS.z, y: CAMS.y, r: 0.054 }, tensioner];
  part.add('vbelt', toothedBelt(circles, BELT_X, 0.019));
  part.add('steel', lathe([[0, 0], [0.018, 0], [0.0186, 0.001], [0.0186, 0.019], [0.018, 0.02], [0, 0.02]], 40), aim([BELT_X + 0.01, tensioner.y, tensioner.z], [-1, 0, 0]));
  part.add('steeldark', lathe([[0, 0], [0.008, 0], [0.008, 0.026], [0, 0.026]], 20), aim([BELT_X + 0.016, tensioner.y, tensioner.z], [-1, 0, 0]));
}

function toothedBelt(circles, x, width) {
  const points = [];
  for (const { y, z, r } of circles) for (let k = 0; k < 400; k++) points.push([z + r * Math.cos((k / 400) * Math.PI * 2), y + r * Math.sin((k / 400) * Math.PI * 2)]);
  const hull = convexHull(points);
  const lengths = [0];
  for (let i = 1; i <= hull.length; i++) lengths.push(lengths[i - 1] + Math.hypot(...[0, 1].map((k) => hull[i % hull.length][k] - hull[i - 1][k])));
  const total = lengths[lengths.length - 1];
  const pitch = total / Math.round(total / 0.0086);
  const steps = Math.round(total / pitch) * 6;
  const path = [];
  for (let s = 0, i = 0; s < steps; s++) {
    const d = (s / steps) * total;
    while (lengths[i + 1] < d) i++;
    const t = (d - lengths[i]) / (lengths[i + 1] - lengths[i]);
    const a = hull[i], b = hull[(i + 1) % hull.length];
    path.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  // Its section: the back, then a tooth on the inside every pitch
  const positions = [];
  const section = (s) => {
    const tooth = [0, 0, 1, 1, 1, 0][s % 6];
    const inner = tooth ? 0 : 0.0018;
    return [[-width / 2, 0.0034], [width / 2, 0.0034], [width / 2, inner], [-width / 2, inner]];
  };
  for (let s = 0; s < steps; s++) {
    const [pz, py] = path[s];
    const [qz, qy] = path[(s + 1) % steps];
    const [oz, oy] = path[(s - 1 + steps) % steps];
    const tz = qz - oz, ty = qy - oy, l = Math.hypot(tz, ty);
    const out = [ty / l, -tz / l];
    for (const [across, lift] of section(s)) positions.push(x + across, py + out[1] * lift, pz + out[0] * lift);
  }
  const index = [];
  for (let s = 0; s < steps; s++) {
    for (let k = 0; k < 4; k++) {
      const a = s * 4 + k, b = s * 4 + ((k + 1) % 4), c = ((s + 1) % steps) * 4 + k, d = ((s + 1) % steps) * 4 + ((k + 1) % 4);
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(index);
  return g;
}

/** A toothed pulley of radius r with n teeth, width w, made along -x from x = 0. holes: lightening holes round it. */
function sprocket(r, n, w, holes = false) {
  const outline = new Shape();
  const depth = 0.0019;
  for (let k = 0; k < n; k++) {
    for (const [f, rr] of [[0, r - depth], [0.16, r - depth], [0.32, r], [0.68, r], [0.84, r - depth]]) {
      const a = ((k + f) / n) * Math.PI * 2;
      const [px, py] = [rr * Math.cos(a), rr * Math.sin(a)];
      if (k === 0 && f === 0) outline.moveTo(px, py);
      else outline.lineTo(px, py);
    }
  }
  if (holes) {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      outline.holes.push(new Path().absarc(r * 0.55 * Math.cos(a), r * 0.55 * Math.sin(a), r * 0.2, 0, Math.PI * 2, true));
    }
  }
  const g = new ExtrudeGeometry(outline, { depth: w, bevelEnabled: true, bevelThickness: 0.0005, bevelSize: 0.0004, bevelSegments: 1, curveSegments: 12 });
  return g.rotateY(-Math.PI / 2); // the outline's x along the engine's z, and pushed out towards -x
}

/** The head gasket, cut down the middle: a thin sheet with a round hole for each cylinder. */
function gasketSheet() {
  const outline = new Shape();
  const r = BORE / 2 + 0.0012;
  const [x0, x1, back] = [HEAD.x0 - 0.002, HEAD.x1 + 0.002, -(HEAD.z + 0.001)];
  outline.moveTo(x0, back);
  outline.lineTo(x1, back);
  outline.lineTo(x1, 0);
  for (const x of [...CYLINDERS].reverse()) {
    outline.lineTo(x + r, 0);
    outline.absarc(x, 0, r, 0, -Math.PI, true);
  }
  outline.lineTo(x0, 0);
  const g = new ExtrudeGeometry(outline, { depth: 0.0014, bevelEnabled: false, curveSegments: 24 });
  return g.rotateX(Math.PI / 2).translate(0, DECK + 0.0007, 0); // the outline's y along the engine's z, pushed down
}

// ---- Turning shapes into parts

/** A part that only keeps the pieces wanted(middle, size, material) asks for, whole. */
function only(part, wanted) {
  return {
    add(material, geometry, m = null) {
      const g = geometry.clone();
      if (m) g.applyMatrix4(m);
      g.computeBoundingBox();
      if (wanted(g.boundingBox.getCenter(new Vector3()), g.boundingBox.getSize(new Vector3()), material)) part.add(material, g);
      return this;
    },
  };
}

/**
 * A casting cut open: only what lies inside keep is kept, and the faces of the cut are painted.
 * A triangle is on the cut when it lies on it and faces the way the cut does, so that the paint
 * ends cleanly along the edge. finish(point, normal): the finish of the rest, at each corner.
 */
function cast(part, material, shape, keep, cell, finish = () => material) {
  const { positions, normals, indices } = triangles(intersect(0, shape, keep), cell);
  const p = new Vector3(), n = new Vector3();
  const finishes = Array.from({ length: positions.length / 3 }, (_, v) => finish(p.fromArray(positions, v * 3), n.fromArray(normals, v * 3)));
  const [a, b, c, mid, face, slope] = Array.from({ length: 6 }, () => new Vector3());
  const h = cell * 0.1;
  const d = (x, y, z) => keep.d(x, y, z);
  const lists = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    const [i, j, k] = [indices[t], indices[t + 1], indices[t + 2]];
    a.fromArray(positions, i * 3);
    b.fromArray(positions, j * 3);
    c.fromArray(positions, k * 3);
    mid.copy(a).add(b).add(c).divideScalar(3);
    face.subVectors(b, a).cross(c.sub(a)).normalize();
    slope.set(d(mid.x + h, mid.y, mid.z) - d(mid.x - h, mid.y, mid.z), d(mid.x, mid.y + h, mid.z) - d(mid.x, mid.y - h, mid.z), d(mid.x, mid.y, mid.z + h) - d(mid.x, mid.y, mid.z - h)).normalize();
    const onCut = Math.abs(d(mid.x, mid.y, mid.z)) < cell * 0.3 && face.dot(slope) > 0.8;
    const [fi, fj, fk] = [finishes[i], finishes[j], finishes[k]];
    const name = onCut ? CUT : fi === fj || fi === fk ? fi : fj === fk ? fj : fi;
    if (!lists.has(name)) lists.set(name, []);
    lists.get(name).push(i, j, k);
  }
  for (const [name, list] of lists) part.add(name, geometry({ positions, normals, indices: Uint32Array.from(list) }));
}

/** A shape in two finishes, by which() of each triangle's corners. */
function castSplit(part, shape, cell, which) {
  const { positions, normals, indices } = triangles(shape, cell);
  for (const [name, g] of split(positions, normals, indices, which)) part.add(name, g);
}

/** Sorts the triangles by finish: which(middle, normal) of each triangle, so that a finish ends along a clean line. */
function split(positions, normals, indices, which) {
  const [a, b, c, mid, face] = Array.from({ length: 5 }, () => new Vector3());
  const lists = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    a.fromArray(positions, indices[t] * 3);
    b.fromArray(positions, indices[t + 1] * 3);
    c.fromArray(positions, indices[t + 2] * 3);
    mid.copy(a).add(b).add(c).divideScalar(3);
    face.subVectors(b, a).cross(c.sub(a)).normalize();
    const name = which(mid, face);
    if (!lists.has(name)) lists.set(name, []);
    lists.get(name).push(indices[t], indices[t + 1], indices[t + 2]);
  }
  return [...lists].map(([name, list]) => [name, geometry({ positions, normals, indices: Uint32Array.from(list) })]);
}

function geometry({ positions, normals, indices }) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setAttribute('normal', new BufferAttribute(normals, 3));
  g.setIndex(new BufferAttribute(indices, 1));
  return g;
}
