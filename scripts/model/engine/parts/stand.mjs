// What the engine stands on: a low steel dolly on four castors, with three posts that carry it on
// rubber pads, under the sump and under the differential.

import { aim, at, bolt, chain, cylinder, lathe, roundBox, turn } from '../kit.mjs';
import { BLOCK, LIFT, PAN } from '../dims.mjs';
import { DIFF } from './gearbox.mjs';

const GROUND = -LIFT[1];
const TUBE = 0.04;
const FRAME = { x0: -0.31, x1: 0.62, z0: -0.32, z1: 0.24, y: GROUND + 0.078 };

export function stand(model) {
  const part = model.part('stand', null, { extras: { fixed: true } }); // it stays put while the engine rocks on its pads
  const { x0, x1, z0, z1, y } = FRAME;
  const beam = (a, b) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const m = aim(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    part.add('stand', roundBox(TUBE, length, TUBE, 0.004, 0.04).translate(0, length / 2, 0), m);
  };
  // The frame
  beam([x0, y, z0 + TUBE / 2], [x1, y, z0 + TUBE / 2]);
  beam([x0, y, z1 - TUBE / 2], [x1, y, z1 - TUBE / 2]);
  beam([x0 + TUBE / 2, y, z0 + TUBE], [x0 + TUBE / 2, y, z1 - TUBE]);
  beam([x1 - TUBE / 2, y, z0 + TUBE], [x1 - TUBE / 2, y, z1 - TUBE]);
  // Three cross beams, each with a post and a pad on top
  const pads = [
    [-0.1, PAN.bottom, 0],
    [0.15, BLOCK.bottom - 0.058, 0],
    [0.33, DIFF.y - DIFF.r, DIFF.z],
  ];
  for (const [x, top, z] of pads) {
    beam([x, y, z0 + TUBE], [x, y, z1 - TUBE]);
    const foot = y + TUBE / 2;
    beam([x, foot, z], [x, top - 0.03, z]);
    part.add('stand', roundBox(0.1, 0.006, 0.08, 0.002), at(x, top - 0.027, z));
    part.add('rubber', roundBox(0.09, 0.024, 0.07, 0.006), at(x, top - 0.012, z));
    // Gussets where the post meets the beam
    for (const s of [1, -1]) part.add('stand', roundBox(0.004, 0.05, 0.05, 0.001), chain(at(x, foot + 0.022, z + s * 0.035), turn('x', s * 0.785)));
  }
  // Castors at the corners
  for (const cx of [x0 + 0.04, x1 - 0.04]) {
    for (const cz of [z0 + 0.04, z1 - 0.04]) {
      const top = y - TUBE / 2;
      part.add('stand', roundBox(0.075, 0.004, 0.075, 0.001), at(cx, top - 0.002, cz));
      for (const [dx, dz] of [[0.028, 0.028], [-0.028, 0.028], [0.028, -0.028], [-0.028, -0.028]]) part.add('zinc', bolt(0.006), at(cx + dx, top, cz + dz));
      part.add('zinc', cylinder(0.022, 0.008, 32), at(cx, top - 0.012, cz));
      for (const s of [1, -1]) part.add('zinc', roundBox(0.004, 0.045, 0.03, 0.001), at(cx + s * 0.016, top - 0.034, cz - 0.008));
      part.add('castor', lathe([[0.006, -0.012], [0.026, -0.012], [0.03, -0.008], [0.031, 0], [0.03, 0.008], [0.026, 0.012], [0.006, 0.012]], 40), aim([cx, GROUND + 0.031, cz - 0.012], [1, 0, 0]));
      part.add('steel', cylinder(0.005, 0.04, 16), aim([cx - 0.02, GROUND + 0.031, cz - 0.012], [1, 0, 0]));
    }
  }
  return part;
}
