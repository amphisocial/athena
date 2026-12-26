/*
 * theater-avatars.js — the teachers who can take the stage in the 3D theater.
 *
 * Two suited teachers (the defaults), Athena the owl, and four comic-style
 * characters of our own: two heroes and two villains. Every one has a mouth
 * that moves while they talk and a pointer stick for the big board (the owl
 * flaps instead). Each has a voice style: an accent the person can change,
 * and a pitch and speed that suit the character.
 *
 * Exposes window.TheaterAvatars:
 *   LIST                  [{ id, name, emoji, blurb, kind }]
 *   ACCENTS               [{ id, name, lang }]
 *   get(id)               one entry (falls back to the default)
 *   voiceStyle(id, accent) -> { lang, gender, pitch, rate, name }
 *   build(THREE, mat, id, makeOwl) -> { group, update(t, dt, talking, mouth), pointsAt }
 */
(function () {
  'use strict';

  const LIST = [
    { id: 'teacher-f', name: 'Ms. Lane', emoji: '👩‍🏫', kind: 'teacher', gender: 'f', accent: 'us', pitch: 1.05, rate: 1.0,
      blurb: 'Calm and clear, in a navy suit.', hello: "Hi, I'm Ms. Lane.", right: 'Yes, well done!', wrong: 'Not quite.' },
    { id: 'teacher-m', name: 'Mr. Cole', emoji: '👨‍🏫', kind: 'teacher', gender: 'm', accent: 'us', pitch: 0.95, rate: 1.0,
      blurb: 'Friendly and steady, in a grey suit.', hello: "Hello, I'm Mr. Cole.", right: 'Exactly right. Nice work!', wrong: 'Close, but not this time.' },
    { id: 'owl', name: 'Athena the owl', emoji: '🦉', kind: 'owl', gender: 'f', accent: 'us', pitch: 1.1, rate: 1.0,
      blurb: 'The wise owl from the rest of Boardsy.', hello: "Hoo! It's Athena.", right: 'Hoo-ray, you got it!', wrong: 'Hmm, not quite.' },
    { id: 'hero-f', name: 'Nova Spark', emoji: '🦸‍♀️', kind: 'hero', gender: 'f', accent: 'au', pitch: 1.2, rate: 1.08,
      blurb: 'A speedy hero with an orange cape.', hello: 'Nova Spark, zooming in to save the day!', right: 'Zap! You saved the day!', wrong: "Whoa, that one got away. Let's fix it together!" },
    { id: 'hero-m', name: 'Captain Kilo', emoji: '🦸‍♂️', kind: 'hero', gender: 'm', accent: 'us', pitch: 0.82, rate: 1.03,
      blurb: 'A big-voiced hero with a red cape.', hello: 'Captain Kilo here, ready for a mighty lesson!', right: 'Mighty work, hero!', wrong: "Not this time, hero. Here's how it goes." },
    { id: 'villain-f', name: 'Madame Minus', emoji: '🦹‍♀️', kind: 'villain', gender: 'f', accent: 'uk', pitch: 0.85, rate: 0.9,
      blurb: 'A sly villain who takes away wrong answers.', hello: 'Ah, my little students. Madame Minus has a lesson for you.', right: 'Curses! You got it right.', wrong: 'Ha! Not quite, darling.' },
    { id: 'villain-m', name: 'Baron Fraction', emoji: '🦹‍♂️', kind: 'villain', gender: 'm', accent: 'uk', pitch: 0.6, rate: 0.86,
      blurb: 'A grand villain who splits everything in parts.', hello: 'Mwahaha! Baron Fraction will now teach you.', right: 'Nooo! You cracked my puzzle.', wrong: 'Mwahaha! Not quite.' }
  ];
  const DEFAULT = 'teacher-f';

  const ACCENTS = [
    { id: 'us', name: 'American', lang: 'en-US' },
    { id: 'uk', name: 'British', lang: 'en-GB' },
    { id: 'au', name: 'Australian', lang: 'en-AU' },
    { id: 'in', name: 'Indian', lang: 'en-IN' },
    { id: 'ie', name: 'Irish', lang: 'en-IE' },
    { id: 'scot', name: 'Scottish', lang: 'en-GB', prefer: /fiona|scot/i },
    { id: 'za', name: 'South African', lang: 'en-ZA' }
  ];

  const get = (id) => LIST.find((a) => a.id === id) || LIST.find((a) => a.id === DEFAULT);
  const accent = (id) => ACCENTS.find((a) => a.id === id) || ACCENTS[0];

  function voiceStyle(id, accentId) {
    const a = get(id); const ac = accent(accentId || a.accent);
    return { lang: ac.lang, prefer: ac.prefer || null, gender: a.gender, pitch: a.pitch, rate: a.rate, name: a.name };
  }

  // ---- building the 3D people --------------------------------------------------------
  // Built at life size (about 1.8 tall, feet at 0, facing the audience along +z).
  const LOOKS = {
    'teacher-f': { skin: 0xe0ac69, top: 0x1e3a8a, legs: 0x1e3a8a, shoes: 0x111827, shirt: 0xffffff, hair: 0x5b3a1e, hairStyle: 'long', skirt: true, glasses: true, lips: 0xbe123c },
    'teacher-m': { skin: 0x8d5524, top: 0x374151, legs: 0x374151, shoes: 0x111827, shirt: 0xffffff, tie: 0xb91c1c, hair: 0x111827, hairStyle: 'short', lips: 0x6b3a2a },
    'hero-f': { skin: 0xf1c9a5, top: 0x0d9488, legs: 0x0d9488, shoes: 0xf97316, gloves: 0xf97316, belt: 0xfacc15, cape: 0xf97316, mask: 0xf97316, emblem: '+', emblemColor: '#facc15', hair: 0xb91c1c, hairStyle: 'ponytail', lips: 0xbe123c },
    'hero-m': { skin: 0xc68642, top: 0x2563eb, legs: 0x2563eb, shoes: 0xdc2626, gloves: 0xdc2626, belt: 0xfacc15, cape: 0xdc2626, mask: 0x1e3a8a, emblem: '×', emblemColor: '#facc15', hair: 0x3f2a14, hairStyle: 'short', lips: 0x6b3a2a, chin: true },
    'villain-f': { skin: 0xffdbac, top: 0x111827, legs: 0x111827, shoes: 0x6d28d9, gloves: 0x6d28d9, cape: 0x6d28d9, collar: true, emblem: '−', emblemColor: '#c4b5fd', hair: 0x0f0f0f, hairStyle: 'long', tiara: true, lips: 0x7e22ce },
    'villain-m': { skin: 0xd9a066, top: 0x14532d, legs: 0x111827, shoes: 0x111827, gloves: 0x111827, cape: 0x111111, capeLining: 0x7f1d1d, collar: true, emblem: '÷', emblemColor: '#86efac', hair: 0x9ca3af, hairStyle: 'slick', goatee: true, monocle: true, lips: 0x5b2a1a }
  };

  function emblemTexture(THREE, sym, color, bg) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
      g.fillStyle = color; g.font = 'bold 96px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(sym, 64, 70);
    }
    return new THREE.CanvasTexture(c);
  }

  function buildPerson(THREE, mat, id) {
    const L = LOOKS[id] || LOOKS[DEFAULT];
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    const part = (geo, color, x, y, z, parent, opts) => {
      const m = new THREE.Mesh(geo, mat(color, opts)); m.position.set(x, y, z); (parent || body).add(m); return m;
    };
    const cyl = (rt, rb, h, seg) => new THREE.CylinderGeometry(rt, rb, h, seg || 14);

    // Feet and legs.
    [-1, 1].forEach((s) => {
      part(new THREE.BoxGeometry(0.12, 0.08, 0.26), L.shoes, 0.1 * s, 0.04, 0.04);
      part(cyl(0.07, 0.065, 0.8), L.skirt ? L.skin : L.legs, 0.1 * s, 0.48, 0);
    });
    if (L.skirt) part(cyl(0.17, 0.27, 0.46, 18), L.legs, 0, 0.8, 0);
    else part(cyl(0.18, 0.18, 0.16, 16), L.legs, 0, 0.92, 0);   // hips
    if (L.belt) part(cyl(0.185, 0.185, 0.06, 16), L.belt, 0, 0.99, 0);

    // Torso, shirt, tie, emblem.
    part(cyl(0.22, 0.17, 0.6, 16), L.top, 0, 1.28, 0);
    if (L.shirt) part(new THREE.BoxGeometry(0.12, 0.34, 0.02), L.shirt, 0, 1.36, 0.19);
    if (L.tie) part(new THREE.BoxGeometry(0.045, 0.3, 0.02), L.tie, 0, 1.33, 0.205);
    if (L.emblem) {
      const em = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), new THREE.MeshBasicMaterial({ map: emblemTexture(THREE, L.emblem, L.emblemColor, '#0b1020') }));
      em.position.set(0, 1.36, 0.205); body.add(em);
    }
    part(cyl(0.24, 0.22, 0.08, 16), L.top, 0, 1.56, 0);   // shoulders

    // Cape and collar.
    let cape = null;
    if (L.cape) {
      cape = new THREE.Group(); cape.position.set(0, 1.56, -0.16); body.add(cape);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.3, 1, 6), mat(L.cape, { side: THREE.DoubleSide }));
      cloth.position.set(0, -0.62, 0); cloth.rotation.x = 0.06; cape.add(cloth);
      if (L.capeLining) { const lin = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.28), mat(L.capeLining)); lin.position.set(0, -0.62, 0.005); lin.rotation.y = Math.PI; cape.add(lin); }
      if (L.collar) [-1, 1].forEach((s) => {
        const c = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.34), mat(L.cape, { side: THREE.DoubleSide }));
        c.position.set(0.15 * s, 0.14, 0.04); c.rotation.set(-0.2, 0.5 * s, 0.25 * s); cape.add(c);
      });
    }

    // Neck and head.
    part(cyl(0.055, 0.06, 0.1), L.skin, 0, 1.64, 0);
    const head = new THREE.Group(); head.position.set(0, 1.79, 0); body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 16), mat(L.skin)); skull.scale.set(1, 1.12, 1); head.add(skull);
    [-1, 1].forEach((s) => {
      part(new THREE.SphereGeometry(0.03, 10, 8), 0xffffff, 0.05 * s, 0.02, 0.115, head);
      part(new THREE.SphereGeometry(0.017, 10, 8), 0x1f2937, 0.05 * s, 0.02, 0.14, head);
      const brow = part(new THREE.BoxGeometry(0.055, 0.012, 0.01), L.hair, 0.05 * s, 0.065, 0.13, head);
      brow.rotation.z = (L.monocle || L.tiara ? 0.25 : -0.08) * s;
      part(new THREE.SphereGeometry(0.03, 8, 6), L.skin, 0.142 * s, 0.0, 0, head);   // ears
    });
    part(new THREE.ConeGeometry(0.018, 0.05, 8), L.skin, 0, -0.01, 0.15, head).rotation.x = Math.PI / 2;   // nose

    // The mouth: lips that part while talking.
    const mouth = new THREE.Group(); mouth.position.set(0, -0.07, 0.128); head.add(mouth);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), mat(0x3b0d0d)); inner.scale.set(1, 0.15, 0.4); mouth.add(inner);
    const upper = part(new THREE.BoxGeometry(0.065, 0.013, 0.016), L.lips, 0, 0.006, 0.006, mouth);
    const lower = part(new THREE.BoxGeometry(0.06, 0.014, 0.016), L.lips, 0, -0.006, 0.006, mouth);

    // Masks, glasses, monocle, beard, hair, tiara.
    if (L.mask) { const mk = part(new THREE.BoxGeometry(0.2, 0.055, 0.02), L.mask, 0, 0.022, 0.122, head); mk.scale.z = 1; }
    if (L.glasses) [-1, 1].forEach((s) => { const r = part(new THREE.TorusGeometry(0.032, 0.005, 6, 18), 0x111827, 0.05 * s, 0.02, 0.15, head); r.rotation.y = 0; });
    if (L.monocle) part(new THREE.TorusGeometry(0.036, 0.006, 6, 18), 0xfacc15, 0.05, 0.02, 0.152, head);
    if (L.goatee) part(new THREE.ConeGeometry(0.03, 0.08, 10), L.hair, 0, -0.14, 0.1, head).rotation.x = Math.PI;
    if (L.chin) part(new THREE.BoxGeometry(0.1, 0.04, 0.04), L.skin, 0, -0.13, 0.08, head);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.152, 20, 12, 0, Math.PI * 2, 0, Math.PI * (L.hairStyle === 'short' ? 0.42 : 0.5)), mat(L.hair));
    hairCap.scale.set(1, 1.12, 1); hairCap.position.y = 0.005; hairCap.rotation.x = -0.25; head.add(hairCap);
    if (L.hairStyle === 'long') { const back = part(new THREE.BoxGeometry(0.3, 0.42, 0.08), L.hair, 0, -0.12, -0.11, head); back.rotation.x = 0.08; }
    if (L.hairStyle === 'ponytail') { const pt = part(new THREE.CylinderGeometry(0.04, 0.02, 0.36, 10), L.hair, 0, -0.06, -0.2, head); pt.rotation.x = 0.5; }
    if (L.hairStyle === 'slick') part(new THREE.BoxGeometry(0.26, 0.04, 0.24), L.hair, 0, 0.12, -0.01, head);
    if (L.tiara) [-2, -1, 0, 1, 2].forEach((i) => { const sp = part(new THREE.ConeGeometry(0.018, i === 0 ? 0.1 : 0.07, 6), 0xe5e7eb, i * 0.045, 0.17, 0.05, head); sp.rotation.z = -i * 0.18; });

    // Arms: the left hangs, the right holds the pointer stick.
    const arm = (s) => {
      const pivot = new THREE.Group(); pivot.position.set(0.25 * s, 1.55, 0); body.add(pivot);
      part(cyl(0.052, 0.045, 0.56), L.top, 0, -0.28, 0, pivot);
      part(new THREE.SphereGeometry(0.05, 10, 8), L.gloves || L.skin, 0, -0.6, 0, pivot);
      return pivot;
    };
    const armL = arm(-1); const armR = arm(1);
    armL.rotation.z = -0.12; armR.rotation.z = 0.12;
    const stick = new THREE.Group(); stick.position.set(0, -0.6, 0); armR.add(stick);
    part(cyl(0.012, 0.009, 0.95, 8), 0x7c4a1e, 0, -0.47, 0, stick);
    part(new THREE.SphereGeometry(0.022, 10, 8), 0xef4444, 0, -0.95, 0, stick);
    stick.rotation.x = 0.35;

    let point = 0;            // 0 = stick down, 1 = pointing at the board
    function update(t, dt, talking, mouthOpen) {
      // Lips part with the voice.
      const open = talking ? Math.max(0.05, mouthOpen) : 0;
      inner.scale.y = 0.15 + open * 0.95;
      lower.position.y = -0.006 - open * 0.028;
      upper.position.y = 0.006 + open * 0.004;
      // A small nod and a breath.
      head.rotation.x = talking ? Math.sin(t * 3.1) * 0.05 : Math.sin(t * 0.8) * 0.02;
      head.rotation.z = talking ? Math.sin(t * 1.7) * 0.03 : 0;
      body.position.y = Math.sin(t * 1.6) * 0.006;
      // While talking they turn between the class and the board and point with the stick.
      // Turning toward the board (+y) swings the right arm (local +x) round to face it.
      const toBoard = talking && Math.sin(t * 0.55) > -0.2;
      point += ((toBoard ? 1 : 0) - point) * Math.min(1, dt * 3);
      armR.rotation.z = 0.12 + point * (1.72 + Math.sin(t * 2.3) * 0.1);
      armR.rotation.y = point * 0.15;
      stick.rotation.x = 0.35 * (1 - point);
      body.rotation.y = 0.15 + point * 0.4;
      head.rotation.y = point * 0.45;
      armL.rotation.z = -0.12 - (talking && !toBoard ? Math.abs(Math.sin(t * 2)) * 0.35 : 0);
      armL.rotation.x = talking && !toBoard ? -Math.abs(Math.sin(t * 2)) * 0.5 : 0;
      if (cape) cape.rotation.x = 0.05 + Math.sin(t * 2.2) * 0.05 + (talking ? Math.sin(t * 5) * 0.02 : 0);
    }
    return { group: root, update, kind: 'person' };
  }

  function build(THREE, mat, id, makeOwl) {
    const a = get(id);
    if (a.kind === 'owl' && makeOwl) {
      const owl = makeOwl(THREE, mat);
      const root = new THREE.Group(); owl.position.y = 1.4 / 3.2; root.add(owl);
      let turn = 0.3;
      return {
        group: root, kind: 'owl', scale: 3.2,
        update(t, dt, talking, mouthOpen) {
          owl.position.y = 0.44 + Math.sin(t * 2) * 0.016 + (talking ? Math.abs(Math.sin(t * 9)) * 0.025 : 0);
          const flap = talking ? Math.sin(t * 12) * 0.5 : Math.sin(t * 1.5) * 0.06;
          const wl = owl.getObjectByName('wingL'); const wr = owl.getObjectByName('wingR');
          if (wl) wl.rotation.z = 0.2 + flap;
          if (wr) wr.rotation.z = -0.2 - flap;
          const want = talking ? (Math.sin(t * 0.7) > 0.35 ? 0.85 : 0.25) : 0.3;
          turn += (want - turn) * Math.min(1, dt * 3); owl.rotation.y = turn;
          owl.rotation.z = talking ? Math.sin(t * 3) * 0.06 : 0;
          const beak = owl.getObjectByName('beak');
          if (beak) beak.scale.y = talking ? 1 + mouthOpen * 0.8 : 1;
        }
      };
    }
    const p = buildPerson(THREE, mat, a.id);
    p.scale = 1.9;
    return p;
  }

  window.TheaterAvatars = { LIST, ACCENTS, DEFAULT, get, voiceStyle, build, accentName: (id) => accent(id).name };
})();
