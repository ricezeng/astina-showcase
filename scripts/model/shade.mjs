// Works out the soft shading of the model, with the graphics card of a hidden Chrome window.
//   node shade.mjs model.glb shading.json
// Set CHROME to the program's path if Chrome isn't in the usual place on a Mac.

import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [model, output] = process.argv.slice(2).map((file) => path.resolve(file));
const here = import.meta.dirname;
const three = path.resolve(here, '../../node_modules/three');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const started = Date.now();

const profile = await mkdtemp(path.join(tmpdir(), 'car-shade-'));
let browser;
try {
  const result = await new Promise((resolve, reject) => {
    const server = http.createServer(async (request, response) => {
      if (request.method === 'POST') {
        const parts = [];
        for await (const part of request) parts.push(part);
        response.end();
        const text = Buffer.concat(parts).toString();
        return request.url === '/done' ? resolve(text) : reject(new Error(text));
      }
      const file = fileFor(new URL(request.url, 'http://localhost').pathname);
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
  await writeFile(output, result);
  console.log(`${path.basename(output)}: ${Object.keys(JSON.parse(result)).length} parts in ${Math.round((Date.now() - started) / 1000)} s`);
} finally {
  browser?.removeAllListeners('exit').kill();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit();

function fileFor(address) {
  if (address === '/') return path.join(here, 'shade.html');
  if (address === '/model.glb') return model;
  if (address.startsWith('/three/')) return path.join(three, path.normalize(address.slice(6)));
  return path.join(here, path.basename(address));
}
