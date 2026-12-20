// Makes the model small enough for the web.
//   node pack.mjs in.glb out.glb [share of triangles to keep, such as 0.1 for a game]

import fs from 'node:fs';
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [input, output, keep] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const model = (await io.read(input)).setLogger(new Logger(Logger.Verbosity.ERROR));

await model.transform(
  // The materials differ only by name, so they must not be merged.
  dedup({ propertyTypes: [PropertyType.ACCESSOR] }),
  weld(),
  ...(keep ? [simplify({ simplifier: MeshoptSimplifier, ratio: Number(keep), error: 0.0012 })] : []),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14, quantizeGeneric: 8, quantizationVolume: 'mesh' }),
  prune({ keepAttributes: true }),
);
model.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(output, model);

const parts = model.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
const triangles = parts.reduce((sum, part) => sum + part.getIndices().getCount() / 3, 0);
console.log(`${output}: ${(fs.statSync(output).size / 1024).toFixed(0)} KB, ${triangles} triangles, ${model.getRoot().listMaterials().length} materials`);
