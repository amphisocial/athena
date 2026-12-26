# 3D organ models: sources and licenses

The organ models in this folder (heart, lungs, brain, kidney, liver, eye and intestine)
are simplified and compressed versions of 3D reference organs from the
**Human Reference Atlas (HRA), HuBMAP Consortium**.

- Source: https://github.com/hubmapconsortium/ccf-releases (v1.2 models)
- Library page: https://hubmapconsortium.github.io/ccf/pages/ccf-3d-reference-library.html
- Original models by Kristen Browne and Heidi Schlehlein, HuBMAP / Human Reference Atlas
- License: Creative Commons Attribution 4.0 International (CC BY 4.0),
  https://creativecommons.org/licenses/by/4.0/

Changes made for Boardsy: parts merged and renamed for teaching (for example
"left ventricle", "aorta"), meshes simplified, colors restyled, and files compressed
with Meshopt. These changes are ours and are not endorsed by HuBMAP.

| File | Built from |
|---|---|
| heart.glb | VH_M_Heart.glb, plus the great vessels from VH_M_Blood_Vasculature.glb |
| lungs.glb | VH_M_Lung.glb |
| brain.glb | Allen_M_Brain.glb |
| kidney.glb | VH_M_Kidney_L.glb |
| liver.glb | VH_M_Liver.glb |
| eye.glb | VH_M_Eye_L.glb |
| intestine.glb | VH_M_Small_Intestine.glb |

The loaders in /vendor (GLTFLoader.r128.js, meshopt_decoder.r128.js) come from
three.js r128 (MIT License, three.js authors) and meshoptimizer (MIT License,
Arseny Kapoulkine).
