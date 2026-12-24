// The engine's main sizes, in metres. Its own axes: x along the crankshaft towards the gearbox (the
// car's left, as the timing belt is on the right), y up from the crankshaft, z forward (the exhaust
// side; the intake faces the windscreen). Measured by eye from the photos of the engine bay and set
// to the listed 1.8 litres: 83 mm bore and 85 mm stroke.

export const BORE = 0.083;
export const STROKE = 0.085;
export const ROD = 0.133; // the connecting rods, centre to centre
export const PITCH = 0.092; // between the cylinders
export const CYLINDERS = [-1.5, -0.5, 0.5, 1.5].map((k) => k * PITCH); // number 1 at the timing belt end

export const DECK = 0.207; // the top of the block
export const BLOCK = { x0: -0.207, x1: 0.207, z: 0.094, bottom: -0.06 };
export const HEAD = { x0: -0.222, x1: 0.215, z: 0.113, top: 0.332 };
export const COVER = { x0: -0.234, x1: 0.222, z: 0.103, top: 0.391 };
export const CAMS = { y: 0.304, z: 0.056, x: -0.252 }; // the camshafts: height, either side of the middle, and where their pulleys are
export const PORTS = { y: 0.262 }; // the middle of the intake and exhaust ports
export const PAN = { bottom: -0.172, deep: [-0.205, 0.06] }; // the sump: its lowest point, and where its deep part is
export const BELLHOUSING = 0.207; // where the gearbox meets the block
export const BELT_PLANES = [-0.272, -0.29, -0.306]; // the alternator's belt, the air conditioner's, the power steering's

// Where the engine stands: the crankshaft this high above the ground, and the middle moved over so
// that engine, gearbox and stand turn round their own middle.
export const LIFT = [-0.12, 0.405, 0];
// How far each part moves when the engine, cut open, is taken apart, in metres: a stack up the
// middle, with the sump and crankshaft below the block and the timing belt out to the side. The
// intake and the distributor go up with the head they are bolted to. The block, and what is bolted
// to it, stays.
export const APART = {
  sump: [0, -0.09, 0],
  crank: [0, -0.04, 0],
  pistons: [0, 0.15, 0],
  head: [0, 0.27, 0],
  intake: [0, 0.27, -0.05],
  cams: [0, 0.35, 0],
  cover: [0, 0.44, 0],
  belt: [-0.08, 0.12, 0],
};
