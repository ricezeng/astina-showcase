// Turns the originals in references/ into web-ready files in public/media/.
//
//   npm run media              process anything new or changed
//   npm run media -- --force   redo everything
//   npm run media -- hero      only jobs whose output name contains "hero"
//
// What to process is listed in scripts/media.config.json.
// Originals are only ever opened for reading. Output files carry no metadata,
// so GPS positions, dates and serial numbers never reach the website.
// Free files from other sites (the place the car stands in) are downloaded once into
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
import { processSky, processSurface } from './battle.mjs';
import { processPlace } from './place.mjs';
import { processSprites } from './plants.mjs';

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
manifest.places ??= {};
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
    for (const { url, md5 } of step.downloads ?? []) if (!existsSync(downloaded(url))) await download(url, downloaded(url), md5);
    if (!existsSync(source)) {
      // An original that has gone (moved, or left off this computer) keeps what was made from it.
      if (!step.outputs().every((f) => existsSync(path.join(outDir, f)))) throw new Error(`"${step.id}" needs references/${step.from}, which doesn't exist.`);
      console.log(`  ${step.id}: kept as it was, as references/${step.from} isn't there`);
      continue;
    }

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
    for (const kind of ['images', 'videos', 'places']) {
      const wanted = new Set((kind === 'places' ? [...config.places ?? [], ...config.skies ?? [], ...config.surfaces ?? [], ...config.sprites ?? []] : config[kind] ?? []).map((job) => job.out));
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
  for (const job of config.places ?? []) {
    steps.push({
      id: job.out,
      from: job.from ?? path.relative(sourceDir, downloaded(job.download)),
      downloads: job.download ? [{ url: job.download, md5: job.md5 }] : [],
      inputs: [job, 'place 2'],
      outputs: () => manifest.places[job.out]?.files ?? ['missing'],
      work: async (source) => {
        const files = await processPlace(job, source, path.join(outDir, job.out));
        manifest.places[job.out] = { files: files.map((ending) => `${job.out}${ending}`), credit: job.credit };
      },
    });
  }
  // The battlefield's sky, and the surfaces that its city, ground and machines are made of.
  const free = (job, downloads, version, process) => steps.push({
    id: job.out,
    from: path.relative(sourceDir, downloaded(downloads[0].url)),
    downloads,
    inputs: [job, version],
    outputs: () => manifest.places[job.out]?.files ?? ['missing'],
    work: async () => {
      const files = await process(...downloads.map(({ url }) => downloaded(url)), path.join(outDir, job.out));
      manifest.places[job.out] = { files: files.map((ending) => `${job.out}${ending}`), credit: job.credit };
    },
  });
  for (const job of config.skies ?? []) free(job, [{ url: job.download, md5: job.md5 }], 'sky 4', processSky);
  for (const job of config.surfaces ?? []) free(job, [job.colour, job.bumps, job.rough], 'surface 1', processSurface);
  // The leaves of Drive's plants, cut out and packed on one sheet.
  for (const job of config.sprites ?? []) free(job, Object.values(job.sources).flatMap((source) => [source.colour, source.alpha]), 'sprites 1', (...files) => processSprites(job, files.slice(0, -1), files.at(-1)));
  return steps;
}

/** Where a file from another site is kept. */
function downloaded(url) {
  return path.join(downloadDir, path.basename(new URL(url).pathname));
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
