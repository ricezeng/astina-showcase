// Turns a 360° photo with its full range of light (a Radiance .hdr file) into the place the
// car stands in. Used by scripts/media.mjs. src/three/place.js puts the pieces back together.
//
// Directions are degrees from the left edge of the photo: 0 at the left, 180 in the middle.
// Heights are degrees above the horizon, so the ground is below 0. Distances are metres.

import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const VIEW = 4096; // width of the picture all round
const PHONE_VIEW = 2560;
const GROUND = { size: 16, pixels: 2048 }; // the ground round the car, seen from above
const GRAIN = { size: 1.25, pixels: 1024, overlap: 0.16 }; // a small piece of it, close up
const LIGHTS = 128;

/**
 * height: how high the camera stood. brightest: light above this is cut, 1 being white paper. The
 * sun is taken out before that, see takeSun().
 * tidy: things to paint out, in this order. area is the outline as [direction, height] points,
 * and from is how far to the side (and up) to copy the filling from. The copy is matched to what
 * is around it, unless match is false.
 * edge: how far the flat ground reaches and how far away the things behind it are, as
 * [direction, distance, distance] all the way round. A third number is how high the land has risen
 * at that second distance, where long grass or a bank begins at the edge.
 * front: one thing that stands nearer than the rest, such as a tree. See cutOut().
 * grain: the middle of a clean piece of ground near the camera, as [x, z].
 */
export async function processPlace(job, source, out) {
  const { height = 1.6, brightest = 300, tidy = [], edge = [[0, 40, 40]], front = null, grain = [0, 0] } = job;
  const photo = readHdr(await readFile(source));
  const sun = takeSun(photo);
  photo.brightest = brightest;
  for (const step of tidy) paintOut(photo, step);

  const view = scaled(photo, VIEW);
  const { colour, gain, range } = split(view);
  const picture = sharp(colour, { raw: { width: view.width, height: view.height, channels: 3 } });
  await picture.clone().webp({ quality: 78, effort: 6, smartSubsample: true }).toFile(`${out}.webp`);
  await picture.clone().resize(PHONE_VIEW).webp({ quality: 74, effort: 6, smartSubsample: true }).toFile(`${out}-phone.webp`);
  await sharp(gain, { raw: { width: view.width, height: view.height, channels: 1 } }).resize(1024).webp({ lossless: true }).toFile(`${out}-gain.webp`);

  const ground = fromAbove(photo, height);
  await sharp(ground.pixels, { raw: { width: GROUND.pixels, height: GROUND.pixels, channels: 3 } }).webp({ quality: 62, effort: 6 }).toFile(`${out}-ground.webp`);
  await sharp(closeUp(photo, height, grain), { raw: { width: GRAIN.pixels, height: GRAIN.pixels, channels: 3 } }).webp({ quality: 55, effort: 6 }).toFile(`${out}-grain.webp`);

  const cells = cellsOf(photo);
  const settings = { height, range, ground: { size: GROUND.size, white: ground.white }, grain: GRAIN.size, edge, sun: sun && { ...sun, share: shareOf(sun, cells) }, lights: lightsOf(cells), daylight: daylightOf(cells) };
  if (front) settings.front = await cutOut(view, gain, range, front, out);
  await writeFile(`${out}.json`, `${JSON.stringify(settings)}\n`);
  return ['.webp', '-phone.webp', '-gain.webp', '-ground.webp', '-grain.webp', ...(front ? ['-behind.webp', '-shape.webp'] : []), '.json'];
}

// ---------------------------------------------------------------- painting things out

/** Is a point inside an outline? */
function inside(outline, x, y) {
  let result = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [[ax, ay], [bx, by]] = [outline[i], outline[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) result = !result;
  }
  return result;
}

/**
 * Fills an area of the photo with a copy of what is beside it. The copy is made lighter or
 * darker, more in some places than in others, so that it meets its new surroundings along the
 * edge. Where it meets something quite different, such as grass a bush, it stays as it is.
 */
function paintOut(photo, { area, from: [aside, up = 0], match = true }) {
  const k = photo.width / 360;
  const outline = area.map(([way, high]) => [way * k, (90 - high) * k]);
  const [left, top] = [0, 1].map((c) => Math.floor(Math.min(...outline.map((p) => p[c]))) - 2);
  const [right, bottom] = [0, 1].map((c) => Math.ceil(Math.max(...outline.map((p) => p[c]))) + 3);
  const [w, h] = [right - left, bottom - top];
  const [dx, dy] = [Math.round(aside * k), Math.round(-up * k)];
  const hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) hole[y * w + x] = inside(outline, x + left + 0.5, y + top + 0.5) ? 1 : 0;
  // Where to copy a point from. Next to a hole wider than the step to the side there is only a
  // narrow strip, which then runs back and forth, so that it has no seams.
  const wide = dx && w - 5 > Math.abs(dx);
  const start = dx < 0 ? 2 : w - 3;
  const source = (x, y) => {
    if (!wide) return [x + left + dx, y + top + dy];
    const along = Math.abs(x - start) % (2 * Math.abs(dx));
    const to = start + Math.sign(dx) * Math.min(along, 2 * Math.abs(dx) - along);
    return [to + left, y + top + Math.round(((to - x) / dx) * dy)];
  };

  // How far each point is from the edge, for a soft join.
  const deep = Float32Array.from(hole, (v) => (v ? 99 : 0));
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) deep[y * w + x] = Math.min(deep[y * w + x], deep[y * w + x - 1] + 1, deep[(y - 1) * w + x] + 1);
  for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) deep[y * w + x] = Math.min(deep[y * w + x], deep[y * w + x + 1] + 1, deep[(y + 1) * w + x] + 1);

  const near = (x, y) => {
    const sum = [0, 0, 0];
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) photo.add(sum, x + u, y + v, 1 / 49);
    return sum;
  };
  // The difference along the edge spreads evenly over the inside.
  const change = [0, 1, 2].map(() => new Float32Array(w * h));
  const counts = Uint8Array.from(hole);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (hole[i] || !match || !(hole[i - 1] || hole[i + 1] || hole[i - w] || hole[i + w])) continue;
      const here = near(x + left, y + top);
      const there = near(...source(x, y));
      const difference = here.map((v, c) => Math.log((v + 0.01) / (there[c] + 0.01)));
      if (Math.abs(difference[1]) > 0.45) continue;
      counts[i] = 1;
      difference.forEach((v, c) => (change[c][i] = v));
    }
  }
  if (match) for (const field of change) spread(field, hole, counts, w, h);
  const filled = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!hole[i]) continue;
      const share = Math.min(1, deep[i] / 8);
      const here = [0, 0, 0];
      const copy = [0, 0, 0];
      photo.add(here, x + left, y + top, 1);
      photo.add(copy, ...source(x, y), 1);
      filled.push([x + left, y + top, copy.map((v, c) => here[c] + (v * Math.exp(change[c][i]) - here[c]) * share)]);
    }
  }
  for (const [x, y, light] of filled) photo.set(x, y, light);
}

/** Spreads the values along the edge of a hole evenly over its inside: first roughly, then finer. counts: where there is a value or a hole. */
function spread(field, hole, counts, w, h) {
  if (Math.min(w, h) > 12) {
    const [cw, ch] = [Math.ceil(w / 2) + 2, Math.ceil(h / 2) + 2];
    const [rough, sums, wanted] = [new Float32Array(cw * ch), new Uint8Array(cw * ch), new Uint8Array(cw * ch)];
    const cell = (x, y) => ((y >> 1) + 1) * cw + (x >> 1) + 1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (hole[i]) wanted[cell(x, y)] = 1;
        else if (counts[i]) {
          rough[cell(x, y)] += field[i];
          sums[cell(x, y)]++;
        }
      }
    }
    for (let i = 0; i < rough.length; i++) {
      if (sums[i]) [rough[i], wanted[i]] = [rough[i] / sums[i], 0];
    }
    spread(rough, wanted, Uint8Array.from(wanted, (v, i) => (v || sums[i] ? 1 : 0)), cw, ch);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hole[y * w + x]) field[y * w + x] = rough[cell(x, y)];
  }
  for (let round = 0; round < 40; round++) {
    for (let odd = 0; odd < 2; odd++) {
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1 + ((y + odd) % 2); x < w - 1; x += 2) {
          const i = y * w + x;
          if (!hole[i]) continue;
          const beside = counts[i - 1] + counts[i + 1] + counts[i - w] + counts[i + w];
          const sum = counts[i - 1] * field[i - 1] + counts[i + 1] * field[i + 1] + counts[i - w] * field[i - w] + counts[i + w] * field[i + w];
          if (beside) field[i] += 1.5 * (sum / beside - field[i]);
        }
      }
    }
  }
}

// ---------------------------------------------------------------- the view all round

/** The photo at a smaller size, averaged as light. */
export function scaled(photo, width) {
  const step = photo.width / width;
  const height = photo.height / step;
  const data = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0];
      let count = 0;
      for (let v = Math.floor(y * step); v < (y + 1) * step; v++) {
        for (let u = Math.floor(x * step); u < (x + 1) * step; u++, count++) photo.add(sum, u, v, 1);
      }
      for (let c = 0; c < 3; c++) data[(y * width + x) * 3 + c] = sum[c] / count;
    }
  }
  return { width, height, data };
}

/**
 * Two pictures: the colours, and a map of how many stops brighter each point really is.
 * Both are small, while the light keeps its full range. The map is soft, so the colours
 * have no edges of their own and survive compression.
 */
export function split({ width, height, data }) {
  const need = new Float32Array(width * height).map((_, i) => Math.log2(Math.max(1, data[i * 3], data[i * 3 + 1], data[i * 3 + 2])));
  const stops = around(around(need, width, height, 6, 'max'), width, height, 5, 'mean');
  const range = Math.max(0.1, Math.ceil(stops.reduce((top, v) => Math.max(top, v), 0) * 10) / 10);
  const colour = Buffer.alloc(width * height * 3);
  const gain = Buffer.alloc(width * height);
  for (let i = 0; i < width * height; i++) {
    gain[i] = Math.min(255, Math.ceil((stops[i] / range) * 255));
    const scale = 2 ** ((gain[i] / 255) * range);
    for (let c = 0; c < 3; c++) colour[i * 3 + c] = srgb(data[i * 3 + c] / scale);
  }
  return { colour, gain, range };
}

/** Largest or average value within radius, wrapping round left and right as a panorama does. */
function around(values, width, height, radius, kind) {
  const pass = (input, horizontal) => {
    const result = new Float32Array(input.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let best = kind === 'max' ? -Infinity : 0;
        for (let d = -radius; d <= radius; d++) {
          const v = horizontal ? input[y * width + ((x + d + width) % width)] : input[Math.min(height - 1, Math.max(0, y + d)) * width + x];
          best = kind === 'max' ? Math.max(best, v) : best + v;
        }
        result[y * width + x] = kind === 'max' ? best : best / (radius * 2 + 1);
      }
    }
    return result;
  };
  return pass(pass(values, true), false);
}

// ---------------------------------------------------------------- the ground

/** The flat ground seen from straight above. */
function fromAbove(photo, height) {
  const { size, pixels: n } = GROUND;
  const data = new Float32Array(n * n * 3);
  const SUB = 4;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const sum = [0, 0, 0];
      for (let s = 0; s < SUB * SUB; s++) {
        const x = ((i + ((s % SUB) + 0.5) / SUB) / n - 0.5) * size;
        const z = ((j + (Math.floor(s / SUB) + 0.5) / SUB) / n - 0.5) * size;
        photo.sample(sum, Math.atan2(z, x) / (2 * Math.PI) + 0.5, Math.atan2(height, Math.hypot(x, z)) / Math.PI + 0.5, 1 / (SUB * SUB));
      }
      data.set(sum, (j * n + i) * 3);
    }
  }
  const white = Number((data.toSorted()[Math.floor(data.length * 0.9995)] * 1.05).toFixed(4));
  return { white, pixels: Buffer.from(Uint8Array.from(data, (v) => srgb(v / white))) };
}

/**
 * A small piece of the ground as a pattern that repeats without a seam. It only holds what is
 * finer than the view from above: how much lighter or darker each point is than its
 * surroundings, as a square root (half grey is no change), so one light stone stays in range.
 */
function closeUp(photo, height, [cx, cz]) {
  const { size, pixels: n, overlap } = GRAIN;
  const more = Math.round(n * overlap);
  const m = n + more;
  const step = size / n;
  const piece = [0, 1, 2].map(() => new Float32Array(m * m));
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < m; i++) {
      const [x, z] = [cx + (i - m / 2) * step, cz + (j - m / 2) * step];
      const sum = [0, 0, 0];
      photo.sample(sum, Math.atan2(z, x) / (2 * Math.PI) + 0.5, Math.atan2(height, Math.hypot(x, z)) / Math.PI + 0.5, 1);
      for (let c = 0; c < 3; c++) piece[c][j * m + i] = sum[c];
    }
  }
  const reach = Math.round((GROUND.size / GROUND.pixels / step) * 0.9);
  const detail = piece.map((values) => {
    const soft = around(around(values, m, m, reach, 'mean'), m, m, reach, 'mean');
    return values.map((v, i) => v / soft[i] - 1);
  });
  // The strip on the far side is laid over the near side. Two patterns mixed half and half would
  // be flatter than either, which the root of the squares makes up for.
  const share = (k) => (k < more ? k / more : 1);
  const mixed = (values, i, j) => {
    const [a, b] = [share(i), share(j)];
    const at = (x, y) => values[y * m + x];
    const row = (y) => (a < 1 ? (at(i, y) * a + at(i + n, y) * (1 - a)) / Math.hypot(a, 1 - a) : at(i, y));
    return b < 1 ? (row(j) * b + row(j + n) * (1 - b)) / Math.hypot(b, 1 - b) : row(j);
  };
  const result = new Float32Array(n * n * 3);
  let mean = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) mean += result[(j * n + i) * 3 + c] = Math.sqrt(Math.max(0, 1 + mixed(detail[c], i, j)));
    }
  }
  mean /= result.length;
  return Buffer.from(Uint8Array.from(result, (v) => Math.min(255, Math.round((v / mean) * 127.5))));
}

// ---------------------------------------------------------------- one thing in front

/**
 * Cuts out a dark thing that stands in front of a brighter background, such as a tree against
 * the sky. area: [from, to, low, high]. outline: what belongs to it, roughly. behind: how to fill
 * in what it hides, in steps like those of tidy. distance: how far away it stands, as
 * [direction, distance].
 * clear: where the photo is as bright as what is behind, there is a gap between the leaves: up to
 * the first number (1 being just as bright) it is all leaf, from the second one all gap. Below
 * the height solid there are no gaps, such as in the trunk.
 * loose: [direction, degrees]: left of that direction the outline is a rough guide, and the
 * leaves themselves decide where it ends, up to that many degrees further in.
 * It makes two pictures: what is behind it, and its shape. The shape could be the opacity of the
 * first one, but Safari loses the colours of whatever is almost see-through.
 */
async function cutOut(view, gain, range, { area: [from, to, low, high], outline, clear, solid = -90, loose = [0, 1], behind, distance }, out) {
  const k = view.width / 360;
  const [left, top] = [Math.floor(from * k), Math.floor((90 - high) * k)];
  const [w, h] = [Math.ceil((to - from) * k), Math.ceil((high - low) * k)];
  const copy = { width: view.width, height: view.height, data: view.data.slice() };
  const picture = {
    width: view.width,
    add: (sum, x, y, share) => { for (let c = 0; c < 3; c++) sum[c] += copy.data[(y * view.width + x) * 3 + c] * share; },
    set: (x, y, light) => copy.data.set(light, (y * view.width + x) * 3),
  };
  for (const step of behind) paintOut(picture, step);

  const brightness = (data, x, y) => {
    const i = ((y + top) * view.width + x + left) * 3;
    return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  };
  const shape = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const rise = 90 - (y + top + 0.5) / k;
    const start = Math.min(...outline.map(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length];
      return ay > rise !== by > rise ? ax + ((bx - ax) * (rise - ay)) / (by - ay) : Infinity;
    }));
    for (let x = 0; x < w; x++) {
      const way = (x + left + 0.5) / k;
      if (!inside(outline, way, rise)) continue;
      const here = brightness(view.data, x, y);
      const past = brightness(copy.data, x, y);
      // Where it is as bright as the sky behind, that is the sky, seen between the leaves.
      let share = rise < solid || past < 0.45 ? 1 : 1 - smooth(here / past, ...clear);
      if (way < loose[0] && past < 0.45) {
        // Leaves against leaves: the light ones end further in than the dark ones.
        let mean = 0;
        for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) mean += brightness(view.data, x + u, y + v) / 81;
        share *= smooth((way - start) / loose[1] + 0.7 * Math.log2(mean / here), -0.1, 0.5);
      }
      shape[y * w + x] = share;
    }
  }
  const pixels = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = (y + top) * view.width + x + left;
      const scale = 2 ** ((gain[at] / 255) * range);
      for (let c = 0; c < 3; c++) pixels[(y * w + x) * 3 + c] = srgb(copy.data[at * 3 + c] / scale);
    }
  }
  await sharp(pixels, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 74, effort: 6, smartSubsample: true }).toFile(`${out}-behind.webp`);
  await sharp(Buffer.from(shape.map((v) => Math.round(255 * v))), { raw: { width: w, height: h, channels: 1 } }).webp({ quality: 85, effort: 6 }).toFile(`${out}-shape.webp`);
  return { area: [left / k, (left + w) / k, 90 - (top + h) / k, 90 - top / k], distance };
}

function smooth(x, from, to) {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------- where the light comes from

const WHITE = 10; // as bright as the sun stays in the picture. Enough to look white, with a glow

/**
 * Takes the sun out of the photo: as a light of its own it casts sharp shadows. Returns the way to
 * it, the light it brings to a surface that faces it, and the radius of its disc in radians. In a
 * sky without a sun it returns null.
 */
function takeSun(photo) {
  const { width, height } = photo;
  const step = (2 * Math.PI) / width; // radians from one pixel to the next
  const brightness = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const at = (x, y) => {
    const light = [0, 0, 0];
    photo.add(light, x, y, 1);
    return light;
  };
  let middle = [0, 0];
  let most = 0;
  for (let y = 0; y < height / 2; y++) {
    for (let x = 0; x < width; x++) {
      const bright = brightness(at(x, y));
      if (bright > most) [most, middle] = [bright, [x, y]];
    }
  }
  const reach = 0.09; // radians: the disc with the glare round it
  const up = (y) => (0.5 - (y + 0.5) / height) * Math.PI;
  const across = Math.min(width / 2, reach / step / Math.max(0.05, Math.cos(up(middle[1]))));
  const light = [0, 0, 0];
  const way = [0, 0, 0];
  const taken = [];
  for (let y = Math.max(0, Math.floor(middle[1] - reach / step)); y < Math.min(height / 2, middle[1] + reach / step); y++) {
    for (let x = Math.floor(middle[0] - across); x < middle[0] + across; x++) {
      const here = at(x, y);
      const bright = brightness(here);
      if (bright <= WHITE) continue;
      const size = step * step * Math.cos(up(y)) * (1 - WHITE / bright);
      here.forEach((value, c) => (light[c] += value * size));
      const turned = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
      const here3d = [Math.cos(up(y)) * Math.cos(turned), Math.sin(up(y)), Math.cos(up(y)) * Math.sin(turned)];
      here3d.forEach((value, c) => (way[c] += value * bright * size));
      taken.push([here3d, bright * size]);
      photo.set(x, y, here.map((value) => (value * WHITE) / bright));
    }
  }
  if (brightness(light) < 0.3) return null;
  const length = Math.hypot(...way);
  way.forEach((value, c) => (way[c] = value / length));
  // The light of an even disc lies, squared and on average, at half its radius squared from the middle.
  const spread = taken.reduce((sum, [there, share]) => sum + share * there.reduce((d, value, c) => d + (value - way[c]) ** 2, 0), 0) / length;
  return { way: way.map(short), light: light.map(short), size: short(Math.sqrt(2 * spread)) };
}

/** How much of the light on open ground comes from the sun. */
function shareOf({ way, light }, { cells }) {
  const fromSun = (0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2]) * way[1];
  const fromSky = cells.reduce((sum, { bright, up, size }) => sum + (up > 0 ? bright * size * Math.sin(up) : 0), 0);
  return short(fromSun / (fromSun + fromSky));
}

/** The photo as 512 by 256 cells of light, each with how much of the view all round it fills. */
function cellsOf(photo) {
  const [width, height] = [512, 256];
  const step = photo.width / width;
  const cells = [];
  for (let y = 0; y < height; y++) {
    const up = (0.5 - (y + 0.5) / height) * Math.PI;
    for (let x = 0; x < width; x++) {
      const light = [0, 0, 0];
      for (let v = 0; v < step; v += 2) for (let u = 0; u < step; u += 2) photo.add(light, x * step + u, y * step + v, 4 / (step * step));
      cells.push({ light, bright: 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2], up, size: ((2 * Math.PI) / width) * (Math.PI / height) * Math.cos(up) });
    }
  }
  return { width, height, cells };
}

/**
 * Picks directions that each stand for the same share of all the light: many towards the sun and
 * the bright part of the sky, few elsewhere. weigh: how much a cell counts. Any number of them
 * from the start of the list is spread evenly too.
 */
function pickWays({ width, height, cells }, weigh) {
  const rows = Array.from({ length: height }, (_, y) => cells.slice(y * width, (y + 1) * width).map(weigh));
  const sums = rows.map((row) => row.reduce((a, b) => a + b, 0));
  const pick = (values, share) => {
    let left = share * values.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < values.length - 1 && left > values[i]) left -= values[i++];
    return i + Math.min(1, left / (values[i] || 1));
  };
  return Array.from({ length: LIGHTS }, (_, k) => {
    const y = pick(sums, halton(k + 1, 2));
    const row = Math.min(height - 1, Math.floor(y));
    const x = pick(rows[row], halton(k + 1, 3));
    const up = (0.5 - y / height) * Math.PI;
    const turned = (x / width - 0.5) * 2 * Math.PI;
    return { way: [Math.cos(up) * Math.cos(turned), Math.sin(up), Math.cos(up) * Math.sin(turned)], cell: row * width + Math.min(width - 1, Math.floor(x)) };
  });
}

const short = (v) => Number(v.toFixed(3));

/** Directions by the light they bring to the open ground, for the car's shadow. */
function lightsOf(photo) {
  return pickWays(photo, ({ bright, up, size }) => (up > 0 ? bright * size * Math.sin(up) : 0)).map(({ way }) => way.map(short));
}

/**
 * Directions from all sides by the light they bring to anything, for the cabin behind its windows:
 * [x, y, z, red, green, blue]. The colours have the brightness 1. all is the light of all of them together.
 */
function daylightOf(photo) {
  const { width, height, cells } = photo;
  const weigh = ({ bright, size }) => bright * size;
  const ways = pickWays(photo, weigh).map(({ way, cell }) => {
    const colour = [0, 0, 0]; // of a few cells round it
    const [x, y] = [cell % width, Math.floor(cell / width)];
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) cells[Math.min(height - 1, Math.max(0, y + v)) * width + ((x + u + width) % width)].light.forEach((value, c) => (colour[c] += value));
    const bright = 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2];
    return [...way, ...colour.map((value) => value / bright)].map(short);
  });
  return { all: short(cells.reduce((sum, cell) => sum + weigh(cell), 0)), ways };
}

/** The k-th number of the Halton sequence in a base: points spread evenly over 0 to 1, in any number. */
function halton(k, base) {
  let result = 0;
  for (let f = 1 / base, n = k; n > 0; n = Math.floor(n / base), f /= base) result += f * (n % base);
  return result;
}

// ---------------------------------------------------------------- reading the photo

const srgb = (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

/** Reads a Radiance .hdr picture. It stays packed, as a large one would take half a gigabyte unpacked. */
export function readHdr(file) {
  const start = file.indexOf('\n\n') + 2;
  const end = file.indexOf('\n', start);
  const [, height, , width] = file.toString('latin1', start, end).trim().split(/\s+/).map(Number);
  const rgbe = new Uint8Array(width * height * 4);
  let p = end + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    if (file[p] === 2 && file[p + 1] === 2) {
      p += 4; // run-length rows: each channel in turn
      for (let c = 0; c < 4; c++) {
        for (let x = 0; x < width; ) {
          let n = file[p++];
          if (n > 128) {
            n -= 128;
            const value = file[p++];
            for (let k = 0; k < n; k++) rgbe[row + (x + k) * 4 + c] = value;
          } else {
            for (let k = 0; k < n; k++) rgbe[row + (x + k) * 4 + c] = file[p++];
          }
          x += n;
        }
      }
    } else {
      rgbe.set(file.subarray(p, p + width * 4), row);
      p += width * 4;
    }
  }

  const scales = new Float32Array(256).map((_, e) => (e ? 2 ** (e - 136) : 0));
  /** Adds the light of one pixel to sum, times share. */
  function add(sum, x, y, share) {
    const i = (Math.min(height - 1, Math.max(0, y)) * width + ((x % width) + width) % width) * 4;
    const scale = scales[rgbe[i + 3]];
    for (let c = 0; c < 3; c++) sum[c] += Math.min(photo.brightest, rgbe[i + c] * scale) * share;
  }
  /** The same between pixels. u and v run from 0 to 1 over the photo. */
  function sample(sum, u, v, share) {
    const x = u * width - 0.5;
    const y = v * height - 0.5;
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - x0, y - y0];
    add(sum, x0, y0, (1 - fx) * (1 - fy) * share);
    add(sum, x0 + 1, y0, fx * (1 - fy) * share);
    add(sum, x0, y0 + 1, (1 - fx) * fy * share);
    add(sum, x0 + 1, y0 + 1, fx * fy * share);
  }
  /** Puts light into one pixel. */
  function set(x, y, light) {
    const e = Math.ceil(Math.log2(Math.max(1e-9, ...light)) + 1e-6);
    const scale = 2 ** (8 - e);
    rgbe.set([...light.map((v) => Math.min(255, Math.max(0, Math.round(v * scale)))), e + 128], (y * width + ((x % width) + width) % width) * 4);
  }
  const photo = { width, height, brightest: Infinity, add, sample, set };
  return photo;
}
