/*
 * labs.js — hands-on mini labs for the 3D theater.
 *
 * Each lab goes Guess → Test → Explain: the student guesses what will happen,
 * moves sliders that change a 3D rig on the stage while the numbers and a graph
 * update, records a few points, then says in their own words why it works.
 *
 * Two halves, like theater-models.js:
 *   - pure data and maths (LABS, byId, forTopic, compute) that need no browser,
 *     so the server and the tests use them too (module.exports);
 *   - rig(THREE, labId) that builds the three.js group for a lab, about a
 *     2.4-unit box centred on the origin, with update(values, dt).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BoardsyLabs = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const round = (x, d) => { const p = Math.pow(10, d); return Math.round(x * p) / p; };

  // pH of 25 mL of 0.100 M hydrochloric acid after v mL of 0.100 M sodium hydroxide.
  function titrationPH(v) {
    const acid = 25 * 0.1; const base = Math.max(0, v) * 0.1; const vol = 25 + Math.max(0, v);
    if (Math.abs(acid - base) < 1e-9) return 7;
    if (base < acid) return -Math.log10((acid - base) / vol);
    return 14 + Math.log10((base - acid) / vol);
  }

  const LABS = [
    {
      id: 'newton', icon: '🛒', grade: 9,
      title: "Push a cart: Newton's second law",
      short: 'Force, mass and acceleration',
      match: /newton|second law|force|accelerat|f\s*=\s*m\s*a|motion|dynamics|momentum/i,
      vars: [
        { k: 'F', label: 'Push force', unit: 'N', min: 0, max: 50, step: 1, val: 10 },
        { k: 'm', label: 'Cart mass', unit: 'kg', min: 1, max: 20, step: 1, val: 5 }
      ],
      out: { k: 'a', label: 'Acceleration', unit: 'm/s²', d: 2 },
      x: 'F',
      compute: (v) => ({ a: v.m > 0 ? v.F / v.m : 0 }),
      tip: 'Keep the mass the same and record a few different pushes.',
      predict: { q: 'If you push the cart twice as hard, what happens to how fast it speeds up?', choices: ['It speeds up twice as fast', 'It speeds up the same', 'It speeds up half as fast'], answer: 0 },
      found: 'Twice the push gives twice the acceleration: a = F ÷ m. A heavier cart speeds up more slowly with the same push.',
      why: 'Why does a heavier cart speed up more slowly when you push it just as hard?'
    },
    {
      id: 'titration', icon: '⚗️', grade: 11,
      title: 'Acid and base titration',
      short: 'Add base, watch the pH jump',
      match: /titrat|acid|base|\bph\b|neutrali|indicator|equivalence|buffer/i,
      vars: [
        { k: 'v', label: 'Base added (NaOH)', unit: 'mL', min: 0, max: 50, step: 0.5, val: 0 }
      ],
      out: { k: 'pH', label: 'pH', unit: '', d: 2 },
      x: 'v',
      compute: (v) => ({ pH: titrationPH(v.v) }),
      tip: 'The flask holds 25 mL of 0.1 M HCl with a few drops of phenolphthalein. Record points before, near and after 25 mL.',
      predict: { q: 'As you add base a little at a time, how does the pH change?', choices: ['It rises slowly and steadily', 'It barely moves, then jumps near the end point', 'It goes down'], answer: 1 },
      found: 'The pH stays low while acid is left, then jumps from about 3 to about 11 right around 25 mL, where the acid is used up. The flask turns pink above pH 8.2.',
      why: 'Why does the pH jump so suddenly near 25 mL of base?'
    },
    {
      id: 'ohm', icon: '💡', grade: 9,
      title: "Light a bulb: Ohm's law",
      short: 'Voltage, resistance and current',
      match: /ohm|circuit|current|voltage|resist|electric|bulb|ampere/i,
      vars: [
        { k: 'V', label: 'Battery voltage', unit: 'V', min: 0, max: 12, step: 0.5, val: 6 },
        { k: 'R', label: 'Resistance', unit: 'Ω', min: 2, max: 60, step: 1, val: 12 }
      ],
      out: { k: 'I', label: 'Current', unit: 'A', d: 3 },
      x: 'V',
      compute: (v) => ({ I: v.R > 0 ? v.V / v.R : 0 }),
      tip: 'Keep the resistance the same and record a few voltages. Watch the bulb.',
      predict: { q: 'If you double the resistance and keep the battery the same, the current…', choices: ['doubles', 'halves', 'stays the same'], answer: 1 },
      found: 'Current is voltage over resistance, I = V ÷ R. More voltage pushes more current; more resistance lets less through, so the bulb dims.',
      why: 'Why does the bulb get dimmer when you add more resistance?'
    },
    {
      id: 'projectile', icon: '🏀', grade: 10,
      title: 'Launch a ball: projectile motion',
      short: 'Angle, speed and how far it flies',
      match: /projectile|trajector|launch|kinematic|free fall|parabolic motion|range/i,
      vars: [
        { k: 'ang', label: 'Launch angle', unit: '°', min: 10, max: 80, step: 5, val: 30 },
        { k: 'u', label: 'Launch speed', unit: 'm/s', min: 5, max: 25, step: 1, val: 15 }
      ],
      out: { k: 'range', label: 'Distance', unit: 'm', d: 1 },
      extra: { k: 'top', label: 'Highest point', unit: 'm', d: 1 },
      x: 'ang',
      compute: (v) => {
        const g = 9.8; const r = (v.ang * Math.PI) / 180;
        return { range: (v.u * v.u * Math.sin(2 * r)) / g, top: (v.u * v.u * Math.sin(r) * Math.sin(r)) / (2 * g) };
      },
      tip: 'Keep the speed the same and try many angles. There is no air in this lab.',
      predict: { q: 'Which launch angle sends the ball the farthest?', choices: ['30°', '45°', '60°'], answer: 1 },
      found: '45° goes farthest. Angles that add up to 90°, like 30° and 60°, land at the same spot; the steeper one just flies higher.',
      why: 'Why do 30° and 60° land in the same place?'
    },
    {
      id: 'photosynthesis', icon: '🌱', grade: 7,
      title: 'Light and a water plant: photosynthesis',
      short: 'Brighter light, more oxygen bubbles',
      match: /photosynth|chloroplast|plant|light reaction|oxygen|leaf|producer/i,
      vars: [
        { k: 'L', label: 'Light brightness', unit: '%', min: 0, max: 100, step: 5, val: 20 },
        { k: 'C', label: 'Carbon dioxide in the water', unit: '×', min: 1, max: 3, step: 1, val: 1 }
      ],
      out: { k: 'b', label: 'Oxygen bubbles', unit: 'per min', d: 0 },
      x: 'L',
      compute: (v) => ({ b: (12 + 10 * (v.C - 1)) * (v.L / (v.L + 25)) * 1.25 }),
      tip: 'Keep the carbon dioxide the same and record a few light levels.',
      predict: { q: 'If you keep making the light brighter and brighter, the bubbles…', choices: ['keep speeding up forever', 'speed up, then level off', 'slow down'], answer: 1 },
      found: 'More light means more bubbles at first, then the rate levels off: something else, like the carbon dioxide, runs short. Add more carbon dioxide and the plateau goes up.',
      why: 'Why do the bubbles stop speeding up when the light is already very bright?'
    }
  ];

  const byId = (id) => LABS.find((l) => l.id === id) || null;
  // The labs that fit a topic, best first (by where its words match).
  function forTopic(topic) {
    if (!topic) return [];
    const text = [topic.title, topic.titleEn, topic.strand, topic.strandEn].filter(Boolean).join(' ');
    return LABS.filter((l) => l.match.test(text));
  }
  function values(lab, given) {
    const v = {};
    lab.vars.forEach((d) => {
      const n = Number(given && given[d.k]);
      v[d.k] = Number.isFinite(n) ? Math.min(d.max, Math.max(d.min, n)) : d.val;
    });
    return v;
  }
  function compute(lab, given) {
    const v = values(lab, given);
    const o = lab.compute(v);
    const out = {};
    Object.keys(o).forEach((k) => { out[k] = Number.isFinite(o[k]) ? o[k] : 0; });
    return out;
  }
  const fmt = (x, d) => String(round(x, d == null ? 2 : d));

  // ======================================================================
  // 3D rigs (browser only)
  // ======================================================================
  function rig(THREE, id) {
    const lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const g = new THREE.Group();
    const mesh = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); g.add(o); return o; };
    let t = 0;

    if (id === 'newton') {
      mesh(new THREE.BoxGeometry(2.8, 0.08, 0.6), lam(0x8b5e3c), 0, -0.5, 0);
      const cart = new THREE.Group(); g.add(cart);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.4), lam(0xdc2626)); body.position.y = -0.27; cart.add(body);
      const load = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), lam(0x64748b)); cart.add(load);
      [[-0.17, 0.16], [0.17, 0.16], [-0.17, -0.16], [0.17, -0.16]].forEach(([x, z]) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14), lam(0x111827)); w.rotation.x = Math.PI / 2; w.position.set(x, -0.4, z * 1.35); cart.add(w);
      });
      const arrow = new THREE.Group(); cart.add(arrow);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 0.06), lam(0x2563eb, { emissive: 0x1e3a8a }));
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 12), lam(0x2563eb, { emissive: 0x1e3a8a })); tip.rotation.z = -Math.PI / 2;
      arrow.add(shaft, tip); arrow.position.set(-0.3, -0.27, 0);
      let x = -1.1; let v = 0;
      return {
        group: g,
        update(vals, dt) {
          const a = vals.m > 0 ? vals.F / vals.m : 0;
          load.scale.setScalar(0.5 + vals.m / 14);
          load.position.y = -0.14 + 0.15 * load.scale.y;
          const len = Math.max(0.02, vals.F / 50) * 0.8;
          shaft.scale.x = len; shaft.position.x = -len / 2; tip.position.x = 0.05;
          arrow.position.x = -0.3; arrow.visible = vals.F > 0;
          if (a <= 0) v = 0;
          v += a * dt * 0.12; x += v * dt;
          if (x > 1.15) { x = -1.1; v = 0; }
          cart.position.x = Math.min(1.15, x);
        }
      };
    }

    if (id === 'titration') {
      const glass = lam(0xdbeafe, { transparent: true, opacity: 0.35 });
      // Flask: a wide bottom and a neck.
      mesh(new THREE.CylinderGeometry(0.22, 0.6, 0.75, 28, 1, true), glass, 0, -0.62, 0);
      mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.35, 20, 1, true), glass, 0, -0.07, 0);
      const liquid = mesh(new THREE.CylinderGeometry(0.42, 0.57, 0.4, 28), lam(0xf8fafc, { transparent: true, opacity: 0.85 }), 0, -0.78, 0);
      // Burette on a stand.
      mesh(new THREE.BoxGeometry(0.06, 2.4, 0.06), lam(0x475569), -0.55, 0.2, -0.1);
      mesh(new THREE.BoxGeometry(0.9, 0.06, 0.4), lam(0x334155), -0.3, -1.0, -0.1);
      mesh(new THREE.BoxGeometry(0.5, 0.04, 0.04), lam(0x475569), -0.3, 0.9, -0.1);
      mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 16, 1, true), glass, 0, 0.75, 0);
      const fill = mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 16), lam(0xe0f2fe, { transparent: true, opacity: 0.8 }), 0, 0.75, 0);
      mesh(new THREE.CylinderGeometry(0.015, 0.03, 0.18, 10), glass, 0, 0.06, 0);
      const drop = mesh(new THREE.SphereGeometry(0.03, 10, 8), lam(0xe0f2fe), 0, 0, 0);
      let last = null; let dropT = 1;
      const white = new THREE.Color(0xf8fafc); const pink = new THREE.Color(0xec4899); const c = new THREE.Color();
      return {
        group: g,
        update(vals, dt) {
          t += dt;
          const left = 1 - vals.v / 50;
          fill.scale.y = Math.max(0.02, left); fill.position.y = 0.15 + 0.6 * fill.scale.y;
          const pH = titrationPH(vals.v);
          // Phenolphthalein: colourless below 8.2, pink above.
          const k = Math.max(0, Math.min(1, (pH - 8.2) / 1.6));
          c.copy(white).lerp(pink, k); liquid.material.color.copy(c);
          liquid.scale.y = 1 + vals.v / 60; liquid.position.y = -0.98 + 0.2 * liquid.scale.y;
          if (last !== null && vals.v !== last) dropT = 0;
          last = vals.v;
          dropT = Math.min(1, dropT + dt * 1.6);
          drop.visible = dropT < 1; drop.position.y = 0.0 - dropT * 0.55;
        }
      };
    }

    if (id === 'ohm') {
      const wire = lam(0xb45309);
      // A loop of wire: battery on the left, resistor at the bottom, bulb on the right.
      const pts = [[-1, 0.6], [1, 0.6], [1, -0.7], [-1, -0.7]];
      for (let i = 0; i < 4; i += 1) {
        const [x1, y1] = pts[i]; const [x2, y2] = pts[(i + 1) % 4];
        const len = Math.hypot(x2 - x1, y2 - y1);
        const w = mesh(new THREE.BoxGeometry(len, 0.04, 0.04), wire, (x1 + x2) / 2, (y1 + y2) / 2, 0);
        w.rotation.z = Math.atan2(y2 - y1, x2 - x1);
      }
      const batt = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.55, 20), lam(0x1f2937), -1, 0, 0);
      mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.18, 20), lam(0xf59e0b), -1, 0.2, 0);
      void batt;
      const res = mesh(new THREE.BoxGeometry(0.5, 0.14, 0.14), lam(0xd6b98c), 0, -0.7, 0);
      const bands = [0xdc2626, 0x7c3aed, 0x111827].map((col, i) => mesh(new THREE.BoxGeometry(0.04, 0.15, 0.15), lam(col), -0.12 + i * 0.12, -0.7, 0));
      void bands;
      const bulb = mesh(new THREE.SphereGeometry(0.25, 24, 18), lam(0xfef9c3, { transparent: true, opacity: 0.9, emissive: 0xfacc15, emissiveIntensity: 0 }), 1, 0.85, 0);
      mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 16), lam(0x9ca3af), 1, 0.6, 0);
      const glow = new THREE.PointLight(0xfde68a, 0, 4); glow.position.set(1, 0.9, 0.3); g.add(glow);
      const dots = [];
      for (let i = 0; i < 14; i += 1) dots.push(mesh(new THREE.SphereGeometry(0.035, 8, 6), lam(0x38bdf8, { emissive: 0x0284c7 })));
      const perim = 2 * (2 + 1.3);
      const at = (s) => {
        s = ((s % perim) + perim) % perim;
        if (s < 2) return [-1 + s, 0.6];
        if (s < 3.3) return [1, 0.6 - (s - 2)];
        if (s < 5.3) return [1 - (s - 3.3), -0.7];
        return [-1, -0.7 + (s - 5.3)];
      };
      let pos = 0;
      return {
        group: g,
        update(vals, dt) {
          const I = vals.R > 0 ? vals.V / vals.R : 0;
          const k = Math.min(1, I / 2);
          bulb.material.emissiveIntensity = 0.1 + k * 1.4;
          glow.intensity = k * 1.6;
          res.scale.x = 0.6 + vals.R / 60;
          pos += dt * I * 1.4;
          dots.forEach((d, i) => { const [x, y] = at(pos + (i * perim) / dots.length); d.position.set(x, y, 0.06); });
        }
      };
    }

    if (id === 'projectile') {
      mesh(new THREE.BoxGeometry(2.9, 0.06, 0.8), lam(0x4ade80), 0, -0.8, 0);
      const flag = mesh(new THREE.ConeGeometry(0.06, 0.2, 8), lam(0xdc2626), 0, -0.68, 0);
      const pivot = new THREE.Group(); pivot.position.set(-1.25, -0.72, 0); g.add(pivot);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.4, 16), lam(0x1e3a8a)); tube.position.y = 0.2; pivot.add(tube);
      mesh(new THREE.BoxGeometry(0.3, 0.12, 0.3), lam(0x334155), -1.25, -0.74, 0);
      const ball = mesh(new THREE.SphereGeometry(0.07, 16, 12), lam(0xf97316), -1.25, -0.7, 0);
      const trail = [];
      for (let i = 0; i < 24; i += 1) { const d = mesh(new THREE.SphereGeometry(0.02, 6, 4), lam(0xfbbf24)); d.visible = false; trail.push(d); }
      const MAXR = (25 * 25) / 9.8; // the farthest any launch can go here
      let key = ''; let fly = 0;
      return {
        group: g,
        update(vals, dt) {
          const r = (vals.ang * Math.PI) / 180;
          pivot.rotation.z = -(Math.PI / 2 - r);
          const g9 = 9.8; const T = (2 * vals.u * Math.sin(r)) / g9;
          const sx = 2.5 / MAXR;
          const range = (vals.u * vals.u * Math.sin(2 * r)) / g9;
          flag.position.x = -1.25 + range * sx;
          const k = `${vals.ang}|${vals.u}`;
          if (k !== key) { key = k; fly = 0; }
          fly = fly + dt * 0.7 > 1.3 ? 0 : fly + dt * 0.7;
          const posAt = (f) => {
            const tt = Math.min(1, f) * T;
            return [-1.25 + vals.u * Math.cos(r) * tt * sx, -0.7 + (vals.u * Math.sin(r) * tt - 0.5 * g9 * tt * tt) * sx];
          };
          const [bx, by] = posAt(fly); ball.position.set(bx, by, 0);
          trail.forEach((d, i) => { const f = i / (trail.length - 1); const [x, y] = posAt(f); d.position.set(x, y, 0); d.visible = f <= fly; });
        }
      };
    }

    if (id === 'photosynthesis') {
      const glass = lam(0xbfdbfe, { transparent: true, opacity: 0.18, depthWrite: false });
      mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.3, 28, 1, true), glass, 0, -0.35, 0);
      mesh(new THREE.CylinderGeometry(0.58, 0.58, 1.1, 28), lam(0x60a5fa, { transparent: true, opacity: 0.22, depthWrite: false }), 0, -0.45, 0);
      const stem = lam(0x15803d);
      mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.9, 8), stem, 0, -0.55, 0);
      for (let i = 0; i < 7; i += 1) {
        const leaf = mesh(new THREE.SphereGeometry(0.12, 10, 8), lam(0x22c55e), 0, -0.85 + i * 0.12, 0);
        leaf.scale.set(1.2, 0.25, 0.5); leaf.rotation.y = i * 1.3; leaf.position.x = 0.08 * Math.cos(i * 1.3); leaf.position.z = 0.08 * Math.sin(i * 1.3);
      }
      const lamp = mesh(new THREE.SphereGeometry(0.16, 18, 14), lam(0xfef3c7, { emissive: 0xfbbf24, emissiveIntensity: 0.2 }), 0.9, 0.85, 0.2);
      mesh(new THREE.ConeGeometry(0.26, 0.24, 18, 1, true), lam(0x475569, { side: THREE.DoubleSide }), 0.9, 0.98, 0.2);
      const sun = new THREE.PointLight(0xfff7cc, 0, 4); sun.position.set(0.8, 0.7, 0.3); g.add(sun);
      const bubbles = [];
      for (let i = 0; i < 18; i += 1) {
        const b = mesh(new THREE.SphereGeometry(0.035, 8, 6), lam(0xffffff, { transparent: true, opacity: 0.85 }));
        b.userData.y = Math.random(); b.userData.x = (Math.random() - 0.5) * 0.25; b.visible = false; bubbles.push(b);
      }
      return {
        group: g,
        update(vals, dt) {
          const rate = (12 + 10 * (vals.C - 1)) * (vals.L / (vals.L + 25)) * 1.25;
          lamp.material.emissiveIntensity = 0.1 + (vals.L / 100) * 1.4;
          sun.intensity = (vals.L / 100) * 1.5;
          const shown = Math.round((rate / 38) * bubbles.length);
          bubbles.forEach((b, i) => {
            b.visible = i < shown;
            if (!b.visible) return;
            b.userData.y += dt * (0.25 + rate / 60);
            if (b.userData.y > 1) { b.userData.y = 0; b.userData.x = (Math.random() - 0.5) * 0.25; }
            b.position.set(b.userData.x, -0.4 + b.userData.y * 0.6, 0.05);
          });
        }
      };
    }
    return null;
  }

  return { LABS, byId, forTopic, values, compute, fmt, titrationPH, rig };
}));
