/* world.js: Boardsy game mode for students.
 *
 * A 3D school to walk through with the arrow keys (or the on-screen arrows
 * on a phone, or by tapping a door). Athena the owl flies ahead to a door and
 * "Follow Athena" walks you there. Each hallway has doors on both sides:
 *
 *   main hall  -> one door per grade (5 to 12)
 *   grade hall -> Math and Science
 *   subject    -> one door per strand of the curriculum
 *   strand     -> one door per topic, which opens the practice choices
 *                 (learn it with Athena, flashcards, quiz, word problems)
 *
 * Grade and subject are saved the same way the simple view saves them
 * (localStorage 'boardsy.start.v1'), so both views stay in step. Topics come
 * from /api/learning/topics, like the simple view. Uses three.js r128, which
 * other Boardsy pages already load from cdnjs.
 */
(function () {
  'use strict';

  const KEY = 'boardsy.start.v1';
  const LEARN_KEY = 'athena.learn.v1';
  const GRADES = [5, 6, 7, 8, 9, 10, 11, 12];
  // Grades 5 to 9: Math and Science. Grades 10 to 12: Math, Physics,
  // Chemistry, Biology and AP courses (see subjects.js).
  const SUBJ = window.BoardsySubjects;
  const SUBJECT_COLORS = { math: 0x2563eb, science: 0x16a34a, physics: 0x7c3aed, chemistry: 0xea580c, biology: 0x16a34a, ap: 0xb91c1c };
  const SUBJECTS = SUBJ.ALL.map((id) => ({ id, label: SUBJ.label(id), color: SUBJECT_COLORS[id] || 0x64748b }));
  const subjectsFor = (g) => SUBJ.forGrade(g).map((id) => SUBJECTS.find((x) => x.id === id));
  const DOOR_COLORS = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0x8b5cf6, 0xec4899, 0x14b8a6, 0xf97316];
  const W = 6;            // hallway width
  const GAP = 4.2;        // distance between doors on one side
  const EYE = 1.55;       // camera height
  const SPEED = 3.4;      // walking speed, metres a second
  const TURN = 2.2;       // turning speed, radians a second

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(document.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } };
  const store = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (_) {} };
  const practiceUrl = (kind, id, extra) => `/practice?${new URLSearchParams(Object.assign({ kind, t: id }, extra || {})).toString()}`;
  const go = (href) => { if (window.__go) window.__go(href); else location.href = href; };

  // ---- can this device draw it? ---------------------------------------------------
  function hasGL() {
    try {
      const c = document.createElement('canvas');
      return Boolean(window.THREE && window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (_) { return false; }
  }
  if (!hasGL()) { $('#nogl').hidden = false; $('#say').hidden = true; $('#pad').hidden = true; $('#hint').hidden = true; return; }

  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (touch) document.body.classList.add('touch');
  $('#hint').textContent = touch ? 'Use the arrows to walk, or tap a door to go there' : 'Arrow keys to walk · Click a door to go there';
  setTimeout(() => { $('#hint').style.opacity = '0'; }, 7000);

  // ---- three.js setup ----------------------------------------------------------------
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2));
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 200);
  let scene = null;
  let world = null;       // the hallway being shown: { doors, length, back, ... }

  // Zoom works like a camera lens: pinch, scroll or the + and − buttons narrow or widen the view.
  let baseFov = 70; let zoomF = 1;
  function lens() {
    camera.fov = (2 * Math.atan(Math.tan((baseFov * Math.PI) / 360) / zoomF) * 180) / Math.PI;
    camera.updateProjectionMatrix();
  }
  function zoomBy(f) { zoomF = Math.min(3.5, Math.max(0.8, zoomF * f)); lens(); }
  function resize() {
    const w = window.innerWidth; const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    baseFov = w < h ? 82 : 70;    // a wider view when a phone is held upright
    lens();
  }
  window.addEventListener('resize', resize);
  resize();

  // A sign: text drawn on a canvas, used as a texture.
  function sign(lines, opts) {
    const o = Object.assign({ w: 512, h: 192, bg: '#ffffff', fg: '#0f1e35', sub: '#475569', size: 64 }, opts || {});
    const c = document.createElement('canvas'); c.width = o.w; c.height = o.h;
    const g = c.getContext('2d');
    g.fillStyle = o.bg; g.fillRect(0, 0, o.w, o.h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const TR = (x) => (window.BoardsyI18n ? window.BoardsyI18n.tr(x) : x);
    const title = TR(String(lines[0] || ''));
    let size = o.size;
    g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    // Shrink, then wrap onto two lines, so long topic names still fit.
    const words = title.split(/\s+/);
    let rows = [title];
    while (g.measureText(title).width > o.w - 40 && size > 30) { size -= 4; g.font = `800 ${size}px Inter, system-ui, sans-serif`; }
    if (g.measureText(title).width > o.w - 40 && words.length > 1) {
      let a = ''; let b = '';
      words.forEach((wd) => { if (!b && g.measureText(`${a} ${wd}`.trim()).width < o.w - 40) a = `${a} ${wd}`.trim(); else b = `${b} ${wd}`.trim(); });
      rows = [a, b];
      while (rows.some((r) => g.measureText(r).width > o.w - 30) && size > 22) { size -= 2; g.font = `800 ${size}px Inter, system-ui, sans-serif`; }
    }
    const sub = lines[1] ? TR(String(lines[1])) : '';
    const lineH = size * 1.1;
    const total = rows.length * lineH + (sub ? size * 0.75 : 0);
    let y = o.h / 2 - total / 2 + lineH / 2;
    g.fillStyle = o.fg;
    rows.forEach((r) => { g.fillText(r, o.w / 2, y); y += lineH; });
    if (sub) {
      g.font = `600 ${Math.round(size * 0.5)}px Inter, system-ui, sans-serif`;
      g.fillStyle = o.sub;
      g.fillText(sub, o.w / 2, y + size * 0.05);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  function floorTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#e8edf5'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#d5deeb'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  const FLOOR = floorTexture();

  // ---- avatars ------------------------------------------------------------------
  function makeOwl() {
    const owl = new THREE.Group();
    const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), mat(0x8b5a2b));
    body.scale.set(1, 1.15, 0.95);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), mat(0xf3dfc1));
    belly.position.set(0, -0.06, 0.15); belly.scale.set(1, 1.1, 0.6);
    owl.add(body, belly);
    [-1, 1].forEach((s) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), mat(0xffffff));
      eye.position.set(0.11 * s, 0.14, 0.25);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat(0x111827));
      pupil.position.set(0.11 * s, 0.14, 0.33);
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), mat(0x6b4423));
      wing.position.set(0.3 * s, -0.02, 0); wing.scale.set(0.45, 1, 0.9);
      wing.name = s < 0 ? 'wingL' : 'wingR';
      owl.add(eye, pupil, wing);
    });
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 8), mat(0xf59e0b));
    beak.position.set(0, 0.04, 0.32); beak.rotation.x = Math.PI / 2 + 0.3;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), mat(0x1e3a8a));
    cap.position.set(0, 0.42, 0); cap.rotation.y = Math.PI / 4;
    const capBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.1, 14), mat(0x1e3a8a));
    capBase.position.set(0, 0.36, 0);
    owl.add(beak, cap, capBase);
    return owl;
  }

  // Small helpers in Boardsy colors who walk ahead and pop through doors,
  // so the halls feel alive. They are part of the scenery.
  // The hallway crowd: girls in skirts, boys in everyday clothes.
  const HALL_CAST = ['kid-3', 'kid-2', 'kid-5', 'kid-4'];
  let castTurn = 0;
  // In a grade's hall the students are that age: children in grades 5 to 8,
  // teenagers in high school. In the main hall they are a mix.
  function makeHelper(color, i, look, grade) {
    const AV = window.TheaterAvatars;
    if (AV && AV.buildWalkerLive) { try { return AV.buildWalkerLive(THREE, i * 7 + 3, color, look, grade); } catch (e) { console.error('[world] helper', e); } }
    if (AV && AV.buildWalker) { try { return AV.buildWalker(THREE, i * 7 + 3, color); } catch (e) { console.error('[world] helper', e); } }
    const h = new THREE.Group();
    const m = (c) => new THREE.MeshLambertMaterial({ color: c });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.75, 14), m(color));
    body.position.y = 0.62;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), m(0xf1c9a5));
    head.position.y = 1.2;
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.36, 0.14), m(0x334155));
    bag.position.set(0, 0.7, -0.24);
    [-1, 1].forEach((s) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8), m(0x1f2937));
      leg.position.set(0.1 * s, 0.15, 0); leg.name = s < 0 ? 'legL' : 'legR';
      h.add(leg);
    });
    h.add(body, head, bag);
    return h;
  }

  // You, in the look you picked, walking just ahead of the camera. Until you
  // pick one, the halls are seen through your own eyes.
  function makeSelf() {
    const BP = window.BoardsyPeople; const AV = window.TheaterAvatars;
    const look = BP && BP.mine ? BP.mine() : '';
    if (!look || !AV || !AV.buildWalkerLive) return null;
    // You look your own grade's age wherever you walk.
    const g = (where && where.grade) || profileGrade();
    try { const f = AV.buildWalkerLive(THREE, 11, 0x2563eb, look, g); f.userData.isSelf = true; return f; } catch (e) { console.error('[world] self', e); return null; }
  }
  function swapSelf() {
    if (!world) return;
    if (world.self) { world.scene.remove(world.self); world.self = null; }
    world.self = makeSelf();
    if (world.self) world.scene.add(world.self);
  }

  // ---- hallways -------------------------------------------------------------------
  // where: { grade, subject, strandIndex } (missing parts mean higher up)
  let where = {};
  let strands = null;      // topics for where.grade + where.subject
  const saved = load() || {};
  let level = 'medium';

  function profileGrade() {
    if (saved.grade) return Number(saved.grade);
    try { const L = JSON.parse(localStorage.getItem(LEARN_KEY) || '{}'); return Number(L.grade) || null; } catch (_) { return null; }
  }

  async function getStrands(grade, subject) {
    const r = await fetch(`/api/learning/topics?grade=${grade}&subject=${subject}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('topics');
    const d = await r.json();
    return d.strands || [];
  }

  // What's in the current hallway: its doors, the way back, the sign at the end, and Athena's tip.
  function plan() {
    if (where.strandIndex != null && strands && strands[where.strandIndex]) {
      const s = strands[where.strandIndex];
      return {
        title: s.strand, sub: `Grade ${where.grade} · ${subjectLabel(where.subject)}`,
        back: { label: subjectLabel(where.subject), to: { grade: where.grade, subject: where.subject } },
        doors: s.topics.map((t, i) => ({ label: t.title, sub: 'Topic', color: DOOR_COLORS[i % DOOR_COLORS.length], topic: Object.assign({ strand: s.strand }, t) })),
        say: 'Each door is a topic. Walk into one to learn it or practice it.',
        suggest: 0
      };
    }
    if (where.subject && strands) {
      return {
        title: `Grade ${where.grade} ${subjectLabel(where.subject)}`, sub: 'Pick a unit',
        back: { label: `Grade ${where.grade}`, to: { grade: where.grade } },
        doors: strands.map((s, i) => ({ label: s.strand, sub: `${s.topics.length} topic${s.topics.length === 1 ? '' : 's'}`, color: DOOR_COLORS[i % DOOR_COLORS.length], to: { grade: where.grade, subject: where.subject, strandIndex: i } })),
        say: 'Every door here is a unit from your class. Follow me to the first one, or pick any door.',
        suggest: 0
      };
    }
    if (where.grade) {
      const list = subjectsFor(where.grade);
      const pref = Math.max(0, list.findIndex((x) => x.id === SUBJ.normalize(saved.subject, where.grade)));
      return {
        title: `Grade ${where.grade}`, sub: 'Pick a subject',
        back: { label: 'Main hall', to: {} },
        doors: list.map((s) => ({ label: s.label, sub: `Grade ${where.grade}`, color: s.color, to: { grade: where.grade, subject: s.id } })),
        say: list.length > 2 ? 'Math, physics, chemistry, biology or an AP course? Walk through a door.' : 'Math or Science? Walk through a door.',
        suggest: pref
      };
    }
    const g = profileGrade();
    const gi = g ? GRADES.indexOf(g) : -1;
    return {
      title: 'Boardsy School', sub: 'Find your grade',
      back: null,
      doors: GRADES.map((n, i) => ({ label: `Grade ${n}`, sub: n >= 9 ? 'High school' : 'Middle school', color: DOOR_COLORS[i % DOOR_COLORS.length], to: { grade: n } })),
      say: gi >= 0 ? `Hi! I'm Athena. Follow me to the Grade ${g} door.` : "Hi! I'm Athena. Walk to your grade's door, or follow me.",
      suggest: gi >= 0 ? gi : 2
    };
  }
  const subjectLabel = (id) => (SUBJECTS.find((s) => s.id === id) || { label: id }).label;

  // Shared scenery (decor3d.js): tiles, plants, bubbles. A flat hall if it isn't loaded.
  const DECOR = window.BoardsyDecor || null;
  const TILES = DECOR ? DECOR.tiles(THREE) : null;
  const SKY = DECOR ? DECOR.sky(THREE, '#79c2f2', '#eaf6ff') : null;
  function build(p) {
    const s = new THREE.Scene();
    const ticks = [];
    s.background = SKY || new THREE.Color(0xbfd7f5);
    s.fog = new THREE.Fog(0xdcefff, 20, 62);
    s.add(new THREE.HemisphereLight(0xffffff, 0xb9a7d6, 0.9));
    const sun = new THREE.DirectionalLight(0xfff4dc, 0.6);
    sun.position.set(2, 10, 3);
    s.add(sun);

    const perSide = Math.max(1, Math.ceil(p.doors.length / 2));
    const length = 5 + perSide * GAP + 3;
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xfff8ec });
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xffffff });

    // A glossy floor of bright, mixed tiles.
    const floorTex = (TILES || FLOOR).clone(); floorTex.needsUpdate = true;
    floorTex.repeat.set(W / (TILES ? 4 : 1.5), length / (TILES ? 4 : 1.5));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, length), new THREE.MeshPhongMaterial({ map: floorTex, specular: 0x666666, shininess: 70 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, length / 2);
    s.add(floor);

    // A glass roof on white arches, with the sky above.
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, length, 28, 1, true, Math.PI / 2, Math.PI),
      new THREE.MeshPhongMaterial({ color: 0xcfeaff, specular: 0xffffff, shininess: 90, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    vault.rotation.x = Math.PI / 2; vault.position.set(0, 3.4, length / 2); vault.scale.set(1, 1, 0.85);
    s.add(vault);
    const archMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    for (let z = 0.6; z < length; z += 2.2) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(W / 2, 0.07, 8, 28, Math.PI), archMat);
      arch.position.set(0, 3.4, z); arch.scale.set(1, 0.85, 1); s.add(arch);
    }
    [-1, 1].forEach((side) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, length), archMat);
      rail.position.set(side * 1.55, 3.4 + 2.2, length / 2); s.add(rail);
    });
    // Warm glowing lamps hanging from the arches.
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.25, depthWrite: false });
    for (let z = 4; z < length - 1; z += 6.6) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.3, 4), new THREE.MeshBasicMaterial({ color: 0x475569 }));
      cord.position.set(0, 5.35, z);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), lampMat); bulb.position.set(0, 4.55, z);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), haloMat); halo.position.copy(bulb.position);
      s.add(cord, bulb, halo);
    }

    [-1, 1].forEach((side) => {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, 3.4), wallMat);
      wall.rotation.y = -side * Math.PI / 2; wall.position.set(side * W / 2, 1.7, length / 2);
      // A soft coloured band low on the wall, with a white rail.
      const band = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.95), new THREE.MeshLambertMaterial({ color: side < 0 ? 0xbfeee6 : 0xe4dcff }));
      band.rotation.y = -side * Math.PI / 2; band.position.set(side * (W / 2 - 0.005), 0.475, length / 2);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, length), trimMat);
      rail.position.set(side * (W / 2 - 0.03), 0.96, length / 2);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, length), trimMat);
      base.position.set(side * (W / 2 - 0.02), 0.09, length / 2);
      s.add(wall, band, rail, base);
    });
    // The far wall carries the hallway's name, under an arch of ivy.
    const end = new THREE.Mesh(new THREE.PlaneGeometry(W, 3.4), new THREE.MeshLambertMaterial({ color: 0xfde7c8 }));
    end.rotation.y = Math.PI; end.position.set(0, 1.7, length);
    const endSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.65), new THREE.MeshBasicMaterial({ map: sign([p.title, p.sub], { w: 768, h: 288, bg: '#6d28d9', fg: '#ffffff', sub: '#ddd6fe', size: 84 }) }));
    endSign.rotation.y = Math.PI; endSign.position.set(0, 2.1, length - 0.02);
    // The wall behind the start, with the way back.
    const startWall = new THREE.Mesh(new THREE.PlaneGeometry(W, 3.4), wallMat);
    startWall.position.set(0, 1.7, 0);
    s.add(end, endSign, startWall);

    if (DECOR) {
      // White pillars between the doors, ivy along the tops of the walls, potted plants,
      // and school things floating in bubbles: books, rockets, bulbs, atoms, globes.
      const pillars = [];
      for (let z = 5 + GAP / 2; z < length - 1; z += GAP) pillars.push(z);
      pillars.unshift(2.6);
      const strands = [];
      pillars.forEach((z, i) => {
        [-1, 1].forEach((side) => {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.34, 3.4, 0.4), trimMat);
          col.position.set(side * (W / 2 - 0.13), 1.7, z); s.add(col);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.52), trimMat);
          cap.position.set(side * (W / 2 - 0.15), 3.33, z); s.add(cap);
          if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
            const pl = DECOR.plant(THREE, i * 2 + (side > 0 ? 1 : 0));
            pl.position.set(side * (W / 2 - 0.5), 0, z); s.add(pl);
          }
          for (let k = 0; k < 3; k += 1) strands.push({ x: side * (W / 2 - 0.12), y: 3.45, z: z - 0.25 + k * 0.25, len: 0.5 + ((i * 3 + k) % 4) * 0.28, az: 0.4 });
        });
      });
      for (let z = 1.2; z < length; z += 1.1) [-1, 1].forEach((side) => strands.push({ x: side * (W / 2 - 0.08), y: 3.5, z, len: 0.2 + ((z * 7) % 3) * 0.12, az: 0.6 }));
      for (let x = -2.4; x <= 2.4; x += 0.6) strands.push({ x, y: 3.4, z: length - 0.08, len: 0.3 + Math.abs(Math.sin(x * 3)) * 0.6, ax: 0.5 });
      s.add(DECOR.vines(THREE, strands));
      const kinds = DECOR.KINDS;
      pillars.forEach((z, i) => {
        const side = i % 2 ? 1 : -1;
        const b = DECOR.bubble(THREE, kinds[(i + p.doors.length) % kinds.length], 0.34);
        b.position.set(side * 1.75, 2.75 + (i % 3) * 0.3, z); s.add(b); ticks.push(b.userData.tick);
        if (i % 2 === 0) {
          const hi = DECOR.bubble(THREE, kinds[(i + 3) % kinds.length], 0.42);
          hi.position.set(-side * 0.9, 4.3, z + GAP / 2); s.add(hi); ticks.push(hi.userData.tick);
        }
      });
      const sp = DECOR.sparkles(THREE, Math.min(120, Math.round(length * 3)), { x0: -2.6, x1: 2.6, y0: 1.2, y1: 4.8, z0: 0.5, z1: length - 0.5, size: 0.12 });
      s.add(sp); ticks.push(sp.userData.tick);
    } else {
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, length), new THREE.MeshLambertMaterial({ color: 0xffffff }));
      ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3.4, length / 2); s.add(ceil);
    }

    const clickable = [];
    const doors = p.doors.map((d, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 5 + Math.floor(i / 2) * GAP;
      const g = new THREE.Group();
      g.position.set(side * (W / 2 - 0.01), 0, z);
      g.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.45, 0.06), trimMat);
      frame.position.y = 1.22;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.25, 0.08), new THREE.MeshLambertMaterial({ color: d.color }));
      panel.position.set(0, 1.13, 0.02);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
      knob.position.set(0.52, 1.1, 0.09);
      const win = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24), new THREE.MeshPhongMaterial({ color: 0xbfe6ff, specular: 0xffffff, shininess: 100 }));
      win.position.set(0, 1.72, 0.065);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 24), new THREE.MeshLambertMaterial({ color: 0xffffff }));
      ring.position.set(0, 1.72, 0.07);
      g.add(win, ring);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.82), new THREE.MeshBasicMaterial({ map: sign([d.label, d.sub]) }));
      label.position.set(0, 2.85, 0.05);
      g.add(frame, panel, knob, label);
      [panel, label, frame].forEach((m) => { m.userData.door = i; clickable.push(m); });
      s.add(g);
      return Object.assign({}, d, { side, z, panel });
    });
    if (p.back) {
      const g = new THREE.Group(); g.position.set(0, 0, 0.01);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.45, 0.06), trimMat); frame.position.y = 1.22;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.25, 0.08), new THREE.MeshLambertMaterial({ color: 0x64748b })); panel.position.set(0, 1.13, 0.02);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.82), new THREE.MeshBasicMaterial({ map: sign([`← ${p.back.label}`, 'Back']) }));
      label.position.set(0, 2.85, 0.05);
      g.add(frame, panel, label);
      [panel, label, frame].forEach((m) => { m.userData.door = 'back'; clickable.push(m); });
      s.add(g);
    }

    const owl = makeOwl();
    s.add(owl);
    castTurn += 1;
    const helpers = [0xf97316, 0x8b5cf6, 0x0ea5e9].map((c, i) => {
      const hallGrade = where.grade || (i === 1 ? 10 : 6);
      const h = makeHelper(c, i, HALL_CAST[(castTurn + i) % HALL_CAST.length], hallGrade);
      h.position.set(i ? 1 : -1, 0, 3 + i * 2);
      s.add(h);
      return { mesh: h, target: null, wait: 1 + i * 1.5, alpha: 1 };
    });
    const self = makeSelf();
    if (self) s.add(self);
    return { scene: s, plan: p, doors, length, clickable, owl, helpers, self, ticks };
  }

  // ---- the player --------------------------------------------------------------------
  const me = { x: 0, z: 1.6, yaw: 0 };    // yaw 0 looks down the hall (+z)
  const keys = { up: false, down: false, left: false, right: false };
  let auto = null;           // { door } while walking to a door by itself
  let busy = false;          // during a door transition or an open sheet
  let followTarget = null;   // door index Athena is waiting at
  let note = '';             // a message that replaces Athena's usual tip once

  function enterHall(next, fromBack) {
    busy = true;
    $('#fade').classList.add('on');
    setTimeout(async () => {
      const prev = where;
      where = next;
      if (where.subject && (!strands || prev.grade !== where.grade || prev.subject !== where.subject)) {
        strands = null;
        try { strands = await getStrands(where.grade, where.subject); } catch (_) { strands = null; }
        if (!strands || !strands.length) {
          where = { grade: where.grade };
          note = `I couldn't open ${subjectLabel(next.subject)} for grade ${next.grade} just now. Try again, or use the simple view.`;
        }
      }
      if (where.grade && where.subject) remember(where.grade, where.subject);
      show(fromBack ? prev : null);
      if (note) { say(note); note = ''; }
      $('#fade').classList.remove('on');
      busy = false;
    }, 260);
  }

  // Keep the simple view in step with what the student picked here.
  function remember(grade, subject) {
    const p = Object.assign({}, load() || {}, { role: 'student', grades: [grade], grade, subject, mode: 'game', at: Date.now() });
    store(p);
    Object.assign(saved, p);
    try {
      const L = JSON.parse(localStorage.getItem(LEARN_KEY) || '{}');
      L.grade = grade; L.subject = subject;
      localStorage.setItem(LEARN_KEY, JSON.stringify(L));
    } catch (_) {}
  }

  function show(cameFrom) {
    if (scene) scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    world = build(plan());
    scene = world.scene;
    me.x = 0; me.z = 1.6; me.yaw = 0; auto = null;
    // Coming back out of a door: stand in front of it, facing down the hall.
    if (cameFrom) {
      const i = world.doors.findIndex((d) => d.to && JSON.stringify(d.to) === JSON.stringify(trimWhere(cameFrom)));
      if (i >= 0) { me.z = world.doors[i].z; me.x = world.doors[i].side * 0.6; }
    }
    followTarget = world.plan.suggest;
    world.owl.position.set(me.x, 1.9, me.z + 2.2);
    say(world.plan.say);
    $('#followBtn').disabled = !world.doors.length;
    paintCrumbs();
    paintDoorList();
    try { history.replaceState(null, '', `#${new URLSearchParams(trimWhere(where)).toString()}`); } catch (_) {}
  }
  const trimWhere = (w) => { const o = {}; ['grade', 'subject', 'strandIndex'].forEach((k) => { if (w[k] != null) o[k] = w[k]; }); return o; };

  function say(text) { $('#sayText').textContent = text; }

  function paintCrumbs() {
    const parts = [{ label: 'Main hall', to: {} }];
    if (where.grade) parts.push({ label: `Grade ${where.grade}`, to: { grade: where.grade } });
    if (where.subject) parts.push({ label: subjectLabel(where.subject), to: { grade: where.grade, subject: where.subject } });
    if (where.strandIndex != null && strands && strands[where.strandIndex]) parts.push({ label: strands[where.strandIndex].strand, to: trimWhere(where) });
    $('#crumbs').innerHTML = parts.map((p, i) => `<button type="button" data-i="${i}"${i === parts.length - 1 ? ' aria-current="page"' : ''}>${esc(p.label)}</button>`).join('');
    $$('#crumbs button').forEach((b) => b.addEventListener('click', () => {
      const p = parts[Number(b.dataset.i)];
      if (b.getAttribute('aria-current') !== 'page' && !busy) enterHall(p.to, true);
    }));
  }

  function paintDoorList() {
    const p = world.plan;
    const rows = world.doors.map((d, i) => `<button type="button" data-door="${i}">${esc(d.label)}<small>${esc(d.sub)}</small></button>`);
    if (p.back) rows.push(`<button type="button" class="back" data-door="back">← ${esc(p.back.label)}<small>Go back</small></button>`);
    $('#doorSheetTitle').textContent = p.title;
    $('#doorList').innerHTML = rows.join('');
    $$('#doorList button').forEach((b) => b.addEventListener('click', () => {
      $('#doorSheet').close();
      openDoor(b.dataset.door === 'back' ? 'back' : Number(b.dataset.door));
    }));
  }

  function openDoor(i) {
    if (busy) return;
    auto = null;
    if (i === 'back') { if (world.plan.back) enterHall(world.plan.back.to, true); return; }
    const d = world.doors[i];
    if (!d) return;
    if (d.topic) { openTopic(d.topic); return; }
    enterHall(d.to, false);
  }

  // ---- topic choices ------------------------------------------------------------------
  let sheetTopic = null;
  function openTopic(t) {
    sheetTopic = t;
    busy = true;
    Object.keys(keys).forEach((k) => { keys[k] = false; });
    $('#topicKicker').textContent = `Grade ${where.grade} · ${t.strand}`;
    $('#topicTitle').textContent = t.title;
    paintTopic();
    const d = $('#topicSheet');
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }
  function paintTopic() {
    const t = sheetTopic; const lv = { level };
    const lvText = level === 'hard' ? 'Hard, SAT-style' : level[0].toUpperCase() + level.slice(1);
    const row = (href, ico, title, sub, main) => `<a href="${esc(href)}"${main ? ' class="is-main"' : ''}><span class="ico" aria-hidden="true">${ico}</span><span>${esc(title)}<small>${esc(sub)}</small></span></a>`;
    $('#topicActions').innerHTML = [
      row(`/learn?t=${encodeURIComponent(t.id)}`, '🦉', 'Learn it with Athena', 'A short lesson with a picture you can play with', true),
      row(practiceUrl('questions', t.id, lv), '✅', 'Quiz me', `${lvText} questions with answers explained`),
      row(practiceUrl('word', t.id, lv), '📝', 'Word problems', `${lvText} real-life problems with steps`),
      row(practiceUrl('flashcards', t.id), '🃏', 'Flashcards', 'Flip through the key ideas'),
      row(`/theater?t=${encodeURIComponent(t.id)}`, '🎭', 'Watch it in 3D', 'Sit in the theater while Athena explains on a big stage')
    ].join('');
    $$('#topicActions a').forEach((a) => a.addEventListener('click', (e) => { if (window.__go) { e.preventDefault(); go(a.getAttribute('href')); } }));
  }
  $$('#topicSheet .wd-level button').forEach((b) => b.addEventListener('click', () => {
    level = b.dataset.level;
    $$('#topicSheet .wd-level button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    paintTopic();
  }));
  ['#topicSheet', '#doorSheet', '#lookSheet'].forEach((id) => {
    const d = $(id);
    $$(`${id} [data-close]`).forEach((b) => b.addEventListener('click', () => d.close()));
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => {
      if (id === '#topicSheet') { busy = false; me.x *= 0.4; me.yaw = 0; }   // step back from the door
      canvas.focus();
    });
  });
  $('#doorsBtn').addEventListener('click', () => { const d = $('#doorSheet'); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); });
  $('#lookBtn').addEventListener('click', () => {
    const BP = window.BoardsyPeople;
    if (BP && BP.picker) BP.picker($('#lookList'), swapSelf, (where && where.grade) || profileGrade());
    const d = $('#lookSheet'); if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  });

  // ---- moving ------------------------------------------------------------------------
  const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  window.addEventListener('keydown', (e) => {
    if ($('#topicSheet').open || $('#doorSheet').open) return;
    const k = KEYMAP[e.code];
    if (k) { keys[k] = true; auto = null; e.preventDefault(); }
    if (e.code === 'Enter' || e.code === 'KeyF') { follow(); e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
  window.addEventListener('blur', () => Object.keys(keys).forEach((k) => { keys[k] = false; }));

  $$('#pad button').forEach((b) => {
    const k = b.dataset.key;
    const on = (e) => { e.preventDefault(); keys[k] = true; auto = null; b.classList.add('on'); };
    const off = () => { keys[k] = false; b.classList.remove('on'); };
    b.addEventListener('pointerdown', on);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => b.addEventListener(ev, off));
  });

  // Drag sideways on the scene to look around; a tap on a door walks there.
  const ray = new THREE.Raycaster();
  let drag = null;
  const zoomer = window.BoardsyZoom ? window.BoardsyZoom.attach(canvas, zoomBy) : null;
  if (zoomer) zoomer.buttons($('#zoomIn'), $('#zoomOut'));
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: me.yaw, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (zoomer && zoomer.pinching) { drag.moved = true; drag.x = e.clientX; drag.yaw = me.yaw; return; }
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) drag.moved = true;
    if (drag.moved) { me.yaw = drag.yaw - dx * 0.006; auto = null; }
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = drag; drag = null;
    if (!d || d.moved || busy) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, camera);
    const hit = ray.intersectObjects(world.clickable, false)[0];
    if (hit) walkTo(hit.object.userData.door);
  });

  function walkTo(i) {
    if (i === 'back') { auto = { back: true }; return; }
    if (!world.doors[i]) return;
    auto = { door: i };
  }
  function follow() {
    if (busy || followTarget == null || !world.doors[followTarget]) return;
    walkTo(followTarget);
    say(`Follow me! This way to ${world.doors[followTarget].label}.`);
  }
  $('#followBtn').addEventListener('click', follow);

  const angleTo = (dx, dz) => Math.atan2(dx, dz);
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

  let moving = false;
  function step(dt) {
    moving = false;
    if (busy) return;
    let fwd = 0;
    if (auto) {
      // Walk to the middle of the hall level with the door, then turn and go in.
      let tx; let tz;
      if (auto.back) { tx = 0; tz = 0.2; } else { const d = world.doors[auto.door]; tx = d.side * (W / 2 - 0.3); tz = d.z; }
      const dx = tx - me.x; const dz = tz - me.z;
      const dist = Math.hypot(dx, dz);
      const want = angleTo(dx, dz);
      const diff = wrap(want - me.yaw);
      me.yaw += Math.max(-TURN * 1.6 * dt, Math.min(TURN * 1.6 * dt, diff));
      if (Math.abs(diff) < 0.9) fwd = Math.min(1, dist * 1.5);
      if (dist < 0.35) {
        const target = auto.back ? 'back' : auto.door;
        auto = null;
        openDoor(target);
        return;
      }
    } else {
      if (keys.left) me.yaw += TURN * dt;
      if (keys.right) me.yaw -= TURN * dt;
      fwd = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    }
    moving = Boolean(fwd);
    if (fwd) {
      me.x += Math.sin(me.yaw) * fwd * SPEED * dt;
      me.z += Math.cos(me.yaw) * fwd * SPEED * dt;
    }
    // Walls, and the doors in them.
    const edge = W / 2 - 0.28;
    if (Math.abs(me.x) > edge) {
      const side = Math.sign(me.x);
      const i = world.doors.findIndex((d) => d.side === side && Math.abs(d.z - me.z) < 0.75);
      if (i >= 0 && !auto) { openDoor(i); return; }
      me.x = side * edge;
    }
    if (me.z < 0.3) {
      if (world.plan.back && Math.abs(me.x) < 0.8 && !auto) { openDoor('back'); return; }
      me.z = 0.3;
    }
    me.z = Math.min(me.z, world.length - 0.5);
  }

  // Athena flies to the suggested door and waits there, a little ahead of you.
  function moveAvatars(dt, t) {
    const owl = world.owl;
    let target;
    const d = world.doors[followTarget];
    if (d) target = new THREE.Vector3(d.side * (W / 2 - 0.9), 2.2, d.z);
    else target = new THREE.Vector3(me.x + Math.sin(me.yaw) * 2, 1.9, me.z + Math.cos(me.yaw) * 2);
    // Don't run off too far: stay within sight while the player catches up.
    const ahead = new THREE.Vector3(me.x, 1.9, me.z);
    if (target.distanceTo(ahead) > 7) target.lerpVectors(ahead, target, 7 / target.distanceTo(ahead));
    owl.position.lerp(target, Math.min(1, dt * 1.6));
    owl.position.y += Math.sin(t * 3) * 0.004;
    owl.lookAt(me.x, 1.7, me.z);
    const flap = Math.sin(t * 12) * 0.5;
    const wl = owl.getObjectByName('wingL'); const wr = owl.getObjectByName('wingR');
    if (wl) wl.rotation.z = flap; if (wr) wr.rotation.z = -flap;

    world.helpers.forEach((h) => {
      if (!world.doors.length) return;
      h.wait -= dt;
      if (!h.target) {
        if (h.wait > 0) return;
        const i = Math.floor(Math.random() * world.doors.length);
        h.target = { door: i, x: world.doors[i].side * (W / 2 - 0.25), z: world.doors[i].z };
      }
      const m = h.mesh;
      const dx = h.target.x - m.position.x; const dz = h.target.z - m.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.1) {
        m.rotation.y = Math.atan2(dx, dz);
        const v = Math.min(dist, 1.6 * dt);
        m.position.x += (dx / dist) * v; m.position.z += (dz / dist) * v;
        if (m.userData.walk) m.userData.walk(t, dt, 1);
        else {
          const sw = Math.sin(t * 9) * 0.4;
          const ll = m.getObjectByName('legL'); const lr = m.getObjectByName('legR');
          if (ll) ll.rotation.x = sw; if (lr) lr.rotation.x = -sw;
        }
      } else {
        // Through the door, then back at the start of the hall a moment later.
        m.position.set((Math.random() - 0.5) * 2, 0, 1 + Math.random() * 2);
        h.target = null; h.wait = 2 + Math.random() * 4;
      }
    });
  }

  // ---- loop -----------------------------------------------------------------------------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (world) {
      step(dt);
      moveAvatars(dt, now / 1000);
      if (world.ticks) world.ticks.forEach((f) => f(now / 1000, dt));
      const f = world.self;
      if (f) {
        // Seen from just behind and above, kept inside the hall.
        f.position.set(me.x, 0, me.z); f.rotation.y = me.yaw;
        if (f.userData.walk) f.userData.walk(now / 1000, dt, moving ? 1 : 0);
        const back = 2.3; const edge = W / 2 - 0.15;
        const cx = Math.max(-edge, Math.min(edge, me.x - Math.sin(me.yaw) * back));
        const cz = Math.max(0.12, Math.min(world.length - 0.12, me.z - Math.cos(me.yaw) * back));
        camera.position.set(cx, 2.05, cz);
        camera.lookAt(me.x + Math.sin(me.yaw) * 2.5, 1.2, me.z + Math.cos(me.yaw) * 2.5);
      } else {
        camera.position.set(me.x, EYE, me.z);
        camera.lookAt(me.x + Math.sin(me.yaw), EYE - 0.05, me.z + Math.cos(me.yaw));
      }
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }

  // ---- start: from the address, or the main hall ----------------------------------------
  (async function start() {
    const q = new URLSearchParams(location.hash.slice(1));
    const g = Number(q.get('grade'));
    const s0 = q.get('subject');
    const s = s0 && GRADES.includes(g) ? SUBJ.normalize(s0, g) : s0;
    const si = q.get('strandIndex');
    if (GRADES.includes(g)) {
      where = { grade: g };
      if (SUBJ.forGrade(g).includes(s)) {
        try { strands = await getStrands(g, s); } catch (_) { strands = null; }
        if (strands && strands.length) {
          where.subject = s;
          if (si != null && strands[Number(si)]) where.strandIndex = Number(si);
        }
      }
    }
    show(null);
    canvas.tabIndex = 0;
    requestAnimationFrame(frame);
    // A walk around the school earns a few coins once a day (signed in only).
    setTimeout(() => { if (window.BoardsyRewards) window.BoardsyRewards.earn('world', ''); }, 15000);
  })();
})();
