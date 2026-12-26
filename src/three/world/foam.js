import { DataTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three';
import { random } from './noise.js';

const TURN = 2 * Math.PI;

// The sea's foam and the light on its bottom, as one tile that repeats. Made here, so there is
// nothing to download.

/**
 * A tile of size pixels. Red: foam, white threads of bubbles round dark holes of all sizes.
 * Green: the same, finer. Blue: the bright net that sunlight makes on a shallow bottom, focused
 * by the waves.
 */
export function foamTile(size = 256) {
  const next = random(4242);
  const lace = layered(size, next, [[6, 0.45], [13, 0.35], [27, 0.2]], 0.16);
  const fine = layered(size, next, [[22, 0.5], [41, 0.3], [70, 0.2]], 0.2);
  const net = new Float32Array(size * size);
  const { borders } = cells(size, 9, next);
  for (let k = 0; k < net.length; k++) net[k] = Math.max(0, 1 - borders[k] / 0.045) ** 1.5;
  const data = new Uint8Array(size * size * 4);
  for (let k = 0; k < size * size; k++) {
    data[k * 4] = Math.round(255 * lace[k]);
    data[k * 4 + 1] = Math.round(255 * fine[k]);
    data[k * 4 + 2] = Math.round(255 * net[k]);
    data[k * 4 + 3] = 255;
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = NoColorSpace;
  texture.name = 'foam';
  texture.needsUpdate = true;
  return texture;
}

/**
 * Foam: threads along the borders of cells of several sizes, bent so that no two holes are alike;
 * each layer a share of the whole, normalised from 0 to 1.
 */
function layered(size, next, layers, width) {
  const sum = new Float32Array(size * size);
  for (const [count, share] of layers) {
    const { borders, near } = cells(size, count, next, 0.35 / count);
    const cell = 1 / count;
    for (let k = 0; k < sum.length; k++) {
      // Bright along the borders, and dim in the holes, darker the further into one.
      const thread = Math.max(0, 1 - borders[k] / (width * cell)) ** 1.5;
      sum[k] += share * (0.75 * thread + 0.25 * Math.min(1, near[k] / (0.6 * cell)));
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of sum) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  for (let k = 0; k < sum.length; k++) sum[k] = (sum[k] - lo) / (hi - lo);
  return sum;
}

/**
 * Cells round random points, count across, wrapping round the tile, their borders bent by up to
 * bend. For each pixel, as a share of the tile: how far it is from the border between the nearest
 * two points, and from the nearest.
 */
function cells(size, count, next, bend = 0) {
  const [a, b, c, d] = [next(), next(), next(), next()].map((r) => r * TURN);
  const points = new Float64Array(count * count * 2);
  for (let k = 0; k < count * count; k++) {
    points[k * 2] = ((k % count) + 0.1 + 0.8 * next()) / count;
    points[k * 2 + 1] = (Math.floor(k / count) + 0.1 + 0.8 * next()) / count;
  }
  // The bends are waves that fit the tile a whole number of times, so that it still wraps round:
  // along u, sin(TURN (2y + x) + a) + sin(TURN 5y + b) / 2; along v, sin(TURN (2x - y) + c) +
  // sin(TURN 5x + d) / 2; worked out from a few sines along each side.
  const side = (f) => Float64Array.from({ length: size }, (_, i) => f((i + 0.5) / size));
  const [sx, cx, s2x, c2x, s5x] = [side((t) => Math.sin(TURN * t)), side((t) => Math.cos(TURN * t)), side((t) => Math.sin(TURN * 2 * t + c)), side((t) => Math.cos(TURN * 2 * t + c)), side((t) => Math.sin(TURN * 5 * t + d))];
  const [sy, cy, s2y, c2y, s5y] = [side((t) => Math.sin(TURN * t)), side((t) => Math.cos(TURN * t)), side((t) => Math.sin(TURN * 2 * t + a)), side((t) => Math.cos(TURN * 2 * t + a)), side((t) => Math.sin(TURN * 5 * t + b))];
  const borders = new Float32Array(size * size);
  const near = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const y0 = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const x0 = (x + 0.5) / size;
      let u = x0 + bend * (s2y[y] * cx[x] + c2y[y] * sx[x] + 0.5 * s5y[y]);
      let v = y0 + bend * (s2x[x] * cy[y] - c2x[x] * sy[y] + 0.5 * s5x[x]);
      u -= Math.floor(u);
      v -= Math.floor(v);
      const ci = Math.floor(u * count);
      const cj = Math.floor(v * count);
      let first = Infinity; // squared, until the end
      let second = Infinity;
      for (let dj = -1; dj <= 1; dj++) {
        const j = cj + dj < 0 ? cj + dj + count : cj + dj >= count ? cj + dj - count : cj + dj;
        for (let di = -1; di <= 1; di++) {
          const i = ci + di < 0 ? ci + di + count : ci + di >= count ? ci + di - count : ci + di;
          const k = (j * count + i) * 2;
          let dx = u - points[k];
          let dy = v - points[k + 1];
          if (dx > 0.5) dx -= 1;
          else if (dx < -0.5) dx += 1;
          if (dy > 0.5) dy -= 1;
          else if (dy < -0.5) dy += 1;
          const d = dx * dx + dy * dy;
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) second = d;
        }
      }
      first = Math.sqrt(first);
      borders[y * size + x] = (Math.sqrt(second) - first) / 2;
      near[y * size + x] = first;
    }
  }
  return { borders, near };
}
