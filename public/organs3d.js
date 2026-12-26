// Realistic organ models for the 3D theater.
// The shapes come from the HuBMAP Human Reference Atlas 3D reference organs
// (CC BY 4.0, see /models3d/CREDITS.md). Each file has one mesh per part, named by the
// part ("left ventricle", "frontal lobe" ...). This file loads them, gives each part a
// lifelike wet-tissue look, makes the part the lesson is talking about glow, and keeps
// the heart beating and the lungs breathing.
// Needs THREE.GLTFLoader and MeshoptDecoder (three r128 examples) on the page; without
// them, or if a file can't load, `load` fails and the theater keeps its picture cards.
(function () {
  const BASE = (window.BOARDSY_MODELS_BASE || '/models3d/');
  const VERSION = 'o1';

  // Colors are what you see on screen (the theater draws without color correction).
  // see: parts you can see through, so the inside shows; inner: parts hidden inside,
  // so when one is the focus, the outer parts turn see-through.
  const LOOK = {
    heart: {
      parts: {
        'right atrium': 0x9a2a2e, 'left atrium': 0xa3302f, 'right ventricle': 0x8a1d25, 'left ventricle': 0x7f1820,
        septum: 0xc56d66, valves: 0xe9d3b8, aorta: 0xd88d80, 'pulmonary artery': 0x6e63b4, 'pulmonary veins': 0xb02a33,
        'vena cava': 0x3f4ea6, 'coronary arteries': 0xd8262e, 'cardiac veins': 0x4c51ab,
      },
      inner: ['septum', 'valves'], beat: ['right atrium', 'left atrium', 'right ventricle', 'left ventricle', 'septum', 'valves', 'coronary arteries', 'cardiac veins'],
      view: [-0.35, 0.05],
    },
    lungs: { parts: { 'left lung': 0xd9919a, 'right lung': 0xd48a93, bronchi: 0xeadacb, trachea: 0xeadfcf }, inner: ['bronchi'], breathe: true, view: [0, 0.05] },
    brain: {
      parts: { 'frontal lobe': 0xe7aaa3, 'parietal lobe': 0xe3b6a5, 'temporal lobe': 0xdca2a8, 'occipital lobe': 0xe0b19c, cerebellum: 0xd6978f, brainstem: 0xe6c2ad },
      view: [-1.15, 0.35],
    },
    kidney: { parts: { capsule: 0x8c2f2a, cortex: 0xa9453b, 'renal pyramids': 0x7b2331, 'renal pelvis': 0xead1ab }, see: { capsule: 0.35 }, inner: ['renal pyramids', 'renal pelvis'], view: [0.6, 0.1] },
    liver: { parts: { liver: 0x6e2a20, 'right lobe': 0x6b281f, 'left lobe': 0x742d24, ligaments: 0xe6d4be }, view: [0, 0.2] },
    eye: {
      parts: {
        sclera: 0xf3eee6, cornea: 0xcfeaff, iris: 0x3f72a3, pupil: 0x0b0b0e, lens: 0xf2ebd2, retina: 0xc4553f,
        'optic nerve': 0xf0d5ae, 'vitreous humor': 0xe2f0ff, 'ciliary body': 0x6d3b2b, choroid: 0x5b2721,
      },
      see: { sclera: 0.38, cornea: 0.25, 'vitreous humor': 0.1, lens: 0.75, choroid: 0.6 },
      inner: ['lens', 'retina', 'vitreous humor', 'ciliary body', 'choroid', 'optic nerve'],
      view: [-0.75, 0.1],
    },
    intestine: { parts: { duodenum: 0xd99a86, jejunum: 0xd88e84, ileum: 0xcf8780 }, view: [0, 0.1] },
  };
  const ORGANS = Object.keys(LOOK);

  // Words a lesson uses for each part (English; other languages are matched after translation).
  const SAYS = {
    'right atrium': /right atri/, 'left atrium': /left atri/, 'right ventricle': /right ventric/, 'left ventricle': /left ventric/,
    septum: /septum/, valves: /valve/, aorta: /aort/, 'pulmonary artery': /pulmonary arter|pulmonary trunk/, 'pulmonary veins': /pulmonary vein/,
    'vena cava': /vena cava|venae cavae/, 'coronary arteries': /coronary/, 'cardiac veins': /cardiac vein/,
    'left lung': /left lung/, 'right lung': /right lung/, bronchi: /bronch|airway/, trachea: /trachea|windpipe|larynx/,
    'frontal lobe': /frontal/, 'parietal lobe': /parietal/, 'temporal lobe': /temporal/, 'occipital lobe': /occipital/, cerebellum: /cerebell/, brainstem: /brain ?stem|medulla|pons/,
    capsule: /capsule/, cortex: /cortex/, 'renal pyramids': /pyramid|medulla/, 'renal pelvis': /pelvis|ureter/,
    'right lobe': /right lobe/, 'left lobe': /left lobe/,
    sclera: /sclera|white of the eye/, cornea: /cornea/, iris: /iris/, pupil: /pupil/, lens: /\blens/, retina: /retina|rods|cones/, 'optic nerve': /optic nerve|blind spot/,
    'vitreous humor': /vitreous/, 'ciliary body': /ciliary/, choroid: /choroid/,
    duodenum: /duoden/, jejunum: /jejun/, ileum: /ileum/,
  };
  function focusIn(organ, text) {
    const t = String(text || '').toLowerCase();
    const parts = Object.keys((LOOK[organ] || {}).parts || {});
    return parts.find((p) => SAYS[p] && SAYS[p].test(t)) || '';
  }

  const cache = {};
  function loader(THREE) {
    if (!THREE.GLTFLoader) return null;
    const l = new THREE.GLTFLoader();
    if (window.MeshoptDecoder) l.setMeshoptDecoder(window.MeshoptDecoder);
    return l;
  }
  function fetchScene(THREE, organ) {
    if (!LOOK[organ]) return Promise.reject(new Error('no such organ'));
    if (!cache[organ]) {
      const l = loader(THREE);
      if (!l || !window.MeshoptDecoder) return Promise.reject(new Error('no model loader'));
      cache[organ] = new Promise((res, rej) => l.load(`${BASE}${organ}.glb?v=${VERSION}`, (g) => res(g.scene), undefined, rej));
      cache[organ].catch(() => { delete cache[organ]; });
    }
    return cache[organ];
  }

  // Build a ready-to-show organ: a group sized to about 2 units across, plus
  // setFocus(part) and update(t, dt).
  function make(THREE, organ, src) {
    const look = LOOK[organ];
    const root = new THREE.Group();
    const model = src.clone(true);
    const parts = {};
    model.traverse((o) => {
      if (!o.isMesh) return;
      // The loader writes spaces in names as underscores ("left_ventricle").
      const nm = (x) => String((x && x.name) || '').replace(/_/g, ' ').trim();
      const name = look.parts[nm(o)] != null ? nm(o) : (look.parts[nm(o.parent)] != null ? nm(o.parent) : '');
      const see = (look.see || {})[name];
      const m = new THREE.MeshPhysicalMaterial({
        color: look.parts[name] != null ? look.parts[name] : 0xc98a80,
        roughness: name === 'cornea' || name === 'lens' ? 0.08 : 0.42,
        metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.3,
        transparent: see != null, opacity: see != null ? see : 1, depthWrite: see == null,
        side: see != null ? THREE.DoubleSide : THREE.FrontSide,
      });
      // Real tissue is deeper in colour than flat paint under stage lights: darken the mid tones.
      m.color.convertSRGBToLinear().lerp(new THREE.Color(look.parts[name] != null ? look.parts[name] : 0xc98a80), 0.35);
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
      o.material = m;
      o.userData.part = name; o.userData.baseOpacity = m.opacity;
      o.userData.baseScale = o.scale.clone();   // compressed models keep their real size here
      o.renderOrder = see != null ? 2 : 1;
      parts[name] = o;
    });
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
    model.position.sub(c);
    const s = 2.1 / Math.max(size.x, size.y, size.z, 1e-6);
    const holder = new THREE.Group(); holder.scale.setScalar(s); holder.add(model);
    const view = look.view || [0, 0];
    holder.rotation.set(view[1], view[0], 0);
    root.add(holder);

    let focus = '';
    const glow = new THREE.Color(0xffb347);
    function setFocus(part) {
      focus = part && parts[part] ? part : '';
      const hideOuter = focus && (look.inner || []).includes(focus);
      Object.entries(parts).forEach(([name, mesh]) => {
        const m = mesh.material;
        const outer = hideOuter && name !== focus && !(look.inner || []).includes(name);
        const op = outer ? Math.min(mesh.userData.baseOpacity, 0.22) : mesh.userData.baseOpacity;
        m.opacity = op; m.transparent = op < 1; m.depthWrite = op >= 1; m.needsUpdate = true;
        m.emissive.setRGB(0, 0, 0);
      });
    }
    function update(t) {
      if (focus && parts[focus]) {
        const k = 0.28 + Math.sin(t * 3.2) * 0.18;
        parts[focus].material.emissive.copy(glow).multiplyScalar(k);
      }
      if (look.beat) {
        // About 70 beats a minute: a quick squeeze, then a rest.
        const p = (t * 1.17) % 1; const sq = p < 0.18 ? Math.sin((p / 0.18) * Math.PI) : 0;
        look.beat.forEach((n) => { if (parts[n]) parts[n].scale.copy(parts[n].userData.baseScale).multiplyScalar(1 - sq * 0.035); });
      }
      if (look.breathe) model.scale.setScalar(1 + Math.sin(t * 1.3) * 0.025);
    }
    return { group: root, parts: Object.keys(parts), setFocus, update };
  }

  function load(THREE, organ) { return fetchScene(THREE, organ).then((src) => make(THREE, organ, src)); }

  window.BoardsyOrgans = { ORGANS, LOOK, SAYS, focusIn, load, make, ready: () => Boolean(window.THREE && window.THREE.GLTFLoader && window.MeshoptDecoder) };
}());
