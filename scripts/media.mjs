// Turns the originals in references/ into web-ready files in public/media/.
//
//   npm run media              process anything new or changed
//   npm run media -- --force   redo everything
//   npm run media -- hero      only jobs whose output name contains "hero"
//
// What to process is listed in scripts/media.config.json.
// Originals are only ever opened for reading. Output files carry no metadata,
// so GPS positions, dates and serial numbers never reach the website.
// Free files from other sites (lighting, textures) are downloaded once into
// scripts/downloads/, which stays out of git.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.join(root, 'references');
const downloadDir = path.join(root, 'scripts/downloads');
const outDir = path.join(root, 'public/media');
const manifestFile = path.join(root, 'src/generated/media.json');
const cacheFile = path.join(root, 'node_modules/.cache/media.json');
const SRGB = '/System/Library/ColorSync/Profiles/sRGB Profile.icc';
const IMAGE_WIDTHS = [480, 800, 1200, 1600];
const MAX_KB = 250; // for the largest size. Smaller sizes get a share to match their area.
const IS_VIDEO = /\.(mp4|mov)$/i;

// iPhone clips are HDR. This brings them back to normal web colours.
const HDR_TO_SDR =
  'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv';

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.find((a) => !a.startsWith('--'));

const config = JSON.parse(await readFile(path.join(root, 'scripts/media.config.json'), 'utf8'));
const manifest = await readJson(manifestFile, { images: {}, videos: {} });
manifest.lighting ??= {};
const cache = await readJson(cacheFile, {});
const tmp = await mkdtemp(path.join(tmpdir(), 'car-media-'));

try {
  await processAll();
} finally {
  await rm(tmp, { recursive: true, force: true });
}

async function processAll() {
  const steps = allSteps().filter((step) => !only || step.id.includes(only));
  let done = 0;
  for (const step of steps) {
    const source = path.join(sourceDir, step.from);
    if (step.download && !existsSync(source)) await download(step.download, source, step.md5);
    if (!existsSync(source)) throw new Error(`"${step.id}" needs references/${step.from}, which doesn't exist.`);

    const { size, mtimeMs } = await stat(source);
    const fingerprint = createHash('sha1').update(JSON.stringify([step.inputs, size, mtimeMs])).digest('hex');
    if (!force && cache[step.id] === fingerprint && step.outputs().every((f) => existsSync(path.join(outDir, f)))) continue;

    const started = Date.now();
    await mkdir(path.dirname(path.join(outDir, step.id)), { recursive: true });
    await step.work(source);
    cache[step.id] = fingerprint;
    await save();
    done++;
    console.log(`  ${step.id}  (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  }

  // Forget entries that were removed from the config.
  if (!only) {
    for (const kind of ['images', 'videos', 'lighting']) {
      const wanted = new Set((config[kind] ?? []).map((job) => job.out));
      for (const name of Object.keys(manifest[kind])) if (!wanted.has(name)) delete manifest[kind][name];
    }
    await save();
  }
  console.log(done ? `Processed ${done} of ${steps.length}.` : `All ${steps.length} up to date.`);
}

/** Every output as its own step, so only what changed is redone. */
function allSteps() {
  const steps = config.images.map((job) => ({
    id: job.out,
    from: job.from,
    inputs: [job, IMAGE_WIDTHS, MAX_KB],
    outputs: () => (manifest.images[job.out]?.widths ?? ['missing']).map((w) => `${job.out}-${w}.webp`),
    work: async (source) => {
      manifest.images[job.out] = await processImage(job, source);
    },
  }));
  for (const { cuts, ...job } of config.videos) {
    for (const [name, { mp4Quality = 28, webmQuality = 48, ...cut }] of Object.entries(cuts)) {
      const base = `${job.out}-${name}`;
      const add = (file, inputs, work) => steps.push({ id: file, from: job.from, inputs: [job, cut, inputs], outputs: () => [file], work });
      add(`${base}.webp`, 'poster', async (source) => {
        (manifest.videos[job.out] ??= {})[name] = await makePoster(job, cut, source, `${base}.webp`);
      });
      add(`${base}.mp4`, mp4Quality, (source) => encode(job, cut, source, `${base}.mp4`, [
        '-c:v', 'libx264', '-preset', 'slow', '-crf', String(mp4Quality), '-g', '240', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      ]));
      add(`${base}.webm`, webmQuality, (source) => encode(job, cut, source, `${base}.webm`, [
        '-c:v', 'libsvtav1', '-preset', '6', '-crf', String(webmQuality), '-g', '240', '-pix_fmt', 'yuv420p10le',
      ]));
    }
  }
  for (const job of config.lighting ?? []) {
    steps.push({
      id: job.out,
      from: path.relative(sourceDir, path.join(downloadDir, path.basename(new URL(job.download).pathname))),
      download: job.download,
      md5: job.md5,
      inputs: [job, 'lighting 1'],
      outputs: () => [`${job.out}.webp`, `${job.out}-gain.webp`],
      work: async (source) => {
        manifest.lighting[job.out] = await processLighting(job, source);
      },
    });
  }
  return steps;
}

/** Fetches a free file from another site once, and checks that it is the file expected. */
async function download(url, file, md5) {
  console.log(`  downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (md5 && createHash('md5').update(data).digest('hex') !== md5) throw new Error(`${url} has changed since it was chosen (its checksum differs).`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
}

// ---------------------------------------------------------------- lighting

/**
 * A photographed light set (a Radiance .hdr file) for the reflections on the car. Its walls and
 * floor can be dimmed (walls, floor: 0 to 1), so the car stands in a dark room like the page
 * while the lamps (anything brighter than lamps) keep their full strength. soften blurs the
 * lamps alone by that many pixels, so grids on them don't show in the paint.
 *
 * The web copy is two pictures: the colours, and a map of how many stops brighter each point
 * really is. src/three/lighting.js multiplies them back together. Both are small, while the
 * light keeps its full range: the brightest lamps here are 500 times brighter than white paper.
 */
async function processLighting(job, source) {
  const { width, height, data } = readHdr(await readFile(source));
  const { walls = 1, floor = 1, lamps = 2, soften = 0 } = job;
  const count = width * height;
  if (soften) {
    const channels = [0, 1, 2].map((c) => data.filter((_, i) => i % 3 === c));
    const blurred = channels.map((values) => around(around(values, width, height, soften, 'mean'), width, height, soften, 'mean'));
    // The dark edges of a grid count as lamp too: anything next to a bright point, fading out from there.
    const bright = channels[0].map((r, i) => smooth(0.2126 * r + 0.7152 * channels[1][i] + 0.0722 * channels[2][i], lamps * 0.4, lamps));
    const beside = around(around(bright, width, height, soften + 1, 'max'), width, height, soften, 'mean');
    for (let i = 0; i < count; i++) {
      const lamp = Math.max(beside[i], smooth(0.2126 * blurred[0][i] + 0.7152 * blurred[1][i] + 0.0722 * blurred[2][i], lamps * 0.4, lamps));
      for (let c = 0; c < 3; c++) data[i * 3 + c] += (blurred[c][i] - data[i * 3 + c]) * lamp;
    }
  }
  const peak = new Float32Array(count);
  for (let y = 0; y < height; y++) {
    const up = (0.5 - (y + 0.5) / height) * Math.PI;
    const ground = floor + (1 - floor) * smooth(up, -0.12, 0.04);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const [r, g, b] = data.subarray(i * 3, i * 3 + 3);
      const k = (walls + (1 - walls) * smooth(0.2126 * r + 0.7152 * g + 0.0722 * b, lamps * 0.4, lamps)) * ground;
      for (let c = 0; c < 3; c++) data[i * 3 + c] *= k;
      peak[i] = Math.max(r, g, b) * k;
    }
  }

  // Stops to take out of each point: enough for its brightest neighbour, then softened, so the
  // colour picture has no edges of its own and survives compression.
  const need = peak.map((v) => Math.log2(Math.max(v, 1)));
  const stops = around(around(need, width, height, 2, 'max'), width, height, 3, 'mean');
  let top = 0;
  for (let i = 0; i < count; i++) top = Math.max(top, (stops[i] = Math.max(stops[i], need[i])));
  const range = Math.max(0.1, Math.ceil(top * 10) / 10);

  const colour = Buffer.alloc(count * 3);
  const gain = Buffer.alloc(count);
  const srgb = (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  for (let i = 0; i < count; i++) {
    gain[i] = Math.min(255, Math.ceil((stops[i] / range) * 255));
    const scale = 2 ** ((gain[i] / 255) * range);
    for (let c = 0; c < 3; c++) colour[i * 3 + c] = srgb(data[i * 3 + c] / scale);
  }
  await sharp(colour, { raw: { width, height, channels: 3 } }).webp({ quality: 90, smartSubsample: true }).toFile(path.join(outDir, `${job.out}.webp`));
  await sharp(gain, { raw: { width, height, channels: 1 } }).webp({ lossless: true }).toFile(path.join(outDir, `${job.out}-gain.webp`));
  return { width, height, range, credit: job.credit };
}

/** Reads a Radiance .hdr picture into linear red, green and blue. */
function readHdr(file) {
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
  const data = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const e = rgbe[i * 4 + 3];
    const scale = e ? 2 ** (e - 136) : 0;
    for (let c = 0; c < 3; c++) data[i * 3 + c] = rgbe[i * 4 + c] * scale;
  }
  return { width, height, data };
}

/** Largest or average value within radius, wrapping round left and right as a panorama does. */
function around(values, width, height, radius, kind) {
  const pass = (input, horizontal) => {
    const out = new Float32Array(input.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let best = kind === 'max' ? -Infinity : 0;
        for (let d = -radius; d <= radius; d++) {
          const v = horizontal ? input[y * width + ((x + d + width) % width)] : input[Math.min(height - 1, Math.max(0, y + d)) * width + x];
          best = kind === 'max' ? Math.max(best, v) : best + v;
        }
        out[y * width + x] = kind === 'max' ? best : best / (radius * 2 + 1);
      }
    }
    return out;
  };
  return pass(pass(values, true), false);
}

function smooth(x, from, to) {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------- images

async function processImage(job, source) {
  let img = await pixels(sharp(await toReadable(job, source)).rotate());
  if (job.turn) img = await pixels(from(img).rotate(job.turn, { background: '#000' }));
  for (const box of job.hide ?? []) img = await hide(img, box);
  if (job.crop) img = await pixels(from(img).extract(toPixels(job.crop, img)));

  const widths = (job.widths ?? IMAGE_WIDTHS).filter((w) => w <= img.width);
  if (!widths.length || (!job.widths && widths.at(-1) < 1600 && img.width - widths.at(-1) > 200)) widths.push(img.width);
  for (const width of widths) await writeFile(path.join(outDir, `${job.out}-${width}.webp`), await toWebp(img, width, job));

  if (job.share) {
    await from(img)
      .resize(1200, 630, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(path.join(outDir, `${job.out}-share.jpg`));
  }

  const tiny = await from(img).resize({ width: 20 }).webp({ quality: 40 }).toBuffer();
  return {
    width: img.width,
    height: img.height,
    widths,
    placeholder: `data:image/webp;base64,${tiny.toString('base64')}`,
    ...(job.share && { share: `${job.out}-share.jpg` }),
  };
}

/**
 * Busy photos (leaves, fabric) come out large, so their quality drops a little until they fit.
 * A job can set its own widths and size limit (maxKB, for the largest width), as a 360° photo needs.
 */
async function toWebp(img, width, { quality = 78, maxKB = MAX_KB, widths } = {}) {
  const limit = maxKB * 1024 * Math.min(1, (width / (widths ? Math.max(...widths) : 1600)) ** 1.5);
  for (;;) {
    const file = await from(img).resize({ width }).webp({ quality, effort: 5, smartSubsample: true }).toBuffer();
    if (file.length <= limit || quality <= 60) return file;
    quality -= 6;
  }
}

/** Gives sharp something it can open: HEIC and video frames are converted first. */
async function toReadable(job, source) {
  if (IS_VIDEO.test(source)) {
    const file = path.join(tmp, 'frame.png');
    const filters = /\.mov$/i.test(source) ? ['-vf', HDR_TO_SDR] : [];
    await run(ffmpeg, ['-v', 'error', '-y', '-ss', String(job.at ?? 0), '-i', source, '-map', '0:v:0', '-frames:v', '1', ...filters, file]);
    return file;
  }
  if (/\.heic$/i.test(source)) {
    if (process.platform !== 'darwin') throw new Error('HEIC photos can only be converted on a Mac (this uses the built-in "sips" tool).');
    const file = path.join(tmp, 'photo.jpg');
    await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '100', '-m', SRGB, source, '--out', file]);
    return file;
  }
  return source;
}

/**
 * Smears out an area such as a number plate. Everything inside the box is fully
 * covered and the soft edge sits outside it. The area is shrunk to 8 pixels
 * before being stretched back, so the original text cannot be recovered.
 */
async function hide(img, box) {
  const area = toPixels(box, img);
  const soft = Math.max(2, Math.round(Math.min(area.width, area.height) * 0.12));
  const left = Math.max(0, area.left - 2 * soft);
  const top = Math.max(0, area.top - 2 * soft);
  const width = Math.min(img.width, area.left + area.width + 2 * soft) - left;
  const height = Math.min(img.height, area.top + area.height + 2 * soft) - top;

  const samples = await from(img).extract(area).resize(4, 2, { fit: 'fill' }).png().toBuffer();
  const smear = await sharp(samples).resize(width, height, { fit: 'fill', kernel: 'cubic' }).png().toBuffer();
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${soft / 2.5}"/></filter></defs>` +
      `<rect x="${area.left - left - soft}" y="${area.top - top - soft}" width="${area.width + 2 * soft}" height="${area.height + 2 * soft}" rx="${soft}" filter="url(#b)"/>` +
      `<rect x="${area.left - left}" y="${area.top - top}" width="${area.width}" height="${area.height}"/></svg>`,
  );
  const patch = await sharp(smear).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  return pixels(from(img).composite([{ input: patch, left, top }]));
}

// ---------------------------------------------------------------- videos

/** Frame rate, crop, size and optional colour grade. Shared by the video and its still. */
function look(job, cut) {
  return [
    `fps=${job.fps ?? 30}`,
    ...(cut.crop ? [`crop=${cut.crop}`] : []),
    `scale=${cut.width}:${cut.height}:flags=lanczos`,
    ...(job.grade ? [job.grade] : []),
  ].join(',');
}

/** Cuts a silent loop whose last second dissolves back into its first frame. */
async function encode(job, cut, source, file, codec) {
  const fade = job.crossfade ?? 1;
  const graph =
    `[0:v]${look(job, cut)},split[a][b];` +
    `[a]trim=start=${fade},setpts=PTS-STARTPTS[main];` +
    `[b]trim=end=${fade},setpts=PTS-STARTPTS[head];` +
    `[main][head]xfade=transition=fade:duration=${fade}:offset=${job.length - 2 * fade}[v]`;
  const target = path.join(outDir, file);
  await run(ffmpeg, [
    '-v', 'error', '-y', ...hardwareDecode(), '-ss', String(job.start), '-t', String(job.length), '-i', source,
    '-filter_complex', graph, '-map', '[v]',
    '-an', '-sn', '-dn', '-map_metadata', '-1', '-map_chapters', '-1',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    ...codec, target,
  ], { maxBuffer: 1 << 26 });

  const megabytes = (await stat(target)).size / 1e6;
  if (job.maxMB && megabytes > job.maxMB) {
    throw new Error(`${file} is ${megabytes.toFixed(1)} MB, over the ${job.maxMB} MB limit. Raise its quality number in scripts/media.config.json (higher = smaller).`);
  }
}

/** Still image: the loop's exact first frame, so the video can fade in over it unnoticed. */
async function makePoster(job, cut, source, file) {
  const frame = path.join(tmp, 'poster.png');
  await run(ffmpeg, ['-v', 'error', '-y', '-ss', String(job.start + (job.crossfade ?? 1)), '-i', source, '-map', '0:v:0', '-frames:v', '1', '-vf', look(job, cut), frame]);
  await sharp(frame).webp({ quality: 74, effort: 6, smartSubsample: true }).toFile(path.join(outDir, file));
  const tiny = await sharp(frame).resize({ width: 20 }).webp({ quality: 40 }).toBuffer();
  return { width: cut.width, height: cut.height, placeholder: `data:image/webp;base64,${tiny.toString('base64')}` };
}

function hardwareDecode() {
  return process.platform === 'darwin' ? ['-hwaccel', 'videotoolbox'] : [];
}

// ---------------------------------------------------------------- helpers

/** Boxes are [left, top, right, bottom] as fractions of the upright photo. */
function toPixels([x0, y0, x1, y1], { width, height }) {
  const left = Math.round(x0 * width);
  const top = Math.round(y0 * height);
  return { left, top, width: Math.round(x1 * width) - left, height: Math.round(y1 * height) - top };
}

/** Runs the steps so far. Only a source that is see-through itself, such as the still of the 3D car, stays that way. */
async function pixels(pipeline) {
  const { hasAlpha } = await pipeline.metadata();
  const { data, info } = await (hasAlpha ? pipeline : pipeline.removeAlpha()).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

function from({ data, width, height, channels }) {
  return sharp(data, { raw: { width, height, channels } });
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function save() {
  await mkdir(path.dirname(cacheFile), { recursive: true });
  await mkdir(path.dirname(manifestFile), { recursive: true });
  await writeFile(manifestFile, `${JSON.stringify(manifest, null, 1)}\n`);
  await writeFile(cacheFile, JSON.stringify(cache));
}
