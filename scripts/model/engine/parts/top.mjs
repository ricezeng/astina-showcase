// The top of the engine, as in the photos: the cylinder head, the cam cover with its cast
// lettering and oil filler, the spark plug leads, and the distributor at the gearbox end.

import { box, cylinder, prism, roundRect, rod, subtract, union, torus } from '../sdf.mjs';
import { aim, at, bolt, chain, creased, cylinder as tubeCylinder, hose, lathe, lettering, merge, roundBox, tube, turn } from '../kit.mjs';
import { CAMS, COVER, CYLINDERS, DECK, HEAD } from '../dims.mjs';

const UP = [1, 0, 0]; // outline x along the engine
const ACROSS = [0, 0, -1]; // outline y towards the intake, so that outlines face up

export function head(model) {
  const part = model.part('head', null, { extras: { cutaway: 'hide' } });
  part.cast('casting', headShape(), 0.0022);
  headPieces(part);
  return part;
}

/** The casting, solid: see inside.mjs for the one with its ports, valves and camshafts' room. */
export function headShape() {
  const high = HEAD.top - DECK;
  const len = HEAD.x1 - HEAD.x0, mid = (HEAD.x0 + HEAD.x1) / 2;
  const ribs = [];
  for (const side of [1, -1]) {
    // Ribs between the ports, and bosses for the manifold studs
    for (const x of [-0.184, -0.092, 0, 0.092, 0.184]) ribs.push(box([x, DECK + high * 0.5, side * (HEAD.z + 0.004)], [0.007, high * 0.38, 0.006], 0.003));
  }
  const casting = union(0.006,
    box([mid, DECK + high / 2, 0], [len / 2, high / 2, HEAD.z], 0.006),
    box([mid, HEAD.top - 0.004, 0], [len / 2 + 0.003, 0.004, HEAD.z + 0.003], 0.0015), // the rail the cam cover sits on
    ...ribs,
    // The distributor's seat, round the end of the exhaust camshaft
    cylinder([HEAD.x1 - 0.004, CAMS.y + 0.012, CAMS.z], [HEAD.x1 + 0.018, CAMS.y + 0.012, CAMS.z], 0.041, 0.004),
    // The water outlet and thermostat, low on the gearbox end, with its neck pointing forward
    box([HEAD.x1 + 0.02, 0.252, 0.035], [0.022, 0.03, 0.04], 0.008),
    rod([HEAD.x1 + 0.026, 0.252, 0.05], [HEAD.x1 + 0.026, 0.252, 0.128], 0.0175),
    torus([HEAD.x1 + 0.026, 0.252, 0.118], [0, 0, 1], 0.0175, 0.0028),
    // A heater pipe neck on the back of the outlet
    rod([HEAD.x1 + 0.03, 0.238, 0.0], [HEAD.x1 + 0.03, 0.235, -0.05], 0.0085),
    // The cam ends, at the timing belt end
    cylinder([HEAD.x0 - 0.006, CAMS.y, CAMS.z], [HEAD.x0 + 0.01, CAMS.y, CAMS.z], 0.03, 0.004),
    cylinder([HEAD.x0 - 0.006, CAMS.y, -CAMS.z], [HEAD.x0 + 0.01, CAMS.y, -CAMS.z], 0.03, 0.004),
  );
  return casting;
}

/** What is fixed to the casting. gasket: whether to add the head gasket, which inside.mjs cuts open itself. */
export function headPieces(part, { gasket = true } = {}) {
  const len = HEAD.x1 - HEAD.x0, mid = (HEAD.x0 + HEAD.x1) / 2;
  // The head gasket's edge, a dark line between head and block
  if (gasket) part.add('gasket', roundBox(len + 0.004, 0.0014, HEAD.z * 2 + 0.002, 0.0006), at(mid, DECK, 0));

  // Lifting eyes, bolted on at two corners
  const eye = creased(lathe([[0.004, -0.002], [0.022, -0.002], [0.022, 0.002], [0.004, 0.002]], 40).rotateX(Math.PI / 2), 40);
  part.add('steeldark', eye, chain(at(HEAD.x0 + 0.02, HEAD.top + 0.012, HEAD.z + 0.006)));
  part.add('steeldark', roundBox(0.03, 0.04, 0.004, 0.001), at(HEAD.x0 + 0.02, HEAD.top - 0.012, HEAD.z + 0.006));
  part.add('steeldark', eye, chain(at(HEAD.x1 - 0.03, HEAD.top + 0.012, -HEAD.z - 0.006)));
  part.add('steeldark', roundBox(0.03, 0.04, 0.004, 0.001), at(HEAD.x1 - 0.03, HEAD.top - 0.012, -HEAD.z - 0.006));
  for (const [x, z] of [[HEAD.x0 + 0.02, HEAD.z + 0.008], [HEAD.x1 - 0.03, -HEAD.z - 0.008]]) part.add('zinc', bolt(0.008), aim([x, HEAD.top - 0.02, z], [0, 0, Math.sign(z)]));
  // Bolts of the thermostat housing
  for (const [y, z] of [[0.276, 0.01], [0.228, 0.06]]) part.add('zinc', bolt(0.006), aim([HEAD.x1 + 0.042, y, z], [1, 0, 0]));
}

export function cover(model, letters) {
  const part = model.part('cover', null, { extras: { cutaway: 'hide' } });
  part.cast('casting', coverShape(), 0.0016);
  coverPieces(part, letters);
  return part;
}

/** The cam cover's casting, solid: inside.mjs hollows it out. */
export function coverShape() {
  const base = HEAD.top;
  const len = COVER.x1 - COVER.x0, mid = (COVER.x0 + COVER.x1) / 2, w = COVER.z * 2;
  const flat = { origin: [0, base, 0], x: UP, y: ACROSS };
  const bosses = [];
  for (const side of [1, -1]) {
    for (const x of [-0.198, -0.1, 0, 0.1, 0.19]) bosses.push(cylinder([x, base, side * (COVER.z - 0.001)], [x, base + 0.021, side * (COVER.z - 0.001)], 0.0105, 0.002));
  }
  for (const x of [COVER.x0 + 0.004, COVER.x1 - 0.004]) for (const side of [1, -1]) bosses.push(cylinder([x, base, side * 0.05], [x, base + 0.02, side * 0.05], 0.0095, 0.002));
  const plugs = CYLINDERS.map((x) => cylinder([x, base + 0.02, 0], [x, base + 0.047, 0], 0.0195, 0.003));
  const casting = subtract(0.0015,
    union(0.0055,
      prism(roundRect(mid, 0, len + 0.006, w + 0.006, 0.03), { ...flat, from: 0, to: 0.009, round: 0.0015 }), // the flange
      prism(roundRect(mid, 0, len - 0.02, w - 0.02, 0.02), { ...flat, from: 0, to: 0.04, round: 0.008 }), // the body
      prism(roundRect(mid - 0.004, 0.0615, len - 0.062, 0.058, 0.014), { ...flat, from: 0, to: 0.059, round: 0.006 }), // raised, behind the plugs: DOHC 16-VALVE
      prism(roundRect(mid, -0.0615, len - 0.05, 0.058, 0.014), { ...flat, from: 0, to: 0.054, round: 0.006 }), // raised, in front: mazda and the oil filler
      cylinder([-0.168, base + 0.03, 0.06], [-0.168, base + 0.064, 0.06], 0.0295, 0.003), // the oil filler neck
      ...bosses,
      ...plugs,
      rod([0.17, base + 0.03, -COVER.z + 0.004], [0.17, base + 0.031, -COVER.z - 0.024], 0.0072), // the breather
    ),
    ...CYLINDERS.map((x) => cylinder([x, base + 0.026, 0], [x, base + 0.08, 0], 0.0128, 0.001)),
    cylinder([0.17, base + 0.031, -COVER.z + 0.01], [0.17, base + 0.031, -COVER.z - 0.03], 0.0035),
  );
  return casting;
}

/** The cover's lettering, bolts, oil filler cap and plug leads. */
export function coverPieces(part, letters) {
  const base = HEAD.top;
  const mid = (COVER.x0 + COVER.x1) / 2;
  // Cast lettering, raised on the two raised parts of the cover. Seen from the front of the car they read left to right.
  const flatOn = (x, y, z) => chain(at(x, y - 0.0003, z), turn('x', -Math.PI / 2));
  part.add('casting', lettering(letters, 'DOHC 16-VALVE', { height: 0.0155, depth: 0.0015, bevel: 0.00055 }), flatOn(mid - 0.012, COVER.top, -0.0615));
  part.add('casting', lettering(letters, 'mazda', { height: 0.0175, small: true, depth: 0.0015, bevel: 0.00055 }), flatOn(0.028, base + 0.054, 0.0615));

  // The bolts round the edge
  for (const side of [1, -1]) for (const x of [-0.198, -0.1, 0, 0.1, 0.19]) part.add('zinc', bolt(0.006), at(x, base + 0.021, side * (COVER.z - 0.001)));
  for (const x of [COVER.x0 + 0.004, COVER.x1 - 0.004]) for (const side of [1, -1]) part.add('zinc', bolt(0.006), at(x, base + 0.02, side * 0.05));

  // The oil filler cap: black, ribbed round its edge, with the oil-can sign on top
  const capBody = lathe([[0, 0], [0.0335, 0], [0.0345, 0.003], [0.0345, 0.013], [0.032, 0.0165], [0.026, 0.018], [0, 0.0185]], 64);
  part.add('cap', capBody, at(-0.168, base + 0.064, 0.06));
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    part.add('cap', roundBox(0.004, 0.012, 0.004, 0.0012), chain(at(-0.168 + Math.cos(a) * 0.0345, base + 0.0715, 0.06 + Math.sin(a) * 0.0345), turn('y', -a)));
  }
  part.add('cap', oilCan(), at(-0.168, base + 0.064 + 0.0185, 0.06));

  // Plug lead boots in the four holes, and the leads along the middle of the cover to the distributor
  leads(part, base);
}

/** The oil-can sign on the filler cap: a small raised can with a spout and a drop. */
function oilCan() {
  const can = roundBox(0.022, 0.0012, 0.011, 0.0004).translate(-0.002, 0.0006, 0);
  const spout = roundBox(0.012, 0.0012, 0.0025, 0.0004).rotateY(0.45).translate(0.013, 0.0006, -0.004);
  const top = roundBox(0.008, 0.0012, 0.004, 0.0004).translate(-0.004, 0.0006, -0.0075);
  return merge([can, spout, top]);
}

function leads(part, base) {
  const holder = (x) => {
    part.add('plastic', roundBox(0.014, 0.013, 0.05, 0.003), at(x, base + 0.055, 0));
  };
  const runs = CYLINDERS.map((x, i) => {
    const lane = (i - 1.5) * 0.0105;
    const { tip, way } = tower(i);
    return [
      [x, base + 0.06, 0],
      [x + 0.018, base + 0.059, lane * 0.5],
      [x + 0.04, base + 0.057, lane],
      ...[0.11, 0.17].filter((p) => p > x + 0.05).map((p) => [p, base + 0.055, lane]),
      [0.205, base + 0.056, lane],
      [0.25, base + 0.066, 0.028 + lane * 1.1],
      tip.map((v, k) => v + way[k] * 0.022),
      tip,
    ];
  });
  runs.forEach((points, i) => {
    const [x] = points[0];
    // The boot: a rubber cap that turns the lead sideways
    part.add('boot', lathe([[0, 0], [0.0115, 0], [0.0118, 0.012], [0.0112, 0.03], [0.0095, 0.037], [0, 0.038]], 32), at(x, base + 0.026, 0));
    part.add('boot', tube([[x, base + 0.058, 0], [x + 0.012, base + 0.06, 0], [x + 0.024, base + 0.06, (i - 1.5) * 0.004]], 0.0065, { radial: 16 }));
    part.add('lead', tube(points.slice(1), 0.0036, { radial: 12, step: 0.005 }));
  });
  holder(0.11);
  holder(0.17);
}

export const DISTRIBUTOR = { x0: HEAD.x1 + 0.018, y: CAMS.y + 0.012, z: CAMS.z };

/** Where the i-th lead's tower stands on the distributor cap, the way it points, and where its boot ends. */
function tower(i) {
  const { x0, y, z } = DISTRIBUTOR;
  const dz = (i - 1.5) * 0.0135;
  const way = [-0.42, 0.9, dz * 3];
  const l = Math.hypot(...way);
  const unit = way.map((v) => v / l);
  const base = [x0 + 0.088, y + 0.036, z + dz];
  return { base, way: unit, tip: base.map((v, k) => v + unit[k] * 0.038) };
}

/** The distributor, on the end of the exhaust camshaft. cap: with its cap, which comes off when the engine is cut open, for a clear one (see inside.mjs). */
export function distributor(model, { cap = true } = {}) {
  const part = model.part('distributor');
  const { x0, y, z } = DISTRIBUTOR;
  const along = [1, 0, 0];
  // Its body: cast aluminium, with a flange and two slotted ears to set the timing
  const body = union(0.004,
    cylinder([x0, y, z], [x0 + 0.06, y, z], 0.034, 0.003),
    cylinder([x0, y, z], [x0 + 0.008, y, z], 0.042, 0.002),
    box([x0 + 0.004, y, z], [0.004, 0.058, 0.012], 0.003),
    box([x0 + 0.03, y + 0.034, z - 0.004], [0.018, 0.01, 0.016], 0.003), // the seat of the connector
  );
  part.cast('casting', body, 0.0016);
  for (const s of [1, -1]) part.add('zinc', bolt(0.006), aim([x0 + 0.008, y + s * 0.05, z], along));
  if (cap) distributorCap(model.part('distributorCap', null, { extras: { cutaway: 'hide' } }));
  // Its connector, with the wires that leave it
  part.add('plastic', roundBox(0.026, 0.02, 0.024, 0.003), at(x0 + 0.03, y + 0.052, z - 0.004));
  part.add('wire', hose([[x0 + 0.03, y + 0.06, z - 0.016], [x0 + 0.02, y + 0.07, z - 0.04], [x0 - 0.01, y + 0.075, z - 0.07], [x0 - 0.04, y + 0.068, z - 0.1]], 0.0045, { ribs: 0.004, depth: 0.12 }));
  return part;
}

/**
 * The distributor's cap, with four towers for the leads and their boots. Black plastic, or clear
 * for the engine cut open: then only its shell, so that the rotor and contacts show inside.
 */
export function distributorCap(part, material = 'plastic') {
  const { x0, y, z } = DISTRIBUTOR;
  const along = [1, 0, 0];
  const dome = [[0.0485, 0.03], [0.044, 0.04], [0.03, 0.046], [0, 0.047]];
  part.add(material, lathe(material === 'plastic' ? [[0, 0], [0.046, 0], [0.0485, 0.004], ...dome] : [[0.0485, 0], ...dome], 64), aim([x0 + 0.06, y, z], along));
  for (const s of [1, -1]) part.add('zinc', bolt(0.005), aim([x0 + 0.066, y + s * 0.047, z], along));
  for (let i = 0; i < 4; i++) {
    const { base: p, way } = tower(i);
    part.add('plastic', tubeCylinder(0.0082, 0.02, 24), aim(p, way));
    part.add('boot', lathe([[0, 0], [0.0098, 0], [0.0098, 0.022], [0.0062, 0.03], [0, 0.03]], 24), aim(p.map((v, k) => v + way[k] * 0.008), way));
  }
  return part;
}
