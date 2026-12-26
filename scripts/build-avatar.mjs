// Turn a converted Rocketbox avatar (raw.glb from FBX2glTF) into a small web-ready GLB:
// real textures (resized), no vertex colours, quantized and Meshopt-compressed.
// usage: node build-avatar.mjs <dir with raw.glb and <id>_*.jpg/png> <id> <out.glb>
// Run by scripts/build-people.sh. Needs (not app dependencies):
//   npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer fbx2gltf
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize, meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import fs from 'fs';
const [dir, id, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(`${dir}/raw.glb`);
const root = doc.getRoot();
const tex = (file, mime) => { const p = `${dir}/${file}`; if (!fs.existsSync(p)) return null; return doc.createTexture(file).setImage(fs.readFileSync(p)).setMimeType(mime); };
root.listTextures().forEach((t) => t.dispose());
for (const m of root.listMaterials()) {
  const kind = m.getName().replace(`${id}_`, '');
  m.setMetallicFactor(0).setRoughnessFactor(0.62);
  if (kind === 'opacity') {
    m.setBaseColorTexture(tex(`${id}_opacity_color.png`, 'image/png')).setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
  } else {
    m.setBaseColorTexture(tex(`${id}_${kind}_color.jpg`, 'image/jpeg'));
    const n = tex(`${id}_${kind}_normal.jpg`, 'image/jpeg'); if (n) m.setNormalTexture(n);
  }
}
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) { const c = p.getAttribute('COLOR_0'); if (c) { p.setAttribute('COLOR_0', null); c.dispose(); } }
root.listAnimations().forEach((a) => a.dispose());
// Short bone names, the same for grown-ups (Bip01) and children (Bip02): "Bip01 L UpperArm" -> "LUpperArm".
for (const n of root.listNodes()) { const nm = n.getName(); if (/^Bip0\d/.test(nm)) n.setName(nm === 'Bip01' || nm === 'Bip02' ? 'Bip' : nm.replace(/^Bip0\d /, '').replace(/ /g, '')); else if (n.getMesh()) n.setName('body'); }
await doc.transform(prune(), dedup(), weld(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
console.log(out, fs.statSync(out).size);
