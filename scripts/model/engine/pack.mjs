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
const SHINY = /^(zinc|chrome|steel|pulley|goldzinc)$/;

/** raw: the shapes from build.mjs. shading: what bake.mjs worked out. copy: 'full' or 'light'. */
export async function pack(raw, shading, output, copy = 'full') {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const model = (await io.read(raw)).setLogger(new Logger(Logger.Verbosity.ERROR));
  const ao = JSON.parse(fs.readFileSync(shading, 'utf8'));
  const limits = LIMITS[copy];
  for (const node of model.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const part = node.getParentNode()?.getName() ?? node.getName();
    for (const primitive of mesh.listPrimitives()) {
      const key = `${part}|${primitive.getMaterial().getName()}`;
      const shares = Uint8Array.from(atob(ao[key] ?? ''), (c) => c.charCodeAt(0));
      const count = primitive.getAttribute('POSITION').getCount();
      if (shares.length !== count) throw new Error(`${key}: ${shares.length} shading values for ${count} points`);
      primitive.setAttribute('_AO', model.createAccessor().setType('SCALAR').setArray(Float32Array.from(shares, (s) => s / 255)).setBuffer(primitive.getAttribute('POSITION').getBuffer()));
      thin(model, primitive, limits, SHINY.test(primitive.getMaterial().getName()));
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

function thin(model, part, { off, turn, shiny, shade }, polished) {
  const [position, normal, shading] = ['POSITION', 'NORMAL', '_AO'].map((name) => part.getAttribute(name));
  const count = position.getCount();
  const places = new Float32Array(count * 3);
  const looks = new Float32Array(count * 4); // the way each point faces, and its shading
  for (let i = 0; i < count; i++) {
    places.set(position.getElement(i, []), i * 3);
    looks.set(normal.getElement(i, []), i * 4);
    looks[i * 4 + 3] = shading.getElement(i, [])[0];
  }
  const scale = off / MeshoptSimplifier.getScale(places, 3);
  const bend = polished ? shiny : turn;
  const weights = [scale / bend, scale / bend, scale / bend, scale / shade];
  const corners = Uint32Array.from(part.getIndices().getArray());
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(corners, places, 3, looks, 4, weights, null, 0, off, ['ErrorAbsolute']);
  part.setIndices(model.createAccessor().setType('SCALAR').setArray(kept).setBuffer(position.getBuffer()));
  compactPrimitive(part);
}
