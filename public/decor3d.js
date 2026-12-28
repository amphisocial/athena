/*
 * decor3d.js: the bright, playful scenery shared by Boardsy's 3D school (world.js)
 * and the 3D theater (theater.js). Everything here is drawn in code, so it is our own
 * and costs no downloads:
 *
 *   icon(THREE, kind)              a small 3D school icon: book, rocket, bulb, atom,
 *                                  globe, pencil, star, flask
 *   bubble(THREE, kind, r)         that icon floating in a soap-bubble; .userData.tick(t)
 *   plant(THREE, i)                a potted plant (a few kinds, by i)
 *   vines(THREE, strands)          hanging ivy, one mesh for many strands
 *   sparkles(THREE, n, box, color) a drift of twinkling sparkles; .userData.tick(t)
 *   tiles(THREE)                   a glossy, colourful tiled floor texture
 *   sky(THREE, top, bottom)        a soft sky gradient for a scene's background
 *
 * window.BoardsyDecor. Needs three.js (r128).
 */
(function () {
  'use strict';

  const KINDS = ['book', 'rocket', 'bulb', 'atom', 'globe', 'pencil', 'star', 'flask'];

  function canvasTex(THREE, w, h, paint) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }

  // ---- icons -------------------------------------------------------------------------
  // Each icon is about 0.5 tall, centred on its middle.
  function icon(THREE, kind) {
    const g = new THREE.Group();
    const lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const glow = (c) => new THREE.MeshBasicMaterial({ color: c });
    const add = (geo, m, x, y, z) => { const me = new THREE.Mesh(geo, m); me.position.set(x || 0, y || 0, z || 0); g.add(me); return me; };
    if (kind === 'book') {
      const cover = lam(0x2563eb);
      add(new THREE.BoxGeometry(0.42, 0.05, 0.32), cover, 0, 0.07, 0);
      add(new THREE.BoxGeometry(0.42, 0.05, 0.32), cover, 0, -0.07, 0);
      add(new THREE.BoxGeometry(0.4, 0.1, 0.3), lam(0xfffbeb), 0.01, 0, 0);
      add(new THREE.BoxGeometry(0.05, 0.19, 0.32), cover, -0.2, 0, 0);
      add(new THREE.BoxGeometry(0.3, 0.012, 0.05), lam(0xfacc15), 0.02, 0.1, 0.1);
      g.rotation.set(0.5, 0.3, 0.25);
    } else if (kind === 'rocket') {
      add(new THREE.CylinderGeometry(0.09, 0.1, 0.36, 16), lam(0xf8fafc));
      const nose = add(new THREE.ConeGeometry(0.09, 0.16, 16), lam(0xef4444), 0, 0.26, 0);
      nose.name = 'nose';
      const win = add(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 14), lam(0x38bdf8), 0, 0.06, 0.09);
      win.rotation.x = Math.PI / 2;
      for (let i = 0; i < 3; i += 1) {
        const a = (i / 3) * Math.PI * 2;
        const fin = add(new THREE.BoxGeometry(0.02, 0.13, 0.1), lam(0xef4444), Math.sin(a) * 0.1, -0.15, Math.cos(a) * 0.1);
        fin.rotation.y = a;
      }
      const flame = add(new THREE.ConeGeometry(0.06, 0.16, 12), glow(0xfb923c), 0, -0.27, 0);
      flame.rotation.x = Math.PI; flame.name = 'flame';
      g.rotation.z = -0.55;
    } else if (kind === 'bulb') {
      add(new THREE.SphereGeometry(0.15, 18, 14), glow(0xfde047), 0, 0.06, 0);
      add(new THREE.SphereGeometry(0.2, 18, 14), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.06, 0);
      add(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 14), lam(0x94a3b8), 0, -0.13, 0);
      add(new THREE.CylinderGeometry(0.03, 0.05, 0.04, 10), lam(0x334155), 0, -0.21, 0);
    } else if (kind === 'atom') {
      add(new THREE.SphereGeometry(0.06, 14, 10), glow(0xf472b6));
      [0, Math.PI / 3, -Math.PI / 3].forEach((a, i) => {
        const ring = add(new THREE.TorusGeometry(0.2, 0.012, 6, 40), lam(0x8b5cf6));
        ring.rotation.set(Math.PI / 2, a, 0); ring.scale.set(1, 0.42, 1);
        ring.rotation.order = 'YXZ'; ring.rotation.y = a; ring.rotation.x = Math.PI / 2.4;
        const e = add(new THREE.SphereGeometry(0.025, 8, 6), glow(0x38bdf8));
        e.userData.orbit = { a, i };
        e.name = 'electron';
      });
    } else if (kind === 'globe') {
      const map = canvasTex(THREE, 128, 64, (c, w, h) => {
        c.fillStyle = '#38bdf8'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#4ade80';
        [[22, 18, 16, 12], [30, 40, 10, 14], [64, 20, 20, 10], [74, 38, 12, 14], [104, 22, 14, 10], [100, 48, 10, 6]]
          .forEach(([x, y, rx, ry]) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0.4, 0, Math.PI * 2); c.fill(); });
        c.fillStyle = '#f8fafc'; c.fillRect(0, 0, w, 4); c.fillRect(0, h - 4, w, 4);
      });
      const ball = add(new THREE.SphereGeometry(0.17, 24, 16), new THREE.MeshLambertMaterial({ map }), 0, 0.04, 0);
      ball.name = 'spin';
      const ring = add(new THREE.TorusGeometry(0.2, 0.012, 6, 30, Math.PI * 1.2), lam(0xeab308), 0, 0.04, 0);
      ring.rotation.z = -0.9;
      add(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 8), lam(0xeab308), 0, -0.17, 0);
      add(new THREE.CylinderGeometry(0.09, 0.11, 0.04, 16), lam(0x7c3aed), 0, -0.23, 0);
    } else if (kind === 'pencil') {
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 6), lam(0xfacc15));
      add(new THREE.ConeGeometry(0.045, 0.1, 6), lam(0xf5deb3), 0, 0.23, 0);
      add(new THREE.ConeGeometry(0.014, 0.03, 6), lam(0x1f2937), 0, 0.27, 0);
      add(new THREE.CylinderGeometry(0.047, 0.047, 0.04, 10), lam(0x94a3b8), 0, -0.2, 0);
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 10), lam(0xf472b6), 0, -0.25, 0);
      g.rotation.z = 0.7;
    } else if (kind === 'star') {
      const s = new THREE.Shape();
      for (let i = 0; i < 10; i += 1) {
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2; const r = i % 2 ? 0.09 : 0.22;
        if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
      geo.center();
      add(geo, new THREE.MeshLambertMaterial({ color: 0xfacc15, emissive: 0x7a5200 }));
    } else if (kind === 'flask') {
      const glass = new THREE.MeshLambertMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, depthWrite: false });
      add(new THREE.ConeGeometry(0.17, 0.26, 20, 1, true), glass, 0, -0.06, 0);
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 14, 1, true), glass, 0, 0.13, 0);
      add(new THREE.ConeGeometry(0.15, 0.16, 20), glow(0x34d399), 0, -0.11, 0);
      add(new THREE.SphereGeometry(0.025, 8, 6), glow(0xa7f3d0), 0.03, 0.04, 0.02).name = 'fizz';
      add(new THREE.TorusGeometry(0.048, 0.01, 6, 16), lam(0x94a3b8), 0, 0.2, 0).rotation.x = Math.PI / 2;
    } else if (kind === 'apple') {
      add(new THREE.SphereGeometry(0.17, 20, 16), new THREE.MeshLambertMaterial({ color: 0xef2b2b, emissive: 0x3a0505 })).scale.set(1, 0.92, 1);
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), lam(0x5b3a1e), 0, 0.18, 0);
      const lf = add(new THREE.SphereGeometry(0.05, 10, 8), lam(0x22c55e), 0.06, 0.2, 0); lf.scale.set(1.6, 0.4, 0.9);
    } else if (kind === 'planet') {
      add(new THREE.SphereGeometry(0.15, 20, 16), lam(0xf59e0b));
      const r = add(new THREE.TorusGeometry(0.24, 0.025, 6, 40), lam(0xfde68a)); r.rotation.x = 1.25; r.scale.set(1, 1, 0.2);
      g.rotation.z = 0.3;
    } else if (kind === 'leaf') {
      const lf = add(new THREE.SphereGeometry(0.17, 16, 12), lam(0x22c55e)); lf.scale.set(0.6, 1.2, 0.15);
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 6), lam(0x15803d), 0, -0.04, 0.02);
      g.rotation.z = 0.5;
    } else if (kind === 'dna') {
      for (let i = 0; i < 9; i += 1) {
        const y = -0.22 + i * 0.055; const a = i * 0.7;
        add(new THREE.SphereGeometry(0.03, 8, 6), glow(0x38bdf8), Math.cos(a) * 0.1, y, Math.sin(a) * 0.1);
        add(new THREE.SphereGeometry(0.03, 8, 6), glow(0xf472b6), -Math.cos(a) * 0.1, y, -Math.sin(a) * 0.1);
        const rung = add(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5), lam(0xe2e8f0), 0, y, 0); rung.rotation.set(0, -a, Math.PI / 2);
      }
      g.name = 'spinme';
    } else if (kind === 'magnet') {
      const red = lam(0xdc2626);
      add(new THREE.TorusGeometry(0.13, 0.05, 10, 24, Math.PI), red, 0, 0.04, 0);
      [-1, 1].forEach((sd) => { add(new THREE.BoxGeometry(0.1, 0.12, 0.1), red, sd * 0.13, -0.02, 0); add(new THREE.BoxGeometry(0.1, 0.06, 0.1), lam(0xe2e8f0), sd * 0.13, -0.11, 0); });
      g.rotation.z = Math.PI;
    } else if (kind && kind.indexOf('sym:') === 0) {
      // A maths symbol, drawn bold and bright on a sprite.
      const txt = kind.slice(4);
      const map = canvasTex(THREE, 128, 128, (c, w, h) => {
        c.font = '900 92px Georgia, "Times New Roman", serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 12; c.strokeStyle = '#ffffff'; c.strokeText(txt, w / 2, h / 2 + 4);
        c.fillStyle = '#f59e0b'; c.fillText(txt, w / 2, h / 2 + 4);
      });
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      sp.scale.set(0.62, 0.62, 1); g.add(sp);
    }
    return g;
  }

  // ---- a soap-bubble with an icon inside ---------------------------------------------
  let bubbleMat = null; let shineMat = null;
  function bubble(THREE, kind, r) {
    const R = r || 0.38;
    if (!bubbleMat) {
      bubbleMat = new THREE.MeshPhongMaterial({ color: 0xf0f9ff, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.13, depthWrite: false });
      shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false });
    }
    const g = new THREE.Group();
    const inner = icon(THREE, kind || KINDS[0]);
    inner.scale.setScalar(R * 1.9);
    inner.renderOrder = 1;
    g.add(inner);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 18), bubbleMat);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.98, R * 0.025, 6, 40), new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.55, depthWrite: false }));
    g.add(rim); g.userData.rim = rim;
    ball.renderOrder = 2;
    const shine = new THREE.Mesh(new THREE.SphereGeometry(R * 0.16, 10, 8), shineMat);
    shine.position.set(-R * 0.45, R * 0.5, R * 0.6); shine.scale.set(1, 0.6, 0.4);
    shine.renderOrder = 3;
    g.add(ball, shine);
    const seed = Math.random() * 10;
    const spin = inner.getObjectByName('spin') || (inner.name === 'spinme' ? inner : null);
    const flame = inner.getObjectByName('flame');
    const electrons = [];
    inner.traverse((o) => { if (o.name === 'electron') electrons.push(o); });
    let y0 = null;
    g.userData.tick = (t) => {
      if (y0 == null) y0 = g.position.y;
      g.position.y = y0 + Math.sin(t * 0.9 + seed) * 0.12;
      inner.rotation.y = Math.sin(t * 0.5 + seed) * 0.6;
      if (spin) spin.rotation.y = t * 0.8;
      if (flame) flame.scale.y = 0.8 + Math.abs(Math.sin(t * 14 + seed)) * 0.5;
      electrons.forEach((e) => {
        const a = t * 2.2 + e.userData.orbit.i * 2.1;
        const v = new THREE.Vector3(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2 * 0.42);
        v.applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2.4 - Math.PI / 2);
        v.applyAxisAngle(new THREE.Vector3(0, 1, 0), e.userData.orbit.a);
        e.position.copy(v);
      });
    };
    return g;
  }

  // ---- potted plants -----------------------------------------------------------------
  const POTS = [0xf97316, 0x3b82f6, 0xec4899, 0x14b8a6, 0xfacc15, 0x8b5cf6];
  const LEAVES = [0x16a34a, 0x22c55e, 0x15803d, 0x4ade80];
  function plant(THREE, i) {
    const k = Math.abs(i | 0);
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.42, 18), new THREE.MeshLambertMaterial({ color: POTS[k % POTS.length] }));
    pot.position.y = 0.21;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.07, 18), new THREE.MeshLambertMaterial({ color: POTS[(k + 2) % POTS.length] }));
    rim.position.y = 0.42;
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 14), new THREE.MeshLambertMaterial({ color: 0x5b3a1e }));
    soil.position.y = 0.44;
    g.add(pot, rim, soil);
    const leafGeo = new THREE.SphereGeometry(0.1, 10, 8);
    const kind = k % 3;
    const n = kind === 1 ? 9 : 12;
    for (let j = 0; j < n; j += 1) {
      const a = (j / n) * Math.PI * 2 + k;
      const leaf = new THREE.Mesh(leafGeo, new THREE.MeshLambertMaterial({ color: LEAVES[(j + k) % LEAVES.length] }));
      if (kind === 0) {           // a big leafy bush
        const r = 0.12 + (j % 3) * 0.07;
        leaf.position.set(Math.cos(a) * r, 0.62 + (j % 4) * 0.1, Math.sin(a) * r);
        leaf.scale.set(1.6, 0.8, 2.2); leaf.rotation.set(0.3, -a, 0.4);
      } else if (kind === 1) {    // a tall snake plant
        leaf.position.set(Math.cos(a) * 0.1, 0.85, Math.sin(a) * 0.1);
        leaf.scale.set(0.7, 4.2, 0.25); leaf.rotation.set(Math.sin(a) * 0.25, -a, Math.cos(a) * 0.25);
      } else {                    // a spreading fern
        leaf.position.set(Math.cos(a) * 0.28, 0.58 + (j % 2) * 0.08, Math.sin(a) * 0.28);
        leaf.scale.set(0.7, 0.35, 3.2); leaf.rotation.set(-0.6, -a + Math.PI / 2, 0);
      }
      g.add(leaf);
    }
    return g;
  }

  // ---- hanging ivy: strands = [{ x, y, z, len }] ---------------------------------------
  function vines(THREE, strands) {
    const per = 14;
    const count = strands.reduce((n, s) => n + Math.max(3, Math.round(per * (s.len || 1.2))), 0);
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 7, 5), new THREE.MeshLambertMaterial({ color: 0xffffff }), count);
    const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler();
    const sc = new THREE.Vector3(); const p = new THREE.Vector3();
    const col = new THREE.Color();
    let i = 0;
    strands.forEach((s, si) => {
      const n = Math.max(3, Math.round(per * (s.len || 1.2)));
      for (let j = 0; j < n; j += 1) {
        const f = j / n;
        const sway = Math.sin(f * 6 + si) * 0.07;
        p.set(s.x + sway * (s.ax || 1), s.y - f * (s.len || 1.2), s.z + Math.cos(f * 5 + si) * 0.06 * (s.az || 1));
        e.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); q.setFromEuler(e);
        const k = 1.2 - f * 0.5;
        sc.set(k * 1.3, k * 0.6, k);
        m4.compose(p, q, sc);
        mesh.setMatrixAt(i, m4);
        mesh.setColorAt(i, col.setHex(LEAVES[(j + si) % LEAVES.length]));
        i += 1;
      }
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }

  // ---- sparkles ----------------------------------------------------------------------
  let sparkTex = null;
  function sparkles(THREE, n, b, color) {
    if (!sparkTex) {
      sparkTex = canvasTex(THREE, 64, 64, (c) => {
        const gr = c.createRadialGradient(32, 32, 0, 32, 32, 30);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,250,220,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
        c.fillStyle = 'rgba(255,255,255,0.95)';
        c.fillRect(30, 2, 4, 60); c.fillRect(2, 30, 60, 4);
      });
    }
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      pos[i * 3] = b.x0 + Math.random() * (b.x1 - b.x0);
      pos[i * 3 + 1] = b.y0 + Math.random() * (b.y1 - b.y0);
      pos[i * 3 + 2] = b.z0 + Math.random() * (b.z1 - b.z0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: sparkTex, color: color || 0xfff3b0, size: b.size || 0.18, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(geo, mat);
    const base = pos.slice();
    pts.userData.tick = (t) => {
      mat.opacity = 0.65 + Math.sin(t * 2.3) * 0.25;
      for (let i = 0; i < n; i += 1) pos[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.6 + i) * 0.15;
      geo.attributes.position.needsUpdate = true;
    };
    return pts;
  }

  // ---- textures ------------------------------------------------------------------------
  const TILE = ['#7dd3c0', '#fde68a', '#f9a8d4', '#c4b5fd', '#93c5fd', '#fca5a5', '#a7f3d0'];
  function tiles(THREE) {
    const t = canvasTex(THREE, 512, 512, (c, w, h) => {
      const n = 8; const s = w / n;
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let y = 0; y < n; y += 1) {
        for (let x = 0; x < n; x += 1) {
          const r = rnd();
          c.fillStyle = r < 0.45 ? (r < 0.22 ? '#f8fafc' : '#eef2f7') : TILE[Math.floor(rnd() * TILE.length)];
          c.fillRect(x * s, y * s, s, s);
          // a soft sheen across each tile, so the floor reads as glossy
          const gr = c.createLinearGradient(x * s, y * s, x * s + s, y * s + s);
          gr.addColorStop(0, 'rgba(255,255,255,0.28)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.04)');
          c.fillStyle = gr; c.fillRect(x * s, y * s, s, s);
        }
      }
      c.strokeStyle = 'rgba(148,163,184,0.45)'; c.lineWidth = 2;
      for (let i = 0; i <= n; i += 1) { c.beginPath(); c.moveTo(i * s, 0); c.lineTo(i * s, h); c.stroke(); c.beginPath(); c.moveTo(0, i * s); c.lineTo(w, i * s); c.stroke(); }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  function sky(THREE, top, bottom) {
    return canvasTex(THREE, 4, 256, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, top || '#7cc4f5'); gr.addColorStop(1, bottom || '#eaf6ff');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
    });
  }

  // ---- stage props: each about 1.2 to 1.6 tall, standing on y = 0 ---------------------
  const lam = (THREE, c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  function part(THREE, g, geo, c, x, y, z, o) { const m = new THREE.Mesh(geo, lam(THREE, c, o)); m.position.set(x || 0, y || 0, z || 0); g.add(m); return m; }

  // A brass telescope on a tripod, tilted up at the sky.
  function telescope(THREE) {
    const g = new THREE.Group();
    [0, 2.1, 4.2].forEach((a) => { const leg = part(THREE, g, new THREE.CylinderGeometry(0.025, 0.03, 1.05, 8), 0x3f2a1a, Math.sin(a) * 0.2, 0.5, Math.cos(a) * 0.2); leg.rotation.set(Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3); });
    const head = new THREE.Group(); head.position.y = 1.02; g.add(head);
    const tube = part(THREE, head, new THREE.CylinderGeometry(0.085, 0.11, 0.95, 18), 0x1e3a8a, 0, 0, 0);
    tube.rotation.z = -1.0;
    const D = new THREE.Vector3(Math.sin(1.0), Math.cos(1.0), 0);
    [-0.3, 0.05, 0.42].forEach((f) => { const b = part(THREE, head, new THREE.CylinderGeometry(0.105, 0.105, 0.04, 18), 0xd4a017, D.x * f, D.y * f, 0); b.rotation.z = -1.0; });
    const lens = part(THREE, head, new THREE.CylinderGeometry(0.08, 0.08, 0.01, 18), 0x7dd3fc, D.x * 0.48, D.y * 0.48, 0, { emissive: 0x0ea5e9 });
    lens.rotation.z = -1.0;
    const eye = part(THREE, head, new THREE.CylinderGeometry(0.03, 0.035, 0.18, 10), 0xd4a017, -D.x * 0.55, -D.y * 0.55, 0); eye.rotation.z = -1.0;
    part(THREE, head, new THREE.SphereGeometry(0.06, 12, 10), 0xd4a017, 0, -0.04, 0);
    return g;
  }
  // A microscope.
  function microscope(THREE) {
    const g = new THREE.Group();
    part(THREE, g, new THREE.BoxGeometry(0.55, 0.08, 0.42), 0x334155, 0, 0.04, 0);
    const arm = part(THREE, g, new THREE.TorusGeometry(0.34, 0.06, 10, 24, Math.PI * 0.75), 0xf8fafc, -0.12, 0.42, 0); arm.rotation.z = -0.4;
    part(THREE, g, new THREE.BoxGeometry(0.34, 0.04, 0.3), 0x1e293b, 0.05, 0.42, 0);
    part(THREE, g, new THREE.BoxGeometry(0.14, 0.01, 0.1), 0x7dd3fc, 0.05, 0.445, 0, { emissive: 0x0e7490 });
    const tube = part(THREE, g, new THREE.CylinderGeometry(0.07, 0.07, 0.5, 16), 0xf8fafc, 0.06, 0.78, 0); tube.rotation.z = 0.25;
    part(THREE, g, new THREE.CylinderGeometry(0.05, 0.04, 0.16, 14), 0x1e293b, -0.01, 1.07, 0).rotation.z = 0.25;
    part(THREE, g, new THREE.CylinderGeometry(0.035, 0.05, 0.12, 12), 0x94a3b8, 0.11, 0.5, 0);
    part(THREE, g, new THREE.SphereGeometry(0.05, 10, 8), 0xfef08a, 0.05, 0.2, 0, { emissive: 0xfacc15 });
    g.scale.setScalar(1.3);
    return g;
  }
  // A little lab bench with bubbling glassware.
  // A glass piece at a spot. (A mesh's position can't be replaced, only set, so
  // Object.assign(mesh, { position }) throws, and the whole stage stopped with it.)
  function glassAt(g, mesh, x, y, z) { mesh.position.set(x, y, z); g.add(mesh); return mesh; }
  function labSet(THREE) {
    const g = new THREE.Group();
    part(THREE, g, new THREE.BoxGeometry(1.1, 0.06, 0.5), 0xf8fafc, 0, 0.62, 0);
    [[-0.5, -0.2], [0.5, -0.2], [-0.5, 0.2], [0.5, 0.2]].forEach(([x, z]) => part(THREE, g, new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), 0x64748b, x, 0.3, z));
    const glass = new THREE.MeshLambertMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.4, depthWrite: false });
    const bubbles = [];
    [[-0.3, 0x34d399, 'cone'], [0.02, 0xa78bfa, 'round'], [0.32, 0xf472b6, 'tube']].forEach(([x, c, kind]) => {
      let liquid; let top;
      if (kind === 'cone') {
        glassAt(g, new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 18, 1, true), glass), x, 0.8, 0);
        liquid = part(THREE, g, new THREE.ConeGeometry(0.12, 0.18, 18), c, x, 0.74, 0, { emissive: c, emissiveIntensity: 0.5 }); top = 0.83;
      } else if (kind === 'round') {
        glassAt(g, new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 14), glass), x, 0.79, 0);
        liquid = part(THREE, g, new THREE.SphereGeometry(0.11, 16, 12, 0, Math.PI * 2, Math.PI / 2.4, Math.PI), c, x, 0.79, 0, { emissive: c, emissiveIntensity: 0.5 }); top = 0.86;
        glassAt(g, new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 12, 1, true), glass), x, 0.98, 0);
      } else {
        glassAt(g, new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 14, 1, true), glass), x, 0.83, 0);
        liquid = part(THREE, g, new THREE.CylinderGeometry(0.05, 0.05, 0.22, 14), c, x, 0.76, 0, { emissive: c, emissiveIntensity: 0.5 }); top = 0.88;
      }
      void liquid;
      for (let i = 0; i < 4; i += 1) {
        const b = part(THREE, g, new THREE.SphereGeometry(0.018, 8, 6), 0xffffff, x, top, 0, { transparent: true, opacity: 0.85 });
        bubbles.push({ b, x, top, ph: i / 4 });
      }
    });
    g.userData.tick = (t) => bubbles.forEach((o) => { const f = (t * 0.6 + o.ph) % 1; o.b.position.set(o.x + Math.sin(t * 3 + o.ph * 9) * 0.03, o.top + f * 0.45, 0); o.b.material.opacity = 0.85 * (1 - f); });
    return g;
  }
  // A stack of big books, the top one open.
  function bookStack(THREE) {
    const g = new THREE.Group();
    [[0x2563eb, 0], [0xdc2626, 0.25], [0x16a34a, -0.15], [0xf59e0b, 0.4]].forEach(([c, r], i) => {
      const b = new THREE.Group(); b.position.y = 0.09 + i * 0.18; b.rotation.y = r; g.add(b);
      part(THREE, b, new THREE.BoxGeometry(0.8, 0.17, 0.56), c, 0, 0, 0);
      part(THREE, b, new THREE.BoxGeometry(0.76, 0.13, 0.54), 0xfffbeb, 0.03, 0, 0);
    });
    const open = new THREE.Group(); open.position.y = 0.78; open.rotation.y = -0.2; g.add(open);
    [-1, 1].forEach((sd) => { const pg = part(THREE, open, new THREE.BoxGeometry(0.34, 0.03, 0.46), 0xfffbeb, sd * 0.17, 0, 0); pg.rotation.z = sd * 0.12; });
    return g;
  }
  // A glowing pedestal for the 3D model: a dark drum with lit purple rings.
  function pedestal(THREE, h) {
    const H = h || 1.0;
    const g = new THREE.Group();
    part(THREE, g, new THREE.CylinderGeometry(0.75, 0.85, 0.12, 40), 0x1e1b2e, 0, 0.06, 0);
    part(THREE, g, new THREE.CylinderGeometry(0.55, 0.6, H, 40), 0x2e2a45, 0, H / 2 + 0.1, 0);
    part(THREE, g, new THREE.CylinderGeometry(0.68, 0.62, 0.1, 40), 0x1e1b2e, 0, H + 0.12, 0);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xa78bfa });
    [0.13, H + 0.06, H + 0.18].forEach((y, i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(i ? 0.66 : 0.82, 0.018, 6, 64), glowMat); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.66, 1.6, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = H + 0.95; g.add(beam);
    g.userData.tick = (t) => { glowMat.color.setHSL(0.72 + Math.sin(t * 0.8) * 0.04, 0.9, 0.72); beam.material.opacity = 0.06 + Math.sin(t * 1.6) * 0.025; };
    return g;
  }
  // The theater's back wall: a night sky with soft nebula colours, stars and far planets.
  function starBackdrop(THREE) {
    return canvasTex(THREE, 1024, 512, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#120a2e'); gr.addColorStop(0.6, '#2a1260'); gr.addColorStop(1, '#3b1a6e');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      [[200, 160, 260, 'rgba(168,85,247,0.25)'], [820, 120, 230, 'rgba(56,189,248,0.18)'], [560, 380, 300, 'rgba(236,72,153,0.14)']].forEach(([x, y, r, col]) => {
        const n = c.createRadialGradient(x, y, 0, x, y, r); n.addColorStop(0, col); n.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = n; c.fillRect(0, 0, w, h);
      });
      let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 420; i += 1) { const r = rnd() < 0.08 ? 1.8 : 0.9; c.fillStyle = `rgba(255,255,255,${0.35 + rnd() * 0.65})`; c.beginPath(); c.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2); c.fill(); }
      const planet = (x, y, r, a, b, ring) => {
        const p = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r); p.addColorStop(0, a); p.addColorStop(1, b);
        c.fillStyle = p; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        if (ring) { c.strokeStyle = 'rgba(253,230,138,0.7)'; c.lineWidth = 4; c.beginPath(); c.ellipse(x, y, r * 1.9, r * 0.45, -0.3, 0, Math.PI * 2); c.stroke(); }
      };
      planet(110, 110, 34, '#fde68a', '#d97706', true);
      planet(930, 330, 26, '#a5f3fc', '#2563eb', false);
      planet(870, 80, 12, '#fecaca', '#dc2626', false);
      // a few constellations
      c.strokeStyle = 'rgba(196,181,253,0.45)'; c.lineWidth = 1.5;
      [[[300, 70], [340, 100], [390, 90], [430, 130], [470, 120]], [[640, 60], [680, 110], [720, 80], [760, 120]]].forEach((pts) => {
        c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
        pts.forEach(([x, y]) => { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, 2.6, 0, Math.PI * 2); c.fill(); });
      });
    });
  }

  // Which family a 3D model belongs to, for the stage's theme.
  const THEMES = {
    space: { kinds: ['rocket', 'planet', 'star', 'apple', 'globe'], match: /^(space|gravity|rocket|forces|energy|wave|magnet|circuit)$/ },
    life: { kinds: ['leaf', 'dna', 'flask', 'apple'], match: /^(cell|organ|dna|plant|photosynthesis|chain|population|punnett|watercycle|earthlayers)$/ },
    lab: { kinds: ['flask', 'atom', 'bulb', 'magnet'], match: /^(atom|molecule|matter)$/ },
    math: { kinds: ['sym:π', 'sym:√', 'sym:x²', 'sym:÷', 'pencil', 'book'], match: /./ },
  };
  const themeOf = (type) => Object.keys(THEMES).find((k) => THEMES[k].match.test(String(type || ''))) || 'math';

  const API = { KINDS, icon, bubble, plant, vines, sparkles, tiles, sky, canvasTex, telescope, microscope, labSet, bookStack, pedestal, starBackdrop, THEMES, themeOf };
  if (typeof window !== 'undefined') window.BoardsyDecor = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
