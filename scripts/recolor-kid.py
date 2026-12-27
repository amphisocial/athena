# New outfits for kid-3 (plaid) and kid-5 (denim), made from Female_Child_01's textures.
# usage: RB_SRC=<Female_Child_01 folder from build-people.sh> RB_UV=fc1uv.json RB_ISLANDS=islands.json \
#        python3 recolor-kid.py plaid|denim <outdir>
#   fc1uv.json: node scripts/uvmask.mjs <Female_Child_01>/raw.glb fc1uv.json
#   islands.json: the head mesh's UV islands (connected triangles), numbered as in fc1uv.json's head.
# Then build the GLB from <outdir> as build-people.sh does (scripts/build-avatar.mjs <outdir> cf001 kid-N.glb).
import json, sys, os, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC = os.environ.get('RB_SRC', 'Female_Child_01')  # the downloaded Rocketbox avatar folder
ID = 'cf001'
var, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for f in ['raw.glb', f'{ID}_body_normal.jpg', f'{ID}_head_normal.jpg']: shutil.copy(f'{SRC}/{f}', out)
uv = json.load(open(os.environ.get('RB_UV', 'fc1uv.json')))  # UV triangles per bone, from scripts/uvmask.mjs
body = np.array(Image.open(f'{SRC}/{ID}_body_color.jpg').convert('RGB')).astype(float)
head = np.array(Image.open(f'{SRC}/{ID}_head_color.jpg').convert('RGB')).astype(float)
N = body.shape[0]
def mask(mat, pick, grow=3):
    m = Image.new('L', (N, N)); d = ImageDraw.Draw(m)
    for b, tris in uv[mat].items():
        if pick(b):
            for t in tris: d.polygon([(u * N, v * N) for u, v in t], fill=255)
    if grow: m = m.filter(ImageFilter.MaxFilter(grow * 2 + 1))
    return np.array(m).astype(float) / 255
lum = lambda a: (a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11)
def tint(a, rgb, m, gain=1.0, base=None):
    # keep the cloth's shading, change its colour
    L = lum(a); ref = np.percentile(L[m > 0.5], 70) if (m > 0.5).any() else 128
    shade = np.clip(L / max(ref, 1), 0, 1.6) * gain
    col = np.array(rgb, float)[None, None, :] * shade[..., None]
    return a * (1 - m[..., None]) + np.clip(col, 0, 255) * m[..., None]
hsv = np.array(Image.fromarray(body.astype(np.uint8)).convert('HSV')).astype(int)
legs = mask('cf001_body', lambda b: any(k in b for k in ['Thigh', 'Calf', 'Pelvis']))
legs[:, int(N * 0.33):int(N * 0.66)] = 0        # the torso block's own hip band stays shirt
legs[:int(N * 0.55)] = 0
shirt = ((hsv[..., 0] > 190) & (hsv[..., 0] < 245) & (hsv[..., 1] > 80)).astype(float)
shirt = np.array(Image.fromarray((shirt * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))).astype(float) / 255 * (1 - legs)
sleeves = mask('cf001_body', lambda b: 'UpperArm' in b or 'Forearm' in b) * (hsv[..., 1] < 60)
hands = mask('cf001_body', lambda b: 'Hand' in b or 'Finger' in b)
Y_SKIRT = int(N * 0.705)   # the hem: about two thirds down the thigh
rows = np.arange(N)[:, None] * np.ones((1, N))
skirt = legs * (rows < Y_SKIRT); tights = legs * (rows >= Y_SKIRT)
# Bare legs under the skirt (no tights or slacks), with short white socks at the ankle.
leg_rows = np.where(tights.max(axis=1) > 0.5)[0]
Y_SOCK = int(leg_rows.max() - (leg_rows.max() - leg_rows.min()) * 0.1) if len(leg_rows) else N
socks = tights * (rows >= Y_SOCK); bare = tights * (rows < Y_SOCK)
def skin_legs(a, rgb, m):
    # smooth shading only, so the jeans' seams and weave don't show on the skin
    L = np.array(Image.fromarray(lum(a).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(float)
    ref = np.percentile(L[m > 0.5], 65) if (m > 0.5).any() else 128
    sh = np.clip(L / max(ref, 1), 0.7, 1.12)
    col = np.array(rgb, float)[None, None, :] * sh[..., None]
    return a * (1 - m[..., None]) + np.clip(col, 0, 255) * m[..., None]
arm_skin = mask('cf001_body', lambda b: 'Hand' in b) * (hsv[..., 1] > 40) * (hsv[..., 2] > 120)
SKIN0 = tuple(np.median(body[arm_skin > 0.5], axis=0)) if (arm_skin > 0.5).any() else (236, 196, 170)
if var == 'plaid':
    # white top, navy and green plaid skirt, bare legs, white socks, blonde hair
    body = tint(body, (236, 236, 240), shirt, 1.0)
    yy, xx = np.mgrid[0:N, 0:N]
    pl = np.zeros((N, N, 3)) + np.array([30, 45, 95])
    band = lambda c, w: (c % 22) < w
    pl[band(xx, 6)] = [24, 90, 60]; pl[band(yy, 6)] = [24, 90, 60]
    pl[band(xx, 6) & band(yy, 6)] = [20, 60, 55]
    pl[(xx % 22 == 11) | (yy % 22 == 11)] = [190, 40, 50]
    L = lum(body); shade = np.clip(L / max(np.percentile(L[skirt > 0.5], 70), 1), 0.4, 1.25)
    body = body * (1 - skirt[..., None]) + pl * shade[..., None] * skirt[..., None]
    body = skin_legs(body, SKIN0, bare); body = tint(body, (242, 242, 246), socks, 1.0)
    hair_rgb, skin = (214, 172, 96), None   # blonde
    top_hex = None
elif var == 'denim':
    # teal top, denim skirt (the jeans' own cloth), bare legs, white socks, black hair, brown skin
    body = tint(body, (40, 160, 150), shirt, 1.0)
    body = tint(body, (62, 88, 130), skirt, 1.0)
    hair_rgb, skin = (32, 24, 20), (150, 95, 62)
    body = skin_legs(body, skin, bare); body = tint(body, (242, 242, 246), socks, 1.0)
body = np.clip(body, 0, 255)
# hair and skin on the head
hh = np.array(Image.fromarray(head.astype(np.uint8)).convert('HSV')).astype(float)
H, S, V = hh[..., 0], hh[..., 1], hh[..., 2]
yy, xx = np.mgrid[0:N, 0:N] / N
# The hairline: down each column, hair until the skin starts (skin is pinker).
Hb = np.array(Image.fromarray(H.astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))).astype(float)
skinish = (Hb < 17.6) & (V > 90)
line = np.full(N, 0.0)
for x in range(N):
    col = skinish[:, x]; run = 0; at = None
    for y in range(int(N * 0.05), int(N * 0.6)):
        run = run + 1 if col[y] else 0
        if run >= 8: at = y - 7; break
    line[x] = at if at is not None else 0
# Smooth the line, ignoring the columns with no face.
good = line > 0
xs = np.arange(N)
line = np.interp(xs, xs[good], line[good]) if good.any() else line
k = np.exp(-np.linspace(-2, 2, 25) ** 2); k /= k.sum()
line = np.convolve(np.pad(line, 12, mode='edge'), k, mode='valid')
rows = np.arange(N)[:, None]
hair = np.clip((line[None, :] - rows) / 4.0 + 0.5, 0, 1) * (yy < 0.62)
hair *= (V > 20)
# the ponytail is its own pieces of the texture (minus the pink hair tie)
isl = json.load(open(os.environ.get('RB_ISLANDS', 'islands.json')))
pm = Image.new('L', (N, N)); dd = ImageDraw.Draw(pm)
for k2 in ('2', '3'):
    for t in isl[k2]: dd.polygon([(u * N, v * N) for u, v in t], fill=255)
pony = np.array(pm.filter(ImageFilter.MaxFilter(3))).astype(float) / 255
hair = np.maximum(hair, pony * (S > 40) * ((H < 120)))
hair = np.array(Image.fromarray((hair * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0))).astype(float) / 255
L = lum(head)
hairshade = np.clip(L / max(np.percentile(L[hair > 0.5], 60), 1), 0.3, 1.5)
newhair = np.array(hair_rgb)[None, None, :] * hairshade[..., None]
head = head * (1 - hair[..., None]) + newhair * hair[..., None]
def darken(a, m, rgb):
    L = lum(a); ref = np.percentile(L[m > 0.5], 60)
    sh = np.clip(L / ref, 0.3, 1.35) ** 1.1
    return a * (1 - m[..., None]) + np.array(rgb)[None, None, :] * sh[..., None] * m[..., None]
if skin:
    fm = Image.new('L', (N, N)); d0 = ImageDraw.Draw(fm)
    for t in isl['0']: d0.polygon([(u * N, v * N) for u, v in t], fill=255)
    sk = (np.array(fm.filter(ImageFilter.MaxFilter(5))).astype(float) / 255) * (1 - hair) * (V > 40)
    sk = np.array(Image.fromarray((sk * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))).astype(float) / 255
    head = darken(head, sk, skin)
    hk = hands
    body = darken(body, hk, skin)
Image.fromarray(np.clip(body, 0, 255).astype(np.uint8)).save(f'{out}/{ID}_body_color.jpg', quality=85)
Image.fromarray(np.clip(head, 0, 255).astype(np.uint8)).save(f'{out}/{ID}_head_color.jpg', quality=85)
print('ok', var)
