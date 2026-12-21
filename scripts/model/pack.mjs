// Makes the model small enough for the web.
//   node pack.mjs in.glb out.glb          the full car
//   node pack.mjs in.glb out.glb light    a lighter copy that looks the same, for phones and for Drive

import fs from 'node:fs';
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [input, output, copy] = process.argv.slice(2);

// How far the light copy may differ from the full car: off is how far a surface may move, in metres.
// shiny and matt are how much the way it faces may change (1 is about 60 degrees), as that shows in
// the light on it. shade is how much its soft shading may change, from 0 to 1.
const LIMITS = { off: 0.0004, shiny: 0.006, matt: 0.12, shade: 0.05, shadow: 0.01 };
const SHINY = /^(silver|mirror|flap)/;

// These stay whole. Reflections in paint, glass, wheels and polished trim show every missing triangle, and
// narrow seals catch the light along their whole length when their rounded edges go. The lamps
// lie about a millimetre above the parts behind them, and with fewer triangles the two would show
// through each other. The plate and dials carry pictures, and the shading behind the plate needs all its points.
const WHOLE = new Set([
  'paint', 'spoiler', 'glassF', 'glassS', 'glassR', 'rubber', 'blackgloss', 'chrome', 'badge', 'alloy',
  'red', 'amber', 'reflex', 'revlens', 'panelred', 'orange', 'indorange', 'clearlens', 'reflector', 'headglass', 'plate', 'gauges', 'recess',
]);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const model = (await io.read(input)).setLogger(new Logger(Logger.Verbosity.ERROR));

await model.transform(
  // The materials differ only by name, so they must not be merged.
  dedup({ propertyTypes: [PropertyType.ACCESSOR] }),
  weld(),
  thin,
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14, quantizeGeneric: 8, quantizationVolume: 'mesh' }),
  prune({ keepAttributes: true }),
);

/** For the light copy: leaves triangles out wherever that stays within the limits. */
function thin(model) {
  if (copy !== 'light') return;
  for (const mesh of model.getRoot().listMeshes()) {
    for (const part of mesh.listPrimitives()) {
      const name = part.getMaterial().getName();
      if (!WHOLE.has(name)) thinPart(part, SHINY.test(name) ? LIMITS.shiny : LIMITS.matt, name === 'ground' ? LIMITS.shadow : LIMITS.shade);
    }
  }
}

function thinPart(part, turn, shade) {
  const [position, normal, shading] = ['POSITION', 'NORMAL', '_AO'].map((name) => part.getAttribute(name));
  const places = new Float32Array(position.getCount() * 3);
  const looks = new Float32Array(position.getCount() * 4); // the way each point faces, and its shading
  for (let i = 0; i < position.getCount(); i++) {
    places.set(position.getElement(i, []), i * 3);
    looks.set(normal.getElement(i, []), i * 4);
    looks[i * 4 + 3] = shading ? shading.getElement(i, [])[0] : 1;
  }
  // The simplifier adds the changes in place and in looks up as one distance, on a scale where the
  // part is 1 across. These weights make each limit count as much as moving by the distance off.
  const off = LIMITS.off / MeshoptSimplifier.getScale(places, 3);
  const weights = [off / turn, off / turn, off / turn, off / shade];
  const corners = Uint32Array.from(part.getIndices().getArray());
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(corners, places, 3, looks, 4, weights, null, 0, LIMITS.off, ['ErrorAbsolute']);
  part.setIndices(model.createAccessor().setType('SCALAR').setArray(kept).setBuffer(position.getBuffer()));
  compactPrimitive(part);
}

model.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(output, model);

const parts = model.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
const triangles = parts.reduce((sum, part) => sum + part.getIndices().getCount() / 3, 0);
console.log(`${output}: ${(fs.statSync(output).size / 1024).toFixed(0)} KB, ${triangles} triangles, ${model.getRoot().listMaterials().length} materials`);
