// usage: node uvmask.mjs raw.glb out.json -> per material, per dominant bone, triangles in UV
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'fs';
const [file, out] = process.argv.slice(2);
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(file);
const res = {};
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); const skin = node.getSkin(); if (!mesh || !skin) continue;
  const joints = skin.listJoints().map((j) => j.getName());
  for (const p of mesh.listPrimitives()) {
    const mat = p.getMaterial() ? p.getMaterial().getName() : '?';
    const uv = p.getAttribute('TEXCOORD_0'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), idx = p.getIndices();
    const bone = (v) => { const j = J.getElement(v, []), w = W.getElement(v, []); let b = 0; for (let k = 1; k < 4; k++) if (w[k] > w[b]) b = k; return joints[j[b]]; };
    const tris = res[mat] = res[mat] || {};
    for (let i = 0; i < idx.getCount(); i += 3) {
      const vs = [idx.getScalar(i), idx.getScalar(i + 1), idx.getScalar(i + 2)];
      const bs = vs.map(bone); const b = bs[0];
      (tris[b] = tris[b] || []).push(vs.map((v) => uv.getElement(v, [])));
    }
  }
}
fs.writeFileSync(out, JSON.stringify(res));
for (const m in res) console.log(m, Object.entries(res[m]).map(([k, v]) => `${k}:${v.length}`).join(' '));
