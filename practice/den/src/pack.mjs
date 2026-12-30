// Compresses the exported model.  node pack.mjs raw.glb den.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(process.argv[2]);
const textured = new Set(['leather', 'leather2', 'fabric']);
for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
  const small = !p.getAttribute('TEXCOORD_1');
  if (small && !textured.has(p.getMaterial()?.getName())) p.setAttribute('TEXCOORD_0', null);
  if (!small) p.setAttribute('COLOR_0', null);
}
await doc.transform(dedup(), weld(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeColor: 8, quantizeTexcoord: 14 }));
await io.write(process.argv[3], doc);
