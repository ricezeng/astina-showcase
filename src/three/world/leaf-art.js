import { random } from './noise.js';

// The pictures of the coast's plants' leaves, made from one sheet of photographed single leaves,
// fronds and tufts of grass (see scripts/plants.mjs): hanging gum leaves, dense dark rainforest
// leaves and small scrub leaves in sprays, fronds, and clumps of grass. Plain canvases and numbers
// only, so that a worker can make them (see leaf-worker.js) while the drive goes on. make(width,
// height): a canvas to draw on, and its 2D context.

/** The pictures, by kind. */
export const LEAF_PICTURES = { gum: gumSpray, rain: rainSpray, scrub: scrubSpray, frond: frondPicture, grass: grassPicture };

/** One of them: its size, and its picture halved down to one pixel (see coveringMips). sheet: { image, pieces }. */
export function leafPicture(name, sheet, make) {
  return LEAF_PICTURES[name](sheet, make);
}

/** A picture's size, and the picture halved down to one pixel. */
function pictureOf(image, size) {
  return { size, levels: coveringMips(image.data, size) };
}

/**
 * The sheet of single leaves (see loadCoast in pictures.js): its picture, and where each piece
 * is on it, by group. Draws piece i of a group with its stem at (0, 0) and its tip towards -y, wide
 * and long pixels.
 */
function drawPiece(g, sheet, group, i, wide, long) {
  const [u0, v0, u1, v1] = sheet.pieces[group][i % sheet.pieces[group].length];
  const { width, height } = sheet.image;
  g.drawImage(sheet.image, u0 * width, v0 * height, (u1 - u0) * width, (v1 - v0) * height, -wide / 2, -long, wide, long);
}

/** How long a piece is for its width. */
function aspect(sheet, group, i) {
  const [u0, v0, u1, v1] = sheet.pieces[group][i % sheet.pieces[group].length];
  return ((v1 - v0) * sheet.image.height) / ((u1 - u0) * sheet.image.width);
}

/** A thin twig as a curve, with the points along it. */
function twig(g, from, bend, to, width, colour, count) {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(...from);
  g.quadraticCurveTo(...bend, ...to);
  g.stroke();
  return Array.from({ length: count }, (_, k) => {
    const t = (k + 0.5) / count;
    return [(1 - t) ** 2 * from[0] + 2 * (1 - t) * t * bend[0] + t * t * to[0], (1 - t) ** 2 * from[1] + 2 * (1 - t) * t * bend[1] + t * t * to[1], t];
  });
}

/** Turns every leaf towards a colour: grey: how much of its colour goes; tint: what it is multiplied by. */
function recolour(g, size, { grey = 0, tint = [1, 1, 1], lift = 1 }) {
  const image = g.getImageData(0, 0, size, size);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, (data[i + c] + (luma - data[i + c]) * grey) * tint[c] * lift);
  }
  return image;
}

/** Hanging gum leaves, narrow and grey-green, in loose bunches at the ends of drooping twigs. */
function gumSpray(sheet, make, size = 512) {
  const [, g] = make(size, size);
  const next = random(101);
  for (let t = 0; t < 12; t++) {
    const from = [size * (0.1 + 0.8 * ((t % 4) + next()) / 4), size * (0.03 + 0.45 * (Math.floor(t / 4) + next()) / 3)]; // spread evenly
    const to = [from[0] + (next() - 0.5) * size * 0.6, Math.min(size * 0.8, from[1] + size * (0.2 + 0.3 * next()))];
    const bend = [(from[0] + to[0]) / 2 + (next() - 0.5) * size * 0.2, Math.min(from[1], to[1]) - size * 0.04];
    for (const [x, y, along] of twig(g, from, bend, to, size / 260, '#6e5040', 26 + Math.floor(next() * 10))) {
      if (along < 0.15 && next() < 0.5) continue; // bare near the branch
      const i = Math.floor(next() * 8);
      const long = size * (0.1 + 0.06 * next());
      g.save();
      g.translate(x + (next() - 0.5) * 14, y + (next() - 0.5) * 6);
      g.rotate(Math.PI + (next() - 0.5) * 1.5); // hanging
      drawPiece(g, sheet, 'broad', i, (long / aspect(sheet, 'broad', i)) * (0.55 + 0.15 * next()), long);
      g.restore();
    }
  }
  return pictureOf(recolour(g, size, { grey: 0.42, tint: [0.86, 0.98, 0.84], lift: 0.92 }), size);
}

/** Dense, dark, glossy rainforest leaves spreading every way from short twigs. */
function rainSpray(sheet, make, size = 512) {
  const [, g] = make(size, size);
  const next = random(202);
  for (let t = 0; t < 25; t++) {
    const from = [size * (0.12 + 0.76 * ((t % 5) + next()) / 5), size * (0.12 + 0.76 * (Math.floor(t / 5) + next()) / 5)]; // spread evenly
    const way = next() * Math.PI * 2;
    const reach = size * (0.15 + 0.12 * next());
    const to = [from[0] + Math.cos(way) * reach, from[1] + Math.sin(way) * reach];
    const bend = [(from[0] + to[0]) / 2 + (next() - 0.5) * 30, (from[1] + to[1]) / 2 + (next() - 0.5) * 30];
    for (const [x, y] of twig(g, from, bend, to, size / 300, '#4a3b2c', 14 + Math.floor(next() * 6))) {
      const i = Math.floor(next() * 8);
      const long = size * (0.09 + 0.05 * next());
      g.save();
      g.translate(x, y);
      g.rotate(way + (next() < 0.5 ? -1 : 1) * (0.7 + next() * 0.9)); // out to either side of the twig
      drawPiece(g, sheet, 'broad', i, (long / aspect(sheet, 'broad', i)) * (0.85 + 0.2 * next()), long);
      g.restore();
    }
  }
  return pictureOf(recolour(g, size, { grey: 0.1, tint: [0.6, 0.8, 0.52], lift: 0.86 }), size);
}

/** Small leaves, grey-green with a few red and dry ones, packed round short stems. */
function scrubSpray(sheet, make, size = 256) {
  const [, g] = make(size, size);
  const next = random(303);
  for (let t = 0; t < 13; t++) {
    const from = [size * (0.2 + 0.6 * next()), size * (0.3 + 0.6 * next())];
    const way = -Math.PI / 2 + (next() - 0.5) * 2.2; // mostly upward
    const reach = size * (0.18 + 0.15 * next());
    const to = [from[0] + Math.cos(way) * reach, from[1] + Math.sin(way) * reach];
    for (const [x, y] of twig(g, from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to, 1.2, '#5b4a3a', 22)) {
      const i = Math.floor(next() * 9);
      const long = size * (0.08 + 0.05 * next());
      g.save();
      g.translate(x, y);
      g.rotate(way + Math.PI / 2 + (next() - 0.5) * 2.6);
      drawPiece(g, sheet, 'small', i, long / aspect(sheet, 'small', i), long);
      g.restore();
    }
  }
  return pictureOf(recolour(g, size, { grey: 0.15, tint: [0.92, 1, 0.9], lift: 0.95 }), size);
}

/** Four fronds side by side, each in a quarter of the picture, upright with their bases at the bottom. */
function frondPicture(sheet, make, size = 512) {
  const [, g] = make(size, size);
  for (let i = 0; i < 4; i++) {
    const long = size * 0.97;
    const wide = Math.min(size / 4 - 4, long / aspect(sheet, 'frond', i));
    g.save();
    g.translate((i + 0.5) * (size / 4), size);
    drawPiece(g, sheet, 'frond', i, wide, long);
    g.restore();
  }
  return pictureOf(g.getImageData(0, 0, size, size), size);
}

/**
 * Four thick clumps of grass, each in a quarter of the picture with its base at the bottom: many
 * tufts and a few tall stems over each other, dry straw at the back and green in front, thickest
 * at the foot. The first two are greener, the last two drier.
 */
function grassPicture(sheet, make, size = 512) {
  const half = size / 2;
  const [backing, back] = make(size, size);
  const [fronting, front] = make(size, size);
  const [, g] = make(size, size);
  const next = random(404);
  for (let cell = 0; cell < 4; cell++) {
    const [left, bottom] = [(cell % 2) * half, (cell < 2 ? 1 : 2) * half - 2];
    const dry = cell < 2 ? 0.25 : 0.55;
    for (let k = 0; k < 22; k++) {
      const stem = k % 5 === 4;
      const group = stem ? 'stem' : 'tuft';
      const i = Math.floor(next() * sheet.pieces[group].length);
      const long = half * (stem ? 0.75 + 0.22 * next() : 0.32 + 0.4 * next());
      const across = (0.5 + (next() - 0.5) * (stem ? 0.6 : 0.78) * (1 - long / half / 2)) * half;
      const into = next() < dry ? back : front;
      into.save();
      into.translate(left + across, bottom - next() * 5);
      into.rotate((across / half - 0.5) * 0.5 + (next() - 0.5) * 0.25); // leaning out from the middle
      drawPiece(into, sheet, group, i, long / aspect(sheet, group, i), long);
      into.restore();
    }
  }
  back.putImageData(recolour(back, size, { grey: 0.55, tint: [1.08, 0.98, 0.7], lift: 0.95 }), 0, 0);
  front.putImageData(recolour(front, size, { grey: 0.22, tint: [0.88, 0.95, 0.72], lift: 0.88 }), 0, 0);
  g.drawImage(backing, 0, 0);
  g.drawImage(fronting, 0, 0);
  return pictureOf(g.getImageData(0, 0, size, size), size);
}

/** Where each clump of grass is in grassPicture: [u0, v0, u1, v1]. */
export const GRASS_CELLS = Array.from({ length: 4 }, (_, i) => [(i % 2) / 2, i < 2 ? 0 : 0.5, (i % 2) / 2 + 0.5, i < 2 ? 0.5 : 1]);
/** And each frond in frondPicture. */
export const FROND_CELLS = Array.from({ length: 4 }, (_, i) => [i / 4, 0, (i + 1) / 4, 1]);

/**
 * Halves the picture down to one pixel. The colours are averaged where there are leaves, so no
 * dark edges creep in, and each copy's alpha is scaled until as much of it is past one half as in
 * the full-size one: far crowns stay as full as near ones.
 */
export function coveringMips(data, size) {
  const covered = (alpha, scale) => {
    let n = 0;
    for (let i = 0; i < alpha.length; i++) if (alpha[i] * scale >= 127.5) n++;
    return n / alpha.length;
  };
  // Transparent pixels take the average leaf colour, so that nothing dark is blended in.
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    for (let c = 0; c < 3; c++) sum[c] += data[i + c];
    count++;
  }
  const average = sum.map((v) => Math.round(v / Math.max(1, count)));
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 0) data.set(average, i);
  const goal = covered(Float32Array.from({ length: size * size }, (_, i) => data[i * 4 + 3]), 1);
  const levels = [{ data: new Uint8Array(data), width: size, height: size }];
  for (let width = size >> 1; width >= 1; width >>= 1) {
    const before = levels.at(-1).data;
    const wide = width * 2;
    const level = new Uint8Array(width * width * 4);
    const alpha = new Float32Array(width * width);
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        let a = 0;
        const rgb = [0, 0, 0];
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const i = ((y * 2 + dy) * wide + x * 2 + dx) * 4;
          const share = before[i + 3] + 1;
          a += share;
          for (let c = 0; c < 3; c++) rgb[c] += before[i + c] * share;
        }
        const o = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) level[o + c] = Math.round(rgb[c] / a);
        alpha[y * width + x] = (a - 4) / 4;
      }
    }
    // The scale that keeps the share of covered pixels, found by halving.
    let low = 1;
    let high = 16;
    for (let k = 0; k < 20; k++) {
      const scale = (low + high) / 2;
      if (covered(alpha, scale) < goal) low = scale;
      else high = scale;
    }
    for (let i = 0; i < alpha.length; i++) level[i * 4 + 3] = Math.min(255, Math.round(alpha[i] * high));
    levels.push({ data: level, width, height: width });
  }
  return levels;
}
