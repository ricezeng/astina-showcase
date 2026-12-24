import { fbm, smoothstep } from './noise.js';

// The escarpment behind the coast: a wooded slope that climbs about 170 m from its foot, then
// cliffs about 60 m tall to the forest on top. At its north and south ends, where the roads climb
// it, the cliffs give way to a long, steep ramp. Plain numbers only.

export const SLOPE = 170; // metres the wooded slope climbs
export const CAP = 60; // and the cliffs, or the ramp, above it

/** The escarpment's foot and its edge, where the cliffs at its top end: x for each z. */
export function escarpment(z) {
  const foot = -650 + 40 * Math.sin(z / 300) + 25 * Math.sin(z / 111 + 2);
  return { foot, edge: foot - 690 + 30 * Math.sin(z / 250 + 0.5) };
}

/** How wide the rise to the top is: a cliff along the middle, a ramp at the ends. */
function capWidth(z) {
  return 36 + 380 * (1 - smoothstep(-1010, -900, z)) + 380 * smoothstep(880, 990, z);
}

/** How much the escarpment adds to the height at (x, z): its slope, the cliffs or ramp at its top, the forest on top, and ranges far beyond. */
export function rise(x, z) {
  const { foot, edge } = escarpment(z);
  const west = foot - x;
  if (west <= 0) return 0;
  const wide = foot - edge;
  const s = Math.min(west / wide, 1);
  const slope = SLOPE * s ** 1.35 * smoothstep(0, 90, west);
  const gullies = 10 * fbm(x / 170 + 4.2, z / 170) * smoothstep(0, 160, west) * (1 - smoothstep(wide - 90, wide - 10, west));
  const cap = CAP * smoothstep(wide - 6 - capWidth(z), wide - 6, west);
  const beyond = west - wide;
  const top = beyond > 0 ? 11 * fbm(x / 420, z / 420) * smoothstep(0, 250, beyond) + 0.012 * beyond + 170 * smoothstep(900, 3600, beyond) * (0.6 + 0.4 * fbm(x / 900, z / 900)) : 0;
  return slope + gullies + cap + top;
}

/** x on the line z where the escarpment has risen this much: for placing the roads' hairpins. */
export function climbX(z, height) {
  const { foot, edge } = escarpment(z);
  let low = foot; // risen too little
  let high = edge - 40; // too much
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (rise(middle, z) < height) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
