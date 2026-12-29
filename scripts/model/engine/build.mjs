// Builds the 3D engine: public/models/engine.glb, and engine-light.glb for phones; its inside for
// the cutaway, engine-inside.glb and engine-inside-light.glb; and the engine in pieces for taking
// it apart, engine-parts.glb and engine-parts-light.glb.
//   node build.mjs           everything: the shapes, their soft shading and the packing
//   node build.mjs shapes    only the shapes, into work/raw.glb, work/raw-inside.glb and work/raw-parts.glb
//   node build.mjs inside    only the inside, all the way
//   node build.mjs parts     only the engine in pieces, all the way
//   node build.mjs whole     only the engine put together, all the way, once the inside is done
//                            (it borrows shading from it): inside and parts can run side by side
//   node build.mjs check     only whether any of the pieces runs into another, taken apart
//   node build.mjs check 15-19   the same for those steps only (and, with the last, taken apart):
//                            ranges can be checked side by side
// The lettering needs the same Python as the car (see ../README.md), and the shading needs Google Chrome.

import { execFileSync, spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import fs from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LIFT } from './dims.mjs';
import { Model, write } from './kit.mjs';
import { pack } from './pack.mjs';
import { block, sump } from './parts/block.mjs';
import { exhaust } from './parts/exhaust.mjs';
import { accessories, belts, pulleys, timingCovers } from './parts/front.mjs';
import { gearbox, starter } from './parts/gearbox.mjs';
import { insideParts } from './parts/inside.mjs';
import { intake } from './parts/intake.mjs';
import { stand } from './parts/stand.mjs';
import { STEPS, engineInPieces, layout, offsetAt, samples } from './parts/pieces.mjs';
import { cover, distributor, head } from './parts/top.mjs';
import { WORKS } from './parts/transaxle.mjs';

const here = import.meta.dirname;
const work = path.join(here, 'work');
const models = path.resolve(here, '../../../public/models');
const python = process.env.PYTHON ?? path.join(here, '../.venv/bin/python');
const TEXTS = ['DOHC 16-VALVE', 'mazda', 'HOT'];
const started = Date.now();
const time = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;

fs.mkdirSync(work, { recursive: true });
const lettersFile = path.join(here, 'letters.json'); // the outlines of the texts, kept so that Python is only needed for a new one
const known = fs.existsSync(lettersFile) && JSON.parse(fs.readFileSync(lettersFile, 'utf8'));
if (!known || TEXTS.some((text) => !known.texts[text])) execFileSync(python, ['-I', path.join(here, 'letters.py'), lettersFile, ...TEXTS], { stdio: 'inherit' });
const letters = JSON.parse(fs.readFileSync(lettersFile, 'utf8'));

/** The parts that stay on when the engine is cut open, and with covering: the castings and covers that hide the inside. */
function outside(model, covering = true) {
  if (covering) {
    block(model);
    sump(model);
    head(model);
    cover(model, letters);
  }
  distributor(model, { cap: covering }); // cut open, a clear cap of its own: see parts/inside.mjs
  intake(model);
  if (covering) {
    exhaust(model, letters);
    timingCovers(model);
  }
  pulleys(model);
  accessories(model);
  belts(model);
  gearbox(model);
  starter(model);
  stand(model);
}

const only = process.argv[2];
const jobs = [];
if (only === 'check') {
  const [from, to] = (process.argv[3] ?? '').split('-').map(Number);
  check(engineInPieces(letters), from || 1, to || from || STEPS);
  process.exit();
}
// The inside is shaded among the outside parts that stay on, but only its own parts are kept.
if (only !== 'parts' && only !== 'whole') {
  const cutOpen = new Model();
  outside(cutOpen, false);
  const theirs = new Set(cutOpen.parts.map((part) => part.name));
  insideParts(cutOpen, letters);
  jobs.push({ model: cutOpen, raw: 'raw-inside.glb', shading: 'ao-inside.json', files: [['full', 'engine-inside.glb'], ['light', 'engine-inside-light.glb']], keep: (name) => !theirs.has(name) });
}
// The engine in pieces is shaded twice: put together, and with every part where it ends up taken
// apart, each piece by itself, as it is when the site shows it on its own. The site goes from one
// to the other as each part comes off.
if (only === 'parts' || only === 'shapes' || !only) {
  const model = engineInPieces(letters);
  const extras = { hoist: hoist(model), steps: STEPS, gearbox: WORKS };
  jobs.push({ model, raw: 'raw-parts.glb', shading: 'ao-parts.json', extras, files: [['full', 'engine-parts.glb'], ['light', 'engine-parts-light.glb']], apart: 'ao-parts-apart.json' });
  jobs.push({ model, raw: 'raw-parts-apart.glb', shading: 'ao-parts-apart.json', moved: (part) => offsetAt(part.name, Infinity), alone: true, files: [] });
}
if (only !== 'inside' && only !== 'parts') {
  // The gearbox and starter are bolted to the block, and cut open, their faces against it show. So
  // their shading comes from the engine cut open; closed up, those faces are out of sight anyway.
  const model = new Model();
  outside(model);
  jobs.push({ model, raw: 'raw.glb', shading: 'ao.json', files: [['full', 'engine.glb'], ['light', 'engine-light.glb']], borrow: { from: 'ao-inside.json', parts: /^(gearbox|starter)\|/ } });
}

for (const job of jobs) {
  job.raw = path.join(work, job.raw);
  const triangles = await write(job.model, job.raw, LIFT, { moved: job.moved, extras: job.extras });
  console.log(`${path.basename(job.raw)}: ${job.model.parts.length} parts, ${Math.round(triangles / 1000)} thousand triangles, ${time()}`);
}
if (only === 'shapes') process.exit();

// Shaded first, so that the engine in pieces has both its shadings when it is packed
// Two at a time, as each mostly waits for the graphics card.
const toShade = [...jobs];
await Promise.all([0, 1].map(async () => {
  for (let job = toShade.shift(); job; job = toShade.shift()) {
    await bake(job.raw, path.join(work, job.shading), job.alone);
    console.log(`${job.shading}: ${time()}`);
  }
}));
for (const { raw, shading, files, keep, borrow, apart } of jobs) {
  const shades = path.join(work, shading);
  if (borrow) {
    const own = JSON.parse(await readFile(shades, 'utf8'));
    const lent = JSON.parse(await readFile(path.join(work, borrow.from), 'utf8'));
    for (const key of Object.keys(own)) if (borrow.parts.test(key)) own[key] = lent[key];
    await writeFile(shades, JSON.stringify(own));
  }
  for (const [copy, file] of files) {
    const { size, triangles: kept } = await pack(raw, shades, path.join(models, file), copy, keep, apart && path.join(work, apart));
    console.log(`${file}: ${Math.round(size / 1024)} KB, ${Math.round(kept / 1000)} thousand triangles, ${time()}`);
  }
}
process.exit();

/**
 * How far the engine in pieces is lifted off its stand before it comes apart, so that what comes
 * off underneath clears the stand.
 */
function hoist(model) {
  const standing = new Model();
  stand(standing);
  const top = Math.max(...standing.parts.flatMap((part) => part.merged().map(([, g]) => (g.computeBoundingBox(), g.boundingBox.max.y))));
  let lowest = Infinity;
  for (const part of model.parts) {
    const [, dy] = offsetAt(part.name, Infinity);
    for (const [, g] of part.merged()) {
      g.computeBoundingBox();
      lowest = Math.min(lowest, g.boundingBox.min.y + Math.min(0, dy));
    }
  }
  return Math.round(Math.max(0, top - lowest + 0.05) * 1000) / 1000;
}

/**
 * Whether any piece runs into another: where they all end up, and on the way, a few times through
 * each step. Parts that touch when a step starts, or ride together, are let be.
 */
function check(model, from, to) {
  const points = samples(model);
  console.log(`${model.parts.length} parts, ${Math.round(points.reduce((sum, [, p]) => sum + p.length / 3, 0) / 1000)} thousand points, steps ${from} to ${to}, ${time()}`);
  for (const line of layout(points, from, to)) console.log(line);
  console.log(`checked, ${time()}`);
}

/** Works out the soft shading in a hidden Chrome window: see bake.js. alone: each piece by itself. */
async function bake(model, output, alone = false) {
  const three = path.resolve(here, '../../../node_modules/three');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
  const profile = await mkdtemp(path.join(tmpdir(), 'engine-bake-'));
  let browser;
  try {
    const result = await new Promise((resolve, reject) => {
      const server = http.createServer(async (request, response) => {
        if (request.method === 'POST') {
          const parts = [];
          for await (const part of request) parts.push(part);
          response.end();
          return request.url === '/done' ? resolve(Buffer.concat(parts).toString()) : reject(new Error(Buffer.concat(parts).toString()));
        }
        const address = new URL(request.url, 'http://localhost').pathname;
        const file = address === '/' ? path.join(here, 'bake.html') : address === '/model.glb' ? model : address.startsWith('/three/') ? path.join(three, path.normalize(address.slice(6))) : path.join(here, path.basename(address));
        response.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream');
        createReadStream(file).on('error', () => response.writeHead(404).end()).pipe(response);
      });
      server.listen(0, '127.0.0.1', () => {
        const chrome = process.env.CHROME ?? // the usual place on a Mac; on another computer, set CHROME to where it is
           '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
        browser = spawn(chrome, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--enable-gpu', '--ignore-gpu-blocklist', `http://127.0.0.1:${server.address().port}/${alone ? '?alone' : ''}`], { stdio: 'ignore' });
        browser.on('error', reject);
        browser.on('exit', () => reject(new Error('Chrome closed before the shading was done.')));
      });
      setTimeout(() => reject(new Error('The shading took longer than ten minutes.')), 600_000).unref();
    });
    fs.writeFileSync(output, result);
  } finally {
    browser?.removeAllListeners('exit').kill();
    // On Windows, Chrome can hold on to its files a little longer: a folder left in the temporary ones does no harm
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}
