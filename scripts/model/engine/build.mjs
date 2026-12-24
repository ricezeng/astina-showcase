// Builds the 3D engine: public/models/engine.glb, and engine-light.glb for phones, and its inside
// for the cutaway: engine-inside.glb and engine-inside-light.glb.
//   node build.mjs           everything: the shapes, their soft shading and the packing
//   node build.mjs shapes    only the shapes, into work/raw.glb and work/raw-inside.glb
//   node build.mjs inside    only the inside, all the way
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
import { cover, distributor, head } from './parts/top.mjs';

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
  distributor(model);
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
// The inside is shaded among the outside parts that stay on, but only its own parts are kept.
const cutOpen = new Model();
outside(cutOpen, false);
const theirs = new Set(cutOpen.parts.map((part) => part.name));
insideParts(cutOpen, letters);
jobs.push({ model: cutOpen, raw: 'raw-inside.glb', shading: 'ao-inside.json', files: [['full', 'engine-inside.glb'], ['light', 'engine-inside-light.glb']], keep: (name) => !theirs.has(name) });
if (only !== 'inside') {
  // The gearbox and starter are bolted to the block, and cut open, their faces against it show. So
  // their shading comes from the engine cut open; closed up, those faces are out of sight anyway.
  const model = new Model();
  outside(model);
  jobs.push({ model, raw: 'raw.glb', shading: 'ao.json', files: [['full', 'engine.glb'], ['light', 'engine-light.glb']], borrow: { from: 'ao-inside.json', parts: /^(gearbox|starter)\|/ } });
}

for (const job of jobs) {
  job.raw = path.join(work, job.raw);
  const triangles = await write(job.model, job.raw, LIFT);
  console.log(`${path.basename(job.raw)}: ${job.model.parts.length} parts, ${Math.round(triangles / 1000)} thousand triangles, ${time()}`);
}
if (only === 'shapes') process.exit();

for (const { raw, shading, files, keep, borrow } of jobs) {
  const shades = path.join(work, shading);
  await bake(raw, shades);
  console.log(`shading: ${time()}`);
  if (borrow) {
    const own = JSON.parse(await readFile(shades, 'utf8'));
    const lent = JSON.parse(await readFile(path.join(work, borrow.from), 'utf8'));
    for (const key of Object.keys(own)) if (borrow.parts.test(key)) own[key] = lent[key];
    await writeFile(shades, JSON.stringify(own));
  }
  for (const [copy, file] of files) {
    const { size, triangles: kept } = await pack(raw, shades, path.join(models, file), copy, keep);
    console.log(`${file}: ${Math.round(size / 1024)} KB, ${Math.round(kept / 1000)} thousand triangles, ${time()}`);
  }
}
process.exit();

/** Works out the soft shading in a hidden Chrome window: see bake.js. */
async function bake(model, output) {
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
        const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
        browser = spawn(chrome, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--enable-gpu', '--ignore-gpu-blocklist', `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
        browser.on('error', reject);
        browser.on('exit', () => reject(new Error('Chrome closed before the shading was done.')));
      });
      setTimeout(() => reject(new Error('The shading took longer than ten minutes.')), 600_000).unref();
    });
    fs.writeFileSync(output, result);
  } finally {
    browser?.removeAllListeners('exit').kill();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
