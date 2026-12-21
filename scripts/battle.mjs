// Prepares the sky of Drive's battlefield and the surfaces its city, ground and machines are made
// of. Used by scripts/media.mjs. src/sections/drive/battle/city.js puts them to use.

import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { readHdr, scaled, split } from './place.mjs';

const SKY = { wide: 4096, phone: 2048, low: -6 }; // width of the pictures, and how far below the horizon they reach, degrees
const SURFACE = { size: 1024, phone: 512 };

/** A 360° photo of a sky with its full range of light: the colours, and how many stops brighter each point really is. */
export async function processSky(source, out) {
  const { width, data } = scaled(readHdr(await readFile(source)), SKY.wide);
  const height = Math.round(((90 - SKY.low) / 180) * (width / 2));
  const { colour, gain, range } = split({ width, height, data: data.subarray(0, width * height * 3) });
  const picture = sharp(colour, { raw: { width, height, channels: 3 } });
  await picture.clone().webp({ quality: 80, effort: 6, smartSubsample: true }).toFile(`${out}.webp`);
  await picture.clone().resize(SKY.phone).webp({ quality: 78, effort: 6, smartSubsample: true }).toFile(`${out}-phone.webp`);
  await sharp(gain, { raw: { width, height, channels: 1 } }).resize(1024).webp({ lossless: true }).toFile(`${out}-gain.webp`);
  await writeFile(`${out}.json`, `${JSON.stringify({ range, low: SKY.low })}\n`);
  return ['.webp', '-phone.webp', '-gain.webp', '.json'];
}

/** A tile of a surface: its colour, and in a second picture its bumps (red and green) with how rough it is (blue). */
export async function processSurface(colour, bumps, rough, out) {
  const { size, phone } = SURFACE;
  const channel = (file, which) => sharp(file).resize(size, size).extractChannel(which).raw().toBuffer();
  const parts = await Promise.all([channel(bumps, 0), channel(bumps, 1), channel(rough, 1)]); // the third file holds shade, roughness and metal
  const relief = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) for (let c = 0; c < 3; c++) relief[i * 3 + c] = parts[c][i];
  const pictures = { '': [sharp(colour).resize(size, size), 76], '-relief': [sharp(relief, { raw: { width: size, height: size, channels: 3 } }), 80] };
  const made = [];
  for (const [name, [picture, quality]] of Object.entries(pictures)) {
    for (const [ending, width] of [['', size], ['-phone', phone]]) {
      const file = `${name}${ending}.webp`;
      await picture.clone().resize(width).webp({ quality, effort: 6, smartSubsample: true }).toFile(`${out}${file}`);
      made.push(file);
    }
  }
  return made;
}
