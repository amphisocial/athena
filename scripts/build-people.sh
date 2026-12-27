#!/bin/bash
# Rebuild the lifelike people in public/people3d from the Microsoft Rocketbox avatars (MIT).
# usage: WORK=/tmp/rb scripts/build-people.sh
# Needs Python with Pillow, and in $TOOLS (default: this folder) the node packages
# @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer fbx2gltf
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
OUT="$HERE/../public/people3d"
WORK=${WORK:-/tmp/rb}
TOOLS=${TOOLS:-$HERE}
SRC=https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars
# High school students (teen-*) are the youngest-looking grown-up avatars, drawn smaller.
# Set CAST to rebuild only some: CAST="teen-1:Adults/Female_Adult_17" scripts/build-people.sh
CAST=${CAST:-"teacher-f:Adults/Female_Adult_15 teacher-m:Professions/Business_Male_01
  hero-f:Adults/Female_Adult_07 hero-m:Adults/Male_Adult_04 giant:Adults/Male_Adult_05
  villain-f:Adults/Female_Adult_03 villain-m:Adults/Male_Adult_03
  kid-1:Children/Female_Child_01 kid-2:Children/Male_Child_01 kid-4:Children/Male_Child_02
  teen-1:Adults/Female_Adult_17 teen-2:Adults/Male_Adult_16 teen-3:Adults/Female_Adult_11
  teen-4:Adults/Male_Adult_10 teen-5:Adults/Female_Adult_01 teen-6:Adults/Male_Adult_08"}
# kid-3 and kid-5 are Female_Child_01 in new clothes: see scripts/recolor-kid.py.
for pair in $CAST; do
  name=${pair%%:*}; path=${pair#*:}; N=$(basename "$path"); D="$WORK/$N"
  mkdir -p "$D"
  [ -f "$D/src.fbx" ] || curl -sfL -o "$D/src.fbx" "$SRC/$path/Export/$N.fbx"
  ID=$(strings "$D/src.fbx" | grep -o '[a-z0-9]*_body_color\.tga' | head -1 | sed 's/_body_color.tga//')
  for k in body_color head_color opacity_color body_normal head_normal; do
    [ -f "$D/${ID}_$k.tga" ] || [ -f "$D/${ID}_$k.jpg" ] || [ -f "$D/${ID}_$k.png" ] || curl -sfL -o "$D/${ID}_$k.tga" "$SRC/$path/Textures/${ID}_$k.tga" || echo "$N: no $k"
  done
  # Smaller textures: colour 512px JPEG, normals 256px JPEG, hair/lash opacity 256px PNG.
  python3 - "$D" "$ID" <<'PY'
import sys, os
from PIL import Image
d, i = sys.argv[1], sys.argv[2]
for n, ext, sz in [('body_color','jpg',512),('head_color','jpg',512),('opacity_color','png',256),('head_normal','jpg',256),('body_normal','jpg',256)]:
    f = os.path.join(d, f'{i}_{n}.tga')
    if not os.path.exists(f): continue
    im = Image.open(f).resize((sz, sz), Image.LANCZOS)
    if ext == 'jpg': im.convert('RGB').save(os.path.join(d, f'{i}_{n}.jpg'), quality=80)
    else: im.save(os.path.join(d, f'{i}_{n}.png'), optimize=True)
    os.remove(f)
PY
  (cd "$D" && "$TOOLS/node_modules/fbx2gltf/bin/Linux/FBX2glTF" --binary -i src.fbx -o raw >/dev/null)
  (cd "$TOOLS" && cp "$HERE/build-avatar.mjs" ./.build-avatar.mjs && node ./.build-avatar.mjs "$D" "$ID" "$OUT/$name.glb")
done
