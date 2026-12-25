// Prepares the leaves of Drive's plants: single leaves, fern fronds and tufts of grass, cut out of
// free pictures and packed together on one sheet, with a list of where each one is. The browser
// puts them together into sprays and clumps (see src/three/world/foliage.js).

import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const WIDE = 1024; // the sheet's width in pixels; a phone gets one half as wide
const GAP = 4; // pixels between pieces, so that none bleeds into the next
const MARGIN = 3; // pixels of nothing round each piece's box

/**
 * job: an entry under "sprites" in media.config.json. Its sources each name a picture and its
 * cut-out, how much to shrink them, and the boxes of the pieces in each group (in pixels of the
 * picture at 1024 across). files: each source's picture and cut-out, in that order. out: where the
 * sheet goes, without its ending.
 */
export async function processSprites(job, files, out) {
  const pieces = [];
  for (const [k, source] of Object.values(job.sources).entries()) {
    const size = 1024;
    const colour = await sharp(files[k * 2]).resize(size, size).removeAlpha().raw().toBuffer();
    const alpha = await sharp(files[k * 2 + 1]).resize(size, size).extractChannel(0).raw().toBuffer();
    for (const [group, boxes] of Object.entries(source.pieces)) {
      for (const [i, [x, y, w, h]] of boxes.entries()) {
        const [x0, y0] = [Math.max(0, x - MARGIN), Math.max(0, y - MARGIN)];
        const [x1, y1] = [Math.min(size, x + w + MARGIN), Math.min(size, y + h + MARGIN)];
        const [width, height] = [x1 - x0, y1 - y0];
        const rgba = Buffer.alloc(width * height * 4);
        for (let row = 0; row < height; row++) {
          for (let column = 0; column < width; column++) {
            const from = (y0 + row) * size + x0 + column;
            const to = (row * width + column) * 4;
            rgba[to] = colour[from * 3];
            rgba[to + 1] = colour[from * 3 + 1];
            rgba[to + 2] = colour[from * 3 + 2];
            rgba[to + 3] = alpha[from];
          }
        }
        const scaled = [Math.max(1, Math.round(width * source.scale)), Math.max(1, Math.round(height * source.scale))];
        const png = await sharp(rgba, { raw: { width, height, channels: 4 } }).resize(...scaled, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
        pieces.push({ name: group, index: i, width: scaled[0], height: scaled[1], png });
      }
    }
  }

  // On shelves, tallest first.
  const order = [...pieces].sort((a, b) => b.height - a.height);
  let x = GAP;
  let y = GAP;
  let shelf = 0;
  for (const piece of order) {
    if (x + piece.width + GAP > WIDE) {
      x = GAP;
      y += shelf + GAP;
      shelf = 0;
    }
    Object.assign(piece, { x, y });
    x += piece.width + GAP;
    shelf = Math.max(shelf, piece.height);
  }
  const tall = Math.ceil((y + shelf + GAP) / 32) * 32;
  const sheet = await sharp({ create: { width: WIDE, height: tall, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(pieces.map((piece) => ({ input: piece.png, left: piece.x, top: piece.y })))
    .png()
    .toBuffer();

  const list = {};
  for (const piece of pieces) {
    (list[piece.name] ??= [])[piece.index] = [piece.x / WIDE, piece.y / tall, (piece.x + piece.width) / WIDE, (piece.y + piece.height) / tall].map((v) => Math.round(v * 1e5) / 1e5);
  }
  const made = [];
  for (const [ending, width] of [['', WIDE], ['-phone', WIDE / 2]]) {
    await sharp(sheet).resize(width).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(`${out}${ending}.webp`);
    made.push(`${ending}.webp`);
  }
  await writeFile(`${out}.json`, `${JSON.stringify(list)}\n`);
  made.push('.json');
  return made;
}
