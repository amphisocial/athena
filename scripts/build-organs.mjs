// Build the realistic organ models for the 3D theater from the HuBMAP Human Reference
// Atlas 3D reference organs (male, v1.2, CC BY 4.0). Each organ becomes one small .glb
// with one mesh per teachable part (named by the part), simplified and compressed.
// usage: node build-organs.mjs [organ ...]
// Needs (not app dependencies): npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
// Source files: https://raw.githubusercontent.com/hubmapconsortium/ccf-releases/main/v1.2/models/<name>.glb into $HRA_SRC
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, prune, unpartition, transformPrimitive, joinPrimitives, simplify, weld, quantize, meshopt, dedup, center } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import fs from 'fs';

const SRC = process.env.HRA_SRC || '/tmp/probe/hra/';
const OUT = process.env.OUT || new URL('../public/models3d/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

// parts: [partName, regex on the source node name]; first match wins. Nodes that match
// nothing (and `drop`) are left out.
const ORGANS = {
  heart: {
    files: ['VH_M_Heart.glb', 'VH_M_Blood_Vasculature.glb'], ratio: 0.3,
    parts: [
      ['right atrium', /right_cardiac_atrium/], ['left atrium', /left_cardiac_atrium/],
      ['right ventricle', /heart_right_ventricle/], ['left ventricle', /heart_left_ventricle/],
      ['septum', /interventricular_septum/], ['valves', /valve|papillary/],
      ['aorta', /ascending_aorta|aortic_arch|brachiocephalic_artery_a|left_common_carotid_artery_a|left_subclavian_artery_a|descending_aorta_a$/],
      ['pulmonary artery', /pulmonary_trunk|pulmonary_artery_[LR]/],
      ['pulmonary veins', /pulmonary_vein_[LR]_(inf|sup)/],
      ['vena cava', /superior_vena_cava|inferior_vena_cava_a$/],
      ['coronary arteries', /left_coronary_artery|right_coronary_artery|diagonal_branch/],
      ['cardiac veins', /cardiac_vein|coronary_sinus/],
    ],
  },
  lungs: {
    files: ['VH_M_Lung.glb'], ratio: 0.2,
    parts: [['trachea', /trachea|tracheal|carina|cricoid|thyroid_cartilage|epiglott|arytenoid|corniculate/], ['bronchi', /hilum|bronch(?!opulmonary)/], ['left lung', /left_|_L$/], ['right lung', /right_|_R$/]],
  },
  kidney: {
    files: ['VH_M_Kidney_L.glb'], ratio: 0.3,
    parts: [['capsule', /capsule/], ['cortex', /cortex|renal_column/], ['renal pyramids', /pyramid|papilla/], ['renal pelvis', /pelvis|calyx|calyces|hilum/]],
  },
  liver: {
    files: ['VH_M_Liver.glb'], ratio: 0.3,
    parts: [['right lobe', /right_|caudate/], ['left lobe', /left_|quadrate/], ['ligaments', /ligament/], ['liver', /capsule|surface|impression|bare_area|porta/]],
    drop: /capsule/,
  },
  eye: {
    files: ['VH_M_Eye_L.glb'], ratio: 0.12,
    parts: [['cornea', /cornea_L/], ['iris', /iris/], ['pupil', /pupil/], ['lens', /lens_L$/], ['retina', /retina|macula|fovea/], ['optic nerve', /optic_disc/], ['sclera', /sclera/], ['vitreous humor', /vitreous/], ['ciliary body', /ciliary/], ['choroid', /choroid/]],
    drop: /conjunctiva|ora_serrata|schlemm|trabecular|aqueous|suspensory|corneo/,
  },
  brain: {
    files: ['Allen_M_Brain.glb'], ratio: 0.17,
    parts: [
      ['cerebellum', /cerebell|vermis|paravermis/],
      ['brainstem', /pons|medulla|midbrain|tegmentum|peduncle|tectum|colliculus|cerebral_peduncle/],
      ['frontal lobe', /frontal|precentral|orbital|rectus|opercul|triangular|paracentral|rostral_gyrus|frontomarginal/],
      ['parietal lobe', /parietal|postcentral|supramarginal|angular|precuneus|supraparietal/],
      ['occipital lobe', /occipital|cuneus|lingual|calcarine/],
      ['temporal lobe', /temporal|fusiform|parahippocampal|temporal_pole|transverse|planum|ambiens|perirhinal/],
    ],
    drop: /white_matter|caudate|putamen|pallid|thalam|hippocamp|amygd|claustrum|accumbens|septal|olfactory|basal_forebrain|nucleus|callosum|ventricle|insula|cingulate|fornix|hypothal|deep_nuclei|central_canal|agranular|piriform/,
  },
  intestine: {
    files: ['VH_M_Small_Intestine.glb'], ratio: 0.3,
    parts: [['duodenum', /duoden|ampulla|santorini/], ['jejunum', /jejunum/], ['ileum', /ileum/]],
  },
};

await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const wanted = process.argv.slice(2);

for (const [name, cfg] of Object.entries(ORGANS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const files = cfg.files.map((f) => (f.startsWith('/') ? f : SRC + f));
  const doc = await io.read(files[0]);
  for (const f of files.slice(1)) mergeDocuments(doc, await io.read(f));
  const root = doc.getRoot();
  const buckets = new Map();
  const unmatched = [];
  for (const scene of root.listScenes()) scene.traverse((n) => {
    const mesh = n.getMesh(); if (!mesh) return;
    const nm = n.getName();
    if (cfg.drop && cfg.drop.test(nm)) return;
    const hit = cfg.parts.find(([, re]) => re.test(nm));
    if (!hit) { unmatched.push(nm); return; }
    if (!buckets.has(hit[0])) buckets.set(hit[0], []);
    const m = n.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const c = p.clone();
      for (const a of ['COLOR_0', 'TANGENT', 'TEXCOORD_0']) c.setAttribute(a, null);
      transformPrimitive(c, m);
      buckets.get(hit[0]).push(c);
    }
  });
  // A fresh scene: one node and one material per part.
  const scene = doc.createScene(name);
  const group = doc.createNode(name); scene.addChild(group);
  for (const [part] of cfg.parts) {
    const prims = buckets.get(part); if (!prims) continue;
    // Same shape of data for every piece, so they can be joined into one mesh.
    const noNormals = prims.some((p) => !p.getAttribute('NORMAL'));
    for (const p of prims) {
      p.setMaterial(null);
      if (noNormals) p.setAttribute('NORMAL', null);
      for (const sem of p.listSemantics()) if (!['POSITION', 'NORMAL'].includes(sem)) p.setAttribute(sem, null);
      if (!p.getIndices()) {
        const n = p.getAttribute('POSITION').getCount();
        p.setIndices(doc.createAccessor().setType('SCALAR').setArray(n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i)));
      }
    }
    const joined = prims.length > 1 ? joinPrimitives(prims) : prims[0];
    joined.setMaterial(doc.createMaterial(part).setBaseColorFactor([0.8, 0.5, 0.5, 1]));
    group.addChild(doc.createNode(part).setMesh(doc.createMesh(part).addPrimitive(joined)));
  }
  for (const s of root.listScenes()) if (s !== scene) s.dispose();
  root.setDefaultScene(scene);
  await doc.transform(
    prune(), unpartition(), dedup(), weld({}),
    simplify({ simplifier: MeshoptSimplifier, ratio: cfg.ratio, error: 0.003 }),
    center({ pivot: 'center' }), prune(),
    quantize({ pattern: /^(POSITION|NORMAL)$/ }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  );
  const out = OUT + name + '.glb';
  await io.write(out, doc);
  let tris = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices() ? p.getIndices().getCount() / 3 : 0;
  if (process.env.ALL) console.log(unmatched.join(' ')); console.log(name, 'parts', [...buckets.keys()].join(', '), '| tris', Math.round(tris), '| kb', Math.round(fs.statSync(out).size / 1024), unmatched.length ? '| unmatched ' + unmatched.slice(0, 12).join(' ') + (unmatched.length > 12 ? ' …' + unmatched.length : '') : '');
}
