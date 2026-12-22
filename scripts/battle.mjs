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
  await writeFile(`${out}.json`, `${JSON.stringify({ range, low: SKY.low, ...findSun(data, width, height), horizon: alongHorizon(data, width, height) })}\n`);
  return ['.webp', '-phone.webp', '-gain.webp', '.json'];
}

/**
 * sun: the way to the sun, in the photo's own directions (the shaders' x, up, z): the middle of its
 * brightest spot. light: the light it gives a surface facing it, in red, green and blue, in the
 * photo's own units: all that is brighter than the sky just round it, within 3° of its middle.
 */
function findSun(data, width, height) {
  const bright = (i) => 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2];
  let most = 0;
  for (let i = 0; i < width * height; i++) most = Math.max(most, bright(i));
  const way = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    const up = ((90 - ((y + 0.5) / height) * (90 - SKY.low)) * Math.PI) / 180;
    for (let x = 0; x < width; x++) {
      const share = bright(y * width + x);
      if (share < most / 2) continue;
      const angle = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
      way[0] += share * Math.cos(up) * Math.cos(angle);
      way[1] += share * Math.sin(up);
      way[2] += share * Math.cos(up) * Math.sin(angle);
    }
  }
  const length = Math.hypot(...way);
  const sun = way.map((v) => Math.round((v / length) * 1e4) / 1e4);

  const ring = [0, 0, 0];
  let count = 0;
  const disc = [];
  const tall = ((90 - SKY.low) * Math.PI) / 180 / height;
  for (let y = 0; y < height; y++) {
    const up = ((90 - ((y + 0.5) / height) * (90 - SKY.low)) * Math.PI) / 180;
    for (let x = 0; x < width; x++) {
      const angle = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
      const toward = Math.cos(up) * Math.cos(angle) * sun[0] + Math.sin(up) * sun[1] + Math.cos(up) * Math.sin(angle) * sun[2];
      if (toward < Math.cos((6 * Math.PI) / 180)) continue;
      const i = y * width + x;
      if (toward > Math.cos((3 * Math.PI) / 180)) disc.push([i, ((2 * Math.PI) / width) * tall * Math.cos(up)]);
      else {
        for (let c = 0; c < 3; c++) ring[c] += data[i * 3 + c];
        count++;
      }
    }
  }
  const light = [0, 0, 0];
  for (const [i, size] of disc) for (let c = 0; c < 3; c++) light[c] += Math.max(0, data[i * 3 + c] - ring[c] / count) * size;
  return { sun, light: light.map((v) => Math.round(v * 1e3) / 1e3) };
}

/** The colour of the sky along the horizon, from 0° to 4° up, in the photo's own units. */
function alongHorizon(data, width, height) {
  const sum = [0, 0, 0];
  let count = 0;
  for (let y = 0; y < height; y++) {
    const up = 90 - ((y + 0.5) / height) * (90 - SKY.low);
    if (up < 0 || up > 4) continue;
    for (let i = y * width; i < (y + 1) * width; i++, count++) for (let c = 0; c < 3; c++) sum[c] += data[i * 3 + c];
  }
  return sum.map((v) => Math.round((v / count) * 1e3) / 1e3);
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
