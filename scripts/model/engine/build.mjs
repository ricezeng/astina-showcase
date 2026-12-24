// Builds the 3D engine: public/models/engine.glb, and engine-light.glb for phones.
//   node build.mjs           everything: the shapes, their soft shading and the packing
//   node build.mjs shapes    only the shapes, into work/raw.glb
// The lettering needs the same Python as the car (see ../README.md), and the shading needs Google Chrome.

import { execFileSync, spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import fs from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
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

const model = new Model();
block(model);
sump(model);
head(model);
cover(model, letters);
distributor(model);
intake(model);
exhaust(model, letters);
timingCovers(model);
pulleys(model);
accessories(model);
belts(model);
gearbox(model);
starter(model);
stand(model);

const raw = path.join(work, 'raw.glb');
const triangles = await write(model, raw, LIFT);
console.log(`shapes: ${model.parts.length} parts, ${Math.round(triangles / 1000)} thousand triangles, ${time()}`);
if (process.argv[2] === 'shapes') process.exit();

const shading = path.join(work, 'ao.json');
await bake(raw, shading);
console.log(`shading: ${time()}`);
for (const [copy, file] of [['full', 'engine.glb'], ['light', 'engine-light.glb']]) {
  const { size, triangles: kept } = await pack(raw, shading, path.join(models, file), copy);
  console.log(`${file}: ${Math.round(size / 1024)} KB, ${Math.round(kept / 1000)} thousand triangles, ${time()}`);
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
