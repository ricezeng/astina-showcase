// The five-speed gearbox bolted to the block, with the differential in the same case, and the starter.

import { box, cylinder, rod, subtract, union } from '../sdf.mjs';
import { aim, at, bolt, chain, cylinder as plainCylinder, hose, lathe, roundBox, turn } from '../kit.mjs';
import { BELLHOUSING } from '../dims.mjs';

export const DIFF = { y: -0.07, z: -0.165, r: 0.085, x0: 0.214, x1: 0.405 };
const CASE = { x0: 0.29, x1: 0.5 };

/** hollow: with the bell round the clutch open, for the engine in pieces, where it comes off. */
export function gearbox(model, { hollow = false } = {}) {
  const part = model.part('gearbox');
  const x0 = BELLHOUSING;
  const bosses = [];
  for (let k = 0; k < 9; k++) {
    const a = -0.5 + (k / 8) * (Math.PI * 2 - 1.3);
    bosses.push(cylinder([x0, Math.cos(a) * 0.168, Math.sin(a) * 0.168], [x0 + 0.03, Math.cos(a) * 0.164, Math.sin(a) * 0.164], 0.011, 0.003));
  }
  const ribs = [];
  for (const a of [0.6, 1.4, 2.3, -0.9, -1.9]) ribs.push(rod([x0 + 0.012, Math.cos(a) * 0.162, Math.sin(a) * 0.162], [CASE.x0 + 0.01, Math.cos(a) * 0.115, Math.sin(a) * 0.115], 0.006));
  for (const x of [0.34, 0.39, 0.44]) {
    ribs.push(box([x, 0.0, 0.074], [0.004, 0.085, 0.006], 0.002));
    ribs.push(box([x, 0.115, -0.03], [0.004, 0.006, 0.08], 0.002));
  }
  const casting = union(0.016,
    cylinder([x0, 0, 0], [x0 + 0.012, 0, 0], 0.172, 0.003), // the flange on the block
    rod([x0 + 0.006, 0, 0], [CASE.x0 + 0.02, 0.004, -0.02], 0.164, 0.118), // the bell round the clutch
    box([(CASE.x0 + CASE.x1) / 2, 0.005, -0.028], [(CASE.x1 - CASE.x0) / 2, 0.11, 0.102], 0.036), // round the shafts
    box([CASE.x1 + 0.012, 0.005, -0.028], [0.014, 0.096, 0.09], 0.02), // the end cover
    cylinder([DIFF.x0, DIFF.y, DIFF.z], [DIFF.x1, DIFF.y, DIFF.z], DIFF.r, 0.02), // round the differential
    cylinder([DIFF.x0 - 0.01, DIFF.y, DIFF.z], [DIFF.x0 + 0.02, DIFF.y, DIFF.z], 0.046, 0.004), // its right output
    cylinder([DIFF.x1 - 0.02, DIFF.y, DIFF.z], [DIFF.x1 + 0.022, DIFF.y, DIFF.z], 0.046, 0.004), // and its left
    box([0.43, 0.122, -0.045], [0.035, 0.012, 0.03], 0.008), // the seat of the gear change
    box([0.38, 0.118, 0.01], [0.03, 0.01, 0.028], 0.006), // the seat of the mount
    cylinder([0.34, DIFF.y + DIFF.r - 0.01, DIFF.z - 0.01], [0.34, DIFF.y + DIFF.r + 0.012, DIFF.z - 0.01], 0.016, 0.003), // the speedo drive
    cylinder([0.255, 0.155, 0.04], [0.275, 0.14, 0.072], 0.017, 0.003), // where the clutch fork comes out
    ...bosses,
    ...ribs,
  );
  const bell = subtract(0.004, rod([x0 - 0.01, 0, 0], [x0 + 0.07, 0.002, -0.01], 0.156, 0.134), cylinder([DIFF.x0 - 0.02, DIFF.y, DIFF.z], [DIFF.x1, DIFF.y, DIFF.z], DIFF.r + 0.006));
  part.cast('gearcase', subtract(0.002, casting, cylinder([DIFF.x0 - 0.02, DIFF.y, DIFF.z], [DIFF.x0 + 0.004, DIFF.y, DIFF.z], 0.024), cylinder([DIFF.x1 + 0.004, DIFF.y, DIFF.z], [DIFF.x1 + 0.04, DIFF.y, DIFF.z], 0.024), ...(hollow ? [bell] : [])), 0.0026);

  // The bolts round the bell, and the outputs' seals
  for (let k = 0; k < 9; k++) {
    const a = -0.5 + (k / 8) * (Math.PI * 2 - 1.3);
    part.add('zinc', bolt(0.01), aim([x0 + 0.03, Math.cos(a) * 0.164, Math.sin(a) * 0.164], [1, 0, 0]));
  }
  for (const [x, way] of [[DIFF.x0 - 0.01, -1], [DIFF.x1 + 0.022, 1]]) part.add('rubber', lathe([[0.024, 0], [0.04, 0], [0.04, 0.004], [0.024, 0.006]], 48), aim([x, DIFF.y, DIFF.z], [way, 0, 0]));
  // Bolts round the end cover, and the drain and filler plugs
  for (const [y, z] of [[0.09, 0.05], [0.09, -0.1], [-0.08, 0.05], [-0.08, -0.1], [0.005, 0.064], [0.005, -0.115]]) part.add('zinc', bolt(0.008), aim([CASE.x1 + 0.026, y, z], [1, 0, 0]));
  part.add('zinc', bolt(0.016), aim([0.36, DIFF.y - DIFF.r + 0.004, DIFF.z], [0, -1, 0]));
  part.add('zinc', bolt(0.016), aim([0.47, -0.04, 0.076], [0, 0, 1]));

  // The gear change on top: two levers that the cables pull
  part.add('steeldark', plainCylinder(0.012, 0.03, 24), aim([0.43, 0.134, -0.045], [0, 1, 0]));
  part.add('steeldark', roundBox(0.012, 0.008, 0.07, 0.003), chain(at(0.43, 0.165, -0.065), turn('y', 0.3)));
  part.add('steeldark', roundBox(0.05, 0.008, 0.012, 0.003), chain(at(0.41, 0.152, -0.03)));
  part.add('rubber', lathe([[0, 0], [0.008, 0], [0.008, 0.012], [0, 0.012]], 16), aim([0.43, 0.169, -0.098], [0, 1, 0]));
  part.add('rubber', lathe([[0, 0], [0.008, 0], [0.008, 0.012], [0, 0.012]], 16), aim([0.387, 0.156, -0.03], [0, 1, 0]));
  part.add('steeldark', roundBox(0.06, 0.004, 0.05, 0.002), at(0.42, 0.137, -0.12)); // the cables' bracket
  // The mount on top, and the breather
  part.add('steeldark', roundBox(0.07, 0.014, 0.06, 0.004), at(0.38, 0.135, 0.01));
  part.add('rubber', plainCylinder(0.02, 0.022, 32), aim([0.38, 0.142, 0.01], [0, 1, 0]));
  part.add('steeldark', bolt(0.012), aim([0.38, 0.164, 0.01], [0, 1, 0]));
  part.add('rubber', lathe([[0, 0], [0.006, 0], [0.006, 0.01], [0.009, 0.012], [0.009, 0.016], [0, 0.017]], 16), aim([0.47, 0.115, 0.03], [0, 1, 0]));
  // The speedo drive and its plug
  part.add('plastic', lathe([[0, 0], [0.014, 0], [0.014, 0.016], [0.01, 0.022], [0, 0.022]], 24), aim([0.34, DIFF.y + DIFF.r + 0.012, DIFF.z - 0.01], [0, 1, 0]));
  // The clutch: its fork and the slave cylinder that pushes it
  part.add('steeldark', roundBox(0.012, 0.012, 0.06, 0.003), chain(at(0.272, 0.15, 0.095), turn('x', -0.5)));
  part.add('casting', lathe([[0, 0], [0.015, 0], [0.015, 0.05], [0.011, 0.056], [0, 0.056]], 32), aim([0.24, 0.16, 0.13], [0.6, -0.3, -0.7]));
  part.add('hose', hose([[0.235, 0.165, 0.134], [0.21, 0.19, 0.15], [0.18, 0.2, 0.17]], 0.0045));
  return part;
}

export function starter(model) {
  const part = model.part('starter');
  const y = 0.088, z = -0.156;
  const body = union(0.004,
    cylinder([BELLHOUSING + 0.005, y, z], [BELLHOUSING - 0.02, y, z], 0.05, 0.004), // its flange
    box([BELLHOUSING - 0.004, y, z], [0.006, 0.062, 0.036], 0.006),
  );
  part.cast('casting', body, 0.002);
  part.add('steeldark', lathe([[0, 0], [0.042, 0], [0.043, 0.004], [0.043, 0.07], [0.04, 0.078], [0.03, 0.082], [0, 0.083]], 48), aim([BELLHOUSING - 0.02, y, z], [-1, 0, 0]));
  part.add('steel', lathe([[0, 0], [0.022, 0], [0.023, 0.004], [0.023, 0.07], [0.02, 0.076], [0, 0.077]], 40), aim([BELLHOUSING - 0.02, y + 0.05, z], [-1, 0, 0])); // the solenoid
  part.add('plastic', lathe([[0, 0], [0.012, 0], [0.012, 0.01], [0, 0.01]], 20), aim([BELLHOUSING - 0.098, y + 0.05, z], [-1, 0, 0]));
  part.add('copper', plainCylinder(0.004, 0.014, 12), aim([BELLHOUSING - 0.106, y + 0.056, z], [-1, 0, 0]));
  for (const dz of [-0.03, 0.03]) part.add('zinc', bolt(0.01), aim([BELLHOUSING - 0.012, y - 0.045, z + dz], [-1, 0, 0]));
  return part;
}
