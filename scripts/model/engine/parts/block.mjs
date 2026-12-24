// The cast-iron block, the sump, the oil filter and the dipstick.

import { box, cylinder, rod, subtract, union } from '../sdf.mjs';
import { aim, at, bolt, chain, cylinder as plainCylinder, lathe, roundBox, tube, turn } from '../kit.mjs';
import { BLOCK, CYLINDERS, DECK, PAN } from '../dims.mjs';

export function block(model) {
  const part = model.part('block', null, { extras: { cutaway: 'hide' } });
  part.cast('iron', blockShape(), 0.0026);
  blockPieces(part);
  return part;
}

/** The casting, solid: see inside.mjs for the one with its bores and crankcase. */
export function blockShape() {
  const { x0, x1, z, bottom } = BLOCK;
  const mid = (x0 + x1) / 2, len = x1 - x0;
  const bulges = [];
  for (const side of [1, -1]) {
    // Each bore shows through the water jacket as an upright bulge
    for (const x of CYLINDERS) bulges.push(rod([x, 0.085, side * 0.07], [x, 0.193, side * 0.07], 0.036));
    // The main bearing webs, as ribs down the crankcase
    for (const x of [-0.184, -0.092, 0, 0.092, 0.184]) bulges.push(box([x, 0.005, side * 0.105], [0.0055, 0.062, 0.012], 0.003));
  }
  const casting = union(0.012,
    box([mid, (0.06 + DECK) / 2, 0], [len / 2, (DECK - 0.06) / 2, z], 0.005), // round the cylinders
    box([mid, (bottom + 0.075) / 2, 0], [len / 2, (0.075 - bottom) / 2, 0.108], 0.008), // the crankcase
    box([mid, DECK - 0.005, 0], [len / 2 + 0.001, 0.005, z + 0.005], 0.0015), // the deck's edge
    box([mid, 0.072, 0], [len / 2 - 0.006, 0.0045, 0.114], 0.003), // a rib along both sides
    ...bulges,
    box([mid, bottom - 0.005, 0], [len / 2 + 0.002, 0.005, 0.117], 0.002), // the rail the sump is bolted to
    // The oil pump, round the crankshaft at the timing end
    cylinder([x0 - 0.016, 0, 0], [x0 + 0.004, 0, 0], 0.062, 0.006),
    box([x0 - 0.008, -0.03, 0], [0.01, 0.034, 0.075], 0.006),
    // The oil filter's seat on the back, and the knock sensor's
    rod([0.08, 0.035, -0.11], [0.08, 0.018, -0.138], 0.034),
    cylinder([-0.02, 0.12, -0.104], [-0.02, 0.12, -0.12], 0.012, 0.002),
    // Bosses for the alternator bracket and the engine mount at the timing end
    box([x0 + 0.02, 0.06, 0.112], [0.02, 0.03, 0.012], 0.004),
    box([x0 + 0.012, 0.15, -0.092], [0.014, 0.03, 0.016], 0.004),
  );
  return casting;
}

/** What is fixed to the casting. part: anything with add(), such as a part that only keeps some pieces. */
export function blockPieces(part) {
  // The oil filter, a blue can with a ribbed end
  const filter = lathe([[0, 0], [0.036, 0], [0.039, 0.004], [0.039, 0.07], [0.036, 0.083], [0.025, 0.088], [0, 0.088]], 64);
  const way = [0, -0.52, -0.85];
  part.add('filter', filter, aim([0.08, 0.017, -0.139], way));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    part.add('filter', roundBox(0.004, 0.012, 0.003, 0.001), chain(aim([0.08, 0.017, -0.139], way), at(Math.cos(a) * 0.0395, 0.072, Math.sin(a) * 0.0395), turn('y', -a)));
  }
  // Knock sensor and oil pressure switch
  part.add('plastic', lathe([[0, 0], [0.014, 0], [0.014, 0.012], [0.008, 0.016], [0, 0.016]], 24), aim([-0.02, 0.12, -0.12], [0, 0, -1]));
  part.add('goldzinc', plainCylinder(0.008, 0.02, 6), aim([0.15, 0.04, 0.114], [0, 0, 1]));
  part.add('plastic', lathe([[0, 0], [0.011, 0], [0.011, 0.016], [0.006, 0.02], [0, 0.02]], 24), aim([0.15, 0.04, 0.134], [0, 0, 1]));

  // The dipstick: a tube up the front to a yellow loop
  const top = [-0.2, 0.3, 0.165];
  part.add('steeldark', tube([[-0.155, 0.02, 0.11], [-0.162, 0.1, 0.13], [-0.18, 0.2, 0.155], top], 0.0062, { radial: 12 }));
  part.add('steeldark', roundBox(0.018, 0.012, 0.012, 0.002), at(-0.165, 0.11, 0.125));
  part.add('yellow', lathe([[0, 0], [0.008, 0], [0.008, 0.012], [0, 0.012]], 16), aim(top, [-0.15, 1, 0.08]));
  part.add('yellow', tube([[top[0] - 0.002, top[1] + 0.012, top[2]], [top[0] - 0.018, top[1] + 0.028, top[2]], [top[0] - 0.006, top[1] + 0.05, top[2]], [top[0] + 0.012, top[1] + 0.032, top[2]], [top[0] + 0.002, top[1] + 0.012, top[2]]], 0.0042, { radial: 10, closed: true }));
}

export function sump(model) {
  const part = model.part('sump', null, { extras: { cutaway: 'hide' } });
  part.cast('pan', sumpShape(), 0.0026);
  sumpPieces(part);
  return part;
}

/** The pressed steel pan without its ribs and flange, which inside.mjs hollows out. */
export function panBody() {
  const { x0, x1, bottom } = BLOCK;
  const mid = (x0 + x1) / 2, len = x1 - x0;
  const [d0, d1] = PAN.deep;
  return union(0.03,
    box([mid, bottom - 0.03, 0], [len / 2 - 0.004, 0.028, 0.111], 0.012),
    box([(d0 + d1) / 2, (PAN.bottom + bottom - 0.02) / 2, 0], [(d1 - d0) / 2, (bottom - 0.02 - PAN.bottom) / 2, 0.101], 0.022),
  );
}

export function sumpShape() {
  const { x0, x1, bottom } = BLOCK;
  const mid = (x0 + x1) / 2, len = x1 - x0;
  const grooves = [];
  for (const side of [1, -1]) for (const x of [-0.15, -0.075, 0]) grooves.push(rod([x, -0.155, side * 0.103], [x, -0.095, side * 0.103], 0.004));
  const pan = subtract(0.003, panBody(), ...grooves);
  return union(0.002, pan, box([mid, bottom - 0.0125, 0], [len / 2 + 0.004, 0.0025, 0.119], 0.0012));
}

export function sumpPieces(part) {
  const { x0, x1, bottom } = BLOCK;
  const len = x1 - x0;
  // Bolts round its flange
  for (let i = 0; i < 9; i++) for (const side of [1, -1]) part.add('zinc', bolt(0.006), aim([x0 + 0.012 + (i * (len - 0.024)) / 8, bottom - 0.015, side * 0.115], [0, -1, 0]));
  // The drain plug, low on the back of the deep part
  part.add('zinc', bolt(0.012), aim([-0.09, PAN.bottom + 0.022, -0.101], [0, 0, -1]));
}
