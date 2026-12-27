// The inside of the engine: the castings with the bores, ports, combustion chambers and the
// camshafts' room in them, and the parts that move. Two files are made from these: the engine cut
// open, its cut faces painted red as on a show cutaway, which the site only loads when someone asks
// to see inside; and the engine in pieces (see pieces.mjs), each one whole. Each part of the cutaway
// says in its extras how it moves: see src/sections/viewer/engine.js.
//
// Where it is cut: the block and the sump straight down the middle, through the bores; the head
// along the exhaust valves, so that they show whole in their guides; the cam cover down the middle.

import { BufferAttribute, BufferGeometry, ExtrudeGeometry, LatheGeometry, Path, Shape, Vector2, Vector3 } from 'three';
import { below, box, cylinder, intersect, mesh as triangles, offset, pipe, prism, roundRect, subtract, union } from '../sdf.mjs';
import { aim, at, bolt, creased, cylinder as plainCylinder, lathe, merge, roundBox, tube } from '../kit.mjs';
import { BELT_X, BLOCK, BORE, BUCKET, CAMS, COVER, CYLINDERS, DECK, FACE, HEAD, IDLER, LOBE, MAINS, PAN, ROD, SPRING, STEM, STROKE, TENSIONER, TILT, beltCircles } from '../dims.mjs';
import { blockPieces, blockShape, panBody, sumpPieces, sumpShape } from './block.mjs';
import { convexHull } from './front.mjs';
import { DISTRIBUTOR, coverPieces, coverShape, distributorCap, headPieces, headShape } from './top.mjs';

export const R = STROKE / 2; // the crank's throw
export const THROWS = [0, Math.PI, Math.PI, 0]; // which way each crankpin points with number 1 at the top
export const FIRES = [0, 3, 1, 2].map((k) => k * Math.PI); // when each cylinder fires, in crankshaft radians: 1-3-4-2
// The plug fires this long before the top: 10° at idle, in the workshop manual, as the site shows it (see engine.js).
const SPARK = (10 * Math.PI) / 180;
export const CROWN = 0.031; // the top of a piston, above its gudgeon pin
// Each side's valves: which way z is, their size, how far apart a cylinder's two are, and when they
// are open furthest, in crankshaft degrees after the cylinder fires.
export const SIDES = {
  intake: { sign: -1, r: 0.0155, apart: 0.0165, widest: 470 },
  exhaust: { sign: 1, r: 0.0135, apart: 0.0155, widest: 250 },
};
export { BELT_X, IDLER, TENSIONER, beltCircles };
// The bearing shells, 1.5 mm thick: round the main journals (50 mm across in the manual) in the
// block and its caps, and round the crankpins (45 mm) in the rods.
export const MAIN = { r: 0.025, bore: 0.0265, width: 0.018 };
export const PIN = { r: 0.0225, bore: 0.024, width: 0.0188 };
// The main bearing caps: the lower half of each bearing's wall, bolted up into the block.
export const CAP = { half: 0.0105, bottom: BLOCK.bottom - 0.005, z: 0.05, bolts: 0.036 };
// The ten head bolts, in two rows between the camshafts, as in the manual's drawing.
export const HEAD_BOLTS = MAINS.flatMap((x) => [[x, 0.036], [x, -0.036]]);
export const HEAD_BOLT = { top: 0.27, length: 0.112, r: 0.0052 }; // its head sits on the floor of the camshafts' room
// The camshafts' caps: five on each, with a bolt either side of the camshaft.
export const CAM_CAP = { half: 0.0085, height: 0.021, z: 0.0235, bolts: 0.0172 };
export const GUIDE_TOP = SPRING.seat + 0.0186; // the manual: a valve guide stands 18.3 to 18.9 mm above the spring's seat
const CUT = 'cut'; // the paint on the cut faces

export const up = ({ sign }) => [0, Math.cos(TILT), sign * Math.sin(TILT)]; // up a valve, towards its camshaft
export const faceOf = (x, { sign }) => [x, FACE.y, sign * FACE.z];
export const along = (p, way, d) => p.map((v, k) => v + way[k] * d);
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
  plugs(model, { flames: true });
  timingBelt(model);
  distributorInside(model);
}

// ---- The castings, cut open

function castings(model, letters) {
  const block = model.part('blockCut', null, inside());
  cast(block, 'iron', subtract(0.001, blockShape(), ...blockRooms()), FRONT, 0.0022, blockFinish);
  blockPieces(only(block, (c) => c.z < 0));
  for (const x of MAINS) block.add('bearing', bearingShell(MAIN, Math.PI, 2 * Math.PI), at(x, 0, 0)); // the back halves of the shells

  const sump = model.part('sumpCut', null, inside());
  cast(sump, 'pan', hollowSump(), FRONT, 0.0018);
  sumpPieces(only(sump, (c) => c.z < 0));
  sump.add('plastic', oilStrainer());

  const head = model.part('headCut', null, inside());
  cast(head, 'casting', subtract(0.0008, headShape(), ...headRooms()), ALONG_VALVES, 0.0018, headFinish);
  headPieces(only(head, (c) => ALONG_VALVES.d(c.x, c.y, c.z) < 0), { gasket: false });
  head.add('gasket', headGasket({ cut: true }));
  for (const [x, z] of HEAD_BOLTS) if (z < 0) head.add('steeldark', headBolt(), at(x, HEAD_BOLT.top, z)); // those behind the cut
  for (const x of MAINS) for (const z of [CAMS.z, -CAMS.z]) camCap(head, x, z);

  const cover = model.part('coverCut', null, inside());
  cast(cover, 'casting', subtract(0.001, coverShape(), ...coverRooms()), FRONT, 0.0016);
  coverPieces(only(cover, (c, size, material) => c.z < 0.001 || material === 'lead' || material === 'boot'), letters); // the leads stay whole
}

/** The bores are honed bright; the rest of the block is bare iron. */
export function blockFinish(p) {
  const honed = p.y > 0.072 && p.y < DECK - 0.0008 && CYLINDERS.some((x) => Math.abs(Math.hypot(p.x - x, p.z) - BORE / 2) < 0.0005);
  return honed ? 'bore' : 'iron';
}

/** The combustion chambers are black with carbon; the rest of the head is bare aluminium. */
export function headFinish(p, n) {
  const chamber = n.y < -0.2 && p.y > DECK + 0.0003 && p.y < DECK + 0.03 && CYLINDERS.some((x) => Math.hypot(p.x - x, p.z) < BORE / 2 - 0.0002);
  return chamber ? 'soot' : 'casting';
}

/** The sump's pressed steel, hollow and open at the top. */
export function hollowSump() {
  return subtract(0, sumpShape(), offset(panBody(), -0.0025), box([0, BLOCK.bottom - 0.01, 0], [0.19, 0.014, 0.0985], 0.01));
}

/**
 * The block's bores, water jacket and crankcase, and the holes for the crankshaft's ends.
 * whole: for the engine in pieces, also the head bolts' holes and room for the main bearing caps.
 */
export function blockRooms({ whole = false } = {}) {
  const bores = CYLINDERS.map((x) => cylinder([x, 0.07, 0], [x, DECK + 0.01, 0], BORE / 2));
  const jacket = subtract(0,
    union(0, ...CYLINDERS.map((x) => cylinder([x, 0.118, 0], [x, DECK - 0.005, 0], BORE / 2 + 0.0125, 0.003))),
    ...CYLINDERS.map((x) => cylinder([x, 0.1, 0], [x, DECK, 0], BORE / 2 + 0.0055)),
  );
  // Between the cylinders, walls hold the main bearings: the crankcase is cut away round them.
  const walls = MAINS.slice(1, -1).map((x) => subtract(0, box([x, -0.005, 0], [0.0105, 0.085, 0.09]), cylinder([x - 0.02, 0, 0], [x + 0.02, 0, 0], MAIN.bore)));
  const crankcase = subtract(0, union(0.004,
    cylinder([MAINS[0] - 0.0115, 0, 0], [MAINS[4] + 0.0115, 0, 0], 0.08, 0.004),
    box([0, -0.075, 0], [MAINS[4] + 0.0115, 0.02, 0.08], 0.004), // open below, into the sump
  ), ...walls);
  const rooms = [
    ...bores,
    jacket,
    crankcase,
    cylinder([BLOCK.x0 - 0.03, 0, 0], [MAINS[0], 0, 0], MAIN.bore), // the oil pump and the front main bearing
    cylinder([MAINS[4], 0, 0], [BLOCK.x1 + 0.01, 0, 0], MAIN.bore),
    cylinder([BLOCK.x1 - 0.016, 0, 0], [BLOCK.x1 + 0.01, 0, 0], 0.043), // the oil seal round the flange
  ];
  if (!whole) return rooms;
  return [
    ...rooms,
    ...HEAD_BOLTS.map(([x, z]) => cylinder([x, DECK - 0.06, z], [x, DECK + 0.01, z], HEAD_BOLT.r)),
    ...MAINS.map((x) => offset(capRoom(x), 0.0004)),
  ];
}

/** The room a main bearing cap fills: the lower part of its wall, below the crankshaft. */
function capRoom(x) {
  return box([x, CAP.bottom / 2, 0], [CAP.half, -CAP.bottom / 2, CAP.z], 0.0015);
}

/** A main bearing cap at x: the lower half of its wall round the bearing, and the two bolts up into the block. */
export function mainCap(part, x) {
  part.cast('iron', subtract(0.001, capRoom(x), cylinder([x - 0.02, 0, 0], [x + 0.02, 0, 0], MAIN.bore)), 0.0012);
  for (const z of [CAP.bolts, -CAP.bolts]) part.add('steeldark', bolt(0.01, { length: 0.075 }), aim([x, CAP.bottom, z], [0, -1, 0]));
}

/**
 * Part of a bearing shell round the x axis, from angle a0 to a1 (0 is up, π/2 towards the
 * exhaust side): r inside, bore outside.
 */
export function bearingShell({ r, bore, width }, a0, a1) {
  const outline = [[r, -width / 2], [bore, -width / 2], [bore, width / 2], [r, width / 2], [r, -width / 2]].map(([u, v]) => new Vector2(u, v));
  const g = creased(new LatheGeometry(outline, 32, a0, a1 - a0), 40);
  return g.rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2); // the lathe's axis along x
}

/** The head's combustion chambers, ports, valve guides, tappet bores, camshafts' room and plug holes. whole: and the head bolts' holes. */
export function headRooms({ whole = false } = {}) {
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
  // The camshafts' room, with a saddle for each camshaft between the cylinders, up to its middle,
  // where its cap sits on it, and tubes for the plugs
  const bearings = [];
  for (const z of [CAMS.z, -CAMS.z]) {
    for (const x of MAINS) {
      bearings.push(subtract(0, box([x, (0.27 + CAMS.y) / 2, z], [CAM_CAP.half - 0.0005, (CAMS.y - 0.27) / 2, CAM_CAP.z - 0.0015], 0.002), cylinder([x - 0.01, CAMS.y, z], [x + 0.01, CAMS.y, z], 0.0132)));
    }
  }
  const tubes = CYLINDERS.map((x) => cylinder([x, 0.26, 0], [x, HEAD.top + 0.01, 0], 0.0175));
  rooms.push(subtract(0.002, box([(HEAD.x0 + HEAD.x1) / 2 - 0.001, (0.27 + HEAD.top + 0.012) / 2, 0], [(HEAD.x1 - HEAD.x0) / 2 - 0.015, (HEAD.top + 0.012 - 0.27) / 2, HEAD.z - 0.009], 0.003), ...bearings, ...tubes));
  // The camshafts' ends: out to their pulleys, and the exhaust camshaft on to the distributor
  for (const z of [CAMS.z, -CAMS.z]) rooms.push(cylinder([HEAD.x0 - 0.03, CAMS.y, z], [HEAD.x0 + 0.03, CAMS.y, z], 0.0132));
  rooms.push(cylinder([HEAD.x1 - 0.03, CAMS.y, CAMS.z], [HEAD.x1 + 0.03, CAMS.y, CAMS.z], 0.012));
  if (whole) for (const [x, z] of HEAD_BOLTS) rooms.push(cylinder([x, DECK - 0.01, z], [x, HEAD_BOLT.top + 0.01, z], HEAD_BOLT.r + 0.0006));
  return rooms;
}

/** A head bolt, its head on y = 0 and its shank down. */
export function headBolt() {
  const l = HEAD_BOLT.length;
  return lathe([[0, -l], [0.0045, -l], [0.005, -l + 0.001], [0.005, -0.002], [0.0085, -0.002], [0.0085, 0], [0.0062, 0.0005], [0.0062, 0.009], [0, 0.009]], 24);
}

/** A camshaft's cap at x over the camshaft at z, and its two bolts. */
export function camCap(part, x, z) {
  const top = CAMS.y + CAM_CAP.height;
  const body = subtract(0.0012,
    union(0.002,
      box([x, CAMS.y + CAM_CAP.height / 2, z], [CAM_CAP.half, CAM_CAP.height / 2, CAM_CAP.z], 0.002),
      ...[1, -1].map((s) => cylinder([x, CAMS.y + 0.001, z + s * CAM_CAP.bolts], [x, top - 0.002, z + s * CAM_CAP.bolts], 0.0068, 0.0015)),
    ),
    cylinder([x - 0.02, CAMS.y, z], [x + 0.02, CAMS.y, z], 0.0131),
  );
  part.cast('casting', body, 0.001);
  for (const s of [1, -1]) part.add('zinc', bolt(0.007, { length: 0.03 }), at(x, top - 0.002, z + s * CAM_CAP.bolts));
}

/** The cam cover's hollow, with the plug tubes through it. */
export function coverRooms() {
  const base = HEAD.top;
  const len = COVER.x1 - COVER.x0, mid = (COVER.x0 + COVER.x1) / 2, w = COVER.z * 2;
  const hollow = prism(roundRect(mid, 0, len - 0.032, w - 0.032, 0.014), { origin: [0, base, 0], x: [1, 0, 0], y: [0, 0, -1], from: -0.01, to: 0.03, round: 0.004 });
  const tubes = CYLINDERS.map((x) => cylinder([x, base - 0.02, 0], [x, base + 0.05, 0], 0.0168));
  return [subtract(0.002, hollow, ...tubes), ...CYLINDERS.map((x) => cylinder([x, base - 0.02, 0], [x, base + 0.08, 0], 0.0128))];
}

/**
 * The oil pump's pickup: a pipe down from the pump into the deep end of the sump, and its strainer,
 * in black plastic as on the plainer front-drive version of this engine.
 */
export function oilStrainer() {
  const end = [-0.09, PAN.bottom + 0.016, -0.02];
  return merge([
    tube([[BLOCK.x0 + 0.008, -0.045, -0.035], [-0.16, -0.075, -0.035], [-0.11, -0.12, -0.028], [end[0], end[1] + 0.02, end[2]]], 0.0075, { radial: 14 }),
    lathe([[0, 0], [0.034, 0], [0.036, 0.004], [0.03, 0.012], [0.009, 0.018], [0, 0.018]], 40).applyMatrix4(at(...end)),
  ]);
}

// ---- The crankshaft, pistons and rods

function crankshaft(model) {
  const part = model.part('crank', [0, 0, 0], inside({ turns: 1 }));
  castSplit(part, crankShape(), 0.0011, crankFinish);
  part.add('steeldark', sprocket(0.0275, 20, 0.02), at(BELT_X + 0.01, 0, 0));
}

const pinAt = (i) => [R * Math.cos(THROWS[i]), R * Math.sin(THROWS[i])]; // each crankpin's y, z

/** The crankshaft: five main journals, four crankpins, the webs with their counterweights, the nose and the flange. */
export function crankShape() {
  const pin = pinAt;
  const pieces = [
    ...MAINS.map((x) => cylinder([x - 0.012, 0, 0], [x + 0.012, 0, 0], MAIN.r, 0.0008)),
    ...CYLINDERS.map((x, i) => cylinder([x - 0.0125, ...pin(i)], [x + 0.0125, ...pin(i)], PIN.r, 0.0008)),
    ...CYLINDERS.flatMap((x, i) => [web(x - 0.0345, x - 0.0115, THROWS[i]), web(x + 0.0115, x + 0.0345, THROWS[i])]),
    cylinder([-0.215, 0, 0], [MAINS[0] - 0.01, 0, 0], 0.021, 0.001), // the nose, for the oil pump, the timing belt's sprocket and the pulley
    cylinder([-0.27, 0, 0], [-0.213, 0, 0], 0.0165, 0.001),
    cylinder([MAINS[4] + 0.01, 0, 0], [FLANGE, 0, 0], 0.041, 0.002), // the flange the flywheel is bolted to
  ];
  return union(0.003, ...pieces);
}
export const FLANGE = 0.2085; // the end of the crankshaft, where the flywheel is bolted on

/** The journals are ground bright; the rest stays as it was cast. */
export function crankFinish(p) {
  const onMain = MAINS.some((x) => Math.abs(p.x - x) < 0.0112 && Math.abs(Math.hypot(p.y, p.z) - MAIN.r) < 0.0005);
  const onPin = CYLINDERS.some((x, i) => Math.abs(p.x - x) < 0.0117 && Math.abs(Math.hypot(p.y - pinAt(i)[0], p.z - pinAt(i)[1]) - PIN.r) < 0.0005);
  return onMain || onPin ? 'steel' : 'forged';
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

export const pinHeight = (a) => R * Math.cos(a) + Math.sqrt(ROD * ROD - (R * Math.sin(a)) ** 2); // the gudgeon pin, above the crankshaft
let made = null; // the piston and rod are worked out once and copied

/**
 * A piston and what it carries, round its gudgeon pin at the origin: [what, material, geometry].
 * Two compression rings, the oil ring of two thin rails either side of a spacer, and the gudgeon
 * pin, held by a clip at each end.
 */
export function pistonParts() {
  made ??= { piston: pistonShape(), rod: rodShapes() };
  const list = made.piston.map(([material, g]) => ['piston', material, g]);
  const ring = (y, h, r0 = 0.0391) => lathe([[r0, y - h / 2], [0.04145, y - h / 2], [0.04145, y + h / 2], [r0, y + h / 2], [r0, y - h / 2]], 72);
  list.push(['rings', 'steeldark', ring(0.0245, 0.0011)], ['rings', 'steeldark', ring(0.0205, 0.0011)]);
  list.push(['rings', 'steel', ring(0.0167, 0.0005)], ['rings', 'steeldark', ring(0.0158, 0.0011, 0.0396)], ['rings', 'steel', ring(0.0149, 0.0005)]);
  list.push(['pin', 'steel', lathe([[0.006, -0.034], [0.0101, -0.034], [0.0101, 0.034], [0.006, 0.034], [0.006, -0.034]], 32).rotateZ(Math.PI / 2)]);
  for (const s of [1, -1]) list.push(['pin', 'steeldark', lathe([[0.0088, -0.0005], [0.0104, -0.0005], [0.0104, 0.0005], [0.0088, 0.0005], [0.0088, -0.0005]], 24).rotateZ(Math.PI / 2).translate(s * 0.0332, 0, 0)]);
  return list;
}

/** A connecting rod round its gudgeon pin at the origin, the crankpin ROD below: the rod, its cap and their bolts, and the bearing shells. */
export function rodParts() {
  made ??= { piston: pistonShape(), rod: rodShapes() };
  const list = [['rod', 'forged', made.rod.rod], ['rodCap', 'forged', made.rod.cap]];
  for (const s of [1, -1]) list.push(['rodCap', 'steel', bolt(0.008).applyMatrix4(aim([0, -ROD - 0.0185, s * 0.0262], [0, -1, 0]))]);
  list.push(['rod', 'bearing', bearingShell(PIN, -Math.PI / 2, Math.PI / 2).translate(0, -ROD, 0)]); // the upper shell, in the rod
  list.push(['rodCap', 'bearing', bearingShell(PIN, Math.PI / 2, 1.5 * Math.PI).translate(0, -ROD, 0)]); // and the lower, in the cap
  return list;
}

function pistonAndRod(model, x, i) {
  const pin = [x, pinHeight(THROWS[i]), 0];
  const motion = { throw: THROWS[i], stroke: R, rod: ROD };
  const piston = model.part(`piston${i + 1}`, pin, inside({ piston: motion }));
  for (const [, material, g] of pistonParts()) piston.add(material, g, at(...pin));
  const rod = model.part(`rod${i + 1}`, pin, inside({ rod: motion }));
  for (const [, material, g] of rodParts()) rod.add(material, g, at(...pin));
}

/** A piston round its gudgeon pin: crown, ring grooves, a skirt cut back on the pin's sides, and hollow below. */
function pistonShape() {
  const top = CROWN, low = -0.016, r = 0.0414;
  const valveCuts = [];
  for (const side of Object.values(SIDES)) for (const dx of [-side.apart, side.apart]) valveCuts.push(cylinder([dx, top - 0.0011, side.sign * FACE.z], [dx, top + 0.01, side.sign * FACE.z], side.r + 0.001));
  const bosses = [-1, 1].map((s) => cylinder([s * 0.0105, 0, 0], [s * 0.034, 0, 0], 0.0142, 0.001));
  const hollow = subtract(0.002, cylinder([0, low - 0.01, 0], [0, top - 0.0085, 0], r - 0.0048, 0.003), ...bosses);
  const flats = [-1, 1].map((s) => box([s * 0.06, (low + 0.0115) / 2 - 0.005, 0], [0.0255, (0.0115 - low) / 2 + 0.005, 0.05]));
  const grooves = [[0.0245, 0.0013], [0.0205, 0.0013], [0.0158, 0.0026]].map(([y, h]) => subtract(0, cylinder([0, y - h / 2, 0], [0, y + h / 2, 0], r + 0.002), cylinder([0, y - h, 0], [0, y + h, 0], r - 0.0022)));
  const shape = subtract(0, subtract(0.0008, cylinder([0, low, 0], [0, top, 0], r, 0.0012), ...valveCuts, ...flats, hollow), ...grooves, cylinder([-0.05, 0, 0], [0.05, 0, 0], 0.0102));
  const { positions, normals, indices } = triangles(shape, 0.00055);
  // The crown and its valve pockets are black with carbon; the rest is bare aluminium.
  return split(positions, normals, indices, (p, n) => (n.y > 0.6 && p.y > top - 0.0016 ? 'soot' : 'piston'));
}

/** A connecting rod, the gudgeon pin at the origin and the crankpin ROD below, split where its cap is bolted on. */
function rodShapes() {
  const w = 0.0105;
  const body = union(0.004,
    cylinder([-w, 0, 0], [w, 0, 0], 0.0145, 0.001),
    cylinder([-w, -ROD, 0], [w, -ROD, 0], 0.0335, 0.0015),
    prism([[-0.0088, -0.01], [0.0088, -0.01], [0.0135, -ROD + 0.02], [-0.0135, -ROD + 0.02]], { origin: [w, 0, 0], x: [0, 0, 1], y: [0, 1, 0], from: 0, to: 2 * w, round: 0.001 }),
    ...[1, -1].map((s) => box([0, -ROD - 0.003, s * 0.026], [w, 0.0155, 0.0068], 0.002)), // where the cap's bolts go
  );
  const channels = [1, -1].map((s) => box([s * w, -ROD / 2 - 0.004, 0], [0.0028, ROD / 2 - 0.036, 0.0062], 0.002));
  const whole = subtract(0, subtract(0.0012, body, ...channels), cylinder([-0.02, 0, 0], [0.02, 0, 0], 0.0101), cylinder([-0.02, -ROD, 0], [0.02, -ROD, 0], PIN.bore));
  return {
    rod: geometry(triangles(intersect(0, whole, below([0, -ROD - 0.0002, 0], [0, -1, 0])), 0.0007)),
    cap: geometry(triangles(intersect(0, whole, below([0, -ROD - 0.0006, 0], [0, 1, 0])), 0.0007)),
  };
}

// ---- The camshafts and the valves

function camshafts(model) {
  for (const [name, side] of Object.entries(SIDES)) {
    const z = side.sign * CAMS.z;
    const part = model.part(`${name}Cam`, [0, CAMS.y, z], inside({ turns: 0.5 }));
    part.cast('camshaft', camShape(name), 0.0008);
    camPulley(part, z);
  }
}

/** A camshaft's toothed pulley and the bolt that holds it on, on the camshaft at z. */
export function camPulley(part, z) {
  part.add('steeldark', sprocket(0.054, 40, 0.02, true), at(BELT_X + 0.01, CAMS.y, z));
  part.add('steel', bolt(0.01), aim([BELT_X - 0.011, CAMS.y, z], [-1, 0, 0]));
}

/** A camshaft: its journals, its lobes turned for the firing order, and on the exhaust one, the tang that turns the distributor. */
export function camShape(name) {
  {
    const side = SIDES[name];
    const z = side.sign * CAMS.z;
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
    return union(0.0025, ...pieces);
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

/**
 * One valve and what sits on it, made up +y from the middle of its face: [what, material, geometry].
 * r: the valve head's radius. The spring's seat, the stem seal on top of the guide, the spring, its
 * retainer and the split keepers that lock it to the stem, and the tappet over the end.
 */
export function valveParts(r) {
  return [
    ['valve', 'soot', lathe([[0, 0], [r - 0.0009, 0], [r, 0.0007], [r, 0.0016], [r - 0.0034, 0.0046], [0.0062, 0.0085], [0.0042, 0.013], [0, 0.013]], 48)],
    ['valve', 'valve', lathe([[0, 0.0125], [0.0042, 0.0125], [0.0031, 0.02], [0.003, STEM - 0.006], [0.0025, STEM - 0.0055], [0.0025, STEM - 0.0045], [0.003, STEM - 0.004], [0.003, STEM - 0.0004], [0.0026, STEM], [0, STEM]], 20)],
    ['seat', 'steel', lathe([[0.0058, SPRING.seat - 0.0008], [0.0118, SPRING.seat - 0.0008], [0.0118, SPRING.seat], [0.0058, SPRING.seat], [0.0058, SPRING.seat - 0.0008]], 32)],
    ['seal', 'rubber', lathe([[0.0031, GUIDE_TOP - 0.004], [0.0068, GUIDE_TOP - 0.004], [0.0068, GUIDE_TOP + 0.003], [0.0056, GUIDE_TOP + 0.0045], [0.0031, GUIDE_TOP + 0.0042], [0.0031, GUIDE_TOP - 0.004]], 24)],
    ['spring', 'spring', coil(SPRING.top - SPRING.seat).translate(0, SPRING.seat, 0)],
    ['retainer', 'steel', lathe([[0.0042, SPRING.top], [0.0112, SPRING.top + 0.0012], [0.0112, SPRING.top + 0.0026], [0.0068, SPRING.top + 0.0042], [0.0056, SPRING.top + 0.0042], [0.0042, SPRING.top]], 32)],
    ['keepers', 'steeldark', lathe([[0.0025, SPRING.top + 0.0004], [0.0042, SPRING.top + 0.0004], [0.0055, SPRING.top + 0.0074], [0.0025, SPRING.top + 0.0074], [0.0025, SPRING.top + 0.0004]], 24)],
    ['tappet', 'steel', lathe([[0, BUCKET.top - 0.003], [BUCKET.r - 0.0012, BUCKET.top - 0.003], [BUCKET.r - 0.0012, BUCKET.bottom + 0.0005], [BUCKET.r - 0.0006, BUCKET.bottom], [BUCKET.r, BUCKET.bottom + 0.0006], [BUCKET.r, BUCKET.top - 0.0006], [BUCKET.r - 0.0006, BUCKET.top], [0, BUCKET.top]], 48)],
  ];
}

/** A valve guide, pressed into the head: the part of it that stands up round the stem above the spring's seat. */
export function guide() {
  return lathe([[0.0031, SPRING.seat - 0.004], [0.0054, SPRING.seat - 0.004], [0.0054, GUIDE_TOP - 0.0045], [0.0047, GUIDE_TOP - 0.004], [0.0031, GUIDE_TOP - 0.004], [0.0031, SPRING.seat - 0.004]], 24);
}

function valves(model) {
  for (const [name, side] of Object.entries(SIDES)) {
    const way = up(side);
    const parts = valveParts(side.r);
    CYLINDERS.forEach((x, i) => {
      const motion = { phase: (side.widest * Math.PI) / 180 + FIRES[i], ...LOBE };
      const face = faceOf(x, side);
      const group = model.part(`${name}Valves${i + 1}`, face, { way, ...inside({ valve: motion }) });
      for (const dx of [-side.apart, side.apart]) {
        for (const [what, material, g] of parts) if (['valve', 'retainer', 'keepers', 'tappet'].includes(what)) group.add(material, g, aim(faceOf(x + dx, side), way));
      }
      // The exhaust springs show, cut through; the intake ones never do.
      if (name !== 'exhaust') return;
      const seat = along(face, way, SPRING.seat);
      const springs = model.part(`exhaustSprings${i + 1}`, seat, { way, ...inside({ spring: { ...motion, length: SPRING.top - SPRING.seat } }) });
      for (const dx of [-side.apart, side.apart]) springs.add('spring', parts.find(([what]) => what === 'spring')[2], aim(faceOf(x + dx, side), way));
    });
  }
}

/** A valve spring of this length along +y, its end turns closed up. Short enough not to bind at full lift. */
export function coil(length) {
  const turns = 6, r = 0.0105, wire = 0.0017, closed = 0.75;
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

/** The four spark plugs, each with the long rubber boot that reaches down its tube: [material, geometry]. */
export function plugGeometries() {
  const tip = DECK + 0.0105; // the electrodes, just into the top of the chamber
  const list = [];
  for (const x of CYLINDERS) {
    list.push(['steel', plainCylinder(0.0011, 0.004, 8).applyMatrix4(at(x, tip, 0))]); // the centre electrode
    list.push(['steel', lathe([[0, 0], [0.0072, 0], [0.0072, 0.019], [0, 0.019]], 24).applyMatrix4(at(x, tip + 0.004, 0))]); // the thread
    list.push(['zinc', plainCylinder(0.0092, 0.011, 6).applyMatrix4(at(x, tip + 0.023, 0))]); // the hex
    list.push(['ceramic', lathe([[0, 0], [0.0074, 0], [0.0074, 0.004], [0.0058, 0.006], [0.0058, 0.044], [0.0052, 0.047], [0, 0.047]], 32).applyMatrix4(at(x, tip + 0.034, 0))]);
    list.push(['steel', lathe([[0, 0], [0.0028, 0], [0.0028, 0.009], [0, 0.009]], 12).applyMatrix4(at(x, tip + 0.081, 0))]); // the terminal
    const boot = HEAD.top + 0.026 - (tip + 0.075);
    list.push(['boot', lathe([[0, 0], [0.0094, 0], [0.0094, boot], [0, boot]], 28).applyMatrix4(at(x, tip + 0.075, 0))]); // the long boot down the tube
  }
  return list;
}

function plugs(model, { flames: lit = false } = {}) {
  // Where each cylinder's flame shows, a little in front of the plug, and when it fires
  const flames = lit ? CYLINDERS.map((x, i) => [x, DECK + 0.006, 0.009, FIRES[i]]) : undefined;
  // And for the gas in the cylinders (see src/sections/viewer/gas.js): the bore's radius, the top of
  // the block, a valve face in the chamber's roof and how far the valves lean (the head is cut along
  // the exhaust valves), the plug's tip, how low the crowns go and how high they are on their pins,
  // and where each cylinder's tag goes, above the cam cover.
  const gas = lit ? { bore: BORE / 2, deck: DECK, face: [FACE.y, FACE.z], tilt: TILT, tip: [DECK + 0.009, 0], low: pinHeight(Math.PI) + CROWN, crown: CROWN, tag: [COVER.top + 0.024, 0] } : undefined;
  const part = model.part('plugs', null, inside({ flames, gas }));
  for (const [material, g] of plugGeometries()) part.add(material, g);
}

/** The toothed timing belt, and the tensioner and idler that its back runs on. */
function timingBelt(model) {
  // The circles it runs round, for the site to run it round them (see src/sections/viewer/belt.js)
  const part = model.part('timingBelt', null, inside({ belt: { circles: beltCircles() } }));
  part.add('vbelt', toothedBelt(beltCircles(), BELT_X, 0.019));
  for (const wheel of [TENSIONER, IDLER]) for (const [material, g] of idlerPulley(wheel)) part.add(material, g);
}

/**
 * The distributor cut open: a clear cap in place of the black one, and inside it the rotor, which
 * the exhaust camshaft turns at half the crankshaft's speed, and the four contacts it hands the
 * coil's spark to in turn, in the firing order: cylinder 1's straight up, each of the others a
 * quarter turn on round the way it turns. The rotor points at cylinder 1's as that fires, SPARK
 * before the top. sparks: where the spark jumps to each contact, and when.
 */
function distributorInside(model) {
  const { x0, y, z } = DISTRIBUTOR;
  const round = (a, r) => [y + r * Math.cos(a), z + r * Math.sin(a)]; // a radians round from up, towards the front
  const blade = x0 + 0.0915; // the rotor's brass, and the ends of the contacts
  const sparks = FIRES.map((fires) => [blade, ...round(fires / 2, 0.0248), fires]);
  const part = model.part('distributorCut', null, inside({ sparks }));
  distributorCap(part, 'capclear');
  for (const fires of FIRES) part.add('brass', plainCylinder(0.0022, 0.0155, 12), aim([x0 + 0.1055, ...round(fires / 2, 0.0262)], [-1, 0, 0]));
  part.add('steeldark', plainCylinder(0.0028, 0.009, 12), aim([x0 + 0.1065, y, z], [-1, 0, 0])); // the carbon in the middle, from the coil
  // The rotor, on the end of the shaft, its arm made pointing where it is at the top for cylinder 1
  const rotor = model.part('rotor', [blade, y, z], inside({ turns: 0.5 }));
  const arm = SPARK / 2;
  const out = [0, Math.cos(arm), Math.sin(arm)];
  rotor.add('plastic', lathe([[0, 0], [0.0085, 0], [0.0085, 0.022], [0.0062, 0.026], [0, 0.026]], 32), aim([x0 + 0.062, y, z], [1, 0, 0]));
  rotor.add('plastic', roundBox(0.0045, 0.02, 0.0095, 0.0012), aim([blade - 0.0035, ...round(arm, 0.0115)], out));
  rotor.add('brass', roundBox(0.0012, 0.0225, 0.0055, 0.0004), aim([blade - 0.00065, ...round(arm, 0.0122)], out));
  rotor.add('brass', plainCylinder(0.002, 0.012, 10), aim([blade - 0.001, y, z], [1, 0, 0])); // the spring up to the carbon
}

/** A plain pulley on its bolt, for the belt's back to run on: the tensioner or the idler. [material, geometry]. */
export function idlerPulley({ y, z, r }) {
  return [
    ['steel', lathe([[0, 0], [r, 0], [r + 0.0006, 0.001], [r + 0.0006, 0.019], [r, 0.02], [0, 0.02]], 40).applyMatrix4(aim([BELT_X + 0.01, y, z], [-1, 0, 0]))],
    ['steeldark', lathe([[0, 0], [0.008, 0], [0.008, 0.026], [0, 0.026]], 20).applyMatrix4(aim([BELT_X + 0.016, y, z], [-1, 0, 0]))],
  ];
}

export function toothedBelt(circles, x, width) {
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
export function sprocket(r, n, w, holes = false) {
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
  outline.holes.push(new Path().absarc(0, 0, holes ? 0.0105 : 0.0165, 0, Math.PI * 2, true)); // round the shaft
  const g = new ExtrudeGeometry(outline, { depth: w, bevelEnabled: true, bevelThickness: 0.0005, bevelSize: 0.0004, bevelSegments: 1, curveSegments: 12 });
  return g.rotateY(-Math.PI / 2); // the outline's x along the engine's z, and pushed out towards -x
}

/**
 * The head gasket: a thin sheet with a hole for each cylinder, ringed with steel, and holes for the
 * head bolts and the water. cut: only the back half, for the cutaway.
 */
export function headGasket({ cut = false } = {}) {
  const r = BORE / 2 + 0.0012;
  const [x0, x1, back, front] = [HEAD.x0 - 0.002, HEAD.x1 + 0.002, -(HEAD.z + 0.001), HEAD.z + 0.001];
  const outline = new Shape();
  outline.moveTo(x0, back);
  outline.lineTo(x1, back);
  if (cut) {
    outline.lineTo(x1, 0);
    for (const x of [...CYLINDERS].reverse()) {
      outline.lineTo(x + r, 0);
      outline.absarc(x, 0, r, 0, -Math.PI, true);
    }
    outline.lineTo(x0, 0);
  } else {
    outline.lineTo(x1, front);
    outline.lineTo(x0, front);
    for (const x of CYLINDERS) outline.holes.push(new Path().absarc(x, 0, r, 0, Math.PI * 2, true));
  }
  const holes = [...HEAD_BOLTS.map(([x, z]) => [x, z, HEAD_BOLT.r + 0.001]), ...CYLINDERS.flatMap((x) => [[x - 0.03, 0.058, 0.004], [x + 0.03, -0.058, 0.004], [x, 0.06, 0.0028], [x, -0.06, 0.0028]])];
  for (const [x, z, hr] of holes) if (!cut || z < -hr) outline.holes.push(new Path().absarc(x, z, hr, 0, Math.PI * 2, true));
  const sheet = new ExtrudeGeometry(outline, { depth: 0.0014, bevelEnabled: false, curveSegments: 24 });
  sheet.rotateX(Math.PI / 2).translate(0, DECK + 0.0007, 0); // the outline's y along the engine's z, pushed down
  if (cut) return sheet;
  const rings = CYLINDERS.map((x) => lathe([[r, -0.0009], [r + 0.0022, -0.0009], [r + 0.0022, 0.0009], [r, 0.0009], [r, -0.0009]], 64).applyMatrix4(at(x, DECK, 0)));
  return merge([sheet, ...rings]);
}

// ---- Turning shapes into parts

/** A part that only keeps the pieces wanted(middle, size, material) asks for, whole. */
export function only(part, wanted) {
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
export function cast(part, material, shape, keep, cell, finish = () => material) {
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
export function castSplit(part, shape, cell, which) {
  const { positions, normals, indices } = triangles(shape, cell);
  for (const [name, g] of split(positions, normals, indices, which)) part.add(name, g);
}

/** Sorts the triangles by finish: which(middle, normal) of each triangle, so that a finish ends along a clean line. */
export function split(positions, normals, indices, which) {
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

export function geometry({ positions, normals, indices }) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setAttribute('normal', new BufferAttribute(normals, 3));
  g.setIndex(new BufferAttribute(indices, 1));
  return g;
}
