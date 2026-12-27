// Gives the engine its soft shading and makes it small enough for the web, like ../pack.mjs does
// for the car: triangles are left out only where that hardly moves a surface or changes its light.

import fs from 'node:fs';
import { Logger, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { compactPrimitive, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

// How far a surface may move, in metres, and how much the way it faces (1 is about 60 degrees)
// and its shading (0 to 1) may change: for the full engine, and for the lighter copy for phones.
const LIMITS = {
  full: { off: 0.0002, turn: 0.05, shiny: 0.012, shade: 0.04 },
  light: { off: 0.0005, turn: 0.12, shiny: 0.03, shade: 0.07 },
};
const SHINY = /^(zinc|chrome|steel|pulley|goldzinc|gear|brass)$/;
// Polished surfaces made from shapes (see sdf.mjs) for the cutaway: thinning leaves long triangles
// whose corners sit on rounded edges, which smears the light across flat faces. So their normals
// are worked out again from the triangles that are left, sharp where faces meet at more than CREASE.
const RESHADED = /^(piston|forged|camshaft|bore|cut|soot)$/;
const CREASE = Math.cos((40 * Math.PI) / 180);
// Kept whole: the timing belt runs round its pulleys in the site (see src/sections/viewer/belt.js),
// and thinned, the long triangles of its straight runs would cut across the curves.
const WHOLE = /^timingBelt\|vbelt$/;

/**
 * raw: the shapes from build.mjs. shading: what bake.mjs worked out. copy: 'full' or 'light'.
 * keep(name): which parts go in, if not all. apart: for the engine in pieces, the shading worked
 * out with every part where it ends up when the engine is taken apart, kept as _APART beside _AO.
 */
export async function pack(raw, shading, output, copy = 'full', keep = null, apart = null) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const model = (await io.read(raw)).setLogger(new Logger(Logger.Verbosity.ERROR));
  const ao = JSON.parse(fs.readFileSync(shading, 'utf8'));
  const away = apart && JSON.parse(fs.readFileSync(apart, 'utf8'));
  const limits = LIMITS[copy];
  if (keep) {
    for (const node of model.getRoot().listScenes()[0].listChildren()) {
      if (keep(node.getName())) continue;
      for (const child of node.listChildren()) child.dispose();
      node.dispose();
    }
  }
  for (const node of model.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const part = node.getParentNode()?.getName() ?? node.getName();
    for (const primitive of mesh.listPrimitives()) {
      const key = `${part}|${primitive.getMaterial().getName()}`;
      const count = primitive.getAttribute('POSITION').getCount();
      for (const [name, from] of [['_AO', ao], ['_APART', away]]) {
        if (!from) continue;
        const shares = Uint8Array.from(atob(from[key] ?? ''), (c) => c.charCodeAt(0));
        if (shares.length !== count) throw new Error(`${key}: ${shares.length} shading values for ${count} points`);
        primitive.setAttribute(name, model.createAccessor().setType('SCALAR').setArray(Float32Array.from(shares, (s) => s / 255)).setBuffer(primitive.getAttribute('POSITION').getBuffer()));
      }
      const finish = primitive.getMaterial().getName();
      if (WHOLE.test(key)) continue;
      if (RESHADED.test(finish)) {
        thin(model, primitive, { ...limits, turn: 1 }, false); // the normals don't matter: they are made again
        reshade(model, primitive);
      } else thin(model, primitive, limits, SHINY.test(finish));
    }
  }
  await model.transform(
    weld(),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ quantizePosition: 16, quantizeNormal: 12, quantizeGeneric: 8, quantizationVolume: 'mesh' }),
    prune({ keepAttributes: true }),
  );
  model.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(output, model);
  const triangles = model.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0);
  return { size: fs.statSync(output).size, triangles };
}

/** Normals from the triangles round each corner that face within CREASE of its own: smooth on curves, sharp at edges. Corners split where they differ. */
function reshade(model, part) {
  const position = part.getAttribute('POSITION');
  const corners = part.getIndices().getArray();
  const places = position.getArray();
  const faces = new Float32Array(corners.length); // each triangle's normal, as long as twice its area
  const units = new Float32Array(corners.length);
  const touching = Array.from({ length: position.getCount() }, () => []);
  for (let t = 0; t < corners.length; t += 3) {
    const [a, b, c] = [corners[t] * 3, corners[t + 1] * 3, corners[t + 2] * 3];
    const u = [0, 1, 2].map((k) => places[b + k] - places[a + k]);
    const v = [0, 1, 2].map((k) => places[c + k] - places[a + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) {
      faces[t + k] = n[k];
      units[t + k] = n[k] / length;
    }
    for (let k = 0; k < 3; k++) touching[corners[t + k]].push(t);
  }
  const old = new Map(part.listSemantics().map((semantic) => [semantic, part.getAttribute(semantic)]));
  const sources = []; // the old point each new one copies
  const normals = [];
  const kept = new Map(); // old point and normal → new point
  const index = new Uint32Array(corners.length);
  for (let t = 0; t < corners.length; t++) {
    const point = corners[t];
    const face = t - (t % 3);
    const sum = [0, 0, 0];
    for (const other of touching[point]) {
      if (units[face] * units[other] + units[face + 1] * units[other + 1] + units[face + 2] * units[other + 2] < CREASE) continue;
      for (let k = 0; k < 3; k++) sum[k] += faces[other + k];
    }
    const length = Math.hypot(...sum) || 1;
    const normal = sum.map((value) => value / length);
    const key = `${point}|${normal.map((value) => Math.round(value * 2000)).join(',')}`;
    if (!kept.has(key)) {
      kept.set(key, sources.length);
      sources.push(point);
      normals.push(...normal);
    }
    index[t] = kept.get(key);
  }
  for (const [semantic, accessor] of old) {
    const size = accessor.getElementSize();
    const from = accessor.getArray();
    const to = semantic === 'NORMAL' ? Float32Array.from(normals) : new from.constructor(sources.length * size);
    if (semantic !== 'NORMAL') sources.forEach((source, i) => to.set(from.subarray(source * size, source * size + size), i * size));
    part.setAttribute(semantic, model.createAccessor().setType(accessor.getType()).setArray(to).setBuffer(accessor.getBuffer()));
  }
  part.setIndices(model.createAccessor().setType('SCALAR').setArray(index).setBuffer(position.getBuffer()));
}

function thin(model, part, { off, turn, shiny, shade }, polished) {
  const [position, normal, shading, apart] = ['POSITION', 'NORMAL', '_AO', '_APART'].map((name) => part.getAttribute(name));
  const count = position.getCount();
  const size = apart ? 5 : 4;
  const places = new Float32Array(count * 3);
  const looks = new Float32Array(count * size); // the way each point faces, and its shading, together and apart
  for (let i = 0; i < count; i++) {
    places.set(position.getElement(i, []), i * 3);
    looks.set(normal.getElement(i, []), i * size);
    looks[i * size + 3] = shading.getElement(i, [])[0];
    if (apart) looks[i * size + 4] = apart.getElement(i, [])[0];
  }
  const scale = off / MeshoptSimplifier.getScale(places, 3);
  const bend = polished ? shiny : turn;
  const weights = [scale / bend, scale / bend, scale / bend, scale / shade, scale / shade].slice(0, size);
  const corners = Uint32Array.from(part.getIndices().getArray());
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(corners, places, 3, looks, size, weights, null, 0, off, ['ErrorAbsolute']);
  part.setIndices(model.createAccessor().setType('SCALAR').setArray(kept).setBuffer(position.getBuffer()));
  compactPrimitive(part);
}
