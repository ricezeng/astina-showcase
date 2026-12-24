// The intake, as in the photos: four cast runners that loop up from the head and back down into
// the plenum behind, the throttle body at the gearbox end, and the fuel rail and injectors below.

import { box, cylinder, rod, subtract, union, pipe } from '../sdf.mjs';
import { aim, at, bolt, chain, clamp, cylinder as plainCylinder, hose, lathe, nut, roundBox, tube, turn } from '../kit.mjs';
import { APART, CYLINDERS, HEAD, PORTS } from '../dims.mjs';

const PLENUM = { y: 0.3, z: -0.258 };
const THROTTLE = { x0: 0.236, x1: 0.29, y: 0.318, z: -0.246, r: 0.0265 };

export function intake(model) {
  const part = model.part('intake', null, { extras: { apart: APART.intake } });
  const face = -HEAD.z;
  const runners = CYLINDERS.map((x) => pipe([
    [x, PORTS.y, face - 0.004],
    [x, PORTS.y + 0.012, face - 0.024],
    [x, 0.31, face - 0.04],
    [x, 0.356, face - 0.054],
    [x, 0.382, face - 0.078],
    [x, 0.381, face - 0.108],
    [x, 0.36, face - 0.132],
    [x, 0.33, face - 0.142],
  ], [0.0195, 0.02, 0.0205, 0.021, 0.021, 0.021, 0.0215, 0.022]));
  const casting = subtract(0.002,
    union(0.009,
      box([0, PORTS.y, face - 0.0055], [0.207, 0.027, 0.0055], 0.003), // the flange on the head
      ...CYLINDERS.map((x) => box([x, PORTS.y, face - 0.012], [0.03, 0.026, 0.008], 0.008)),
      ...runners,
      box([0.004, PLENUM.y, PLENUM.z], [0.21, 0.04, 0.038], 0.028), // the plenum
      rod([0.205, PLENUM.y + 0.012, PLENUM.z + 0.006], [THROTTLE.x0 + 0.004, THROTTLE.y, THROTTLE.z], 0.033), // its neck to the throttle body
      // Ribs under the runners and a bracket down to the block
      ...CYLINDERS.map((x) => box([x + 0.046, 0.3, face - 0.1], [0.003, 0.03, 0.04], 0.002)).slice(0, 3),
      box([-0.12, PLENUM.y - 0.06, PLENUM.z + 0.03], [0.012, 0.03, 0.008], 0.004),
      // Vacuum nipples on top of the plenum
      rod([0.12, PLENUM.y + 0.03, PLENUM.z - 0.01], [0.12, PLENUM.y + 0.055, PLENUM.z - 0.016], 0.006),
      rod([0.16, PLENUM.y + 0.03, PLENUM.z + 0.012], [0.165, PLENUM.y + 0.052, PLENUM.z + 0.012], 0.0075),
      rod([-0.06, PLENUM.y + 0.03, PLENUM.z - 0.016], [-0.06, PLENUM.y + 0.05, PLENUM.z - 0.022], 0.005),
      // The throttle body
      cylinder([THROTTLE.x0, THROTTLE.y, THROTTLE.z], [THROTTLE.x1, THROTTLE.y, THROTTLE.z], THROTTLE.r + 0.0075, 0.003),
      box([THROTTLE.x0 + 0.004, THROTTLE.y, THROTTLE.z], [0.004, 0.04, 0.04], 0.004), // its flange
      box([THROTTLE.x0 + 0.026, THROTTLE.y + 0.03, THROTTLE.z - 0.014], [0.016, 0.012, 0.016], 0.004), // the idle valve's seat
      cylinder([THROTTLE.x0 + 0.03, THROTTLE.y, THROTTLE.z + 0.03], [THROTTLE.x0 + 0.03, THROTTLE.y, THROTTLE.z - 0.04], 0.008, 0.002), // the throttle shaft's bosses
    ),
    cylinder([THROTTLE.x0 + 0.012, THROTTLE.y, THROTTLE.z], [THROTTLE.x1 + 0.02, THROTTLE.y, THROTTLE.z], THROTTLE.r, 0.002), // its bore, open at the end
    rod([0.12, PLENUM.y + 0.03, PLENUM.z - 0.01], [0.12, PLENUM.y + 0.07, PLENUM.z - 0.018], 0.0025),
    rod([0.16, PLENUM.y + 0.03, PLENUM.z + 0.012], [0.166, PLENUM.y + 0.07, PLENUM.z + 0.012], 0.0035),
  );
  part.cast('casting', casting, 0.002);

  // Nuts along the flange, between the runners
  for (const x of [-0.19, -0.092, 0, 0.092, 0.19]) for (const y of [PORTS.y - 0.02, PORTS.y + 0.02]) part.add('zinc', nut(0.008), aim([x, y, face - 0.011], [0, 0, -1]));
  for (const x of [-0.12]) part.add('zinc', bolt(0.008), aim([x, PLENUM.y - 0.085, PLENUM.z + 0.038], [0, 0, 1]));

  throttle(part);
  fuel(part, face);

  // The breather hose from the cam cover to the plenum, and the brake booster's vacuum hose
  part.add('hose', hose([[0.17, 0.363, -0.13], [0.172, 0.368, -0.165], [0.172, 0.36, -0.21], [0.166, PLENUM.y + 0.05, PLENUM.z + 0.012]], 0.0078));
  part.add('zinc', clamp(0.0078, 0.006), aim([0.17, 0.3635, -0.14], [0, 0.1, -1]));
  part.add('hose', hose([[0.12, PLENUM.y + 0.05, PLENUM.z - 0.017], [0.122, PLENUM.y + 0.075, PLENUM.z - 0.035], [0.15, PLENUM.y + 0.08, PLENUM.z - 0.06], [0.2, PLENUM.y + 0.074, PLENUM.z - 0.07]], 0.0085));
  part.add('zinc', clamp(0.0085, 0.007), aim([0.121, PLENUM.y + 0.058, PLENUM.z - 0.022], [0.05, 1, -0.5]));
  // A thin vacuum line with the green fitting from the photos
  const green = [-0.06, PLENUM.y + 0.062, PLENUM.z - 0.03];
  part.add('hose', hose([[-0.06, PLENUM.y + 0.048, PLENUM.z - 0.021], [-0.06, PLENUM.y + 0.058, PLENUM.z - 0.026], green], 0.0042));
  part.add('green', lathe([[0, 0], [0.0062, 0], [0.0062, 0.012], [0.004, 0.016], [0, 0.016]], 20), aim(green, [0, 0.5, -1]));
  part.add('plastic', tube([[green[0], green[1] + 0.006, green[2] - 0.012], [-0.05, PLENUM.y + 0.075, PLENUM.z - 0.06], [-0.01, PLENUM.y + 0.08, PLENUM.z - 0.075], [0.06, PLENUM.y + 0.078, PLENUM.z - 0.072]], 0.0028, { radial: 10 }));
  return part;
}

/** The throttle: its butterfly in the open bore, the cable pulley and spring, the sensor and the idle valve. */
function throttle(part) {
  const { x0, x1, y, z, r } = THROTTLE;
  // The butterfly, nearly shut, and its shaft
  part.add('steel', plainCylinder(r - 0.0006, 0.0016, 48), chain(at(x0 + 0.03, y, z), turn('z', Math.PI / 2 - 0.25)));
  part.add('steel', plainCylinder(0.003, 2 * r, 12), chain(at(x0 + 0.03, y, z - r), turn('x', Math.PI / 2)));
  // The cable pulley on the front side, with its return spring
  const sector = lathe([[0, 0], [0.026, 0], [0.026, 0.002], [0.024, 0.0035], [0.026, 0.005], [0.026, 0.007], [0, 0.007]], 48);
  part.add('steeldark', sector, aim([x0 + 0.03, y, z + 0.038], [0, 0, 1]));
  part.add('spring', tube(Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2 * 3;
    return [x0 + 0.03 + Math.cos(a) * 0.012, y + Math.sin(a) * 0.012, z + 0.032 + (i / 40) * 0.008];
  }), 0.0012, { radial: 6, step: 0.002 }));
  // The throttle position sensor on the back side
  part.add('plastic', roundBox(0.034, 0.03, 0.014, 0.004), at(x0 + 0.03, y + 0.002, z - 0.047));
  part.add('plastic', roundBox(0.016, 0.012, 0.016, 0.002), at(x0 + 0.03, y + 0.024, z - 0.05));
  for (const s of [1, -1]) part.add('zinc', bolt(0.004), aim([x0 + 0.03 + s * 0.012, y - 0.01, z - 0.054], [0, 0, -1]));
  // The idle air valve
  part.add('plastic', roundBox(0.03, 0.022, 0.026, 0.004), at(x0 + 0.026, y + 0.052, z - 0.014));
  part.add('plastic', roundBox(0.012, 0.014, 0.018, 0.002), at(x0 + 0.046, y + 0.056, z - 0.014));
  // Bolts on the flange, and the rim of the open bore
  for (const [dy, dz] of [[0.032, 0.032], [-0.032, 0.032], [0.032, -0.032], [-0.032, -0.032]]) part.add('zinc', bolt(0.006), aim([x0 + 0.008, y + dy, z + dz], [1, 0, 0]));
  part.add('steel', lathe([[r, 0], [r + 0.0075, 0], [r + 0.0075, 0.0015], [r, 0.0015]], 64), aim([x1, y, z], [1, 0, 0]));
}

/** The fuel rail under the runners, with the four injectors and their plugs. */
function fuel(part, face) {
  const y = 0.232, z = face - 0.036;
  part.add('steel', tube([[-0.2, y, z], [0.24, y, z]], 0.0085, { radial: 16 }));
  for (const x of CYLINDERS) {
    part.add('plastic', lathe([[0, 0], [0.0075, 0], [0.0075, 0.03], [0.0095, 0.034], [0.0095, 0.046], [0, 0.046]], 24), aim([x + 0.012, y - 0.004, z + 0.012], [0.05, 0.62, 0.78]));
    part.add('plastic', roundBox(0.018, 0.012, 0.014, 0.002), at(x + 0.012, y + 0.006, z - 0.012));
    part.add('wire', hose([[x + 0.012, y + 0.008, z - 0.019], [x + 0.016, y + 0.004, z - 0.03], [x + 0.03, y - 0.004, z - 0.034]], 0.0028));
  }
  // The pressure regulator at the end, and the fuel lines that leave it
  part.add('steel', lathe([[0, 0], [0.016, 0], [0.016, 0.026], [0.01, 0.034], [0, 0.034]], 32), aim([0.24, y, z], [1, 0.2, 0]));
  part.add('hose', hose([[0.27, y + 0.006, z], [0.29, y + 0.004, z - 0.02], [0.3, y - 0.02, z - 0.05]], 0.0055));
  part.add('hose', hose([[-0.2, y, z], [-0.215, y + 0.006, z - 0.02], [-0.22, y + 0.03, z - 0.06]], 0.0055));
  // The loom that carries the injector wires, in black split tube
  part.add('tape', hose([[-0.2, y - 0.004, z - 0.034], [-0.05, y - 0.006, z - 0.035], [0.1, y - 0.006, z - 0.035], [0.22, y - 0.002, z - 0.04], [0.26, y + 0.02, z - 0.06]], 0.0072, { ribs: 0.004, depth: 0.1 }));
}
