/*
 * Lifelike people for the 3D theater and the 3D world.
 *
 * Each person is a rigged, textured model (Microsoft Rocketbox avatars, MIT License;
 * see /people3d/CREDITS.md), about 200 to 320 KB. Bones move the body: they stand
 * relaxed, breathe, blink, look around, talk with their jaw and lips, lift their
 * brows, point at the board with a stick, gesture with the other hand, sit, and walk.
 * The hero and villain characters stay our own: costume pieces (capes, a crown, a
 * tiara, goggles, a spy's earpiece) are added on their bones.
 *
 * Needs THREE.GLTFLoader, THREE.SkeletonUtils and MeshoptDecoder (three r128
 * examples). Without them, or if a file can't load, the simple drawn people stay.
 *
 * window.BoardsyPeople:
 *   ready()                         true when the loaders are on the page
 *   has(id)                         a lifelike model exists for this character
 *   person(THREE, id) -> Promise<{ group, update(t, dt, talking, mouth), stick, height }>
 *   kid(THREE, i, how, opts) -> Promise<{ group, update(t, dt, speed, act) }>   how: 'sit' | 'walk' | 'stand'
 *                             act, when sitting: { hand, clap } from 0 to 1 (a raised hand, clapping)
 *                                   i is a number (any) or a look's id ('kid-3', 'teen-2');
 *                                   opts.grade picks children or teenagers for a number
 *   KIDS                            how many different children there are
 *   LOOKS / TEEN_LOOKS              the students' looks: { id, file, name, skirt? }
 *   forGrade(g)                     the looks for students that age (teenagers from grade 9)
 *   ageLook(id, g)                  the same style of look for a student in grade g
 *   heightFor(g)                    how tall a student in grade g stands, in stage units
 */
(function () {
  'use strict';
  const BASE = (typeof window !== 'undefined' && window.BOARDSY_PEOPLE_BASE) || '/people3d/';
  const VERSION = 'p4';

  // Who is played by which model, and what they wear on top.
  const CAST = {
    'teacher-b': { file: 'teacher-b', jaw: 0.55 },   // the project's own rigged teacher: white top, navy skirt
    'teacher-f': { file: 'teacher-f' },   // a blouse, a knee-length skirt and boots of her own
    'teacher-m': { file: 'teacher-m' },
    'hero-f': { file: 'hero-f', extras: ['earpiece', 'gadget'] },
    'hero-m': { file: 'hero-m', extras: ['goggles'] },
    giant: { file: 'giant', broad: 1.2 },   // the stage makes the giant taller, as it does the drawn one
    'villain-f': { file: 'villain-f', extras: ['cape:6d28d9', 'tiara'] },
    'villain-m': { file: 'villain-m', extras: ['cape:7f1d1d', 'crown', 'pauldrons'] },
  };
  // The students: everyday American school clothes. A student picks one of these as
  // their own look, and the classmates and hallway students are drawn from them.
  // Middle school (grades 5 to 8) are children; high school (9 to 12) are teenagers.
  const LOOKS = [
    { id: 'kid-1', file: 'kid-1', name: 'Pink top and jeans' },
    { id: 'kid-2', file: 'kid-2', name: 'Blue sweatshirt and jeans' },
    { id: 'kid-3', file: 'kid-3', name: 'White top and plaid skirt', skirt: 'plaid' },
    { id: 'kid-4', file: 'kid-4', name: 'T-shirt and shorts' },
    { id: 'kid-5', file: 'kid-5', name: 'Teal top and denim skirt', skirt: 'denim' },
  ];
  const TEEN_LOOKS = [
    { id: 'teen-1', file: 'teen-1', name: 'Green tee and jeans', teen: true },
    { id: 'teen-2', file: 'teen-2', name: 'Graphic tee and jeans', teen: true },
    { id: 'teen-3', file: 'teen-3', name: 'Sweater dress and boots', teen: true },
    { id: 'teen-4', file: 'teen-4', name: 'Track jacket', teen: true },
    { id: 'teen-5', file: 'teen-5', name: 'Pink shirt and jeans', teen: true },
    { id: 'teen-6', file: 'teen-6', name: 'Button-up shirt and jeans', teen: true },
  ];
  const ALL_LOOKS = LOOKS.concat(TEEN_LOOKS);
  const KIDS = LOOKS.map((l) => l.file);
  // The same style of look for an older or younger student (a skirt stays a skirt or dress).
  const AGE_PAIRS = { 'kid-1': 'teen-5', 'kid-2': 'teen-2', 'kid-3': 'teen-3', 'kid-4': 'teen-4', 'kid-5': 'teen-1' };
  const isTeen = (g) => Number(g) >= 9;
  function forGrade(g) { return g == null || g === '' ? LOOKS : isTeen(g) ? TEEN_LOOKS : LOOKS; }
  function ageLook(id, g) {
    if (!id || g == null || g === '') return id;
    const teenNow = /^teen-/.test(id);
    if (isTeen(g) && !teenNow) return AGE_PAIRS[id] || 'teen-1';
    if (!isTeen(g) && teenNow) return Object.keys(AGE_PAIRS).find((k) => AGE_PAIRS[k] === id) || 'kid-2';
    return id;
  }
  // About how tall, next to the drawn classmates (1.45): grade 5 a little smaller,
  // seniors close to grown-up height (the teacher is 1.85).
  const HEIGHTS = { 5: 1.38, 6: 1.44, 7: 1.5, 8: 1.55, 9: 1.6, 10: 1.63, 11: 1.66, 12: 1.68 };
  function heightFor(g) { return HEIGHTS[Number(g)] || 1.45; }

  const hasLoaders = () => typeof window !== 'undefined' && window.THREE && window.THREE.GLTFLoader && window.THREE.SkeletonUtils && window.MeshoptDecoder;
  const cache = {};
  function fetchModel(THREE, file) {
    if (!cache[file]) {
      if (!hasLoaders()) return Promise.reject(new Error('no model loader'));
      const l = new THREE.GLTFLoader(); l.setMeshoptDecoder(window.MeshoptDecoder);
      cache[file] = new Promise((res, rej) => l.load(`${BASE}${file}.glb?v=${VERSION}`, (g) => res(g.scene), undefined, rej));
      cache[file].catch(() => { delete cache[file]; });
    }
    return cache[file];
  }

  // ---- the rig ------------------------------------------------------------------------
  // Bones are turned about axes as they were in the resting T-pose (x = the person's
  // left, y = up, z = forward), on top of the rest pose, every frame. That keeps each
  // move easy to read ("lift the arm forward") whatever the bone's own axes are.
  function rig(THREE, model) {
    model.updateMatrixWorld(true);
    const B = {};
    const wq = new THREE.Quaternion();
    model.traverse((o) => {
      if (!o.isBone) return;
      o.getWorldQuaternion(wq);
      B[o.name.replace(/[_\s]/g, '')] = { o, q0: o.quaternion.clone(), w0inv: wq.clone().invert(), d: new THREE.Quaternion() };
    });
    const tmp = new THREE.Quaternion(); const ax = new THREE.Vector3();
    // How far each model's resting arms are from hanging down (some rest in a T,
    // some lower): the arms drop by that much, less a little gap from the hips.
    let armDown = 1.28;
    if (B.LUpperArm && B.LForearm) {
      const a = B.LUpperArm.o.getWorldPosition(new THREE.Vector3()); const b = B.LForearm.o.getWorldPosition(new THREE.Vector3());
      const d = b.sub(a).normalize(); armDown = Math.acos(Math.max(-1, Math.min(1, -d.y))) - 0.17;
    }
    return {
      B, armDown,
      has: (n) => Boolean(B[n]),
      reset() { for (const k in B) { B[k].o.quaternion.copy(B[k].q0); B[k].d.identity(); } },
      // Later turns of a bone apply after earlier ones: drop the arm, then lift it forward.
      turn(n, x, y, z, ang) {
        const b = B[n]; if (!b || !ang) return;
        ax.set(x, y, z).applyQuaternion(b.w0inv).normalize();
        b.d.premultiply(tmp.setFromAxisAngle(ax, ang));
        b.o.quaternion.copy(b.q0).multiply(b.d);
      },
      // Swing a bone (on top of its turns so far) so it points along dir (model space),
      // amount 0..1 of the way. The bone's own direction is toward its first child bone.
      aim(n, dir, amount) {
        const b = B[n]; if (!b || !(amount > 0)) return;
        if (!b.rest) {
          const kid = b.o.children.find((c) => c.isBone); if (!kid) return;
          b.rest = kid.position.clone().normalize();   // bone-local, at rest
        }
        // Where it points now: the rest direction turned by the bone's own turns, into model space.
        const now = b.rest.clone().applyQuaternion(b.d).applyQuaternion(b.w0inv.clone().invert());
        const q = new THREE.Quaternion().setFromUnitVectors(now.normalize(), dir.clone().normalize());
        const ang = 2 * Math.acos(Math.max(-1, Math.min(1, q.w))); if (ang < 1e-4) return;
        const sn = Math.sqrt(Math.max(1e-9, 1 - q.w * q.w));
        this.turn(n, q.x / sn, q.y / sn, q.z / sn, ang * amount);
      },
    };
  }

  // The person's height, from the bones (a skinned mesh's box is its rest box).
  function measure(THREE, model, R) {
    const v = new THREE.Vector3();
    const head = R.B.Head ? R.B.Head.o.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.6, 0);
    const toe = R.B.LToe0 ? R.B.LToe0.o.getWorldPosition(v) : new THREE.Vector3();
    return { top: head.y + (head.y - toe.y) * 0.08, floor: Math.min(toe.y, 0) };
  }

  // Arms hang at the sides, elbows a little bent: the pose everyone starts from.
  function relaxed(R, s) {
    R.turn('LUpperArm', 0, 0, 1, -R.armDown); R.turn('RUpperArm', 0, 0, 1, R.armDown);
    R.turn('LUpperArm', 1, 0, 0, -0.06); R.turn('RUpperArm', 1, 0, 0, -0.06);
    R.turn('LForearm', 0, 1, 0, -0.05 * s); R.turn('RForearm', 0, 1, 0, 0.05 * s);
    // Fingers rest a little curled.
    ['L', 'R'].forEach((side) => ['1', '2', '3', '4'].forEach((f) => R.turn(`${side}Finger${f}1`, 1, 0, 0, 0.25)));
  }

  // The face: blinking, the jaw and lips with the voice, brows that lift now and then.
  // shape (optional): the lip shape from the words, { open, wide, round }.
  function face(R, t, talking, mouth, seed, shape, jaw) {
    const cyc = (t + seed * 1.7) % 4.2; const blink = cyc < 0.14 ? Math.sin((cyc / 0.14) * Math.PI) : 0;
    R.turn('LEyeBlinkTop', 1, 0, 0, blink * 0.5); R.turn('REyeBlinkTop', 1, 0, 0, blink * 0.5);
    R.turn('LEyeBlinkBottom', 1, 0, 0, -blink * 0.12); R.turn('REyeBlinkBottom', 1, 0, 0, -blink * 0.12);
    const open = talking ? Math.min(1, mouth) : 0;
    const wide = talking && shape ? shape.wide : 0.3; const round = talking && shape ? shape.round : 0;
    R.turn('MJaw', 1, 0, 0, open * 0.22 * (jaw || 1));
    R.turn('MBottomLip', 1, 0, 0, open * 0.13 - round * 0.04);
    R.turn('MUpperLip', 1, 0, 0, -open * 0.07 + round * 0.03);
    // "ee" pulls the corners back, "oo" brings them in toward a round mouth.
    const smile = 0.06 + (talking ? Math.max(0, Math.sin(t * 0.9 + seed)) * 0.04 : 0.03) + (wide - 0.3) * 0.07 - round * 0.1;
    R.turn('LMouthCorner', 0, 1, 0, smile); R.turn('RMouthCorner', 0, 1, 0, -smile);
    const brow = talking ? Math.max(0, Math.sin(t * 1.3 + seed)) * 0.1 : 0;
    ['LInnerEyebrow', 'RInnerEyebrow', 'MMiddleEyebrow', 'LOuterEyebrow', 'ROuterEyebrow'].forEach((b) => R.turn(b, 1, 0, 0, -brow));
    const look = Math.sin(t * 0.37 + seed) * 0.12;
    R.turn('LEye', 0, 1, 0, look); R.turn('REye', 0, 1, 0, look);
  }

  // ---- costume pieces for our own characters ---------------------------------------------
  function costume(THREE, R, extras, H) {
    const std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.5, metalness: 0 }, o || {}));
    const at = (bone, obj) => { const b = R.B[bone]; if (b) b.o.add(obj); return obj; };
    const head = R.B.Head && R.B.Head.o; const parts = [];
    // Bone-space sizes: measure the head bone's scale so pieces fit any model.
    const k = H / 1.75;
    (extras || []).forEach((x) => {
      const [kind, col] = x.split(':'); const color = col ? parseInt(col, 16) : 0;
      if (kind === 'crown' && head) {
        const g = new THREE.Group(); const gold = std(0xeab308, { metalness: 0.85, roughness: 0.25 });
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.1, 0.05, 24, 1, true), gold); band.material.side = THREE.DoubleSide; g.add(band);
        for (let i = 0; i < 8; i += 1) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 6), gold); const a = (i / 8) * Math.PI * 2; sp.position.set(Math.cos(a) * 0.1, 0.055, Math.sin(a) * 0.1); g.add(sp); }
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.018), std(0xdc2626, { roughness: 0.1, metalness: 0.2, emissive: 0x3a0000 })); gem.position.set(0, 0.01, 0.104); g.add(gem);
        parts.push({ obj: g, bone: 'Head', up: 0.15 * k, fwd: 0.0 });
      }
      if (kind === 'tiara' && head) {
        const g = new THREE.Group(); const silver = std(0xd4d4f0, { metalness: 0.9, roughness: 0.2 });
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.006, 6, 24, Math.PI), silver); band.rotation.x = Math.PI / 2; band.rotation.z = Math.PI; g.add(band);
        const peak = new THREE.Mesh(new THREE.OctahedronGeometry(0.022), std(0xa78bfa, { roughness: 0.1, emissive: 0x2e1065 })); peak.position.set(0, 0.03, 0.095); g.add(peak);
        parts.push({ obj: g, bone: 'Head', up: 0.13 * k, fwd: -0.005 });
      }
      if (kind === 'goggles' && head) {
        const g = new THREE.Group(); const strap = std(0x1f2937);
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.009, 6, 28), strap); band.rotation.x = Math.PI / 2; band.scale.set(0.86, 1.08, 1); band.position.z = 0.006; g.add(band);
        [-1, 1].forEach((s) => { const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 18), std(0xf97316, { metalness: 0.3, roughness: 0.2 })); lens.rotation.x = Math.PI / 2; lens.position.set(s * 0.034, 0, 0.112); g.add(lens);
          const glass = new THREE.Mesh(new THREE.CircleGeometry(0.017, 18), std(0x7dd3fc, { roughness: 0.05, metalness: 0.5 })); glass.position.set(s * 0.034, 0, 0.123); g.add(glass); });
        parts.push({ obj: g, bone: 'Head', up: 0.16 * k, fwd: -0.01, tilt: 0.05 });
      }
      if (kind === 'earpiece' && head) {
        const g = new THREE.Group(); const m = std(0x0f172a, { roughness: 0.3 });
        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), m); bud.position.set(0.078, 0, 0); g.add(bud);
        const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.08, 6), m); mic.rotation.x = Math.PI / 2.4; mic.position.set(0.08, -0.03, 0.035); g.add(mic);
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22d3ee })); light.position.set(0.092, 0, 0); g.add(light);
        parts.push({ obj: g, bone: 'Head', up: 0.07 * k, fwd: 0.0 });
      }
      if (kind === 'gadget') {
        const g = new THREE.Group();
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.065), std(0x0f172a)); g.add(box);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.05), new THREE.MeshBasicMaterial({ color: 0x22d3ee })); scr.position.y = 0.0155; scr.rotation.x = -Math.PI / 2; g.add(scr);
        parts.push({ obj: g, bone: 'LForearm', along: 0.7, fwd: 0.03 });
      }
      if (kind === 'pauldrons') {
        ['L', 'R'].forEach((s) => {
          const p = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x475569, { metalness: 0.8, roughness: 0.3 }));
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.008, 6, 20), std(0xeab308, { metalness: 0.85, roughness: 0.25 })); rim.rotation.x = Math.PI / 2; p.add(rim);
          parts.push({ obj: p, bone: `${s}Clavicle`, along: 0.92, up: 0.04 * k });
        });
      }
      if (kind === 'cape') {
        // A cloth hanging from the shoulders down the back, gently swinging.
        const w = 0.4 * k; const h = 1.1 * k;
        const geo = new THREE.PlaneGeometry(w, h, 6, 10); geo.translate(0, -h / 2, 0);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i += 1) { const y = pos.getY(i); const x = pos.getX(i); pos.setZ(i, -Math.abs(y) * 0.1 - (x * x) * 1.6 + Math.cos(x * 40) * 0.012 * (-y / h)); pos.setX(i, x * (1 + (-y / h) * 0.35)); }
        geo.computeVertexNormals();
        const cape = new THREE.Mesh(geo, std(color, { roughness: 0.85, side: THREE.DoubleSide }));
        parts.push({ obj: cape, bone: 'Spine2', back: true, cape: true });
      }
    });
    return parts;
  }

  // Put costume pieces where their bones are in the rest pose, then hang them on the bones.
  function wear(THREE, model, R, parts) {
    model.updateMatrixWorld(true);
    const pw = new THREE.Vector3(); const qw = new THREE.Quaternion(); const sw = new THREE.Vector3();
    let cape = null;
    parts.forEach((p) => {
      const b = R.B[p.bone]; if (!b) return;
      const bone = b.o;
      // Where the piece goes, in the model's space.
      bone.matrixWorld.decompose(pw, qw, sw);
      const at = pw.clone();
      if (p.along) {
        const kids = bone.children.filter((c) => c.isBone);
        if (kids.length) { const end = kids[0].getWorldPosition(new THREE.Vector3()); at.lerp(end, p.along); }
      }
      if (p.up) at.y += p.up;
      if (p.fwd) at.z += p.fwd;
      if (p.back) { at.z -= 0.12 * (p.k || 1); at.y += 0.1 * (p.k || 1); }
      // Into the bone's space, keeping the piece upright and facing forward.
      const inv = new THREE.Matrix4().copy(bone.matrixWorld).invert();
      const local = at.applyMatrix4(inv);
      // A holder takes the bone's turn away, so the piece itself can still be animated.
      const holder = new THREE.Group();
      holder.position.copy(local);
      holder.quaternion.copy(qw).invert();
      holder.scale.set(1 / sw.x, 1 / sw.y, 1 / sw.z);
      if (p.tilt) p.obj.rotation.x = p.tilt;
      p.obj.traverse((o) => { o.castShadow = true; });
      holder.add(p.obj); bone.add(holder);
      if (p.cape) cape = p.obj;
    });
    return { cape };
  }

  function prepare(THREE, src, lift) {
    const model = THREE.SkeletonUtils.clone(src);
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; o.castShadow = true;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => {
        // The 3D rooms draw colours as they are (no sRGB step), so the skin and
        // clothes textures are used as they are too, or they would come out too dark.
        if (API.linear) ['map', 'emissiveMap'].forEach((k) => { if (m[k]) { m[k].encoding = THREE.LinearEncoding; m[k].needsUpdate = true; } });
        if (m.map) m.map.anisotropy = 4;
        m.roughness = Math.max(m.roughness, 0.55); m.metalness = 0;
        // A soft glow from their own colours keeps faces and clothes readable under
        // the stage lights, the way game characters stand out from a dark room.
        if (m.map && lift > 0) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = lift; }
      });
    });
    return model;
  }

  // ---- a teacher or character ---------------------------------------------------------
  // Built to the same scale as the drawn people: about 1.85 tall, feet at 0, facing +z.
  function person(THREE, id) {
    const c = CAST[id]; if (!c) return Promise.reject(new Error('no lifelike model'));
    return fetchModel(THREE, c.file).then((src) => {
      const model = prepare(THREE, src, API.lift);
      const R = rig(THREE, model);
      const m = measure(THREE, model, R);
      const H = m.top - m.floor;
      const wearing = wear(THREE, model, R, costume(THREE, R, c.extras, H));
      if (c.skirt) addSkirt(THREE, model, R, c.skirt, API.lift);
      const fit = 1.85 / H;
      const body = new THREE.Group(); body.add(model);
      model.position.y = -m.floor;
      body.scale.set(fit * (c.broad || 1), fit, fit * Math.sqrt(c.broad || 1));
      const root = new THREE.Group(); root.add(body);

      // A pointer stick in the right hand.
      const stick = new THREE.Group(); const pivot = new THREE.Group(); stick.add(pivot);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.009, 0.9, 8), new THREE.MeshStandardMaterial({ color: 0x7c4a1e, roughness: 0.5 }));
      rod.position.y = -0.45; pivot.add(rod);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })); tip.position.y = -0.9; pivot.add(tip);
      wear(THREE, model, R, [{ obj: stick, bone: 'RHand', along: 0.55 }]);
      // The holder sits upright in the T-pose; the arm then drops by R.armDown, so the
      // stick turns back by that much (R.armDown) to hang down, and lines up with the arm to point.
      const holdStick = (p) => { pivot.rotation.set(0.15 * (1 - p), 0, -R.armDown + 0.05 - p * (Math.PI / 2 - R.armDown + 0.05)); };

      let point = 0; const seed = (id.length * 1.37) % 3;
      // Walking: how much (0..1, eased), where the stride is, and which way the body faces.
      let walk = 0; let stride = 0; let yaw = 0.15;
      // Gestures while talking: a few hand shapes, blended from one to the next.
      const gw = [0, 0, 0, 0];
      // Where the board is, as a direction from the teacher's shoulder (x = toward the
      // board's side of the stage, y = up, z = toward the class). In the theater the
      // teacher stands left of the board and a little in front of it, so the board is
      // to the side, up a little and behind. The page can change it (api.aim).
      const api = { aim: new THREE.Vector3(3.3, 1.05, -2.8) };
      const toward = new THREE.Vector3(); const upY = new THREE.Vector3(0, 1, 0);
      const ease = (x) => x * x * (3 - 2 * x);
      // extra (optional): { shape: the lip shape now, aim: where to point (else the board),
      //   walk: 0..1 while walking, heading: the direction walked (radians, 0 = toward the class) }.
      function update(t, dt, talking, mouth, extra) {
        R.reset();
        relaxed(R, 1);
        const k = Math.min(1, dt * 6);
        walk += ((extra && extra.walk > 0.05 ? Math.min(1, extra.walk) : 0) - walk) * k;
        if (walk > 0.01) stride += dt * 6.6 * Math.max(0.35, walk);
        // Breathing and a small sway.
        const br = Math.sin(t * 1.5);
        R.turn('Spine1', 1, 0, 0, br * 0.015);
        R.turn('Spine', 0, 0, 1, Math.sin(t * 0.45 + seed) * 0.015 * (1 - walk));
        // Turning toward the board (+x) to point at it with the stick while explaining.
        // Not while walking: she gets where she is going first.
        const toBoard = talking && walk < 0.3 && Math.sin(t * 0.55) > -0.2;
        point += ((toBoard ? 1 : 0) - point) * Math.min(1, dt * 3);
        // Facing: the way she walks, or the board when pointing, or the class.
        const want = walk > 0.3 && extra && typeof extra.heading === 'number' ? extra.heading : 0.15 + point * 1.0;
        let dy = want - yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        yaw += dy * Math.min(1, dt * 5);
        body.rotation.y = yaw;
        // The right arm swings round to the board, the stick in line with it, its tip
        // moving a little along the line being explained.
        toward.copy(extra && extra.aim ? extra.aim : api.aim).normalize();
        toward.y += Math.sin(t * 2.3) * 0.04; toward.x += Math.sin(t * 1.1) * 0.04;
        toward.applyAxisAngle(upY, -body.rotation.y);
        R.turn('RForearm', 0, 1, 0, -0.05 * point);   // straighten the elbow
        R.aim('RUpperArm', toward, point);
        holdStick(point);
        // The pointing hand closes round the stick.
        ['1', '2', '3', '4'].forEach((f) => { R.turn(`RFinger${f}1`, 1, 0, 0, point * 0.9); R.turn(`RFinger${f}2`, 1, 0, 0, point * 0.9); });
        // Hand gestures while talking to the class: open palms, one hand explaining,
        // both hands shaping an idea, a hand opening toward the class. Each lasts a
        // couple of seconds and blends into the next, with small beats on the words.
        const talkHands = talking && !toBoard ? 1 - walk : 0;
        const slot = Math.floor((t + seed * 3) / 2.4) % 4; const into = ease(Math.min(1, ((t + seed * 3) % 2.4) / 0.6));
        for (let i = 0; i < 4; i += 1) gw[i] += ((i === slot ? talkHands * into : 0) - gw[i]) * Math.min(1, dt * 4);
        const beat = talkHands ? (Math.abs(Math.sin(t * 4.2 + seed)) - 0.5) * 0.12 : 0;
        // How far each arm lifts forward, opens out to the side and bends at the elbow.
        const np = 1 - point;
        const lf = gw[0] * 0.6 + gw[1] * 0.85 + gw[2] * 0.8 + beat; const lo = gw[0] * 0.35 + gw[1] * 0.15 + gw[2] * 0.05; const lb = gw[0] * 1.0 + gw[1] * 1.4 + gw[2] * 1.3;
        const rf = (gw[0] * 0.6 + gw[2] * 0.8 + gw[3] * 0.55 - beat) * np; const ro = (gw[0] * 0.35 + gw[2] * 0.05 + gw[3] * 0.5) * np; const rb = (gw[0] * 1.0 + gw[2] * 1.3 + gw[3] * 0.8) * np;
        R.turn('LUpperArm', 0, 0, 1, lo); R.turn('LUpperArm', 1, 0, 0, -Math.max(0, lf));
        R.turn('LForearm', 0, 1, 0, -lb);
        R.turn('LHand', 0, 0, 1, 0.9 * (gw[0] + gw[1]));
        R.turn('LHand', 1, 0, 0, 0.25 * gw[1] * Math.sin(t * 2.1));
        R.turn('RUpperArm', 0, 0, 1, -ro); R.turn('RUpperArm', 1, 0, 0, -Math.max(0, rf));
        R.turn('RForearm', 0, 1, 0, rb);
        R.turn('RHand', 0, 0, 1, -0.9 * (gw[0] + gw[3]) * np);
        // Open fingers on the open-palm gestures.
        ['1', '2', '3', '4'].forEach((f) => { R.turn(`LFinger${f}1`, 1, 0, 0, -0.2 * (gw[0] + gw[1])); });
        // Walking: legs stride, arms swing the other way, a little bob and twist.
        if (walk > 0.01) {
          const sw = Math.sin(stride) * 0.3 * walk;
          R.turn('LThigh', 1, 0, 0, -sw); R.turn('RThigh', 1, 0, 0, sw);
          R.turn('LCalf', 1, 0, 0, Math.max(0, Math.sin(stride + 1.4)) * 0.6 * walk);
          R.turn('RCalf', 1, 0, 0, Math.max(0, Math.sin(stride + 1.4 + Math.PI)) * 0.6 * walk);
          R.turn('LFoot', 1, 0, 0, Math.max(0, -Math.sin(stride)) * 0.25 * walk);
          R.turn('RFoot', 1, 0, 0, Math.max(0, Math.sin(stride)) * 0.25 * walk);
          R.turn('LUpperArm', 1, 0, 0, sw * 0.7); R.turn('RUpperArm', 1, 0, 0, -sw * 0.7 * (1 - point));
          R.turn('LForearm', 0, 1, 0, -0.25 * walk); R.turn('RForearm', 0, 1, 0, 0.25 * walk);
          R.turn('Spine', 0, 1, 0, sw * 0.18); R.turn('Spine2', 0, 1, 0, -sw * 0.22);
        }
        body.position.y = walk > 0.01 ? Math.abs(Math.cos(stride)) * 0.022 * walk : 0;
        // Head: nods while talking, turns with the body to the board and back, and
        // looks out at the class while walking and gesturing.
        R.turn('Neck', 0, 1, 0, point * 0.35 + (toBoard ? 0 : Math.sin(t * 0.4) * 0.12 * (1 - walk)) - (walk > 0.3 ? (yaw - 0.15) * 0.45 * walk : 0));
        R.turn('Neck', 1, 0, 0, -point * 0.08);
        R.turn('Head', 1, 0, 0, talking ? Math.sin(t * 3.1) * 0.05 : Math.sin(t * 0.8) * 0.02);
        R.turn('Head', 0, 0, 1, talking ? Math.sin(t * 1.7) * 0.03 : 0);
        face(R, t, talking, mouth, seed, extra && extra.shape, c.jaw);
        if (wearing.cape) wearing.cape.rotation.x = 0.08 + Math.sin(t * 2.2) * 0.04 + point * 0.06 + walk * 0.12;
      }
      update(0, 0.016, false, 0);
      return Object.assign(api, { group: root, update, kind: 'person', lifelike: true, walks: true });
    });
  }

  // ---- classmates -----------------------------------------------------------------------
  // how: 'sit' (on a chair, about 0.45 up), 'walk' (legs swing, call update), or 'stand'.
  // Children are built about 1.45 tall, the size of the drawn classmates.
  //   opts.height: standing height (default 1.45). Seated kids have their hips at
  //   opts.hip (default 0.12) so they sit where the drawn seated classmates sit.
  // A short skirt that hangs from the hips. The thighs under it are painted in the
  // same cloth, so it still reads as a skirt when the student sits.
  function skirtTexture(THREE, kind) {
    const n = 32; const d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        let c;
        if (kind === 'plaid') {
          const bx = x % 16 < 5; const by = y % 16 < 5;
          c = bx && by ? [14, 40, 38] : bx || by ? [18, 62, 44] : [22, 32, 70];
          if (x % 16 === 8 || y % 16 === 8) c = [150, 30, 38];
        } else if (kind === 'long') {
          // soft heathered navy cotton
          const v = ((x * 5 + y * 11) % 7) * 3; c = [40 + v, 52 + v, 84 + v];
        } else {
          const v = ((x * 7 + y * 13) % 5) * 4; c = [52 + v, 78 + v, 120 + v];
        }
        d.set([c[0], c[1], c[2], 255], (y * n + x) * 4);
      }
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 1.5); t.needsUpdate = true;
    return t;
  }
  // kind 'long' is a grown-up's long casual skirt, to the middle of the calf.
  function addSkirt(THREE, model, R, kind, lift) {
    const P = R.B.Pelvis; const LT = R.B.LThigh; const LC = R.B.LCalf; const RT = R.B.RThigh;
    if (!P || !LT || !LC || !RT) return null;
    model.updateMatrixWorld(true);
    const hip = LT.o.getWorldPosition(new THREE.Vector3()); const knee = LC.o.getWorldPosition(new THREE.Vector3());
    const hipR = RT.o.getWorldPosition(new THREE.Vector3());
    const foot = R.B.LFoot ? R.B.LFoot.o.getWorldPosition(new THREE.Vector3()) : null;
    const thigh = hip.y - knee.y; const half = Math.abs(hip.x - hipR.x) / 2;
    const long = kind === 'long';
    const calf = foot ? knee.y - foot.y : thigh;
    const top = hip.y + thigh * 0.2; const hem = long ? knee.y - calf * 0.62 : hip.y - thigh * 0.68;
    const rTop = half + thigh * (long ? 0.24 : 0.2); const rHem = half + thigh * (long ? 0.5 : 0.4);
    const geo = new THREE.CylinderGeometry(rTop, rHem, top - hem, 28, long ? 6 : 1, true);
    // A few soft folds round the hem.
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i); const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const f = 1 + (long ? Math.max(0, -y / (top - hem) + 0.2) * Math.sin(a * 11) * 0.05 : y < 0 ? Math.sin(a * 9) * 0.04 : 0);
      pos.setX(i, pos.getX(i) * f); pos.setZ(i, pos.getZ(i) * f * 0.86);
    }
    geo.computeVertexNormals();
    const tex = skirtTexture(THREE, kind); if (long) tex.repeat.set(6, 3);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    mat.emissive = new THREE.Color(0xffffff); mat.emissiveMap = mat.map; mat.emissiveIntensity = lift == null ? API.kidLift : lift;
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'skirt'; mesh.castShadow = true; mesh.frustumCulled = false;
    const mid = hip.clone().add(hipR).multiplyScalar(0.5);
    mesh.position.set(mid.x, (top + hem) / 2, mid.z - thigh * 0.04);
    model.add(mesh); model.updateMatrixWorld(true);
    P.o.attach(mesh);
    return mesh;
  }

  function lookAt(i, grade) {
    if (typeof i === 'string' && i) { const k = ALL_LOOKS.findIndex((l) => l.id === i); return ALL_LOOKS[k < 0 ? 0 : k]; }
    const list = forGrade(grade); const n = Number(i) || 0;
    return list[((n % list.length) + list.length) % list.length];
  }

  function kid(THREE, i, how, opts) {
    const o = opts || {};
    const look = lookAt(i, o.grade);
    const file = look.file;
    return fetchModel(THREE, file).then((src) => {
      const model = prepare(THREE, src, look.teen ? API.teenLift : API.kidLift);
      const R = rig(THREE, model);
      const m = measure(THREE, model, R);
      const skirt = look.skirt && how !== 'sit' ? addSkirt(THREE, model, R, look.skirt, API.kidLift) : null;
      if (skirt) model.updateMatrixWorld(true);
      const fit = (o.height || 1.45) / (m.top - m.floor);
      const g = new THREE.Group(); const body = new THREE.Group(); body.add(model); g.add(body);
      model.position.y = -m.floor; body.scale.setScalar(fit);
      if (how === 'sit' && R.B.Pelvis) {
        const hipY = (R.B.Pelvis.o.getWorldPosition(new THREE.Vector3()).y - m.floor) * fit;
        body.position.y = (o.hip == null ? 0.12 : o.hip) - hipY;
      }
      const baseY = body.position.y;
      const seed = ((typeof i === 'number' ? i : ALL_LOOKS.indexOf(look)) * 0.77) % 5;
      const handUp = new THREE.Vector3(0.12, 1, 0.18);
      // act (optional): { hand: 0..1, clap: 0..1 } for a seated student: a hand raised
      // high for the class to see, and clapping along when someone claps.
      function update(t, dt, speed, act) {
        R.reset();
        relaxed(R, 0.6);
        if (how === 'sit') {
          const hand = act && act.hand > 0.01 ? act.hand : 0;
          const clap = act && act.clap > 0.01 ? act.clap : 0;
          R.turn('LThigh', 1, 0, 0, -1.45); R.turn('RThigh', 1, 0, 0, -1.45);
          R.turn('LCalf', 1, 0, 0, 1.45); R.turn('RCalf', 1, 0, 0, 1.45);
          R.turn('LFoot', 1, 0, 0, 0.05); R.turn('RFoot', 1, 0, 0, 0.05);
          // Hands on the desk, leaning in a little, looking up at the board now and then.
          R.turn('LUpperArm', 1, 0, 0, -0.75 - clap * 0.35); R.turn('RUpperArm', 1, 0, 0, -0.75 - clap * 0.35);
          R.turn('LForearm', 0, 1, 0, -0.9 + clap * 0.2); R.turn('RForearm', 0, 1, 0, 0.9 - clap * 0.2);
          if (clap) {
            // Clapping: the hands meet in front of the chest and part again, quickly.
            const beat = (Math.abs(Math.sin(t * 11 + seed)) - 0.55) * clap;
            R.turn('LUpperArm', 0, 1, 0, -0.42 * beat); R.turn('RUpperArm', 0, 1, 0, 0.42 * beat);
          }
          if (hand) {
            // A hand up: the arm straight above the head, palm open toward the stage.
            R.turn('RForearm', 0, 1, 0, -(0.9 + clap * 0.5) * hand);
            R.aim('RUpperArm', handUp, hand);
            R.turn('RHand', 0, 1, 0, Math.sin(t * 3 + seed) * 0.15 * hand);
            ['1', '2', '3', '4'].forEach((f) => R.turn(`RFinger${f}1`, 1, 0, 0, -0.25 * hand));
          }
          R.turn('Spine1', 1, 0, 0, 0.08 - hand * 0.06 + Math.sin(t * 1.4 + seed) * 0.01);
          R.turn('Head', 1, 0, 0, -0.1 - clap * 0.08 + Math.sin(t * 0.3 + seed) * 0.08);
          R.turn('Neck', 0, 1, 0, Math.sin(t * 0.21 + seed * 2) * 0.25 * (1 - hand * 0.6));
          if (clap) body.position.y = baseY + Math.abs(Math.sin(t * 5.5 + seed)) * 0.025 * clap;
          else body.position.y = baseY;
        } else if (how === 'walk') {
          const s = speed == null ? 1 : speed; const ph = t * 6.5 + seed;
          const sw = Math.sin(ph) * 0.45 * s;
          R.turn('LThigh', 1, 0, 0, -sw); R.turn('RThigh', 1, 0, 0, sw);
          R.turn('LCalf', 1, 0, 0, Math.max(0, Math.sin(ph + 1.4)) * 0.7 * s); R.turn('RCalf', 1, 0, 0, Math.max(0, Math.sin(ph + 1.4 + Math.PI)) * 0.7 * s);
          R.turn('LUpperArm', 1, 0, 0, sw * 0.6); R.turn('RUpperArm', 1, 0, 0, -sw * 0.6);
          body.position.y = baseY + Math.abs(Math.cos(ph)) * 0.02 * s;
        } else {
          R.turn('Spine1', 1, 0, 0, Math.sin(t * 1.5 + seed) * 0.012);
          R.turn('Neck', 0, 1, 0, Math.sin(t * 0.3 + seed) * 0.2);
        }
        face(R, t, false, 0, seed);
      }
      update(0, 0.016, 0);
      return { group: g, update, lifelike: true };
    });
  }

  // ---- the student's own look ----------------------------------------------------------
  const MINE_KEY = 'boardsy.look';
  function mine() {
    try { const v = localStorage.getItem(MINE_KEY); if (v && ALL_LOOKS.some((l) => l.id === v)) return v; } catch (_) {}
    return '';
  }
  function setMine(id) {
    if (!ALL_LOOKS.some((l) => l.id === id)) return;
    try { localStorage.setItem(MINE_KEY, id); } catch (_) {}
  }
  // A row of the looks to pick from, with a picture of each. It marks the one
  // you have, saves your pick, and tells onPick. grade shows the looks for that age.
  function picker(box, onPick, grade) {
    if (typeof document === 'undefined' || !box) return;
    if (!document.getElementById('bp-look-css')) {
      const st = document.createElement('style'); st.id = 'bp-look-css';
      st.textContent = '.bp-looks{display:grid;grid-template-columns:repeat(auto-fill,minmax(68px,1fr));gap:8px;margin:6px 0 10px}'
        + '.bp-look{display:flex;flex-direction:column;align-items:center;gap:4px;padding:4px;border:2px solid transparent;border-radius:12px;background:#f1f5f9;cursor:pointer;font:inherit;font-size:12px;line-height:1.2;color:#334155;text-align:center}'
        + '.bp-look img{width:100%;aspect-ratio:7/10;object-fit:cover;border-radius:8px;display:block}'
        + '.bp-look[aria-pressed="true"]{border-color:#2563eb;background:#dbeafe;color:#1e3a8a;font-weight:600}'
        + '.bp-look:focus-visible{outline:3px solid #93c5fd;outline-offset:2px}'
        + '@media (max-width:420px){.bp-look span{display:none}}';
      document.head.appendChild(st);
    }
    box.innerHTML = ''; box.classList.add('bp-looks'); box.setAttribute('role', 'group');
    const now = ageLook(mine(), grade);
    forGrade(grade).forEach((l) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'bp-look'; b.dataset.look = l.id;
      b.setAttribute('aria-pressed', String(l.id === now)); b.setAttribute('aria-label', l.name);
      const img = document.createElement('img'); img.src = `${BASE}looks/${l.id}.jpg?v=${VERSION}`; img.alt = ''; img.loading = 'lazy';
      const sp = document.createElement('span'); sp.textContent = l.name;
      b.append(img, sp);
      b.addEventListener('click', () => {
        setMine(l.id);
        box.querySelectorAll('.bp-look').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (onPick) onPick(l.id);
      });
      box.appendChild(b);
    });
  }

  const API = { linear: true, lift: 0.22, kidLift: 0.05, teenLift: 0.12, ready: () => Boolean(hasLoaders()), has: (id) => Boolean(CAST[id]), person, kid, KIDS: KIDS.length, LOOKS, TEEN_LOOKS, ALL_LOOKS, forGrade, ageLook, heightFor, look: lookAt, mine, setMine, picker, CAST, _cache: cache, _rig: rig };
  if (typeof window !== 'undefined') window.BoardsyPeople = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
