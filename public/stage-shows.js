/*
 * stage-shows.js — big scenes acted out on center stage while the teacher talks.
 *
 * Some ideas are easier to see than to hear: a car braking hard and skidding to a
 * stop shows friction, a car going round a track shows the pull toward the center,
 * and the planets going round the Sun show the solar system. When a lesson step is
 * about one of these, the scene plays across the stage floor in front of the board
 * and the teacher steps forward to present it.
 *
 * Two halves, like labs.js:
 *   - pick(spec, text) and optionsFor(text): which scene fits a step, with no
 *     browser needed, so the tests use them (module.exports);
 *   - build(THREE, id, opts) -> { group, update(t, dt), center, title } in the
 *     stage's own space: the stage floor is at y = 1.2, the board stands at z = -6.6,
 *     the class sits toward +z.
 * opts.on(name) hears what happens in a scene ('brake' when the car brakes), so
 * the page can play a sound.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BoardsyShows = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const FLOOR = 1.2;
  const SHOWS = {
    friction: { title: 'Friction stops the car' },
    circular: { title: 'Going round in a circle' },
    solar: { title: 'The solar system' }
  };
  const PLANETS = [
    // name, color, radius, orbit size
    ['Mercury', 0xa8a29e, 0.08, 0.95],
    ['Venus', 0xe9c46a, 0.12, 1.3],
    ['Earth', 0x3b82f6, 0.13, 1.72],
    ['Mars', 0xdc5a32, 0.1, 2.12],
    ['Jupiter', 0xd9a066, 0.3, 2.78],
    ['Saturn', 0xe8d29a, 0.25, 3.42],
    ['Uranus', 0x7dd3fc, 0.17, 3.98],
    ['Neptune', 0x3b5bdb, 0.17, 4.45]
  ];

  // ---- which scene fits a step --------------------------------------------------------
  const low = (s) => String(s == null ? '' : s).toLowerCase();
  const CIRC = /circular motion|centripetal|centrifugal|uniform circular|round (a |the )?(bend|curve|track|corner)|banked (curve|track|road)|merry-go-round|loop[- ]the[- ]loop/;
  function pick(spec, text) {
    const t = low(text);
    const type = spec && spec.type;
    if (type === 'circular' || CIRC.test(t)) return 'circular';
    if (type === 'space' && (!spec.kind || spec.kind === 'solar')) return 'solar';
    if (/solar system|planets? (orbit|go round|goes round|revolv|travel)/.test(t) && !/moon phase|eclipse|season/.test(t)) return 'solar';
    if (type === 'forces' && /friction|brak|skid|screech|slid(e|es|ing)|stopping distance|grip|rough|slippery/.test(t)) return 'friction';
    if (/\b(brakes?|braking|skids?|skidding|stopping distance)\b/.test(t) && /\bcar|friction|road|tyre|tire\b/.test(t)) return 'friction';
    return '';
  }
  // A topic that is all about one of the scenes plays it on every step.
  function pickTopic(title) {
    const t = low(title);
    if (CIRC.test(t) || /circular|centripetal/.test(t)) return 'circular';
    if (/\bfriction\b/.test(t)) return 'friction';
    if (/solar system|\bplanets?\b|the sun and/.test(t)) return 'solar';
    return '';
  }
  // Extra pieces a scene shows when the step asks about them.
  function optionsFor(id, text, spec) {
    const t = low(text);
    if (id === 'friction') return { ice: /\bice\b|\bicy\b|slippery|smooth|less friction|wet road|polished/.test(t) };
    if (id === 'circular') return { outward: /centrifugal|pushed out|thrown out|fling|outward/.test(t) };
    if (id === 'solar') {
      const named = PLANETS.map((p) => p[0].toLowerCase()).find((p) => new RegExp(`\\b${p}\\b`).test(t));
      return { focus: (spec && spec.focus) || named || '' };
    }
    return {};
  }

  // ---- building blocks ----------------------------------------------------------------
  const tr = (s) => (typeof window !== 'undefined' && window.BoardsyI18n && window.BoardsyI18n.tr ? window.BoardsyI18n.tr(s) : s);
  function lambert(THREE, color, extra) { return new THREE.MeshLambertMaterial(Object.assign({ color }, extra || {})); }
  function canvasTex(THREE, w, h, paint) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext && c.getContext('2d');
    if (g) paint(g, w, h);   // no 2D canvas here: the shape still shows, without its words
    const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true;
    return tex;
  }
  // A word on a dark pill that always faces the class.
  function label(THREE, text, color, size) {
    const words = tr(text);
    const tex = canvasTex(THREE, 512, 128, (g, w, h) => {
      g.font = '700 50px Inter, system-ui, sans-serif';
      const tw = Math.min(w - 8, g.measureText(words).width + 56);
      const x = (w - tw) / 2;
      g.fillStyle = 'rgba(15, 10, 30, 0.8)';
      g.beginPath();
      if (g.roundRect) g.roundRect(x, 18, tw, h - 36, 40); else g.rect(x, 18, tw, h - 36);
      g.fill();
      g.fillStyle = color || '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(words, w / 2, h / 2 + 2, w - 40);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    const k = size || 1;
    sp.scale.set(2.2 * k, 0.55 * k, 1); sp.renderOrder = 20;
    return sp;
  }
  // A fat arrow along +x, with a length that can change.
  function arrow(THREE, color) {
    const g = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 10), m);
    shaft.rotation.z = -Math.PI / 2;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 14), m);
    head.rotation.z = -Math.PI / 2;
    shaft.renderOrder = 15; head.renderOrder = 15;
    g.add(shaft, head);
    g.userData.setLen = (len) => {
      const L = Math.max(0.05, len);
      shaft.scale.y = Math.max(0.01, L - 0.3); shaft.position.x = (L - 0.3) / 2;
      head.position.x = L - 0.18;
    };
    g.userData.setLen(1);
    g.userData.mat = m;
    return g;
  }
  // A small red car that faces +x. Its wheels turn and its brake lights glow.
  function car(THREE, color) {
    const g = new THREE.Group();
    const paint = new THREE.MeshPhongMaterial({ color: color || 0xdc2626, shininess: 80, specular: 0x666666 });
    const dark = lambert(THREE, 0x111827);
    const glass = new THREE.MeshPhongMaterial({ color: 0x9cc7e8, shininess: 100, specular: 0xffffff, transparent: true, opacity: 0.85 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.32, 0.72), paint); body.position.y = 0.3;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.7), paint); nose.position.set(0.62, 0.27, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.28, 0.64), paint); cabin.position.set(-0.08, 0.58, 0);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.24, 0.6), glass); wind.position.set(0.32, 0.58, 0); wind.rotation.z = -0.5;
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.66), glass); side.position.set(-0.08, 0.6, 0);
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.72), dark); bumper.position.set(0.82, 0.2, 0);
    g.add(body, nose, cabin, wind, side, bumper);
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff7cc });
    const brakeMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
    [-0.24, 0.24].forEach((z) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.14), lightMat); hl.position.set(0.85, 0.3, z); g.add(hl);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.16), brakeMat); bl.position.set(-0.76, 0.34, z); g.add(bl);
    });
    const wheels = [];
    const tyre = lambert(THREE, 0x1f2937); const hub = lambert(THREE, 0xd1d5db);
    [[0.5, 0.37], [0.5, -0.37], [-0.48, 0.37], [-0.48, -0.37]].forEach(([x, z]) => {
      const w = new THREE.Group(); w.position.set(x, 0.17, z);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 16), tyre); t.rotation.x = Math.PI / 2;
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.13), hub);
      w.add(t, h); g.add(w); wheels.push(w);
    });
    g.userData.roll = (dist) => { wheels.forEach((w) => { w.rotation.z = -dist / 0.17; }); };
    g.userData.brake = (on) => { brakeMat.color.setHex(on ? 0xff2d2d : 0x7f1d1d); };
    g.userData.wheels = wheels;
    return g;
  }
  // Puffs of tyre smoke: a small pool of soft sprites.
  function smoke(THREE, n) {
    const tex = canvasTex(THREE, 64, 64, (g, w, h) => {
      const r = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      r.addColorStop(0, 'rgba(230,230,235,0.9)'); r.addColorStop(1, 'rgba(230,230,235,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, h);
    });
    const grp = new THREE.Group(); const puffs = [];
    for (let i = 0; i < n; i += 1) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
      sp.visible = false; grp.add(sp); puffs.push({ sp, age: 9 });
    }
    let next = 0;
    grp.userData.puff = (x, y, z) => {
      const p = puffs[next]; next = (next + 1) % puffs.length;
      p.age = 0; p.sp.visible = true; p.sp.position.set(x, y, z); p.sp.scale.setScalar(0.25);
    };
    grp.userData.tick = (dt) => {
      puffs.forEach((p) => {
        if (!p.sp.visible) return;
        p.age += dt;
        p.sp.position.y += dt * 0.45; p.sp.position.x -= dt * 0.3;
        p.sp.scale.setScalar(0.25 + p.age * 0.9);
        p.sp.material.opacity = Math.max(0, 0.6 * (1 - p.age / 1.3));
        if (p.age > 1.3) p.sp.visible = false;
      });
    };
    grp.userData.clear = () => puffs.forEach((p) => { p.sp.visible = false; p.age = 9; });
    return grp;
  }
  // Dark rubber marks left on the road while a wheel slides.
  function skidMarks(THREE, max) {
    const geo = new THREE.PlaneGeometry(0.12, 0.1); geo.rotateX(-Math.PI / 2);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x0b0b0b, transparent: true, opacity: 0.7, depthWrite: false }), max);
    im.count = 0;
    const m4 = new THREE.Matrix4();
    im.userData.add = (x, y, z) => { if (im.count >= max) return; m4.makeTranslation(x, y, z); im.setMatrixAt(im.count, m4); im.count += 1; im.instanceMatrix.needsUpdate = true; };
    im.userData.clear = () => { im.count = 0; };
    return im;
  }
  const smooth = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

  // ---- friction: a car brakes hard and skids to a stop -------------------------------
  function buildFriction(THREE, opts) {
    const g = new THREE.Group();
    const lanes = opts.ice ? [{ z: -2.7, a: 6.5, name: 'Road', ice: false }, { z: -4.4, a: 2.3, name: 'Ice', ice: true }] : [{ z: -3.2, a: 6.5, name: 'Road', ice: false }];
    const V0 = 5; const X0 = -7.2; const XB = -1.6;
    const roadTex = canvasTex(THREE, 512, 64, (c, w, h) => {
      c.fillStyle = '#3a3f47'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i += 1) { c.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      c.fillStyle = '#f8fafc'; c.fillRect(0, 2, w, 3); c.fillRect(0, h - 5, w, 3);
      c.fillStyle = '#facc15'; for (let x = 8; x < w; x += 48) c.fillRect(x, h / 2 - 2, 26, 4);
    });
    const iceTex = canvasTex(THREE, 512, 64, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#dbeafe'); gr.addColorStop(0.5, '#bfdbfe'); gr.addColorStop(1, '#e0f2fe');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1.5;
      for (let i = 0; i < 26; i += 1) { c.beginPath(); const x = Math.random() * w; c.moveTo(x, Math.random() * h); c.lineTo(x + 20 + Math.random() * 30, Math.random() * h); c.stroke(); }
    });
    const marks = skidMarks(THREE, 260); g.add(marks);
    const puffs = smoke(THREE, 36); g.add(puffs);
    const cars = lanes.map((ln, i) => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 1.2), new THREE.MeshPhongMaterial({ map: ln.ice ? iceTex : roadTex, shininess: ln.ice ? 90 : 10, specular: ln.ice ? 0xffffff : 0x111111 }));
      strip.rotation.x = -Math.PI / 2; strip.position.set(0, FLOOR + 0.012, ln.z); g.add(strip);
      const name = label(THREE, ln.name, ln.ice ? '#7dd3fc' : '#e5e7eb', 0.7); name.position.set(-5.9, FLOOR + 0.75, ln.z + 0.1); g.add(name);
      const c = car(THREE, i ? 0x2563eb : 0xdc2626); c.position.set(X0, FLOOR + 0.01, ln.z); g.add(c);
      const go = arrow(THREE, 0x22c55e); go.position.set(0, 0.9, 0); c.add(go);
      const fr = arrow(THREE, 0xef4444); fr.rotation.y = Math.PI; fr.position.set(-0.85, 0.32, 0); fr.visible = false; c.add(fr);
      const frTag = label(THREE, 'friction', '#fca5a5', 0.6); frTag.position.set(-1.6, 0.95, 0); frTag.visible = false; c.add(frTag);
      const goTag = label(THREE, 'moving', '#86efac', 0.55); goTag.position.set(0.7, 1.35, 0); c.add(goTag);
      const stopTag = label(THREE, ln.ice ? 'Slides far: little friction' : (opts.ice ? 'Stops fast: lots of friction' : 'Friction stops it'), ln.ice ? '#7dd3fc' : '#fde68a', 0.8);
      stopTag.visible = false; g.add(stopTag);
      return { ln, c, go, fr, frTag, goTag, stopTag, x: X0, v: V0, d: 0, braking: false, lastMark: 0 };
    });
    // One run: drive in, brake at the same spot, skid to a stop, wait, start again.
    const longest = Math.max(...lanes.map((l) => V0 / l.a));
    const CYCLE = (XB - X0) / V0 + longest + 3.0;
    let tRun = 0; let announced = false;
    function reset() {
      tRun = 0; announced = false; marks.userData.clear(); puffs.userData.clear();
      cars.forEach((k) => { k.x = X0; k.v = V0; k.d = 0; k.braking = false; k.lastMark = 0; k.stopTag.visible = false; k.c.userData.brake(false); });
    }
    reset();
    function update(t, dt) {
      tRun += dt;
      if (tRun > CYCLE) reset();
      cars.forEach((k) => {
        if (k.x >= XB && k.v > 0) {
          if (!k.braking) { k.braking = true; if (!announced && opts.on) { announced = true; opts.on('brake'); } }
          k.v = Math.max(0, k.v - k.ln.a * dt);
        }
        const step = k.v * dt; k.x += step;
        // Wheels lock while it skids, so they only turn while driving.
        if (!k.braking) { k.d += step; k.c.userData.roll(k.d); }
        k.c.position.x = k.x;
        k.c.userData.brake(k.braking);
        // The car dips its nose while it brakes.
        k.c.rotation.z = k.braking && k.v > 0 ? -0.05 : 0;
        const sliding = k.braking && k.v > 0;
        k.go.visible = !k.braking; k.goTag.visible = !k.braking;
        k.go.userData.setLen(0.6 + k.v * 0.18);
        k.fr.visible = sliding; k.frTag.visible = sliding;
        k.fr.userData.setLen(0.4 + k.ln.a * 0.16);
        if (sliding && k.x - k.lastMark > 0.06) {
          k.lastMark = k.x;
          [0.37, -0.37].forEach((z) => marks.userData.add(k.x - 0.48, FLOOR + 0.02, k.ln.z + z));
          if (Math.random() < (k.ln.ice ? 0.25 : 0.8)) puffs.userData.puff(k.x - 0.6, FLOOR + 0.2, k.ln.z + (Math.random() - 0.5) * 0.6);
        }
        if (k.braking && k.v === 0 && !k.stopTag.visible) { k.stopTag.visible = true; k.stopTag.position.set(Math.min(3.2, k.x), FLOOR + 1.45, k.ln.z); }
      });
      puffs.userData.tick(dt);
    }
    return { group: g, update, center: [0, FLOOR + 0.6, opts.ice ? -3.5 : -3.2], title: SHOWS.friction.title };
  }

  // ---- circular motion: a car goes round a track, pulled toward the center -------------
  function buildCircular(THREE, opts) {
    const g = new THREE.Group();
    const C = { x: 0, z: -3.9 }; const R = 2.15; const W = 1.4;   // angular speed, radians a second
    const track = new THREE.Mesh(new THREE.RingGeometry(R - 0.5, R + 0.5, 96), new THREE.MeshPhongMaterial({ color: 0x3a3f47, shininess: 10 }));
    track.rotation.x = -Math.PI / 2; track.position.set(C.x, FLOOR + 0.012, C.z); g.add(track);
    const infield = new THREE.Mesh(new THREE.CircleGeometry(R - 0.5, 64), lambert(THREE, 0x3f8f4a));
    infield.rotation.x = -Math.PI / 2; infield.position.set(C.x, FLOOR + 0.01, C.z); g.add(infield);
    // Red and white curbs on both edges, and a dashed line down the middle.
    const red = lambert(THREE, 0xdc2626); const white = lambert(THREE, 0xf8fafc); const yellow = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    [[R + 0.5, R + 0.62], [R - 0.62, R - 0.5]].forEach(([a, b]) => {
      for (let i = 0; i < 48; i += 1) {
        const seg = new THREE.Mesh(new THREE.RingGeometry(a, b, 4, 1, (i / 48) * Math.PI * 2, Math.PI * 2 / 48), i % 2 ? red : white);
        seg.rotation.x = -Math.PI / 2; seg.position.set(C.x, FLOOR + 0.016, C.z); g.add(seg);
      }
    });
    for (let i = 0; i < 40; i += 2) {
      const d = new THREE.Mesh(new THREE.RingGeometry(R - 0.03, R + 0.03, 4, 1, (i / 40) * Math.PI * 2, Math.PI * 2 / 80), yellow);
      d.rotation.x = -Math.PI / 2; d.position.set(C.x, FLOOR + 0.018, C.z); g.add(d);
    }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 10), lambert(THREE, 0xf8fafc)); post.position.set(C.x, FLOOR + 0.4, C.z); g.add(post);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.02), red); flag.position.set(C.x + 0.18, FLOOR + 0.7, C.z); g.add(flag);
    const centerTag = label(THREE, 'center', '#e5e7eb', 0.5); centerTag.position.set(C.x, FLOOR + 1.05, C.z); g.add(centerTag);
    const c = car(THREE, 0xdc2626); g.add(c);
    const vel = arrow(THREE, 0x22c55e); g.add(vel);
    const pull = arrow(THREE, 0xef4444); g.add(pull);
    const velTag = label(THREE, 'speed: along the track', '#86efac', 0.6); g.add(velTag);
    const pullTag = label(THREE, 'centripetal force: toward the center', '#fca5a5', 0.75); g.add(pullTag);
    let outA = null; let outTag = null;
    if (opts.outward) {
      outA = arrow(THREE, 0xa78bfa); outA.userData.mat.opacity = 0.6; g.add(outA);
      outTag = label(THREE, 'feels like a push out (centrifugal)', '#c4b5fd', 0.7); g.add(outTag);
    }
    const offTag = label(THREE, 'No pull to the center: it goes straight', '#fde68a', 0.85); offTag.visible = false; offTag.position.set(C.x, FLOOR + 2.4, C.z + 0.6); g.add(offTag);
    const puffs = smoke(THREE, 20); g.add(puffs);
    // Two laps, then the grip goes: the car leaves in a straight line along its speed.
    const LAPS = (2 * Math.PI * 2) / W; const OFF = 2.2; const CYCLE = LAPS + OFF + 0.6;
    let tRun = 0; let ang = -Math.PI / 2; let dist = 0; let off = null; let told = false;
    const yv = FLOOR + 0.55;
    function place(x, z, heading) { c.position.set(x, FLOOR + 0.01, z); c.rotation.y = heading; }
    function update(t, dt) {
      tRun += dt;
      if (tRun > CYCLE) { tRun = 0; ang = -Math.PI / 2; off = null; told = false; offTag.visible = false; puffs.userData.clear(); }
      puffs.userData.tick(dt);
      if (tRun < LAPS) {
        ang += W * dt;
        // Counterclockwise seen from above: position on the circle, heading along the tangent.
        const x = C.x + Math.cos(ang) * R; const z = C.z - Math.sin(ang) * R;
        const tx = -Math.sin(ang); const tz = -Math.cos(ang);
        place(x, z, Math.atan2(-tz, tx));
        dist += W * R * dt; c.userData.roll(dist);
        vel.visible = true; velTag.visible = true; pull.visible = true; pullTag.visible = true;
        vel.position.set(x, yv + 0.45, z); vel.rotation.set(0, Math.atan2(-tz, tx), 0); vel.userData.setLen(1.3);
        const ix = C.x - x; const iz = C.z - z; const il = Math.hypot(ix, iz);
        pull.position.set(x, yv, z); pull.rotation.set(0, Math.atan2(-iz, ix), 0); pull.userData.setLen(il - 0.35);
        velTag.position.set(x + tx * 0.9, yv + 1.15, z + tz * 0.9);
        pullTag.position.set((x + C.x) / 2, yv + 0.55, (z + C.z) / 2);
        if (outA) { outA.position.set(x, yv - 0.2, z); outA.rotation.set(0, Math.atan2(iz, -ix), 0); outA.userData.setLen(0.9); outTag.position.set(x - ix * 0.55, yv + 0.25, z - iz * 0.55); }
        if (outA) outA.visible = outTag.visible = true;
      } else {
        if (!off) {
          const tx = -Math.sin(ang); const tz = -Math.cos(ang);
          off = { x: c.position.x, z: c.position.z, tx, tz, h: c.rotation.y };
        }
        const s = Math.min(1, (tRun - LAPS) / OFF);
        const d = s * 3.4;
        place(off.x + off.tx * d, off.z + off.tz * d, off.h);
        dist += W * R * dt * (1 - s * 0.6); c.userData.roll(dist);
        pull.visible = false; pullTag.visible = false; if (outA) outA.visible = outTag.visible = false;
        vel.visible = true; velTag.visible = false;
        vel.position.set(c.position.x, yv + 0.45, c.position.z); vel.rotation.set(0, off.h, 0); vel.userData.setLen(1.3);
        offTag.visible = true;
        if (!told) { told = true; if (opts.on) opts.on('skid'); }
        if (Math.random() < 0.5 && s < 0.7) puffs.userData.puff(c.position.x - off.tx * 0.6, FLOOR + 0.2, c.position.z - off.tz * 0.6);
      }
    }
    update(0, 0.016);
    return { group: g, update, center: [C.x, FLOOR + 0.5, C.z], title: SHOWS.circular.title };
  }

  // ---- the solar system: planets going round the Sun -----------------------------------
  function buildSolar(THREE, opts) {
    const g = new THREE.Group();
    const S = new THREE.Vector3(0, FLOOR + 1.35, -3.95); const SQ = 0.5;   // orbits are drawn as wide ovals so they fit the stage
    // The far side of each orbit is a little higher, so the class sees the orbits from above.
    const at = (a, r, out) => { const zz = Math.sin(a) * r * SQ; return (out || new THREE.Vector3()).set(S.x + Math.cos(a) * r, S.y - zz * 0.8, S.z + zz); };
    const tmp = new THREE.Vector3();
    const sun = new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 24), new THREE.MeshBasicMaterial({ color: 0xffc23d }));
    sun.position.copy(S); g.add(sun);
    const glowTex = canvasTex(THREE, 128, 128, (c, w, h) => {
      const r = c.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
      r.addColorStop(0, 'rgba(255,230,140,0.95)'); r.addColorStop(0.35, 'rgba(255,170,40,0.45)'); r.addColorStop(1, 'rgba(255,140,0,0)');
      c.fillStyle = r; c.fillRect(0, 0, w, h);
    });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(2.6); glow.position.copy(S); g.add(glow);
    const light = new THREE.PointLight(0xfff1c1, 1.3, 14, 1.4); light.position.copy(S); g.add(light);
    const sunTag = label(THREE, 'Sun', '#fde68a', 0.6); sunTag.position.set(S.x, S.y + 0.95, S.z); g.add(sunTag);
    const ringMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.4 });
    const focus = String(opts.focus || '').toLowerCase();
    const bands = (base) => canvasTex(THREE, 128, 64, (c, w, h) => {
      const col = `#${base.toString(16).padStart(6, '0')}`;
      c.fillStyle = col; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 6) { c.fillStyle = `rgba(${y % 12 ? '120,70,30' : '255,240,220'},0.22)`; c.fillRect(0, y, w, 3); }
    });
    const planets = PLANETS.map(([name, color, size, r], i) => {
      const pts = [];
      for (let k = 0; k <= 96; k += 1) { const a = (k / 96) * Math.PI * 2; pts.push(at(a, r)); }
      const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat); g.add(ring);
      const big = focus === name.toLowerCase();
      const m = name === 'Jupiter' || name === 'Saturn' ? new THREE.MeshLambertMaterial({ map: bands(color) }) : lambert(THREE, color, name === 'Earth' ? { emissive: 0x0b2a55 } : {});
      const p = new THREE.Mesh(new THREE.SphereGeometry(size * 1.3 * (big ? 1.5 : 1), 24, 16), m);
      g.add(p);
      if (name === 'Saturn') {
        const rg = new THREE.Mesh(new THREE.RingGeometry(size * 1.75, size * 2.7, 40), new THREE.MeshBasicMaterial({ color: 0xd6c08a, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
        rg.rotation.x = -Math.PI / 2 + 0.45; p.add(rg);
      }
      let moon = null;
      if (name === 'Earth') { moon = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), lambert(THREE, 0xe5e7eb)); g.add(moon); }
      const tag = label(THREE, name, big ? '#fde68a' : '#e5e7eb', big ? 0.62 : 0.42);
      g.add(tag);
      let halo = null;
      if (big) {
        halo = new THREE.Mesh(new THREE.RingGeometry(size * 3.0, size * 3.3, 40), new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthTest: false }));
        g.add(halo);
      }
      // Kepler: further out goes round more slowly (a period that grows with r^1.5).
      return { name, p, r, size: size * 1.3 * (big ? 1.5 : 1), w: 1.7 / Math.pow(r, 1.5), a: i * 2.1, tag, moon, halo };
    });
    const note = label(THREE, 'Sizes and distances are not to scale', '#cbd5e1', 0.6); note.position.set(S.x, FLOOR + 0.3, S.z + 2.4); g.add(note);
    function update(t, dt) {
      sun.rotation.y += dt * 0.2;
      glow.material.opacity = 0.85 + Math.sin(t * 2) * 0.1;
      planets.forEach((o) => {
        o.a += o.w * dt;
        at(o.a, o.r, tmp); const x = tmp.x; const y = tmp.y; const z = tmp.z;
        o.p.position.set(x, y, z); o.p.rotation.y += dt * 1.5;
        o.tag.position.set(x, y + o.size + 0.22, z);
        if (o.moon) { const ma = t * 3.2; o.moon.position.set(x + Math.cos(ma) * 0.24, y + 0.03, z + Math.sin(ma) * 0.24); }
        if (o.halo) { o.halo.position.set(x, y, z); o.halo.lookAt(x, y, z + 10); }
      });
    }
    update(0, 0.016);
    return { group: g, update, center: [S.x, S.y - 0.4, S.z], title: SHOWS.solar.title };
  }

  const BUILD = { friction: buildFriction, circular: buildCircular, solar: buildSolar };
  function build(THREE, id, opts) {
    const fn = BUILD[id];
    if (!fn) return null;
    const out = fn(THREE, opts || {});
    out.id = id;
    return out;
  }

  return { SHOWS, PLANETS: PLANETS.map((p) => p[0]), pick, pickTopic, optionsFor, build, smooth };
}));
