# Lifelike people: sources and license

The people in this folder (the stage teachers, the hero and villain characters, and the
classmates) are based on the **Microsoft Rocketbox Avatar Library**.

- Source: https://github.com/microsoft/Microsoft-Rocketbox
- License: MIT License, Copyright (c) 2020 Microsoft (full text below)

Changes made for Boardsy: textures resized and recompressed, bone names shortened,
meshes quantized and compressed with Meshopt. The costume pieces (capes, crown,
tiara, shoulder guards, goggles, earpiece and wrist gadget) are our own and are drawn
in code (public/people3d.js). The hero and villain characters are original to Boardsy.
The new colors on kid-3 and kid-5 are Boardsy's own (scripts/recolor-kid.py), and so
are their skirts, which are drawn in code. The pictures in looks/ are renders of these files.

**teacher-b.glb (Ms. Reed)** is not from Rocketbox. It is the project owner's own rigged
model, provided on Dec 30, 2026, and made web-ready for Boardsy: bones renamed to match
the others, the jaw's weights narrowed to the chin and lower lip, textures recompressed,
and the mesh quantized and compressed with Meshopt. Her walking, pacing and hand
gestures are made in code (public/people3d.js); no motion clips are used.

| File | Built from (Assets/Avatars/...) |
|---|---|
| teacher-f.glb | Adults/Female_Adult_15 |
| teacher-m.glb | Professions/Business_Male_01 |
| hero-f.glb | Adults/Female_Adult_07 |
| hero-m.glb | Adults/Male_Adult_04 |
| giant.glb | Adults/Male_Adult_05 |
| villain-f.glb | Adults/Female_Adult_03 |
| villain-m.glb | Adults/Male_Adult_03 |
| kid-1.glb | Children/Female_Child_01 |
| kid-2.glb | Children/Male_Child_01 |
| kid-3.glb | Children/Female_Child_01, recolored: white top, plaid skirt, bare legs, white socks, blonde hair |
| kid-4.glb | Children/Male_Child_02 |
| kid-5.glb | Children/Female_Child_01, recolored: teal top, denim skirt, bare legs, white socks, black hair, darker skin |
| teen-1.glb | Adults/Female_Adult_17 |
| teen-2.glb | Adults/Male_Adult_16 |
| teen-3.glb | Adults/Female_Adult_11 |
| teen-4.glb | Adults/Male_Adult_10 |
| teen-5.glb | Adults/Female_Adult_01 |
| teen-6.glb | Adults/Male_Adult_08 |

To rebuild a file, see scripts/build-avatar.mjs.

/vendor/SkeletonUtils.r128.js comes from three.js r128 (MIT License, three.js authors).

## Microsoft Rocketbox license

```
MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
