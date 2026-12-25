// The engine's main sizes, in metres. Its own axes: x along the crankshaft towards the gearbox (the
// car's left, as the timing belt is on the right), y up from the crankshaft, z forward (the exhaust
// side; the intake faces the windscreen). Measured by eye from the photos of the engine bay and set
// to the listed 1.8 litres: 83 mm bore and 85 mm stroke.

export const BORE = 0.083;
export const STROKE = 0.085;
export const ROD = 0.133; // the connecting rods, centre to centre
export const PITCH = 0.092; // between the cylinders
export const CYLINDERS = [-1.5, -0.5, 0.5, 1.5].map((k) => k * PITCH); // number 1 at the timing belt end

export const DECK = 0.207; // the top of the block: 206.5 mm above the crankshaft in piston makers' listings
export const BLOCK = { x0: -0.207, x1: 0.207, z: 0.094, bottom: -0.06 };
export const HEAD = { x0: -0.222, x1: 0.215, z: 0.113, top: DECK + 0.134 }; // the manual: 133.8 to 134 mm tall
export const COVER = { x0: -0.234, x1: 0.222, z: 0.103, top: HEAD.top + 0.059 };
export const PORTS = { y: 0.262 }; // the middle of the intake and exhaust ports

// The valves and what works them. From Mazda's workshop manual for the BP: valves about 101.5 mm
// long on 6 mm stems, 45.25 mm from the top of a valve to its spring's seat, springs 46.26 mm long
// when free, and tappets 30 mm across with the hydraulic adjuster inside. Each valve leans TILT out
// from upright, and a cylinder's valve faces are FACE.z either side of its middle, just up in the
// roof of its chamber; everything else is measured up a valve from its face.
export const TILT = (22 * Math.PI) / 180;
export const FACE = { y: 0.2131, z: 0.0193 };
export const STEM = 0.1015; // a valve, face to tip
export const SPRING = { seat: STEM - 0.04525, top: STEM - 0.0085 }; // the spring's seat, and its top, under the retainer
export const BUCKET = { r: 0.01497, top: STEM + 0.011, bottom: STEM - 0.015 }; // the tappet: its radius, top and the bottom of its skirt
// The cam lobes: a base circle and a nose circle, and the outline that hugs both. With a flat
// tappet that gives 8 mm of lift for 240° of the crankshaft; the manual's lobes are 44.1 mm high.
export const LOBE = { base: 0.018, nose: 0.01, reach: 0.016 };
export const REACH = BUCKET.top + LOBE.base; // from a valve's face up to its camshaft's axis
// The camshafts: height, either side of the middle, and where their pulleys are. They sit straight
// up the valves from the faces.
export const CAMS = { y: FACE.y + REACH * Math.cos(TILT), z: FACE.z + REACH * Math.sin(TILT), x: -0.252 };
export const MAINS = [-0.184, -0.092, 0, 0.092, 0.184]; // the five main bearings, between the cylinders, and the camshafts' bearings above them
export const PAN = { bottom: -0.172, deep: [-0.205, 0.06] }; // the sump: its lowest point, and where its deep part is
export const BELLHOUSING = 0.207; // where the gearbox meets the block
export const BELT_PLANES = [-0.276, -0.294, -0.31]; // the alternator's belt, the air conditioner's, the power steering's: outside the timing covers
export const BELT_X = -0.243; // the timing belt's middle, inside the covers
// The timing belt's tensioner, on the intake side, and the idler on the exhaust side, as in the
// manual's drawing of the front-drive engine.
export const TENSIONER = { z: -0.064, y: 0.15, r: 0.018 };
export const IDLER = { z: 0.062, y: 0.125, r: 0.017 };
/** The circles the timing belt runs round: the crankshaft's sprocket, the idler, the camshafts' pulleys and the tensioner. */
export const beltCircles = () => [{ z: 0, y: 0, r: 0.0275 }, IDLER, { z: CAMS.z, y: CAMS.y, r: 0.054 }, { z: -CAMS.z, y: CAMS.y, r: 0.054 }, TENSIONER];

// Where the engine stands: the crankshaft this high above the ground, and the middle moved over so
// that engine, gearbox and stand turn round their own middle.
export const LIFT = [-0.12, 0.405, 0];
