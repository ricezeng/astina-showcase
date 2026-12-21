// Random values that are the same every time, so the land always comes out alike.

/** A number from 0 to 1 for each pair of whole numbers. */
export function hash(x, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth bumps about one unit apart, from -1 to 1. */
export function noise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
}

/** Bumps on bumps: each layer twice as fine and half as tall. About -1 to 1. */
export function fbm(x, z, layers = 4) {
  let sum = 0;
  let size = 0.5;
  for (let i = 0; i < layers; i++) {
    sum += size * noise(x + i * 17.3, z - i * 9.1);
    x *= 2.03;
    z *= 2.03;
    size *= 0.5;
  }
  return sum;
}

/** A source of random numbers from 0 to 1 that starts from a seed. */
export function random(seed) {
  let value = seed % 2147483647 || 1;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

export const smoothstep = (edge0, edge1, x) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
