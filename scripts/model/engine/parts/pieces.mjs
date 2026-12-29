// The engine in pieces, for taking it apart on the site: every part whole, in engine-parts.glb.
// Each part's extras say which card tells about it (piece) and how it moves when the engine is
// taken apart, a step at a time in the order of the workshop manual (moves: a list of
// { step, from, to, by }, by in metres, and from and to the share of the step's time the move
// takes). A part bolted to another rides with it: its moves start with those of the part it rides
// on. Everything goes up, down or out along the way it comes off, so that taken apart, the engine
// stands as an exploded drawing: the head and what was above it stacked up over the block, the
// crankshaft and sump below, the timing belt end out to one side and the gearbox to the other.
// Then the gearbox comes apart, in the order of its own overhaul manual: its case off, and the
// shafts, their gears and the differential spread out beside it. The site lifts the engine off its
// stand first, by the hoist kept in the file.

import { ExtrudeGeometry, Path, Shape, Vector3 } from 'three';
import { aim, at, bolt, cylinder as plainCylinder, lathe, merge, Model, roundBox, tube } from '../kit.mjs';
import { below, box, cylinder, intersect, mesh as triangles, rod, subtract, union } from '../sdf.mjs';
import { BELT_PLANES, BLOCK, CAMS, COVER, CYLINDERS, HEAD, MAINS, PORTS } from '../dims.mjs';
import { blockPieces, blockShape, sumpPieces } from './block.mjs';
import { exhaust } from './exhaust.mjs';
import { PULLEYS, accessories, belts, pulleys, timingCovers } from './front.mjs';
import { gearboxPieces, starter } from './gearbox.mjs';
import { DOES, insides } from './transaxle.mjs';
import {
  BELT_X, FLANGE, HEAD_BOLT, HEAD_BOLTS, IDLER, MAIN, SIDES, TENSIONER, THROWS, bearingShell, beltCircles,
  blockFinish, blockRooms, camCap, camPulley, camShape, castSplit, coverRooms, crankFinish, crankShape, faceOf, guide, headBolt,
  headFinish, headGasket, headRooms, hollowSump, idlerPulley, mainCap, oilStrainer, pinHeight, pistonParts, plugGeometries, rodParts,
  sprocket, split, toothedBelt, up, valveParts,
} from './inside.mjs';
import { intake } from './intake.mjs';
import { coverPieces, coverShape, distributor, headPieces, headShape } from './top.mjs';

// ---- How each part comes off

const go = (step, by, from = 0, to = 1) => ({ step, from, to, by });
const scaled = (way, d) => way.map((v) => v * d);
const HEAD_UP = 0.36; // the head, high enough for the pistons, its gasket and its valves to stand under it
const COVER_UP = 0.54;
const valveGear = (side) => {
  const way = up(SIDES[side]);
  const out = (by) => [0, 0, SIDES[side].sign * by];
  return {
    [`${side}Caps`]: { piece: 'camCaps', moves: [go(8, [0, 0.47, 0], 0, 0.4), go(8, out(0.13), 0.4, 0.6)] },
    [`${side}Cam`]: { piece: 'camshafts', moves: [go(8, [0, 0.41, 0], 0.35, 0.75), go(8, out(0.11), 0.75, 1)] },
    // Out of the head along the valves, each clear of the head and the others: what sits on top of a valve upwards, the valve down out of its chamber.
    // Along their own way down, the valves of each cylinder would cross, so they come straight down.
    [`${side}Tappets`]: { piece: 'tappets', ride: 'head', moves: [go(10, scaled(way, 0.172), 0, 0.4)] },
    [`${side}Keepers`]: { piece: 'keepers', ride: 'head', moves: [go(10, scaled(way, 0.146), 0.2, 0.55)] },
    [`${side}Retainers`]: { piece: 'retainers', ride: 'head', moves: [go(10, scaled(way, 0.132), 0.3, 0.65)] },
    [`${side}Springs`]: { piece: 'springs', ride: 'head', moves: [go(10, scaled(way, 0.122), 0.4, 0.75)] },
    [`${side}Seals`]: { piece: 'seals', ride: 'head', moves: [go(10, scaled(way, 0.091), 0.5, 0.85)] },
    [`${side}Seats`]: { piece: 'seats', ride: 'head', moves: [go(10, scaled(way, 0.097), 0.55, 0.9)] },
    [`${side}Valves`]: { piece: 'valves', ride: 'head', moves: [go(10, [0, -0.11, 0], 0.6, 1)] },
  };
};
// The gearbox's insides ride on its clutch housing, and are shaded as they are once the case is off.
const inside = (parts) => Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, { ...part, ride: 'gearbox', opened: ['gearCase', 'endCover'] }]));
// So is the clutch, inside the clutch housing and under its cover.
const CLUTCH_OPEN = ['gearbox', 'gearCase', 'endCover', 'starter'];
const OUT = [go(17, [0.1, 0, 0], 0, 0.45), go(17, [0, 0, 0.38], 0.45, 1)];
const DOWN = go(19, [0, -0.14, 0], 0.35, 0.6);
const spread = (by) => go(19, [by, 0, 0], 0.6, 0.9);
const level = (pair) => (THROWS[pair === '14' ? 0 : 1] === 0 ? 0 : 0.085); // pistons 2 and 3 start a stroke lower
const pistonGroup = (pair) => ({
  [`rodCaps${pair}`]: { piece: 'rods', moves: [go(13, [0, -0.2275 - (0.085 - level(pair)), 0], 0, 0.45)] },
  [`pistons${pair}`]: { piece: 'pistons', moves: [go(13, [0, 0.2 + level(pair), 0], 0.35, 0.85)] },
  [`rods${pair}`]: { piece: 'rods', ride: `pistons${pair}` },
  [`rings${pair}`]: { piece: 'rings', ride: `pistons${pair}` },
  [`pins${pair}`]: { piece: 'pins', ride: `pistons${pair}`, moves: [go(13, [0, 0, 0.075], 0.8, 1)] },
});

export const PLAN = {
  block: { piece: 'block' },
  // 1. The drive belts, then what they drive
  alternatorBelt: { piece: 'driveBelts', moves: [go(1, [-0.38, 0, 0], 0, 0.5)] },
  compressorBelt: { piece: 'driveBelts', moves: [go(1, [-0.42, 0, 0], 0, 0.5)] },
  steeringBelt: { piece: 'driveBelts', moves: [go(1, [-0.46, 0, 0], 0, 0.5)] },
  alternator: { piece: 'alternator', moves: [go(1, [-0.06, 0.1, 0.24], 0.4, 1)] },
  alternatorPulley: { piece: 'alternator', ride: 'alternator' },
  compressor: { piece: 'compressor', moves: [go(1, [-0.06, -0.12, 0.26], 0.4, 1)] },
  compressorPulley: { piece: 'compressor', ride: 'compressor' },
  steeringPump: { piece: 'steeringPump', moves: [go(1, [-0.14, 0.1, -0.22], 0.4, 1)] },
  steeringPulley: { piece: 'steeringPump', ride: 'steeringPump' },
  // 2. The fuel rail and injectors, the intake manifold and its gasket
  fuelRail: { piece: 'fuelRail', moves: [go(2, [0, -0.08, -0.44], 0, 0.55)] },
  intakeManifold: { piece: 'intake', moves: [go(2, [0, 0.05, -0.3], 0.35, 1)] },
  intakeGasket: { piece: 'gaskets', moves: [go(2, [0, 0, -0.08], 0.6, 1)] },
  // 3. The heat shield, the exhaust manifold and its gasket
  heatShield: { piece: 'heatShield', moves: [go(3, [0, 0.12, 0.3], 0, 0.55)] },
  exhaustManifold: { piece: 'exhaust', moves: [go(3, [0, 0, 0.25], 0.35, 1)] },
  // Off its studs, along past the bracket on the block in front of its end, then forward
  exhaustGasket: { piece: 'gaskets', moves: [go(3, [0, 0, 0.035], 0.55, 0.7), go(3, [0.06, 0, 0], 0.7, 0.85), go(3, [0, 0, 0.1], 0.85, 1)] },
  // 4. The plug leads, the distributor and the plugs, up out of their tubes and out to the front
  leads: { piece: 'leads', moves: [go(4, [0, 0.25, 0], 0, 0.45), go(4, [0, 0, 0.3], 0.45, 0.8)] },
  distributor: { piece: 'distributor', moves: [go(4, [0.2, 0, 0], 0.2, 0.8)] },
  plugs: { piece: 'plugs', moves: [go(4, [0, 0.21, 0], 0.35, 0.7), go(4, [0, 0, 0.27], 0.7, 1)] },
  // 5. The crankshaft's pulley, the water pump's, and the timing belt covers
  crankPulley: { piece: 'crankPulley', moves: [go(5, [-0.26, 0, 0], 0, 0.5)] },
  waterPumpPulley: { piece: 'waterPump', moves: [go(5, [-0.29, 0, 0], 0, 0.5)] },
  timingUpper: { piece: 'timingCovers', moves: [go(5, [-0.23, 0.02, 0], 0.35, 1)] },
  timingLower: { piece: 'timingCovers', moves: [go(5, [-0.23, 0, 0], 0.35, 1)] },
  // 6. The timing belt, its tensioner and idler, and the toothed pulleys
  timingBelt: { piece: 'timingBelt', moves: [go(6, [-0.18, 0, 0], 0, 0.5)] },
  tensioner: { piece: 'tensioner', moves: [go(6, [-0.14, 0, 0], 0.3, 0.8)] },
  idler: { piece: 'tensioner', moves: [go(6, [-0.14, 0, 0], 0.3, 0.8)] },
  camPulleys: { piece: 'sprockets', moves: [go(6, [-0.14, 0, 0], 0.4, 1)] },
  crankSprocket: { piece: 'sprockets', moves: [go(6, [-0.14, 0, 0], 0.4, 1)] },
  // 7. The cam cover and its gasket
  cover: { piece: 'camCover', moves: [go(7, [0, COVER_UP, 0], 0, 0.8)] },
  coverGasket: { piece: 'gaskets', moves: [go(7, [0, COVER_UP - 0.02, 0], 0.15, 1)] },
  // 8. The camshafts' caps, then the camshafts: up, and out either side
  ...Object.fromEntries(Object.entries({ ...valveGear('intake'), ...valveGear('exhaust') }).filter(([name]) => /Caps$|Cam$/.test(name))),
  // 9. The head bolts, the head and its gasket
  headBolts: { piece: 'headBolts', moves: [go(9, [0, 0.56, 0], 0, 0.5)] },
  head: { piece: 'head', moves: [go(9, [0, HEAD_UP, 0], 0.3, 1)] },
  headGasket: { piece: 'headGasket', moves: [go(9, [0, 0.23, 0], 0.5, 1)] },
  // 10. The valves and all that works them, out of the head
  ...Object.fromEntries(Object.entries({ ...valveGear('intake'), ...valveGear('exhaust') }).filter(([name]) => !/Caps$|Cam$/.test(name))),
  // 11. The starter, the gearbox, the clutch and the flywheel
  starter: { piece: 'starter', moves: [go(11, [0, -0.02, -0.22], 0, 0.5)] },
  gearbox: { piece: 'gearbox', moves: [go(11, [0.45, 0, 0], 0.25, 0.75)] },
  clutchCover: { piece: 'clutch', opened: CLUTCH_OPEN, moves: [go(11, [0.3, 0, 0], 0.5, 0.9)] },
  clutchFingers: { piece: 'clutch', ride: 'clutchCover', opened: [...CLUTCH_OPEN, 'clutchCover'] },
  pressurePlate: { piece: 'clutch', ride: 'clutchCover', opened: [...CLUTCH_OPEN, 'clutchCover'] },
  clutchDisc: { piece: 'clutch', opened: [...CLUTCH_OPEN, 'clutchCover'], moves: [go(11, [0.21, 0, 0], 0.55, 0.95)] },
  flywheel: { piece: 'flywheel', moves: [go(11, [0.12, 0, 0], 0.6, 1)] },
  // 12. The sump, the oil strainer, the oil filter, the oil pump and the water pump
  sump: { piece: 'sump', moves: [go(12, [0, -0.28, 0], 0, 0.5)] },
  oilStrainer: { piece: 'oilStrainer', moves: [go(12, [0, -0.17, -0.2], 0.35, 0.8)] },
  oilFilter: { piece: 'oilFilter', moves: [go(12, scaled([0, -0.52, -0.85], 0.12), 0.3, 0.7)] },
  oilPumpCover: { piece: 'oilPump', moves: [go(12, [-0.125, 0, 0], 0.4, 0.9)] },
  oilPumpRotors: { piece: 'oilPump', moves: [go(12, [-0.1, 0, 0], 0.45, 0.95)] },
  oilPump: { piece: 'oilPump', moves: [go(12, [-0.075, 0, 0], 0.5, 1)] },
  waterPump: { piece: 'waterPump', moves: [go(12, [-0.075, 0, 0], 0.5, 1)] },
  // 13. The rod caps come off underneath, then the pistons and rods go up out of their bores, level
  ...pistonGroup('14'),
  ...pistonGroup('23'),
  // 14. The main bearing caps, the crankshaft, and the bearing shells it ran in
  mainCaps: { piece: 'mainCaps', moves: [go(14, [0, -0.25, 0], 0, 0.5)] },
  mainShellsLower: { piece: 'bearings', ride: 'mainCaps' },
  crank: { piece: 'crankshaft', moves: [go(14, [0, -0.15, 0], 0.35, 0.7), go(14, [0, 0, 0.2], 0.7, 1)] }, // down out of the block, then forward, clear of its caps
  mainShellsUpper: { piece: 'bearings', moves: [go(14, [0, -0.12, 0], 0.75, 1)] },
  // The gearbox, opened up. Everything in it rides on the clutch housing, which came off in step 11,
  // and is shaded as it is with the case off.
  // 15. The end cover, then the lock nuts, fifth gear's synchromesh and fork, and fifth gear itself:
  // each off the ends of the shafts, then up
  endCover: { piece: 'gearbox', ride: 'gearbox', moves: [go(15, [0.24, 0, 0], 0, 0.25), go(15, [0, 0.28, 0], 0.25, 0.4)] },
  ...inside({
    ...Object.fromEntries(['lockNuts', 'lockNutDriven'].map((name) => [name, { piece: 'fifthGear', moves: [go(15, [0.17, 0, 0], 0.3, 0.45), go(15, [0, 0.25, 0], 0.45, 0.55)] }])),
    ...Object.fromEntries(['fifthSynchro', 'sleeve5'].map((name) => [name, { piece: 'fifthGear', moves: [go(15, [0.13, 0, 0], 0.45, 0.6), go(15, [0, 0.25, 0], 0.6, 0.7)] }])),
    fifthFork: { piece: 'fifthGear', moves: [go(15, [0.13, 0, 0], 0.45, 0.6), go(15, [0, 0.25, 0], 0.6, 0.7)] },
    ...Object.fromEntries(['fifthGears', 'fifthDriven'].map((name) => [name, { piece: 'fifthGear', moves: [go(15, [0.09, 0, 0], 0.6, 0.75), go(15, [0, 0.25, 0], 0.75, 0.9)] }])),
  }),
  // 16. The gear case, off over the shafts, then down. Its end shows once the end cover is off, so it is shaded without it.
  gearCase: { piece: 'gearbox', ride: 'gearbox', opened: ['endCover', 'lockNuts', 'lockNutDriven', 'fifthSynchro', 'sleeve5', 'fifthFork', 'fifthGears', 'fifthDriven'], moves: [go(16, [0.23, 0, 0], 0, 0.55), go(16, [0, -0.275, 0], 0.55, 1)] },
  // 17. The shafts, the forks, the reverse idler and the differential lift out of the clutch housing together, then come forward.
  // 18. The differential, a little away from the pinion, then down. 19. The shafts taken apart: the forks up, the
  // idler out, the secondary down, and each shaft drawn out of its gears, which spread along it.
  ...inside({
    ...Object.fromEntries(['differential', 'sideGearRight', 'sideGearLeft', 'pinionUpper', 'pinionLower'].map((name) => [name, { piece: 'differential', moves: [...OUT, go(18, [0, -0.03, -0.012], 0, 0.3), go(18, [0, -0.24, 0], 0.3, 1)] }])),
    ...Object.fromEntries(['shiftForks', 'shiftFork34', 'shiftRod5'].map((name) => [name, { piece: 'shiftForks', moves: [...OUT, go(19, [0, 0.15, 0], 0, 0.25)] }])),
    ...Object.fromEntries(['reverseIdler', 'reverseShaft'].map((name) => [name, { piece: 'reverseIdler', moves: [...OUT, go(19, [0, -0.07, 0.07], 0.15, 0.4)] }])),
    primaryShaft: { piece: 'primaryShaft', moves: [...OUT, spread(-0.25)] },
    primaryBearingClutch: { piece: 'gearboxBearings', moves: [...OUT, spread(-0.34)] },
    thirdGear: { piece: 'gears', moves: OUT },
    ...Object.fromEntries(['synchro34', 'sleeve34'].map((name) => [name, { piece: 'synchros', moves: [...OUT, spread(0.025)] }])),
    fourthGear: { piece: 'gears', moves: [...OUT, spread(0.05)] },
    primaryBearingEnd: { piece: 'gearboxBearings', moves: [...OUT, spread(0.075)] },
    secondaryShaft: { piece: 'secondaryShaft', moves: [...OUT, DOWN, spread(-0.22)] },
    secondaryBearingClutch: { piece: 'gearboxBearings', moves: [...OUT, DOWN, spread(-0.25)] },
    firstGear: { piece: 'gears', moves: [...OUT, DOWN] },
    ...Object.fromEntries(['synchro12', 'sleeve12'].map((name) => [name, { piece: 'synchros', moves: [...OUT, DOWN, spread(0.02)] }])),
    secondGear: { piece: 'gears', moves: [...OUT, DOWN, spread(0.04)] },
    thirdDriven: { piece: 'gears', moves: [...OUT, DOWN, spread(0.06)] },
    fourthDriven: { piece: 'gears', moves: [...OUT, DOWN, spread(0.08)] },
    secondaryBearingEnd: { piece: 'gearboxBearings', moves: [...OUT, DOWN, spread(0.1)] },
  }),
};
export const STEPS = Math.max(...Object.values(PLAN).flatMap(({ moves = [] }) => moves.map(({ step }) => step)));

/** What a part rides on, in the end: the part that carries it and all that ride with it. */
const rootOf = (name) => (PLAN[name].ride ? rootOf(PLAN[name].ride) : name);

/** Each part's moves, its own after those of what it rides on. */
export function movesOf(name) {
  const { ride, moves = [] } = PLAN[name];
  return [...(ride ? movesOf(ride) : []), ...moves].sort((a, b) => a.step - b.step || a.from - b.from);
}

/**
 * Where a part has moved to, at a point in the teardown: step k, t of the way through it. Each move
 * starts and stops gently, as the site moves it: see src/sections/viewer/teardown.js.
 */
export function offsetAt(name, step, t = 1) {
  const out = [0, 0, 0];
  for (const move of movesOf(name)) {
    const linear = move.step < step ? 1 : move.step > step ? 0 : Math.min(1, Math.max(0, (t - move.from) / (move.to - move.from)));
    const share = linear * linear * (3 - 2 * linear);
    for (let k = 0; k < 3; k++) out[k] += move.by[k] * share;
  }
  return out;
}

// ---- The parts

/** The engine in pieces, each part named as in PLAN, with its extras. */
export function engineInPieces(letters) {
  const model = new Model();
  const found = new Map();
  const get = (name) => {
    if (!found.has(name)) found.set(name, model.part(name));
    return found.get(name);
  };
  // For the builders of the whole engine: each piece they add goes to the part route(name, material, middle) names.
  const routed = (route) => ({
    part(name) {
      return {
        add(material, geometry, m = null) {
          const g = geometry.clone();
          if (m) g.applyMatrix4(m);
          g.computeBoundingBox();
          get(route(name, material, g.boundingBox.getCenter(new Vector3()))).add(material, g);
          return this;
        },
        cast(material, shape, cell = 0.002) {
          const { positions, normals, indices } = triangles(shape, cell);
          for (const [to, g] of split(positions, normals, indices, (middle) => route(name, material, middle))) get(to).add(material, g);
          return this;
        },
      };
    },
  });

  // The castings, whole, with their rooms inside
  const pump = union(0.006, cylinder([BLOCK.x0 - 0.016, 0, 0], [BLOCK.x0 + 0.004, 0, 0], 0.062, 0.006), box([BLOCK.x0 - 0.008, -0.03, 0], [0.01, 0.034, 0.075], 0.006));
  const front = below([BLOCK.x0 - 0.0025, 0, 0], [-1, 0, 0]); // the block ends here: the oil pump in front is a part of its own
  castSplit(get('block'), intersect(0, subtract(0.001, blockShape(), ...blockRooms({ whole: true }), waterPumpSeat()), front), 0.0024, blockFinish);
  blockPieces(routed((_, material) => (material === 'filter' ? 'oilFilter' : 'block')).part('block'));
  oilPump(get('oilPump'), get('oilPumpRotors'), get('oilPumpCover'), pump, front);
  waterPump(get('waterPump'));

  get('sump').cast('pan', hollowSump(), 0.0018);
  sumpPieces(get('sump'));
  get('oilStrainer').add('plastic', oilStrainer());

  castSplit(get('head'), subtract(0.0008, headShape(), ...headRooms({ whole: true })), 0.002, headFinish);
  headPieces(get('head'), { gasket: false });
  for (const [name, side] of Object.entries(SIDES)) for (const x of CYLINDERS) for (const dx of [-side.apart, side.apart]) get('head').add('steeldark', guide(), aim(faceOf(x + dx, side), up(side)));
  get('headGasket').add('gasket', headGasket());
  for (const [x, z] of HEAD_BOLTS) get('headBolts').add('steeldark', headBolt(), at(x, HEAD_BOLT.top, z));

  get('cover').cast('casting', subtract(0.001, coverShape(), ...coverRooms()), 0.0016);
  coverPieces(routed((_, material) => (['lead', 'boot', 'plastic'].includes(material) ? 'leads' : 'cover')).part('cover'), letters);
  get('coverGasket').add('rubber', coverGasket());
  get('intakeGasket').add('gasket', portGasket(-1));
  get('exhaustGasket').add('steel', portGasket(1));

  // What is bolted on outside
  distributor(routed(() => 'distributor'));
  const rail = (material, c) => ['steel', 'plastic', 'wire', 'hose', 'tape'].includes(material) && c.y < 0.27 && c.z > -0.2;
  intake(routed((_, material, c) => (rail(material, c) ? 'fuelRail' : 'intakeManifold')));
  exhaust(routed((_, material) => (material === 'shield' || material === 'zinc' ? 'heatShield' : 'exhaustManifold')), letters);
  timingCovers(routed((_, material, c) => (c.y > 0.192 ? 'timingUpper' : 'timingLower')), { hollow: true });
  pulleys(routed((name) => name));
  const nearest = (c) => {
    const { alternator, compressor, steering } = PULLEYS;
    const d = ({ y, z }) => Math.hypot(c.y - y, c.z - z);
    return d(alternator) < Math.min(d(compressor), d(steering)) ? 'alternator' : d(compressor) < d(steering) ? 'compressor' : 'steeringPump';
  };
  accessories(routed((_, material, c) => nearest(c)));
  belts(routed((_, material, c) => ['alternatorBelt', 'compressorBelt', 'steeringBelt'][[0, 1, 2].reduce((a, b) => (Math.abs(c.x - BELT_PLANES[b]) < Math.abs(c.x - BELT_PLANES[a]) ? b : a))]));
  gearboxPieces({ housing: get('gearbox'), gearCase: get('gearCase'), cover: get('endCover') });
  insides(get);
  starter(routed(() => 'starter'));
  flywheel(get('flywheel'));
  clutch(get('clutchDisc'), get('pressurePlate'), get('clutchCover'), get('clutchFingers'));

  // The parts that move
  castSplit(get('crank'), crankShape(), 0.0011, crankFinish);
  get('crankSprocket').add('steeldark', sprocket(0.0275, 20, 0.02), at(BELT_X + 0.01, 0, 0));
  for (const x of MAINS) {
    mainCap(get('mainCaps'), x);
    get('mainShellsUpper').add('bearing', bearingShell(MAIN, -Math.PI / 2, Math.PI / 2), at(x, 0, 0));
    get('mainShellsLower').add('bearing', bearingShell(MAIN, Math.PI / 2, 1.5 * Math.PI), at(x, 0, 0));
  }
  CYLINDERS.forEach((x, i) => {
    const pair = i === 0 || i === 3 ? '14' : '23';
    const pin = at(x, pinHeight(THROWS[i]), 0);
    for (const [what, material, g] of pistonParts()) get({ piston: `pistons${pair}`, rings: `rings${pair}`, pin: `pins${pair}` }[what]).add(material, g, pin);
    for (const [what, material, g] of rodParts()) get(what === 'rod' ? `rods${pair}` : `rodCaps${pair}`).add(material, g, pin);
  });
  for (const name of Object.keys(SIDES)) {
    const z = SIDES[name].sign * CAMS.z;
    get(`${name}Cam`).cast('camshaft', camShape(name), 0.0008);
    camPulley(get('camPulleys'), z);
    for (const x of MAINS) camCap(get(`${name}Caps`), x, z);
  }
  for (const [name, side] of Object.entries(SIDES)) {
    const parts = valveParts(side.r);
    for (const x of CYLINDERS) {
      for (const dx of [-side.apart, side.apart]) {
        for (const [what, material, g] of parts) get(`${name}${what[0].toUpperCase()}${what.slice(1)}${what.endsWith('s') ? '' : 's'}`).add(material, g, aim(faceOf(x + dx, side), up(side)));
      }
    }
  }
  for (const [material, g] of plugGeometries()) get('plugs').add(material, g);
  get('timingBelt').add('vbelt', toothedBelt(beltCircles(), BELT_X, 0.019));
  tensioner(get('tensioner'));
  for (const [material, g] of idlerPulley(IDLER)) get('idler').add(material, g);

  for (const part of model.parts) {
    if (!PLAN[part.name]) throw new Error(`${part.name}: not in the plan`);
    const { piece, opened } = PLAN[part.name];
    part.extras = { piece, moves: movesOf(part.name), ...(DOES[part.name] && { does: DOES[part.name] }), ...(opened && { opened }), ...(PLAN[part.name].ride && { on: rootOf(part.name) }) };
  }
  const missing = Object.keys(PLAN).filter((name) => !found.has(name));
  if (missing.length) throw new Error(`no parts made for ${missing.join(', ')}`);
  return model;
}

// ---- The parts the whole engine doesn't need

/** Where the water pump's impeller turns, in the front of the block. */
function waterPumpSeat() {
  const { y, z } = PULLEYS.water;
  return cylinder([BLOCK.x0 - 0.01, y, z], [BLOCK.x0 + 0.012, y, z], 0.034, 0.002);
}

/**
 * The oil pump at the front of the block, round the crankshaft, which turns its inner rotor: the
 * body, with the front oil seal and the pressure relief valve, the inner and outer rotors in their
 * pocket, and the cover over them.
 */
function oilPump(body, rotors, cover, shape, front) {
  const x0 = BLOCK.x0 - 0.0025;
  const pocket = cylinder([BLOCK.x0 - 0.03, 0, 0], [BLOCK.x0 - 0.0065, 0, 0], 0.0462, 0.001);
  body.cast('casting', subtract(0.001, intersect(0, shape, below([x0, 0, 0], [1, 0, 0])), cylinder([BLOCK.x0 - 0.04, 0, 0], [BLOCK.x0 + 0.01, 0, 0], MAIN.bore), pocket, box([BLOCK.x0 - 0.04, 0, 0], [0.0225, 0.07, 0.08])), 0.0012);
  body.add('rubber', lathe([[0.0212, 0], [0.0262, 0], [0.0262, 0.007], [0.0212, 0.007], [0.0212, 0]], 48), aim([x0, 0, 0], [-1, 0, 0])); // the front oil seal
  body.add('zinc', bolt(0.012), aim([BLOCK.x0 - 0.008, -0.064, 0.05], [0, -1, 0])); // the relief valve's plug, under its spring
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    body.add('zinc', bolt(0.006), aim([BLOCK.x0 - 0.0175, Math.cos(a) * 0.055, Math.sin(a) * 0.055], [-1, 0, 0]));
  }
  // The rotors: the inner one with eight lobes on the crankshaft, the outer with nine round it
  const lobed = (n, r, depth, inside) => {
    const points = [];
    for (let k = 0; k <= n * 12; k++) {
      const a = (k / (n * 12)) * Math.PI * 2;
      const rr = r + (inside ? 1 : -1) * depth * (0.5 - 0.5 * Math.cos(n * a));
      points.push([rr * Math.cos(a), rr * Math.sin(a)]);
    }
    return points;
  };
  const ring = (outer, inner) => {
    const shape = new Shape(outer.map(([u, v]) => ({ x: u, y: v })));
    shape.holes.push(new Path(inner.map(([u, v]) => ({ x: u, y: v }))));
    return new ExtrudeGeometry(shape, { depth: 0.0075, bevelEnabled: false, curveSegments: 8 }).rotateY(-Math.PI / 2);
  };
  const disc = (r) => Array.from({ length: 64 }, (_, k) => [r * Math.cos((k / 64) * Math.PI * 2), r * Math.sin((k / 64) * Math.PI * 2)]);
  rotors.add('steel', ring(disc(0.0455), lobed(9, 0.0342, 0.0042, false)), at(BLOCK.x0 - 0.0075, 0, 0));
  rotors.add('steeldark', ring(lobed(8, 0.0332, 0.0045, true).map(([u, v]) => [u * 0.98, v * 0.98]), disc(0.0212)), at(BLOCK.x0 - 0.0075, 0, 0));
  cover.add('casting', lathe([[0.0265, 0], [0.05, 0], [0.051, 0.001], [0.051, 0.0035], [0.05, 0.0045], [0.0265, 0.0045], [0.0265, 0]], 64), aim([BLOCK.x0 - 0.016, 0, 0], [-1, 0, 0]));
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.6;
    cover.add('zinc', bolt(0.005), aim([BLOCK.x0 - 0.0205, Math.cos(a) * 0.0435, Math.sin(a) * 0.0435], [-1, 0, 0]));
  }
}

/** The water pump, bolted to the front of the block behind the timing belt: its body, its impeller and the shaft out to its pulley. */
function waterPump(part) {
  const { y, z } = PULLEYS.water;
  const x0 = BLOCK.x0;
  const body = union(0.004,
    cylinder([x0, y, z], [x0 - 0.016, y, z], 0.042, 0.004),
    cylinder([x0 - 0.012, y, z], [x0 - 0.026, y, z], 0.016, 0.003), // the bearing's housing
    ...[0, 1, 2, 3].map((k) => rod([x0 - 0.004, y, z], [x0 - 0.004, y + Math.cos(k * 1.57 + 0.78) * 0.05, z + Math.sin(k * 1.57 + 0.78) * 0.05], 0.007)), // its ears
    rod([x0 - 0.006, y - 0.03, z + 0.02], [x0 - 0.006, y - 0.06, z + 0.045], 0.011), // the inlet from the radiator
  );
  part.cast('casting', subtract(0.001, body, cylinder([x0 - 0.006, y - 0.03, z + 0.02], [x0 - 0.006, y - 0.07, z + 0.053], 0.007)), 0.0012);
  for (let k = 0; k < 4; k++) part.add('zinc', bolt(0.007), aim([x0 - 0.008, y + Math.cos(k * 1.57 + 0.78) * 0.05, z + Math.sin(k * 1.57 + 0.78) * 0.05], [-1, 0, 0]));
  part.add('steel', plainCylinder(0.0075, 0.04, 20), aim([x0 - 0.026, y, z], [-1, 0, 0])); // the shaft
  part.add('steel', lathe([[0, 0], [0.024, 0], [0.024, 0.0025], [0.009, 0.004], [0, 0.004]], 40), aim([BELT_PLANES[0] + 0.016, y, z], [-1, 0, 0])); // the hub the pulley is bolted to
  // The impeller: a disc with curved vanes, in its seat in the block
  const vanes = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    vanes.push(roundBox(0.002, 0.009, 0.022, 0.0006).translate(0, 0.0045, 0.012).rotateY(0.5).applyMatrix4(aim([0, 0, 0], [0, 1, 0], a)));
  }
  const impeller = merge([lathe([[0, 0], [0.031, 0], [0.031, 0.0015], [0.008, 0.003], [0.008, 0.009], [0, 0.009]], 48), ...vanes]);
  part.add('steeldark', impeller, aim([x0 - 0.0005, y, z], [1, 0, 0]));
}

/** The flywheel on the end of the crankshaft, with the ring gear the starter turns, and its bolts. */
function flywheel(part) {
  const x = FLANGE;
  part.add('steeldark', lathe([[0.012, 0], [0.042, 0], [0.042, 0.004], [0.1, 0.006], [0.118, 0.004], [0.118, 0.022], [0.06, 0.022], [0.04, 0.019], [0.012, 0.019], [0.012, 0]], 96), aim([x, 0, 0], [1, 0, 0]));
  part.add('steel', lathe([[0.062, 0.0222], [0.106, 0.0222], [0.106, 0.0226], [0.062, 0.0226], [0.062, 0.0222]], 96), aim([x, 0, 0], [1, 0, 0])); // the face the clutch grips, ground bright
  part.add('steeldark', sprocket(0.1265, 104, 0.011), at(x + 0.022, 0, 0)); // the ring gear
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    part.add('zinc', bolt(0.01), aim([x + 0.019, Math.cos(a) * 0.03, Math.sin(a) * 0.03], [1, 0, 0]));
  }
}

/** The clutch: the disc with its facings and springs, and the pressure plate in its cover, with the fingers of its diaphragm spring: apart, as they move when the pedal is pressed. */
function clutch(disc, plate, cover, fingers) {
  const x = FLANGE + 0.0226;
  disc.add('clutch', lathe([[0.068, 0], [0.1, 0], [0.1, 0.0085], [0.068, 0.0085], [0.068, 0]], 96), aim([x, 0, 0], [1, 0, 0]));
  disc.add('steel', lathe([[0.012, -0.008], [0.022, -0.008], [0.024, 0.001], [0.068, 0.003], [0.068, 0.0055], [0.024, 0.0075], [0.022, 0.016], [0.012, 0.016], [0.012, -0.008]], 64), aim([x, 0, 0], [1, 0, 0]));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    disc.add('spring', tube(Array.from({ length: 25 }, (_, i) => [0.0035 * Math.cos(i * 1.3), (i / 24) * 0.022 - 0.011, 0.0035 * Math.sin(i * 1.3)]), 0.0008, { radial: 6, step: 0.0015 }), aim([x + 0.004, Math.cos(a) * 0.045, Math.sin(a) * 0.045], [0, -Math.sin(a), Math.cos(a)]));
  }
  const x1 = x + 0.0085;
  plate.add('steeldark', lathe([[0.065, 0], [0.104, 0], [0.104, 0.004], [0.065, 0.004], [0.065, 0]], 96), aim([x1, 0, 0], [1, 0, 0])); // the pressure plate
  // its cover: the flange bolted to the flywheel, the side, and the face with the fingers through the middle
  cover.add('zinc', lathe([[0.1125, 0.004], [0.12, 0.004], [0.12, 0.007], [0.116, 0.009], [0.114, 0.026], [0.1, 0.0325], [0.045, 0.0335], [0.045, 0.031], [0.1, 0.03], [0.11, 0.024], [0.1125, 0.008], [0.1125, 0.004]], 96), aim([x1, 0, 0], [1, 0, 0]));
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    fingers.add('steel', roundBox(0.009, 0.0015, 0.05, 0.0005).translate(0, 0, 0.045).applyMatrix4(aim([x1 + 0.026, 0, 0], [1, 0, 0], a)));
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.26;
    cover.add('zinc', bolt(0.008), aim([x1 + 0.006, Math.cos(a) * 0.116, Math.sin(a) * 0.116], [1, 0, 0]));
  }
}

/** The timing belt's tensioner: its pulley on an arm, and the spring that pulls it against the belt. */
function tensioner(part) {
  for (const [material, g] of idlerPulley(TENSIONER)) part.add(material, g);
  const { y, z } = TENSIONER;
  part.add('steeldark', roundBox(0.004, 0.05, 0.026, 0.002), at(BELT_X + 0.014, y - 0.022, z + 0.004));
  const points = Array.from({ length: 49 }, (_, i) => [0.0035 * Math.cos(i * 1.1), (i / 48) * 0.059, 0.0035 * Math.sin(i * 1.1)]);
  part.add('spring', tube(points, 0.0007, { radial: 6, step: 0.0015 }), aim([BELT_X + 0.016, y - 0.045, z + 0.004], [0, -0.5, 0.85]));
}

/** The rubber gasket round the edge of the cam cover, with a ring for each plug tube. */
function coverGasket() {
  const len = COVER.x1 - COVER.x0, mid = (COVER.x0 + COVER.x1) / 2, w = COVER.z * 2;
  const rounded = (l, h, r) => {
    const s = new Path();
    s.absarc(mid + l / 2 - r, h / 2 - r, r, 0, Math.PI / 2);
    s.absarc(mid - l / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI);
    s.absarc(mid - l / 2 + r, -h / 2 + r, r, Math.PI, 1.5 * Math.PI);
    s.absarc(mid + l / 2 - r, -h / 2 + r, r, 1.5 * Math.PI, 2 * Math.PI);
    return s;
  };
  const outline = new Shape(rounded(len + 0.002, w + 0.002, 0.03).getPoints(12));
  outline.holes.push(new Path(rounded(len - 0.008, w - 0.008, 0.026).getPoints(12).reverse()));
  const rim = new ExtrudeGeometry(outline, { depth: 0.003, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, HEAD.top + 0.003, 0);
  const rings = CYLINDERS.map((x) => lathe([[0.0175, 0], [0.0215, 0], [0.0215, 0.003], [0.0175, 0.003], [0.0175, 0]], 40).applyMatrix4(at(x, HEAD.top, 0)));
  return merge([rim, ...rings]);
}

/** The gasket between the head and a manifold: side -1 the intake's, 1 the exhaust's. A sheet with the ports and the studs through it. */
function portGasket(side) {
  const outline = new Shape();
  const [x0, x1, y0, y1] = [-0.205, 0.205, PORTS.y - 0.028, PORTS.y + 0.028];
  outline.moveTo(x0, y0);
  outline.lineTo(x1, y0);
  outline.lineTo(x1, y1);
  outline.lineTo(x0, y1);
  for (const x of CYLINDERS) outline.holes.push(new Path().absellipse(x, PORTS.y, 0.0185, 0.0165, 0, Math.PI * 2, true));
  for (const x of [-0.19, -0.092, 0, 0.092, 0.19]) for (const dy of [-0.0195, 0.0195]) if (Math.abs(x) > 0.05 || x === 0) outline.holes.push(new Path().absarc(x, PORTS.y + dy, 0.0048, 0, Math.PI * 2, true));
  const g = new ExtrudeGeometry(outline, { depth: 0.0012, bevelEnabled: false, curveSegments: 16 });
  return g.translate(0, 0, side > 0 ? HEAD.z : -HEAD.z - 0.0012);
}

// ---- Checking the layout

/**
 * Points on each part's surface, about every few millimetres, for checking that no part ends up in
 * another or passes through one on its way: [name, Float32Array of x, y, z].
 */
export function samples(model, spacing = 0.003, most = 60000) {
  return model.parts.map((part) => {
    const points = [];
    for (const [, g] of part.merged()) {
      const p = g.getAttribute('position').array;
      const index = g.index.array;
      let area = 0;
      const areas = [];
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
        const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
        const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
        const s = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
        areas.push(s);
        area += s;
      }
      const want = Math.min(most, Math.ceil(area / (spacing * spacing)));
      let carry = 0;
      let seed = 1;
      const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let t = 0, i = 0; t < index.length; t += 3, i++) {
        carry += (areas[i] / area) * want;
        while (carry >= 1) {
          carry -= 1;
          let r1 = random(), r2 = random();
          if (r1 + r2 > 1) [r1, r2] = [1 - r1, 1 - r2];
          const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
          for (let k = 0; k < 3; k++) points.push(p[a + k] + r1 * (p[b + k] - p[a + k]) + r2 * (p[c + k] - p[a + k]));
        }
      }
    }
    return [part.name, Float32Array.from(points)];
  });
}

/**
 * What is wrong with the way the parts come apart, a line for each. Taken apart, each part should
 * be at least 5 mm from the others, except those that go together, such as a pulley and its
 * bolts. On the way, nothing should pass within 3 mm of what it wasn't touching already: the
 * points are about 3 mm apart, so parts that went through each other would come that close.
 */
export function layout(points, from = 1, to = STEPS) {
  const lines = [];
  const report = (title, pairs) => {
    if (!pairs.length) return;
    lines.push(`${title}:`);
    for (const [a, b, n, d] of pairs.sort((p, q) => p[3] - q[3])) lines.push(`  ${a} and ${b}: ${n} points, ${(d * 1000).toFixed(1)} mm`);
  };
  const names = points.map(([name]) => name);
  const relative = (a, b, step, t) => offsetAt(a, step, t).map((v, k) => v - offsetAt(b, step, t)[k]);
  const same = (u, v) => u.every((value, k) => Math.abs(value - v[k]) < 1e-6);
  if (to === STEPS) report('apart, too close', touching(points, (name) => offsetAt(name, Infinity), 0.005, { ignore: (a, b) => same(offsetAt(a, Infinity), offsetAt(b, Infinity)) }));
  for (let step = from; step <= to; step++) {
    const moving = new Set(names.filter((name) => movesOf(name).some((move) => move.step === step)));
    const before = new Set(touching(points, (name) => offsetAt(name, step, 0), 0.003, { only: moving }).map(([a, b]) => `${a}|${b}`));
    for (const t of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
      const rigid = (a, b) => same(relative(a, b, step, 0), relative(a, b, step, t)); // they move together
      report(`step ${step} at ${t}`, touching(points, (name) => offsetAt(name, step, t), 0.003, { only: moving, ignore: (a, b) => before.has(`${a}|${b}`) || rigid(a, b) }));
    }
  }
  return lines;
}

/**
 * The pairs of parts that come within near metres of each other, each moved by offset(name):
 * [a, b, how many points, the nearest they come]. Only the points of the parts in only are looked
 * round, if it is given, which is much quicker. ignore(a, b): pairs not to report.
 */
export function touching(points, offset, near, { only = null, ignore = () => false } = {}) {
  const names = points.map(([name]) => name);
  const total = points.reduce((sum, [, list]) => sum + list.length / 3, 0);
  const xyz = new Float32Array(total * 3);
  const owner = new Uint16Array(total);
  let n = 0;
  points.forEach(([name, list], k) => {
    const [dx, dy, dz] = offset(name);
    for (let i = 0; i < list.length; i += 3, n++) {
      xyz[n * 3] = list[i] + dx;
      xyz[n * 3 + 1] = list[i + 1] + dy;
      xyz[n * 3 + 2] = list[i + 2] + dz;
      owner[n] = k;
    }
  });
  const cell = (v) => Math.floor(v / near) + 2048;
  const keyOf = (i, j, k) => i + 4096 * (j + 4096 * k);
  const grid = new Map();
  for (let p = 0; p < total; p++) {
    const key = keyOf(cell(xyz[p * 3]), cell(xyz[p * 3 + 1]), cell(xyz[p * 3 + 2]));
    const list = grid.get(key);
    if (list) list.push(p);
    else grid.set(key, [p]);
  }
  const looked = names.map((name) => !only || only.has(name));
  const pairs = new Map(); // a * 65536 + b: [how many, the nearest squared]
  const limit = near * near;
  for (let p = 0; p < total; p++) {
    const a = owner[p];
    if (!looked[a]) continue;
    const [x, y, z] = [xyz[p * 3], xyz[p * 3 + 1], xyz[p * 3 + 2]];
    const [i, j, k] = [cell(x), cell(y), cell(z)];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
      const list = grid.get(keyOf(i + di, j + dj, k + dk));
      if (!list) continue;
      for (const q of list) {
        const b = owner[q];
        if (b === a || (looked[b] && b < a)) continue; // each pair once
        const d = (xyz[q * 3] - x) ** 2 + (xyz[q * 3 + 1] - y) ** 2 + (xyz[q * 3 + 2] - z) ** 2;
        if (d >= limit) continue;
        const key = Math.min(a, b) * 65536 + Math.max(a, b);
        const seen = pairs.get(key);
        if (seen) {
          seen[0]++;
          seen[1] = Math.min(seen[1], d);
        } else pairs.set(key, [1, d]);
      }
    }
  }
  return [...pairs].map(([key, [count, d]]) => [names[Math.floor(key / 65536)], names[key % 65536], count, Math.sqrt(d)]).filter(([a, b]) => !ignore(a, b));
}
