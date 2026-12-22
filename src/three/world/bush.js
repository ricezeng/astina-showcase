import { DataTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three';
import { random } from './noise.js';

// Bush seen from above: the lumpy crowns of shrubs and small trees packed together, with dark
// gaps between them, as one tile that repeats. Made here, so there is nothing to download.

/**
 * A tile of size pixels with crowns across it. Red and green: which way the leaves face, as in a
 * relief picture (green pointing up the picture). Blue: how much light gets in, low in the gaps
 * and the hollows. Alpha: each crown's own shade of green.
 */
export function bushTile(size = 256, crowns = 10) {
  const next = random(5151);
  const cell = size / crowns;
  const centres = [];
  for (let j = 0; j < crowns; j++) {
    for (let i = 0; i < crowns; i++) centres.push({ x: (i + 0.1 + 0.8 * next()) * cell, y: (j + 0.1 + 0.8 * next()) * cell, r: cell * (0.55 + 0.45 * next()), shade: next() });
  }
  // Clumps of leaves on each crown: bumps that repeat with the tile.
  const lumps = new Float32Array(size * size);
  for (const [scale, share] of [[16, 0.6], [8, 0.3], [4, 0.1]]) {
    const n = size / scale;
    const grid = Float32Array.from({ length: n * n }, () => next());
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = x / scale;
        const fy = y / scale;
        const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
        const [tx, ty] = [fx - ix, fy - iy].map((t) => t * t * (3 - 2 * t));
        const at = (a, b) => grid[((iy + b) % n) * n + ((ix + a) % n)];
        lumps[y * size + x] += share * ((at(0, 0) * (1 - tx) + at(1, 0) * tx) * (1 - ty) + (at(0, 1) * (1 - tx) + at(1, 1) * tx) * ty);
      }
    }
  }
  const height = new Float32Array(size * size);
  const shade = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ci = Math.floor(x / cell);
      const cj = Math.floor(y / cell);
      let top = 0;
      let own = 0;
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          const c = centres[((cj + dj + crowns) % crowns) * crowns + ((ci + di + crowns) % crowns)];
          let dx = x + 0.5 - c.x;
          let dy = y + 0.5 - c.y;
          dx -= Math.round(dx / size) * size; // the tile wraps round
          dy -= Math.round(dy / size) * size;
          const d = Math.hypot(dx, dy) / c.r;
          if (d >= 1) continue;
          const h = c.r * (0.55 * Math.sqrt(1 - d * d) + 0.35 * lumps[y * size + x] * (1 - d * d)) * (0.8 + 0.4 * c.shade);
          if (h > top) [top, own] = [h, c.shade];
        }
      }
      height[y * size + x] = top;
      shade[y * size + x] = own;
    }
  }
  // How open each point is: lower than the crowns round it is darker.
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  const reach = Math.round(cell * 0.6);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let around = 0;
      for (const [dx, dy] of [[reach, 0], [-reach, 0], [0, reach], [0, -reach], [reach, reach], [-reach, -reach], [reach, -reach], [-reach, reach]]) around += at(x + dx, y + dy);
      const h = at(x, y);
      const open = h <= 0 ? 0.08 : Math.min(1, Math.max(0.15, 0.75 + (h - around / 8) / (cell * 0.5)));
      const across = (at(x - 1, y) - at(x + 1, y)) / 2;
      const down = (at(x, y - 1) - at(x, y + 1)) / 2;
      const length = Math.hypot(across, down, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((across / length + 1) * 127.5);
      data[i + 1] = Math.round((-down / length + 1) * 127.5);
      data[i + 2] = Math.round(open * 255);
      data[i + 3] = Math.round(shade[y * size + x] * 255);
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  Object.assign(texture, { colorSpace: NoColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return texture;
}
