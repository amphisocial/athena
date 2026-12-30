/*
 * theater-models.js — the 3D model beside the board in the theater.
 *
 * The model follows the lesson. For each step it picks a model from what that
 * step says: two triangles with matching sides for a congruence step, the
 * exact graph for "f(x) = 2x + 3", a balance for "2x + 3 = 11", pies for
 * fractions, a Bohr atom for carbon, a plant taking in sunlight for
 * photosynthesis, and so on. AI lessons can also name the model for each step
 * (beat.model); that is checked against the step's own words and used only
 * when it fits.
 *
 * Two halves:
 *   - pure functions (specFor, sanitize, relevant, mathOf, parseFn) that need
 *     no browser, so the server and the tests use them too (module.exports);
 *   - build(THREE, mat, spec) that makes the three.js group for a spec.
 *
 * Every model fits in roughly a 2.4-unit box centred on the origin.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TheaterModels = api;
}(typeof self !== 'undefined' ? self : this, () => {
  // ======================================================================
  // Reading maths out of text
  // ======================================================================
  const norm = (s) => String(s == null ? '' : s)
    .replace(/[−–—]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/')
    .replace(/\u2009|\u00a0/g, ' ');

  // A tiny expression parser (no eval): numbers, x, + - * / ^, brackets, 2x, 3(x+1).
  function parseFn(src) {
    const s = norm(src).replace(/²/g, '^2').replace(/³/g, '^3').replace(/\s+/g, '').toLowerCase();
    let i = 0;
    const fail = () => { throw new Error('not a function'); };
    function primary() {
      const c = s[i];
      if (c === 'x') { i += 1; return (x) => x; }
      if (c === '(') { i += 1; const e = expr(); if (s[i] !== ')') fail(); i += 1; return e; }
      const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) fail();
      i += m[0].length; const v = Number(m[0]); return () => v;
    }
    function power() {
      const b = primary();
      if (s[i] !== '^') return b;
      i += 1; const e = unary(); return (x) => Math.pow(b(x), e(x));
    }
    function unary() {
      if (s[i] === '-') { i += 1; const u = unary(); return (x) => -u(x); }
      if (s[i] === '+') { i += 1; return unary(); }
      return power();
    }
    function term() {
      let a = unary();
      for (;;) {
        const c = s[i];
        if (c === '*' || c === '/') { i += 1; const b = unary(); const p = a; a = c === '*' ? (x) => p(x) * b(x) : (x) => p(x) / b(x); }
        else if (c === 'x' || c === '(') { const b = power(); const p = a; a = (x) => p(x) * b(x); }
        else return a;
      }
    }
    function expr() {
      let a = term();
      while (s[i] === '+' || s[i] === '-') { const c = s[i]; i += 1; const b = term(); const p = a; a = c === '+' ? (x) => p(x) + b(x) : (x) => p(x) - b(x); }
      return a;
    }
    if (!s) fail();
    const f = expr();
    if (i !== s.length) fail();
    return f;
  }

  // "f(x) = 2x + 3", "y = -x² + 4" -> { fn, label }
  function mathOf(text) {
    const m = /(\by|\b[fgh]\s*\(\s*x\s*\))\s*=\s*([0-9x+\-−–*×·/÷^²³().\s]+)/i.exec(String(text || ''));
    if (!m) return null;
    const rhs = m[2].replace(/[\s.+\-−–*×·/÷^(]+$/, '').trim();
    if (!/x/i.test(rhs) || rhs.length > 40) return null;
    let fn;
    try { fn = parseFn(rhs); } catch (_) { return null; }
    let finite = 0;
    for (let x = -5; x <= 5; x += 1) if (Number.isFinite(fn(x))) finite += 1;
    if (finite < 8) return null;
    return { fn, label: `${m[1].replace(/\s+/g, '')} = ${rhs.replace(/\s+/g, ' ')}` };
  }

  // a*x + b from "2x + 3", "-x", "7", "3(x - 1)" (linear only; null otherwise)
  function linearOf(src) {
    let f;
    try { f = parseFn(src); } catch (_) { return null; }
    const b = f(0); const a = f(1) - b;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    if (Math.abs(f(2) - (2 * a + b)) > 1e-9 || Math.abs(f(-3) - (-3 * a + b)) > 1e-9) return null;
    return { a: Math.round(a * 1000) / 1000, b: Math.round(b * 1000) / 1000 };
  }

  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const uniq = (a) => a.filter((v, i) => a.indexOf(v) === i);

  // ======================================================================
  // Science words -> which part to show
  // ======================================================================
  const ELEMENTS = ['H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca'];
  const ELEMENT_NAMES = ['hydrogen', 'helium', 'lithium', 'beryllium', 'boron', 'carbon', 'nitrogen', 'oxygen', 'fluorine', 'neon', 'sodium', 'magnesium', 'aluminum', 'silicon', 'phosphorus', 'sulfur', 'chlorine', 'argon', 'potassium', 'calcium'];
  const MASS = [1, 4, 7, 9, 11, 12, 14, 16, 19, 20, 23, 24, 27, 28, 31, 32, 35, 40, 39, 40];
  const MOLECULES = {
    H2O: { name: 'water', atoms: [['O', 0, 0, 0], ['H', -0.62, -0.45, 0], ['H', 0.62, -0.45, 0]], bonds: [[0, 1], [0, 2]] },
    CO2: { name: 'carbon dioxide', atoms: [['C', 0, 0, 0], ['O', -0.8, 0, 0], ['O', 0.8, 0, 0]], bonds: [[0, 1, 2], [0, 2, 2]] },
    O2: { name: 'oxygen gas', atoms: [['O', -0.38, 0, 0], ['O', 0.38, 0, 0]], bonds: [[0, 1, 2]] },
    H2: { name: 'hydrogen gas', atoms: [['H', -0.3, 0, 0], ['H', 0.3, 0, 0]], bonds: [[0, 1]] },
    N2: { name: 'nitrogen gas', atoms: [['N', -0.38, 0, 0], ['N', 0.38, 0, 0]], bonds: [[0, 1, 3]] },
    CH4: { name: 'methane', atoms: [['C', 0, 0, 0], ['H', 0, 0.75, 0], ['H', 0.7, -0.25, 0.1], ['H', -0.4, -0.25, 0.6], ['H', -0.3, -0.25, -0.65]], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
    NH3: { name: 'ammonia', atoms: [['N', 0, 0.15, 0], ['H', 0.7, -0.3, 0], ['H', -0.35, -0.3, 0.6], ['H', -0.35, -0.3, -0.6]], bonds: [[0, 1], [0, 2], [0, 3]] },
    NaCl: { name: 'table salt', lattice: true },
    HCl: { name: 'hydrogen chloride', atoms: [['Cl', 0.2, 0, 0], ['H', -0.55, 0, 0]], bonds: [[0, 1]] },
    O3: { name: 'ozone', atoms: [['O', 0, 0.2, 0], ['O', -0.68, -0.25, 0], ['O', 0.68, -0.25, 0]], bonds: [[0, 1, 2], [0, 2]] },
    C6H12O6: { name: 'glucose', ring: true }
  };
  const MOLECULE_WORDS = { water: 'H2O', 'carbon dioxide': 'CO2', methane: 'CH4', ammonia: 'NH3', 'table salt': 'NaCl', 'sodium chloride': 'NaCl', glucose: 'C6H12O6', ozone: 'O3' };
  // Captions follow the language picked on the site (English stays as written).
  const say = (s) => { const t = String(s == null ? '' : s); try { return typeof window !== 'undefined' && window.BoardsyI18n ? window.BoardsyI18n.tr(t) : t; } catch (_) { return t; } };
  const ORGANELLES = ['nucleus', 'mitochondria', 'chloroplast', 'cell wall', 'membrane', 'vacuole', 'ribosome', 'cytoplasm'];
  const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
  // Pictures for food chains and the fallback cards (emoji drawn on a card).
  const ICONS = {
    eye: '👁️', eyes: '👁️', kidney: '🫘', kidneys: '🫘', ear: '👂', ears: '👂', stomach: '🫃', intestine: '🌀', liver: '🟤', nerve: '⚡', nerves: '⚡', muscle: '💪', muscles: '💪', bone: '🦴', bones: '🦴', skeleton: '🦴', blood: '🩸',
    define: '📝', design: '✏️', build: '🔧', test: '🧪', improve: '🔁',
    sun: '☀️', sunlight: '☀️', grass: '🌱', plant: '🌿', plants: '🌿', tree: '🌳', algae: '🟢', phytoplankton: '🟢', seed: '🌰', seeds: '🌰', flower: '🌸', leaf: '🍃', leaves: '🍃',
    rabbit: '🐇', mouse: '🐁', mice: '🐁', deer: '🦌', cow: '🐄', grasshopper: '🦗', insect: '🐛', insects: '🐛', caterpillar: '🐛', worm: '🪱', fish: '🐟', zooplankton: '🦐', shrimp: '🦐',
    frog: '🐸', snake: '🐍', bird: '🐦', birds: '🐦', owl: '🦉', hawk: '🦅', eagle: '🦅', fox: '🦊', wolf: '🐺', lion: '🦁', bear: '🐻', shark: '🦈', seal: '🦭', whale: '🐋', human: '🧑', humans: '🧑',
    mushroom: '🍄', fungi: '🍄', bacteria: '🦠', decomposer: '🍄', decomposers: '🍄',
    battery: '🔋', bulb: '💡', magnet: '🧲', rain: '🌧️', cloud: '☁️', ocean: '🌊', water: '💧', ice: '🧊', fire: '🔥', heat: '🔥', energy: '⚡', electricity: '⚡',
    earth: '🌍', moon: '🌙', star: '⭐', rocket: '🚀', atom: '⚛️', dna: '🧬', cell: '🦠', heart: '❤️', brain: '🧠', lungs: '🫁', bone: '🦴', microscope: '🔬', telescope: '🔭',
    money: '💵', dollar: '💵', dollars: '💵', pizza: '🍕', cake: '🎂', apple: '🍎', apples: '🍎', car: '🚗', train: '🚆', clock: '⏰', time: '⏱️', ruler: '📏', map: '🗺️', coin: '🪙', dice: '🎲'
  };

  // ======================================================================
  // Real organs (lifelike models, loaded by organs3d.js), and the words for their parts.
  const ORGANS = ['heart', 'lungs', 'brain', 'kidney', 'liver', 'eye', 'intestine'];
  const ORGAN_PARTS = {
    heart: { 'right atrium': /right atri/, 'left atrium': /left atri/, 'right ventricle': /right ventric/, 'left ventricle': /left ventric/, septum: /septum/, valves: /valve/, aorta: /aort/, 'pulmonary artery': /pulmonary arter|pulmonary trunk/, 'pulmonary veins': /pulmonary vein/, 'vena cava': /vena cava|venae cavae/, 'coronary arteries': /coronary/, 'cardiac veins': /cardiac vein/ },
    lungs: { trachea: /trachea|windpipe|larynx|voice box/, bronchi: /bronch|airways?\b/, 'left lung': /left lung/, 'right lung': /right lung/ },
    brain: { 'frontal lobe': /frontal/, 'parietal lobe': /parietal/, 'temporal lobe': /temporal/, 'occipital lobe': /occipital/, cerebellum: /cerebell/, brainstem: /brain ?stem|medulla|pons\b/ },
    kidney: { 'renal pelvis': /pelvis|ureter/, 'renal pyramids': /pyramid|medulla/, cortex: /cortex/, capsule: /capsule/ },
    liver: { 'right lobe': /right lobe/, 'left lobe': /left lobe/, ligaments: /ligament/ },
    eye: { cornea: /cornea/, iris: /\biris/, pupil: /pupil/, lens: /\blens/, retina: /retina|\brods?\b|\bcones?\b/, 'optic nerve': /optic nerve|blind spot/, sclera: /sclera|white of the eye/, 'vitreous humor': /vitreous/, 'ciliary body': /ciliary/, choroid: /choroid/ },
    intestine: { duodenum: /duoden/, jejunum: /jejun/, ileum: /ileum/ },
  };
  const ORGAN_WORDS = [
    ['brain', /frontal lobe|parietal lobe|occipital lobe|temporal lobe|cerebell|brain ?stem/],
    ['liver', /\bliver|\bbile\b|gallbladder/],
    ['kidney', /kidney|renal|\burin|excret|nephron|bladder|ureter/],
    ['eye', /\beyes?\b|retina|\bpupils? (gets?|of the eye|widen|shrink|dilat|constrict)|cornea|\biris\b|optic nerve|eyesight|\bvision\b/],
    ['lungs', /\blungs?\b|breath|respirat|trachea|windpipe|bronch|alveol|inhal|exhal|diaphragm/],
    ['heart', /\bhearts?\b(?! of)|cardiac|ventricle|\batri(um|a)\b|aorta|circulatory|blood vessel|arter(y|ies)|\bveins?\b|heartbeat|pulse rate|vena cava/],
    ['brain', /\bbrain|cerebr|cerebell|nervous system|neurons?\b|spinal cord|frontal lobe|parietal|occipital|brainstem/],
    ['intestine', /intestin|digest|stomach|duoden|jejun|ileum|villi|esophag|small bowel/],
  ];
  function organOf(low) {
    const hit = ORGAN_WORDS.find(([, re]) => re.test(low));
    if (!hit) return null;
    const organ = hit[0];
    const focus = Object.keys(ORGAN_PARTS[organ]).find((p) => ORGAN_PARTS[organ][p].test(low)) || '';
    return { type: 'organ', organ, focus };
  }

  // Relevance: which words make each kind of model fit a step
  // ======================================================================
  const FITS = {
    graph: /[fgh]\s*\(\s*x\s*\)|\by\s*=|graph|slope|function|line|parabola|quadratic|intercept|linear/i,
    triangles: /triang|congruen|similar|\bSSS\b|\bSAS\b|\bASA\b|\bAAS\b|\bHL\b|△|∆|corresponding/i,
    triangle: /triang|pythag|hypotenuse|\blegs?\b|right angle|a²|a\^2/i,
    angles: /angle|°|degree|parallel|transversal|supplement|complement|vertical|interior|exterior/i,
    fraction: /fraction|\d\s*\/\s*\d|half|halves|third|quarter|fourth|numerator|denominator|pie|pizza|slice/i,
    percent: /%|percent/i,
    balance: /=|equation|solve|balance|both sides|isolate|unknown/i,
    numberline: /number line|negative|integer|absolute|inequalit|<|>|≤|≥|opposite|below zero|temperature/i,
    points: /\(\s*-?\d|coordinate|point|plot|ordered pair|quadrant|slope|distance|midpoint/i,
    bars: /data|mean|median|mode|average|range|chart|survey|scores?|plot|frequency|histogram|set of/i,
    solid: /cube|prism|cylinder|cone|sphere|pyramid|volume|surface area|solid|faces|edges|vertices/i,
    circle: /circle|radius|diameter|circumference|π|\bpi\b|arc|chord/i,
    rect: /rectangle|area|perimeter|square units|length|width|square/i,
    power: /\^|²|³|exponent|power|squared|cubed|root|√|scientific notation/i,
    probability: /probab|chance|likely|coin|dice|\bdie\b|spinner|marble|outcome|random|event/i,
    ratio: /ratio|\d\s*:\s*\d|for every|\bper\b|rate|proportion|unit rate/i,
    atom: /atom|proton|neutron|electron|nucleus|element|shell|orbital|isotope|periodic/i,
    molecule: /molecule|bond|compound|H₂O|H2O|CO₂|CO2|formula|water|carbon dioxide|oxygen|methane|salt|glucose/i,
    cell: /cell|nucleus|mitochond|membrane|organelle|chloroplast|cytoplasm|vacuole|ribosome/i,
    photosynthesis: /photosynth|chlorophyll|glucose|sunlight|leaf|leaves|plant|carbon dioxide|oxygen/i,
    watercycle: /water cycle|evaporat|condens|precipitat|cloud|rain|runoff|collection|vapou?r/i,
    space: /planet|\bsun\b|moon|orbit|solar|star|earth|season|eclipse|gravity|phase|tilt|axis|rotat|revolv/i,
    gravity: /gravit|apple|newton|fall|drop|weight|orbit|9\.8|attract|free fall|moon|planet|satellite/i,
    rocket: /rocket|launch|thrust|lift-?off|third law|action|reaction|exhaust|spacecraft|space ?ship|propel|space travel|space exploration/i,
    circular: /circular|centripetal|centrifugal|round (a |the )?(bend|curve|track|corner)|banked|orbit|merry-go-round|angular|turn/i,
    forces: /force|push|pull|friction|gravity|newton|motion|accelerat|mass|net|balanced|unbalanced|weight/i,
    circuit: /circuit|current|battery|bulb|voltage|resist|series|parallel|switch|electric|ohm/i,
    wave: /wave|amplitude|wavelength|frequency|sound|light|vibrat|hertz|crest|trough/i,
    matter: /solid|liquid|gas|particle|state|melt|freez|boil|evaporat|matter|condens|plasma/i,
    chain: /design|prototype|engineer|test|improve|criteria|constraint|food chain|food web|producer|consumer|predator|prey|\beats?\b|energy flow|decomposer|herbivore|carnivore/i,
    population: /natural selection|evolv|evolution|adapt|surviv|population|generation|variation|trait|species|offspring|breed|fittest|biodivers/i,
    punnett: /punnett|allele|dominant|recessive|genotype|phenotype|inherit|heterozyg|homozyg/i,
    dna: /dna|gene|helix|chromosome|base pair|nucleotide/i,
    magnet: /magnet|\bpoles?\b|north|south|magnetic|attract|repel/i,
    earthlayers: /crust|mantle|core|layer|plate|tecton|earthquake|volcano|magma/i,
    energy: /energy|kinetic|potential|pendulum|roller coaster|height|speed|conserv/i,
    plant: /plant|tree|root|stem|leaf|flower|seed|grow|ecosystem|habitat/i,
    organ: /heart|cardiac|ventric|atri(um|a)\b|aort|arter|vein|blood|circulat|pulse|lung|breath|respirat|trachea|bronch|alveol|oxygen|brain|cerebr|nerv|neuron|lobe|spinal|eyes?\b|retina|pupil|cornea|iris|vision|sight|kidney|renal|urin|excret|bladder|liver|bile|intestin|digest|stomach|duoden|nutrient|organ|body/i,
    cards: /./
  };
  const TYPES = Object.keys(FITS);
  function relevant(spec, text) {
    if (!spec || !FITS[spec.type]) return false;
    return FITS[spec.type].test(String(text || ''));
  }

  // ======================================================================
  // Cleaning a model the AI named (server and client both run this)
  // ======================================================================
  const str = (v, n, re) => { const s = String(v == null ? '' : v).trim().slice(0, n); return re && !re.test(s) ? '' : s; };
  const numIn = (v, lo, hi) => { const n = num(v); return n == null ? null : clamp(n, lo, hi); };
  const oneOf = (v, list, d) => { const s = String(v || '').toLowerCase(); return list.includes(s) ? s : d; };
  const SAFE = /^[\w\s.,'()+\-=/^*²³√π°%<>≤≥:]*$/u;
  const triOf = (t) => {
    if (!t || typeof t !== 'object') return null;
    const sides = (Array.isArray(t.sides) ? t.sides : []).map((v) => numIn(v, 0.1, 1000)).filter((v) => v != null).slice(0, 3);
    const name = str(t.name, 3, /^[A-Z]{3}$/);
    const angles = (Array.isArray(t.angles) ? t.angles : []).map((v) => numIn(v, 1, 179)).filter((v) => v != null).slice(0, 3);
    if (sides.length !== 3 && angles.length < 2) return null;
    return { name: name || '', sides: sides.length === 3 ? sides : [], angles };
  };
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const type = String(raw.type || '').toLowerCase();
    if (!FITS[type] || type === 'cards') return null;
    const o = { type };
    switch (type) {
      case 'graph': { const fn = str(raw.fn, 40, SAFE); if (!fn || !/x/i.test(fn)) return null; try { parseFn(fn); } catch (_) { return null; } o.fn = fn; break; }
      case 'triangles': { const a = triOf(raw.a); const b = triOf(raw.b); if (!a || !b) return null; o.a = a; o.b = b; o.rule = oneOf(raw.rule, ['sss', 'sas', 'asa', 'aas', 'hl', 'similar', 'congruent'], 'congruent'); break; }
      case 'triangle': { const t = triOf(raw); if (!t) return null; Object.assign(o, t); o.squares = Boolean(raw.squares); o.right = Boolean(raw.right); break; }
      case 'angles': {
        o.kind = oneOf(raw.kind, ['parallel', 'triangle', 'pair', 'around'], 'pair');
        o.values = (Array.isArray(raw.values) ? raw.values : [raw.value]).map((v) => numIn(v, 1, 359)).filter((v) => v != null).slice(0, 4);
        if (!o.values.length) return null; break;
      }
      case 'fraction': {
        o.parts = (Array.isArray(raw.parts) ? raw.parts : []).map((p) => (Array.isArray(p) ? [numIn(p[0], 0, 24), numIn(p[1], 1, 12)] : null))
          .filter((p) => p && p[0] != null && p[1] != null).map((p) => [Math.round(p[0]), Math.round(p[1])]).slice(0, 3);
        if (!o.parts.length) return null; break;
      }
      case 'percent': { o.value = numIn(raw.value, 0, 100); if (o.value == null) return null; break; }
      case 'balance': { o.left = str(raw.left, 24, SAFE); o.right = str(raw.right, 24, SAFE); if (!linearOf(o.left) || !linearOf(o.right)) return null; break; }
      case 'numberline': {
        o.points = (Array.isArray(raw.points) ? raw.points : []).map((v) => numIn(v, -1000, 1000)).filter((v) => v != null).slice(0, 4);
        if (Array.isArray(raw.hop) && raw.hop.length === 2) { const h = raw.hop.map((v) => numIn(v, -1000, 1000)); if (h[0] != null && h[1] != null) o.hop = h; }
        if (raw.shade && typeof raw.shade === 'object') { const f = numIn(raw.shade.from, -1000, 1000); if (f != null) o.shade = { from: f, dir: raw.shade.dir === 'left' ? 'left' : 'right', closed: Boolean(raw.shade.closed) }; }
        if (!o.points.length && !o.hop && !o.shade) return null; break;
      }
      case 'points': {
        o.points = (Array.isArray(raw.points) ? raw.points : []).map((p) => (Array.isArray(p) ? [numIn(p[0], -100, 100), numIn(p[1], -100, 100)] : null))
          .filter((p) => p && p[0] != null && p[1] != null).slice(0, 6);
        if (!o.points.length) return null; o.line = Boolean(raw.line); o.origin = Boolean(raw.origin); break;
      }
      case 'bars': {
        o.values = (Array.isArray(raw.values) ? raw.values : []).map((v) => numIn(v, -10000, 10000)).filter((v) => v != null).slice(0, 10);
        if (o.values.length < 2) return null;
        o.labels = (Array.isArray(raw.labels) ? raw.labels : []).map((l) => str(l, 10, SAFE)).slice(0, o.values.length);
        o.mean = Boolean(raw.mean); break;
      }
      case 'solid': {
        o.shape = oneOf(raw.shape, ['cube', 'prism', 'cylinder', 'cone', 'sphere', 'pyramid'], '');
        if (!o.shape) return null;
        ['r', 'h', 'l', 'w', 's'].forEach((k) => { const v = numIn(raw[k], 0.1, 1000); if (v != null) o[k] = v; }); break;
      }
      case 'circle': { o.r = numIn(raw.r, 0.1, 1000) || 3; o.show = oneOf(raw.show, ['radius', 'diameter', 'circumference', 'area'], 'radius'); break; }
      case 'rect': { o.w = numIn(raw.w, 1, 1000); o.h = numIn(raw.h, 1, 1000); if (o.w == null || o.h == null) return null; o.show = oneOf(raw.show, ['area', 'perimeter'], 'area'); break; }
      case 'power': { o.base = numIn(raw.base, 1, 12); o.exp = numIn(raw.exp, 0, 6); if (o.base == null || o.exp == null) return null; o.base = Math.round(o.base); o.exp = Math.round(o.exp); break; }
      case 'probability': {
        o.kind = oneOf(raw.kind, ['coin', 'dice', 'spinner', 'marbles'], 'dice');
        if (raw.counts && typeof raw.counts === 'object') {
          o.counts = {};
          Object.keys(raw.counts).slice(0, 4).forEach((k) => { const c = oneOf(k, ['red', 'blue', 'green', 'yellow', 'purple', 'orange'], ''); const v = numIn(raw.counts[k], 0, 12); if (c && v != null) o.counts[c] = Math.round(v); });
        }
        o.sections = numIn(raw.sections, 2, 8); break;
      }
      case 'ratio': { o.a = numIn(raw.a, 1, 12); o.b = numIn(raw.b, 1, 12); if (o.a == null || o.b == null) return null; o.a = Math.round(o.a); o.b = Math.round(o.b); o.labels = (Array.isArray(raw.labels) ? raw.labels : []).map((l) => str(l, 12, SAFE)).slice(0, 2); break; }
      case 'atom': {
        const el = str(raw.element, 2, /^[A-Z][a-z]?$/);
        if (el && ELEMENTS.includes(el)) o.element = el;
        else { o.protons = numIn(raw.protons, 1, 20); if (o.protons == null) return null; o.protons = Math.round(o.protons); }
        break;
      }
      case 'molecule': { const f = str(raw.formula, 8, /^[A-Za-z0-9]+$/); if (!MOLECULES[f]) return null; o.formula = f; break; }
      case 'cell': { o.kind = oneOf(raw.kind, ['plant', 'animal'], 'animal'); o.focus = oneOf(raw.focus, ORGANELLES, ''); break; }
      case 'photosynthesis': o.focus = oneOf(raw.focus, ['light', 'water', 'co2', 'oxygen', 'glucose', 'chlorophyll'], ''); break;
      case 'watercycle': o.focus = oneOf(raw.focus, ['evaporation', 'condensation', 'precipitation', 'collection'], ''); break;
      case 'space': o.kind = oneOf(raw.kind, ['solar', 'moon', 'seasons', 'eclipse'], 'solar'); o.focus = oneOf(raw.focus, PLANETS, ''); break;
      case 'forces': {
        o.arrows = (Array.isArray(raw.arrows) ? raw.arrows : []).map((a) => (a && typeof a === 'object' ? { dir: oneOf(a.dir, ['left', 'right', 'up', 'down'], ''), size: numIn(a.size, 0, 10000), label: str(a.label, 14, SAFE) } : null))
          .filter((a) => a && a.dir).slice(0, 4);
        if (!o.arrows.length) return null;
        o.arrows.forEach((a) => { if (a.size == null) a.size = 10; });
        o.object = oneOf(raw.object, ['box', 'car', 'ball'], 'box'); break;
      }
      case 'gravity': o.kind = oneOf(raw.kind, ['apple', 'orbit'], 'apple'); break;
      case 'rocket': break;
      case 'circular': break;
      case 'circuit': o.kind = oneOf(raw.kind, ['series', 'parallel'], 'series'); o.bulbs = Math.round(numIn(raw.bulbs, 1, 3) || 1); o.closed = raw.closed !== false; break;
      case 'wave': o.kind = oneOf(raw.kind, ['transverse', 'longitudinal'], 'transverse'); o.focus = oneOf(raw.focus, ['amplitude', 'wavelength', 'frequency'], ''); break;
      case 'matter': o.state = oneOf(raw.state, ['solid', 'liquid', 'gas'], ''); if (!o.state) return null; break;
      case 'population': o.trait = raw.trait === 'chosen' ? 'chosen' : 'survive'; break;
      case 'chain': o.items = (Array.isArray(raw.items) ? raw.items : []).map((s) => str(s, 14, /^[A-Za-z ]+$/)).filter(Boolean).slice(0, 5); if (o.items.length < 2) return null; o.loop = Boolean(raw.loop); break;
      case 'punnett': o.p1 = str(raw.p1, 2, /^[A-Za-z]{2}$/); o.p2 = str(raw.p2, 2, /^[A-Za-z]{2}$/); if (!o.p1 || !o.p2) return null; break;
      case 'earthlayers': o.focus = oneOf(raw.focus, ['crust', 'mantle', 'outer core', 'inner core'], ''); break;
      case 'energy': o.kind = oneOf(raw.kind, ['pendulum', 'coaster'], 'coaster'); break;
      case 'organ': o.organ = oneOf(raw.organ, ORGANS, ''); if (!o.organ) return null; o.focus = oneOf(raw.focus, Object.keys(ORGAN_PARTS[o.organ]), ''); break;
      default: break;
    }
    return o;
  }

  // ======================================================================
  // Reading a model out of a step's words
  // ======================================================================
  function trianglesFromText(t) {
    const names = uniq((t.match(/(?:triangles?|△|∆)\s*([A-Z]{3})\b/g) || []).map((s) => s.slice(-3)));
    const and = /(?:triangles?|△|∆)\s*([A-Z]{3})\s*(?:and|,|≅|~|is congruent to|is similar to)\s*(?:triangle\s*|△|∆)?([A-Z]{3})\b/.exec(t);
    if (and) [and[1], and[2]].forEach((n) => { if (!names.includes(n)) names.push(n); });
    const sides = {};
    let m; const re = /\b([A-Z]{2})\s*=\s*(\d+(?:\.\d+)?)/g;
    while ((m = re.exec(t))) sides[m[1]] = Number(m[2]);
    const angles = {};
    const ra = /(?:∠|angle\s*)([A-Z]{1,3})\s*=\s*(\d+(?:\.\d+)?)\s*°?/gi;
    while ((m = ra.exec(t))) angles[m[1].toUpperCase()] = Number(m[2]);
    const sideKeys = Object.keys(sides);
    // Group side names into triangles by letters when no names were given: AB, BC, AC / DE, EF, DF.
    if (names.length < 2 && sideKeys.length >= 6) {
      const letters = uniq(sideKeys.join('').split(''));
      if (letters.length === 6) { names.length = 0; names.push(letters.slice(0, 3).join(''), letters.slice(3).join('')); }
    }
    const sidesOf = (nm) => {
      if (!nm) return [];
      const [A, B, C] = nm.split('');
      const get = (p, q) => (sides[p + q] != null ? sides[p + q] : sides[q + p]);
      const out = [get(A, B), get(B, C), get(A, C)];
      return out.every((v) => v != null) ? out : [];
    };
    const rule = (/\bSSS\b/.exec(t) || /\bSAS\b/.exec(t) || /\bASA\b/.exec(t) || /\bAAS\b/.exec(t) || /\bHL\b/.exec(t) || [''])[0].toLowerCase()
      || (/similar|scale factor|~/i.test(t) ? 'similar' : (/congruen|≅/i.test(t) ? 'congruent' : ''));
    const pair = names.length >= 2 || (rule && /triang|△|∆/i.test(t));
    if (!pair && !(names.length === 1 && sidesOf(names[0]).length)) return null;
    if (pair) {
      let a = sidesOf(names[0]); let b = sidesOf(names[1]);
      if (!a.length && b.length) a = b.slice();
      if (!b.length && a.length) b = a.slice();
      if (!a.length) { a = [3, 4, 5]; b = rule === 'similar' ? [6, 8, 10] : [3, 4, 5]; }
      return { type: 'triangles', a: { name: names[0] || 'ABC', sides: a, angles: [] }, b: { name: names[1] || 'DEF', sides: b, angles: [] }, rule: rule || 'congruent' };
    }
    return { type: 'triangle', name: names[0], sides: sidesOf(names[0]), angles: [], squares: /pythag|a²|a\^2/i.test(t), right: /right/i.test(t) };
  }

  function fromTextAny(raw, topicText) {
    const t = norm(raw);
    if (!t.trim()) return null;
    const low = t.toLowerCase();
    const all = `${low} ${String(topicText || '').toLowerCase()}`;
    let m;

    // Science first when the words are clearly science (they rarely carry maths).
    const sci = scienceFromText(low, all, t);
    if (sci) return sci;

    const g = mathOf(t);
    if (g) return { type: 'graph', fn: g.label.split('=').slice(1).join('=').trim(), label: g.label };

    if (/triang|△|∆|congruen|similar|\bSSS\b|\bSAS\b|\bASA\b|\bAAS\b/i.test(t)) {
      const tr = trianglesFromText(t);
      if (tr) return tr;
      // Triangles mentioned with no numbers in a congruence or similarity lesson:
      // the topic's own pair of triangles fits better than anything guessed here.
      if (/congruen|similar|theorem|transformation|dilat/.test(all) && !/°|degree/.test(low)) return null;
    }
    // Pythagoras: a² + b² = c², or legs 3 and 4.
    if (/pythag|hypotenuse|a²\s*\+\s*b²|a\^2\s*\+\s*b\^2/i.test(t)) {
      let s = [3, 4, 5];
      const sq = /(\d+)\s*(?:²|\^2)\s*\+\s*(\d+)\s*(?:²|\^2)/.exec(t);
      if (sq) { const a = Number(sq[1]); const b = Number(sq[2]); s = [a, b, Math.round(Math.hypot(a, b) * 100) / 100]; }
      return { type: 'triangle', name: 'ABC', sides: s, angles: [], squares: true, right: true };
    }
    // Angles: parallel lines, triangle angle sums, pairs.
    if (/angle|°|degree|parallel|transversal/i.test(t)) {
      const degs = (t.match(/(\d+(?:\.\d+)?)\s*(?:°|degrees?)/g) || []).map((s) => parseFloat(s)).filter((v) => v > 0 && v < 360);
      if (/parallel|transversal|corresponding|alternate/i.test(t)) return { type: 'angles', kind: 'parallel', values: [degs[0] || 65] };
      if (/triangle/i.test(t) || /180/.test(t) && degs.length >= 2) {
        const v = degs.filter((d) => d < 180).slice(0, 3);
        if (v.length === 2) v.push(Math.round((180 - v[0] - v[1]) * 10) / 10);
        return { type: 'angles', kind: 'triangle', values: v.length === 3 && v[2] > 0 ? v : [60, 60, 60] };
      }
      if (/supplement/i.test(t)) return { type: 'angles', kind: 'pair', values: [degs[0] || 120, 180 - (degs[0] || 120)] };
      if (/complement/i.test(t)) return { type: 'angles', kind: 'pair', values: [degs[0] || 30, 90 - (degs[0] || 30)] };
      if (degs.length) return { type: 'angles', kind: 'pair', values: degs.slice(0, 2) };
    }
    // Points on a grid: (2, 3), (-1, 4)
    const pts = []; const rp = /\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g;
    while ((m = rp.exec(t)) && pts.length < 6) pts.push([Number(m[1]), Number(m[2])]);
    if (pts.length) return { type: 'points', points: pts, line: pts.length >= 2 && /slope|line|through/i.test(t) };

    // Percent
    if ((m = /(\d+(?:\.\d+)?)\s*(?:%|percent)/i.exec(t))) { const v = Number(m[1]); if (v <= 100) return { type: 'percent', value: v }; }

    // An equation to solve: 2x + 3 = 11 (no y, no f(x)).
    const eq = /([0-9x+\-*/().\s]*x[0-9x+\-*/().\s]*)=\s*([0-9x+\-*/().\s]+)/i.exec(t.replace(/[a-wyz]\s*=.*$/i, ''));
    if (eq) {
      const L = eq[1].trim(); const R = eq[2].trim().replace(/[.\s]+$/, '');
      if (L && R && linearOf(L) && linearOf(R) && /\d/.test(L + R)) return { type: 'balance', left: L, right: R };
    }
    // Inequality: x > 3, x ≤ -2
    if ((m = /\bx\s*(<|>|≤|≥|<=|>=)\s*(-?\d+(?:\.\d+)?)/.exec(t))) {
      const op = m[1]; return { type: 'numberline', points: [], shade: { from: Number(m[2]), dir: /</.test(op) || op === '≤' ? 'left' : 'right', closed: /=|≤|≥/.test(op) } };
    }
    // Fractions: 3/4, 1/2 + 1/4
    const fr = []; const rf = /(?:^|[^\d/])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d/])/g;
    while ((m = rf.exec(t)) && fr.length < 3) { const n = Number(m[1]); const d = Number(m[2]); if (d >= 1 && d <= 12 && n <= d * 3) fr.push([n, d]); }
    if (fr.length) return { type: 'fraction', parts: fr };
    if (/\bhalf\b|halves/.test(low)) return { type: 'fraction', parts: [[1, 2]] };
    if (/\bthird/.test(low)) return { type: 'fraction', parts: [[1, 3]] };
    if (/quarter|fourth/.test(low)) return { type: 'fraction', parts: [[1, 4]] };

    // Ratio 3:2, "3 to 2"
    if ((m = /\b(\d{1,2})\s*:\s*(\d{1,2})\b/.exec(t)) && /ratio|for every|to|:/i.test(t) && !/\d\s*:\s*\d\d\s*(am|pm)/i.test(t)) return { type: 'ratio', a: Number(m[1]), b: Number(m[2]), labels: [] };
    if ((m = /ratio[^.]*?\b(\d{1,2})\s*(?:to)\s*(\d{1,2})\b/i.exec(t))) return { type: 'ratio', a: Number(m[1]), b: Number(m[2]), labels: [] };

    // Powers and roots: 2³, 5^2, √49
    if ((m = /\b(\d{1,2})\s*(?:\^\s*(\d)|([²³]))/.exec(t))) { const b = Number(m[1]); const e = m[2] ? Number(m[2]) : (m[3] === '²' ? 2 : 3); if (b >= 1 && b <= 12) return { type: 'power', base: b, exp: e }; }
    if ((m = /√\s*(\d{1,3})/.exec(t))) { const r = Math.sqrt(Number(m[1])); if (Number.isInteger(r) && r <= 12) return { type: 'power', base: r, exp: 2 }; }

    // Solids
    if ((m = /\b(cube|prism|cylinder|cone|sphere|pyramid)s?\b/i.exec(t))) {
      const o = { type: 'solid', shape: m[1].toLowerCase() };
      const get = (re) => { const x = re.exec(t); return x ? Number(x[1]) : null; };
      const r = get(/radius(?: of| is| =)?\s*(\d+(?:\.\d+)?)/i); const h = get(/height(?: of| is| =)?\s*(\d+(?:\.\d+)?)/i);
      const dims = /(\d+(?:\.\d+)?)\s*(?:by|x|×|\*)\s*(\d+(?:\.\d+)?)\s*(?:by|x|×|\*)\s*(\d+(?:\.\d+)?)/i.exec(t);
      if (r != null) o.r = r; if (h != null) o.h = h;
      if (dims) { o.l = Number(dims[1]); o.w = Number(dims[2]); o.h = Number(dims[3]); }
      const s = get(/side(?: length)?(?: of| is| =)?\s*(\d+(?:\.\d+)?)/i); if (s != null) o.s = s;
      return o;
    }
    // Circles
    if (/circle|radius|diameter|circumference/i.test(t)) {
      const r = (m = /radius(?: of| is| =)?\s*(\d+(?:\.\d+)?)/i.exec(t)) ? Number(m[1]) : ((m = /diameter(?: of| is| =)?\s*(\d+(?:\.\d+)?)/i.exec(t)) ? Number(m[1]) / 2 : 3);
      return { type: 'circle', r, show: /circumference/i.test(t) ? 'circumference' : /area/i.test(t) ? 'area' : /diameter/i.test(t) ? 'diameter' : 'radius' };
    }
    // Rectangles: 6 by 4, length 6 and width 4, area / perimeter
    if (/rectangle|area|perimeter|square units/i.test(t)) {
      const d = /(\d+(?:\.\d+)?)\s*(?:by|x|×|\*)\s*(\d+(?:\.\d+)?)/i.exec(t);
      const L = /length(?: of| is| =)?\s*(\d+(?:\.\d+)?)/i.exec(t); const W = /width(?: of| is| =)?\s*(\d+(?:\.\d+)?)/i.exec(t);
      const w = d ? Number(d[1]) : L ? Number(L[1]) : 6; const h = d ? Number(d[2]) : W ? Number(W[1]) : 4;
      return { type: 'rect', w, h, show: /perimeter/i.test(t) ? 'perimeter' : 'area' };
    }
    // Probability
    if (/probab|chance|likely|coin|dice|\bdie\b|spinner|marble/i.test(t)) {
      if (/coin/i.test(t)) return { type: 'probability', kind: 'coin' };
      if (/spinner/i.test(t)) return { type: 'probability', kind: 'spinner', sections: (m = /(\d)\s*(?:equal )?(?:sections|parts|colou?rs)/i.exec(t)) ? Number(m[1]) : 4 };
      if (/marble|bag/i.test(t)) {
        const counts = {}; const rc = /(\d{1,2})\s*(red|blue|green|yellow|purple|orange)/gi;
        while ((m = rc.exec(t))) counts[m[2].toLowerCase()] = Number(m[1]);
        return { type: 'probability', kind: 'marbles', counts: Object.keys(counts).length ? counts : { red: 3, blue: 2 } };
      }
      return { type: 'probability', kind: 'dice' };
    }
    // Data: "scores 3, 5, 7, 7, 9" -> bars
    if (/data|mean|median|mode|average|scores?|values|set|range|survey/i.test(t)) {
      const list = /(-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){3,9})/.exec(t);
      if (list) return { type: 'bars', values: list[1].split(',').map(Number), labels: [], mean: /mean|average/i.test(t) };
    }
    // Integers on a number line: -3 + 5, temperatures below zero.
    if ((m = /(-\d+)\s*([+-])\s*(\(?-?\d+\)?)/.exec(t))) {
      const a = Number(m[1]); const b = Number(m[3].replace(/[()]/g, '')) * (m[2] === '-' ? -1 : 1);
      if (Math.abs(a) <= 20 && Math.abs(a + b) <= 20) return { type: 'numberline', points: [a, a + b], hop: [a, a + b] };
    }
    if (/number line|negative|integer|absolute value|opposite/i.test(t)) {
      const ns = (t.match(/-?\d+/g) || []).map(Number).filter((v) => Math.abs(v) <= 20).slice(0, 3);
      return { type: 'numberline', points: ns.length ? ns : [-3, 3] };
    }
    return null;
  }

  // "Bb x bb", "Tt × tt": two parents' gene pairs, same letter.
  function crossOf(raw) {
    const m = /\b([A-Za-z]{2})\s*(?:x|\*|×|crossed with)\s*([A-Za-z]{2})\b/.exec(String(raw || ''));
    if (!m) return null;
    const ok = (p) => p[0].toLowerCase() === p[1].toLowerCase() && !(p[0] === p[0].toLowerCase() && p[1] === p[1].toUpperCase());
    if (!ok(m[1]) || !ok(m[2]) || m[1][0].toLowerCase() !== m[2][0].toLowerCase()) return null;
    return [m[1], m[2]];
  }
  function scienceFromText(low, all, raw) {
    let m;
    const has = (re) => re.test(low);
    // Molecules by formula or name (H₂O / H2O).
    const formula = low.replace(/[₀-₉]/g, (d) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(d)));
    const f = /\b(h2o|co2|o2|h2|n2|ch4|nh3|nacl|hcl|o3|c6h12o6)\b/.exec(formula);
    if (f && !/\bx\b/.test(low)) {
      const key = Object.keys(MOLECULES).find((k) => k.toLowerCase() === f[1]);
      if (key && !/photosynth/.test(all)) return { type: 'molecule', formula: key };
    }
    if (has(/photosynth|chlorophyll|chloroplast.*(light|sun)|plants? (make|use|need) (food|sugar|glucose|sunlight)/)) {
      const focus = has(/chlorophyll|green/) ? 'chlorophyll' : has(/glucose|sugar|food/) ? 'glucose' : has(/oxygen/) ? 'oxygen' : has(/carbon dioxide|co2|co₂/) ? 'co2' : has(/water|roots/) ? 'water' : has(/light|sun/) ? 'light' : '';
      return { type: 'photosynthesis', focus };
    }
    if (has(/water cycle|evaporat|condens|precipitat|runoff/) && !has(/boil|melt|freez/)) {
      return { type: 'watercycle', focus: has(/evaporat/) ? 'evaporation' : has(/condens/) ? 'condensation' : has(/precipitat|rain|snow/) ? 'precipitation' : has(/collect|runoff|ocean|lake/) ? 'collection' : '' };
    }
    const cross = crossOf(raw);
    if (cross || has(/punnett|allele|genotype|phenotype|dominant|recessive|heterozyg|homozyg/)) {
      return cross ? { type: 'punnett', p1: cross[0], p2: cross[1] } : { type: 'punnett', p1: 'Bb', p2: 'Bb' };
    }
    if (has(/\bdna\b|double helix|base pair|nucleotide/)) return { type: 'dna' };
    if (has(/food (chain|web)|producer|consumer|predator|prey|herbivore|carnivore|decomposer/)) {
      const words = low.match(/[a-z]+/g) || [];
      const items = [];
      words.forEach((w) => { if (ICONS[w] && !['energy', 'heat', 'time'].includes(w) && !items.includes(w) && items.length < 5) items.push(w); });
      return { type: 'chain', items: items.length >= 2 ? items : ['sun', 'grass', 'rabbit', 'fox'] };
    }
    { const og = organOf(low); if (og && !has(/mitochond|organelle|cytoplasm|ribosome|cell wall|cell membrane|chloroplast/)) return og; }
    if (has(/mitochond|organelle|cytoplasm|vacuole|ribosome|cell wall|cell membrane|chloroplast/) || (has(/\bcells?\b/) && has(/nucleus|membrane|plant cell|animal cell/))) {
      const focus = ORGANELLES.find((o) => low.includes(o)) || (low.includes('mitochond') ? 'mitochondria' : '');
      return { type: 'cell', kind: has(/plant|chloroplast|cell wall/) ? 'plant' : 'animal', focus };
    }
    if (has(/proton|neutron|electron|atomic number|bohr|electron shell|valence/) || (has(/\batoms?\b/) && ELEMENT_NAMES.some((n) => low.includes(n)))) {
      const i = ELEMENT_NAMES.findIndex((n) => new RegExp(`\\b${n}\\b`).test(low));
      if (i >= 0) return { type: 'atom', element: ELEMENTS[i] };
      if ((m = /(\d{1,2})\s*protons/.exec(low))) return { type: 'atom', protons: clamp(Number(m[1]), 1, 20) };
      return { type: 'atom', element: 'C' };
    }
    if (has(/\bmolecules?\b|chemical bond|covalent|ionic/)) {
      const w = Object.keys(MOLECULE_WORDS).find((k) => low.includes(k));
      return { type: 'molecule', formula: w ? MOLECULE_WORDS[w] : 'H2O' };
    }
    if (has(/\b(solid|liquid|gas)(es|s)?\b/) && has(/particle|state|matter|melt|freez|boil|molecule|phase/)) {
      const state = has(/\bgas(es)?\b|boil|vapou?r/) && !has(/solid/) ? 'gas' : has(/liquid|melt/) && !has(/\bsolid\b(?!.*melt)/) ? 'liquid' : has(/solid|freez/) ? 'solid' : 'liquid';
      return { type: 'matter', state };
    }
    if (has(/circuit|battery|bulb|voltage|resistor|ohm|switch/) || (has(/electric/) && has(/current|series|parallel/))) {
      return { type: 'circuit', kind: has(/parallel/) ? 'parallel' : 'series', bulbs: (m = /(\d)\s*bulbs/.exec(low)) ? clamp(Number(m[1]), 1, 3) : (has(/parallel|series/) ? 2 : 1), closed: !has(/open (circuit|switch)|switch is open|broken/) };
    }
    if (has(/magnet|magnetic|north pole|south pole/)) return { type: 'magnet' };
    if (has(/amplitude|wavelength|frequency|crest|trough|\bwaves?\b|hertz|vibrat/)) {
      return { type: 'wave', kind: has(/longitudinal|compression|sound/) ? 'longitudinal' : 'transverse', focus: has(/amplitude/) ? 'amplitude' : has(/wavelength/) ? 'wavelength' : has(/frequency|hertz/) ? 'frequency' : '' };
    }
    if (has(/kinetic|potential energy|pendulum|roller coaster|conservation of energy/)) return { type: 'energy', kind: has(/pendulum/) ? 'pendulum' : 'coaster' };
    if (has(/circular motion|centripetal|centrifugal|uniform circular|round (a |the )?(bend|curve|track|corner)|banked (curve|track|road)|merry-go-round/)) return { type: 'circular' };
    if (has(/\brockets?\b|lift-?off|\bthrust\b|third law|action.{0,24}reaction|equal and opposite/)) return { type: 'rocket' };
    if (has(/gravit|free fall|falling apple|apples? (fell|falls|falling|drop)|(fall|falls|falling|drops?) to (the )?(ground|earth)|9\.8\s*m/) && !/\d\s*(n|newtons?)\b/.test(low)) {
      return { type: 'gravity', kind: has(/orbit|moon|planet|satellite/) && !has(/apple/) ? 'orbit' : 'apple' };
    }
    if (has(/\bforces?\b|friction|newton|net force|push|pull|accelerat/)) {
      const arrows = [];
      const rn = /(\d+(?:\.\d+)?)\s*(?:n\b|newtons?)\s*(?:to the\s*)?(left|right|up|down|forward|backward)?/g;
      while ((m = rn.exec(low)) && arrows.length < 3) arrows.push({ dir: m[2] === 'left' || m[2] === 'backward' ? 'left' : m[2] === 'up' ? 'up' : m[2] === 'down' ? 'down' : 'right', size: Number(m[1]), label: `${m[1]} N` });
      if (arrows.length === 2 && arrows[0].dir === arrows[1].dir && !/same direction/.test(low)) arrows[1].dir = 'left';
      if (!arrows.length) {
        arrows.push({ dir: 'right', size: 10, label: has(/pull/) ? 'pull' : 'push' });
        if (has(/friction/)) arrows.push({ dir: 'left', size: 4, label: 'friction' });
        if (has(/gravity|weight/)) arrows.push({ dir: 'down', size: 8, label: 'gravity' });
      }
      return { type: 'forces', arrows, object: has(/\bcar\b/) ? 'car' : has(/\bball\b/) ? 'ball' : 'box' };
    }
    if (has(/crust|mantle|outer core|inner core|tectonic|earthquake|volcano|magma/)) {
      return { type: 'earthlayers', focus: has(/inner core/) ? 'inner core' : has(/outer core/) ? 'outer core' : has(/mantle|magma/) ? 'mantle' : has(/crust|plate/) ? 'crust' : '' };
    }
    if (has(/eclipse/)) return { type: 'space', kind: 'eclipse' };
    if (has(/season|tilt|axis/) && has(/earth|sun/)) return { type: 'space', kind: 'seasons' };
    if (has(/moon/) && has(/phase|full moon|new moon|crescent|gibbous/)) return { type: 'space', kind: 'moon' };
    if (has(/planet|solar system|orbit/) || PLANETS.slice(0, 2).concat(PLANETS.slice(3)).some((p) => new RegExp(`\\b${p}\\b`).test(low))) {
      return { type: 'space', kind: 'solar', focus: PLANETS.find((p) => new RegExp(`\\b${p}\\b`).test(low)) || '' };
    }
    return null;
  }

  // ======================================================================
  // A topic's own model, for steps that name nothing specific
  // ======================================================================
  // In Spanish or French the topic keeps its English name as titleEn; models are picked from that.
  const SUBJ = typeof module === 'object' && module.exports ? require('./subjects.js')
    : (typeof self !== 'undefined' && self.BoardsySubjects) || null;
  const familyOf = (subject, strand) => {
    const s = String(subject || '').toLowerCase();
    if (SUBJ) return s ? SUBJ.family(s, strand) : '';
    return s === 'math' || s === 'science' ? s : (/^(physics|chemistry|biology)$/.test(s) ? 'science' : '');
  };
  const english = (topic) => (topic && topic.titleEn ? Object.assign({}, topic, { title: topic.titleEn, strand: topic.strandEn || topic.strand }) : topic);
  function topicSpec(topic) {
    if (!topic) return { type: 'cards', terms: ['Pick a topic'] };
    topic = english(topic);
    // Physics, chemistry and biology use the science models; history, English
    // and the like ('other') get word cards, not a math or science model.
    const subject = familyOf(topic.subject, topic.strand);
    if (subject === 'other') return null;
    const T3 = (a, b, rule) => ({ type: 'triangles', a: { name: 'ABC', sides: a, angles: [] }, b: { name: 'DEF', sides: b, angles: [] }, rule });
    const mathRules = (has) => {
      if (has(/congruen|geometric theorem|prove.*(triang|geometr)|rigid (motion|transformation)|transformations? and congruence|construction/)) return T3([3, 4, 5], [3, 4, 5], 'congruent');
      if (has(/similar|dilat|scale drawing/)) return T3([3, 4, 5], [6, 8, 10], 'similar');
      if (has(/pythag/)) return { type: 'triangle', name: 'ABC', sides: [3, 4, 5], angles: [], squares: true, right: true };
      if (has(/right.triangle|sine|cosine|tangent ratio|trigonometr|law of (sines|cosines)|laws of sines/)) return { type: 'triangle', name: 'ABC', sides: [3, 4, 5], angles: [], squares: false, right: true };
      if (has(/triang/)) return { type: 'angles', kind: 'triangle', values: [50, 60, 70] };
      if (has(/\bangles?\b|parallel|transversal|perpendicular/)) return { type: 'angles', kind: 'parallel', values: [65] };
      if (has(/circle|circumference|radius|\barcs?\b|chord|ellipse/)) return { type: 'circle', r: 3, show: has(/area|sector/) ? 'area' : 'radius' };
      if (has(/volume|surface area|prism|cylinder|cone|sphere|solid|three-dimensional|3-d|\bnets?\b|cross-section/)) return { type: 'solid', shape: has(/cylinder/) ? 'cylinder' : has(/\bcones?\b/) ? 'cone' : has(/sphere/) ? 'sphere' : has(/pyramid/) ? 'pyramid' : 'prism', l: 4, w: 3, h: 2, r: 2 };
      if (has(/area|perimeter|rectangle|polygon|quadrilateral|two-dimensional/)) return { type: 'rect', w: 6, h: 4, show: has(/perimeter/) ? 'perimeter' : 'area' };
      if (has(/complex number|imaginary|polar|vector/)) return { type: 'points', points: [[3, 4]], line: false, origin: true };
      if (has(/coordinate|graphing points|distance|midpoint|partition a segment|quadrant/)) return { type: 'points', points: [[2, 3], [-3, 1], [-2, -2], [4, -1]], line: false };
      if (has(/hyperbola/)) return { type: 'graph', fn: '1/x', label: 'y = 1/x' };
      if (has(/quadratic|parabola|polynomial|zeros|end behavior|derivative|tangent line|limit|continuity|calculus|rate of change/)) return { type: 'graph', fn: 'x^2 - 4', label: 'y = x² - 4' };
      if (has(/exponential|logarithm|\blog\b/)) return { type: 'graph', fn: '2^x', label: 'y = 2^x' };
      if (has(/sine|cosine|periodic|trig/)) return { type: 'wave', kind: 'transverse', focus: 'amplitude' };
      if (has(/inequalit/)) return { type: 'numberline', points: [], shade: { from: 3, dir: 'right', closed: false } };
      if (has(/linear|slope|function|graph|systems? of|line of best fit|scatter|correlation|regression|proportional relationship/)) return { type: 'graph', fn: '2x + 1', label: 'y = 2x + 1' };
      if (has(/statistic|\bdata\b|mean|median|histogram|survey|sampl|variability|distribution|claims?/)) return { type: 'bars', values: [3, 5, 7, 7, 9], labels: [], mean: true };
      if (has(/exponent|scientific notation|square root|cube root|radical|greatest common|least common|prime/)) return { type: 'power', base: 2, exp: 3 };
      if (has(/convert .*units|measurement units|unit conver/)) return { type: 'ratio', a: 3, b: 2, labels: [] };
      if (has(/one-step|two-step|multi-step|equation|expression|formula|variable|polynomial|factor|complete the square/)) return { type: 'balance', left: '2x + 3', right: '11' };
      if (has(/percent|\btax\b|\btips?\b|interest/)) return { type: 'percent', value: 25 };
      if (has(/\bratios?\b|\brates?\b|proportion|unit conver|convert units/)) return { type: 'ratio', a: 3, b: 2, labels: [] };
      if (has(/fraction|decimal|mixed number/)) return { type: 'fraction', parts: [[3, 4]] };
      if (has(/probab|chance|independen|outcome|simulation|two-way table/)) return { type: 'probability', kind: has(/simulation/) ? 'coin' : 'dice' };
      if (has(/statistic|data|mean|median|mode|histogram|plot|survey|sampl|variab|distribution|populations?|claims?/)) return { type: 'bars', values: [3, 5, 7, 7, 9], labels: [], mean: true };
      if (has(/integer|negative|number line|absolute|rational|irrational|real number/)) return { type: 'numberline', points: [-3, 2] };
      if (has(/exponent|power|scientific notation|square root|cube root|radical/)) return { type: 'power', base: 2, exp: 3 };
      if (has(/sigma|summation|series|sequence|pattern/)) return { type: 'bars', values: [1, 2, 3, 4, 5], labels: [], mean: false };
      if (has(/matri/)) return { type: 'power', base: 3, exp: 2 };
      if (has(/place value|whole number|multipl|divi|factor|prime|addition|subtraction|operations|count|round|measure|units?/)) return { type: 'power', base: 3, exp: 2 };
      if (has(/geometr|shape|figure/)) return { type: 'solid', shape: 'prism', l: 4, w: 3, h: 2 };
      return null;
    };
    const sciRules = (has) => {
      if (has(/stellar|\bstars?\b|big bang/)) return { type: 'space', kind: 'solar', focus: '' };
      if (has(/rocket|space exploration|space travel|third law|action and reaction/)) return { type: 'rocket' };
      if (has(/gravit|free fall|falling objects/)) return { type: 'gravity', kind: has(/orbit|planet|satellite|universal|solar|circular|moon/) ? 'orbit' : 'apple' };
      if (has(/\bdna\b|\bgenes?\b|genetic|chromosome|protein|replication|biotech|crispr/) && !has(/inherit|mutation|traits/)) return { type: 'dna' };
      if (has(/natural selection|evolution|adaptation|speciation|common ancestry|phylogen|selective breeding|biodiversity|population/)) return { type: 'population', trait: has(/selective breeding/) ? 'chosen' : 'survive' };
      if (has(/engineering|design|prototype|constraint|trade-off|optimi|materials? (properties|selection)|properties of materials|devices?|subsystem/)) return { type: 'chain', items: ['define', 'design', 'build', 'test', 'improve'], loop: true };
      if (has(/punnett|heredit|inherit|mendel|traits?|mutation|variation|reproduction/)) return { type: 'punnett', p1: 'Bb', p2: 'Bb' };
      if (has(/\bdna\b|\bgenes?\b|genetic|chromosome|protein|replication|biotech|crispr/)) return { type: 'dna' };
      if (has(/photosynth|plants get/)) return { type: 'photosynthesis', focus: '' };
      if (has(/\bcells?\b|cellular|organelle|tissue|bacteri|microb|membrane|enzyme|mitosis|cell cycle/)) return { type: 'cell', kind: has(/plant/) ? 'plant' : 'animal', focus: '' };
      if (has(/human body|body systems?|\borgans?\b|homeostasis|anatomy|circulatory|respirat|digest|nervous|skelet|muscul|sensory|brain|feedback|excret|urinary/)) {
        const w = ORGAN_WORDS.find(([, re]) => has(re));
        const og = w ? { type: 'organ', organ: w[0], focus: '' } : { type: 'organ', organ: has(/sensory|senses|vision/) ? 'eye' : has(/nervous|feedback|homeostasis/) ? 'brain' : has(/digest/) ? 'intestine' : has(/excret|urinary/) ? 'kidney' : 'heart', focus: '' };
        return og;
      }
      if (has(/ecosystem|ecolog|food (chain|web)|habitat|trophic|energy flow|decomposer|cycling of matter/)) return { type: 'chain', items: ['sun', 'grass', 'rabbit', 'fox'] };
      if (has(/pendulum|periodic motion|oscillat|harmonic/)) return { type: 'energy', kind: 'pendulum' };
      if (has(/\batom|subatomic|element|periodic table|isotope|electron|nuclear|nucleus/)) return { type: 'atom', element: 'C' };
      if (has(/acid|\bbases?\b|\bph\b|titration|buffer/)) return { type: 'molecule', formula: 'HCl' };
      if (has(/chemical|chemistr|molecule|compound|reaction|bond|formula|stoichiometr|\bmole\b|equilibrium|organic|oxidation|enthalpy|thermochem|conservation of mass|\bkinetics\b/)) return { type: 'molecule', formula: has(/organic/) ? 'CH4' : 'H2O' };
      if (has(/states? of matter|phase change|particle|gas law|ideal gas|thermodynamic|density|mixture|solution|substance|matter|fluid|buoyan|pressure/)) return { type: 'matter', state: has(/gas law|ideal gas|thermodynamic/) ? 'gas' : has(/phase/) ? 'solid' : 'liquid' };
      if (has(/season|tilt/)) return { type: 'space', kind: 'seasons' };
      if (has(/\bmoon|eclipse|day and night/)) return { type: 'space', kind: 'moon' };
      if (has(/planet|solar|orbit|gravit|\bstars?\b|stellar|\bsun\b|universe|galax|big bang|cosmic|exoplanet|relativity|astronom/)) return { type: 'space', kind: 'solar', focus: '' };
      if (has(/water cycle|\bwater\b|weather|climate|global change|atmospher|ocean|precipit/)) return { type: 'watercycle', focus: '' };
      if (has(/earth|rock|plate|volcano|earthquake|erosion|geolog|mineral|hazard|tecton/)) return { type: 'earthlayers', focus: has(/plate|tecton|earthquake/) ? 'crust' : '' };
      if (has(/electric|circuit|current|charge|ohm|photoelectric|signal/)) return { type: 'circuit', kind: 'series', bulbs: has(/ohm/) ? 2 : 1, closed: true };
      if (has(/magnet|electromagnet|induction/)) return { type: 'magnet' };
      if (has(/sound/)) return { type: 'wave', kind: 'longitudinal', focus: '' };
      if (has(/wave|light|reflect|refract|electromagnetic/)) return { type: 'wave', kind: 'transverse', focus: '' };
      if (has(/energy|heat|thermal|work|power|machine/)) return { type: 'energy', kind: 'coaster' };
      if (has(/force|motion|speed|velocity|acceleration|newton|friction|momentum|collision|projectile|kinematic|torque|incline/)) return { type: 'forces', arrows: [{ dir: 'right', size: 10, label: 'push' }, { dir: 'left', size: 4, label: 'friction' }], object: 'box' };
      if (has(/plant|tree|flower|seed|living/)) return { type: 'plant' };
      if (has(/resource|pollution|human impact|sustainab/)) return { type: 'chain', items: ['sun', 'grass', 'rabbit', 'fox'] };
      return null;
    };
    // The topic's own title decides first; the unit's name only if the title says nothing.
    const run = (text) => {
      const low = String(text || '').toLowerCase(); const has = (re) => re.test(low);
      if (subject === 'science') return sciRules(has);
      if (subject === 'math') return mathRules(has);
      return mathRules(has) || sciRules(has);
    };
    return run(topic.title) || run(`${topic.title || ''} ${topic.strand || ''}`);
  }
  function cardsFor(text, topic) {
    const words = (String(text || '').toLowerCase().match(/[a-z]+/g) || []);
    const icons = uniq(words.filter((w) => ICONS[w])).slice(0, 3);
    const nums = (String(text || '').match(/-?\d+(?:\.\d+)?/g) || []).slice(0, 2);
    const terms = icons.length ? icons : [];
    nums.forEach((n) => { if (terms.length < 3) terms.push(n); });
    if (!terms.length) terms.push(String((topic && topic.title) || 'Today').split(/\s+/).slice(0, 3).join(' '));
    return { type: 'cards', terms };
  }

  // The model for where a lesson is now.
  //   ctx = { lesson, step (-1 = hook, beats.length = check), topic, answer }
  function specFor(ctx) {
    const L = ctx && ctx.lesson;
    const topic = english(ctx && ctx.topic);
    const topicText = topic ? `${topic.title || ''} ${topic.strand || ''}` : '';
    const key = (s, from) => Object.assign({ key: `${s.type}:${JSON.stringify(s)}`, from }, s);
    // History, English and the like: no math or science model read from words
    // (a "force" in a history lesson isn't a physics force).
    const wordy = topic && familyOf(topic.subject, topic.strand) === 'other';
    const fromText = (raw, tt) => (wordy ? null : fromTextAny(raw, tt));
    if (ctx && ctx.answer && ctx.answer.a) {
      // A question answered with a demonstration: the step's own model, if it fits
      // what that step and the question say; otherwise one read from their words.
      const A = ctx.answer;
      const steps = Array.isArray(A.steps) ? A.steps : [];
      const qText = `${A.q || ''} ${A.about || ''}`;
      const at = Number.isFinite(A.step) ? A.step : -1;
      for (let st = Math.min(at, steps.length - 1); st >= 0; st -= 1) {
        const b = steps[st] || {};
        const words = `${b.board || ''} . ${b.say || ''}`;
        if (b.model) { const s = sanitize(b.model); if (s && relevant(s, `${words} ${qText}`)) return key(s, `answer:${st}`); }
        const s = fromTextAny(words, qText); if (s) return key(s, `answer:${st}`);
      }
      const first = steps[0] && steps[0].model ? sanitize(steps[0].model) : null;
      if (at < 0 && first && relevant(first, `${A.a} ${steps[0].board || ''} ${steps[0].say || ''} ${qText}`)) return key(first, 'answer');
      const s = fromText(`${A.a} . ${qText}`, topicText); if (s) return key(s, 'answer');
    }
    if (!L) return key(topicSpec(topic) || cardsFor('', topic), 'topic');
    const beats = Array.isArray(L.beats) ? L.beats : [];
    const n = beats.length;
    const step = Math.min(Number.isFinite(ctx.step) ? ctx.step : -1, n);
    const texts = (st) => {
      if (st < 0) return [L.hook];
      if (st < n) return [beats[st] && beats[st].board, beats[st] && beats[st].say];
      const c = L.check || {};
      return [c.q, Array.isArray(c.choices) ? c.choices.join(', ') : '', c.reveal];
    };
    // This step first; then the step before it (so a worked example keeps its
    // picture through the explanation that follows); then the topic.
    for (let st = step; st >= -1; st -= 1) {
      const b = st >= 0 && st < n ? beats[st] : null;
      const words = texts(st).filter(Boolean).join(' . ');
      if (b && b.model) {
        const s = sanitize(b.model);
        if (s && relevant(s, `${words} ${topicText}`)) return key(s, `ai:${st}`);
      }
      const s = fromText(words, topicText);
      if (s) return key(s, `text:${st}`);
      if (st === step && st >= 0) {
        // Nothing in this step: an earlier step's model counts only if it is
        // the same idea (the topic's model otherwise).
        const t = topicSpec(topic);
        if (t) return key(t, 'topic');
      }
    }
    const t = topicSpec(topic);
    if (t) return key(t, 'topic');
    return key(cardsFor(texts(step).filter(Boolean).join(' '), topic), 'cards');
  }

  // ======================================================================
  // Building the 3D group for a spec
  // ======================================================================
  const COL = { blue: 0x2563eb, orange: 0xf59e0b, green: 0x16a34a, pink: 0xdb2777, purple: 0x7c3aed, red: 0xdc2626, teal: 0x0d9488, sky: 0x38bdf8, ink: 0x0f1e35, grey: 0x94a3b8, white: 0xffffff, yellow: 0xfacc15 };
  const SIDE = [COL.blue, COL.orange, COL.green];

  function kit(THREE, mat, g) {
    const add = (geo, color, x, y, z, extra) => { const m = new THREE.Mesh(geo, mat(color, extra)); m.position.set(x || 0, y || 0, z || 0); g.add(m); return m; };
    const seg = (a, b, color, r, parent) => {
      const A = new THREE.Vector3(a[0], a[1], a[2] || 0); const B = new THREE.Vector3(b[0], b[1], b[2] || 0);
      const len = A.distanceTo(B) || 0.0001;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r || 0.03, r || 0.03, len, 10), mat(color));
      m.position.copy(A).add(B).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
      (parent || g).add(m); return m;
    };
    const arrow = (a, b, color, r, parent) => {
      const A = new THREE.Vector3(a[0], a[1], a[2] || 0); const B = new THREE.Vector3(b[0], b[1], b[2] || 0);
      const dir = B.clone().sub(A); const len = dir.length(); if (len < 1e-4) return null;
      const head = Math.min(0.22, len * 0.4);
      const grp = new THREE.Group();
      const shaft = A.clone().add(dir.clone().multiplyScalar((len - head) / len));
      seg([A.x, A.y, A.z], [shaft.x, shaft.y, shaft.z], color, r || 0.035, grp);
      const cone = new THREE.Mesh(new THREE.ConeGeometry((r || 0.035) * 2.6, head, 14), mat(color));
      cone.position.copy(shaft).add(dir.clone().normalize().multiplyScalar(head / 2));
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      grp.add(cone); (parent || g).add(grp); return grp;
    };
    const tube = (pts, color, r, parent) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2] || 0))), Math.max(16, pts.length * 3), r || 0.04, 8, false), mat(color)); (parent || g).add(m); return m; };
    // A text label that always faces the class.
    const label = (text, opts) => {
      text = say(text);
      const o = Object.assign({ color: '#0f1e35', bg: 'rgba(255,255,255,0.92)', size: 0.28, bold: 800 }, opts || {});
      const c = document.createElement('canvas'); const LH = 96; c.height = LH; c.width = 64;
      const x = c.getContext && c.getContext('2d');
      let lines = [String(text)];
      if (x) {
        const font = `${o.bold} 64px Inter, system-ui, sans-serif`;
        x.font = font;
        const wide = (s) => (x.measureText ? x.measureText(s).width : 40 * s.length);
        // Long captions break into two lines so they stay on screen.
        if (((wide(lines[0]) + 36) / LH * o.size > 2.3 || wide(lines[0]) > 960) && / /.test(lines[0])) {
          const words = lines[0].split(' '); let best = null;
          for (let i = 1; i < words.length; i += 1) { const a = words.slice(0, i).join(' '); const b = words.slice(i).join(' '); const m = Math.max(wide(a), wide(b)); if (!best || m < best[0]) best = [m, a, b]; }
          lines = [best[1].replace(/\s*·$/, ''), best[2].replace(/^·\s*/, '')];
        }
        const w = Math.ceil(Math.max(...lines.map(wide)) + 36);
        const fit = Math.min(1, 1000 / w); // a line too long for the canvas gets a smaller font
        c.width = Math.min(1024, Math.max(64, w)); c.height = LH * lines.length;
        const y = c.getContext('2d');
        if (o.bg && y.fillRect) { y.fillStyle = o.bg; roundRect(y, 0, 0, c.width, c.height, 26); y.fill && y.fill(); }
        y.font = `${o.bold} ${Math.floor(64 * fit)}px Inter, system-ui, sans-serif`; y.fillStyle = o.color; y.textAlign = 'center'; y.textBaseline = 'middle';
        lines.forEach((ln, i) => y.fillText(ln, c.width / 2, LH * i + LH / 2 + 3));
      }
      const tex = new THREE.CanvasTexture(c); tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
      sp.renderOrder = 10;
      sp.scale.set(o.size * (c.width / LH), o.size * lines.length, 1);
      if (o.at) sp.position.set(o.at[0], o.at[1], o.at[2] || 0);
      (o.parent || g).add(sp);
      return sp;
    };
    return { add, seg, arrow, tube, label };
  }
  function roundRect(x, X, Y, W, H, r) {
    if (!x.beginPath) return;
    x.beginPath(); x.moveTo(X + r, Y); x.lineTo(X + W - r, Y); x.quadraticCurveTo(X + W, Y, X + W, Y + r); x.lineTo(X + W, Y + H - r);
    x.quadraticCurveTo(X + W, Y + H, X + W - r, Y + H); x.lineTo(X + r, Y + H); x.quadraticCurveTo(X, Y + H, X, Y + H - r); x.lineTo(X, Y + r); x.quadraticCurveTo(X, Y, X + r, Y); x.closePath();
  }
  const fmt = (v) => (Math.round(v * 100) / 100).toString();
  const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
  // A loop that holds, moves, holds, moves back: 0..1 over `len` seconds.
  const pingpong = (t, len) => { const p = (t % len) / len; if (p < 0.25) return 0; if (p < 0.5) return ease((p - 0.25) / 0.25); if (p < 0.75) return 1; return 1 - ease((p - 0.75) / 0.25); };

  // Triangle corners from side lengths [AB, BC, AC], fitted to `size`.
  function corners(sides, size) {
    let [c, a, b] = sides; // AB = c, BC = a, AC = b
    if (!(a + b > c && a + c > b && b + c > a)) { c = 3; a = 4; b = 5; }
    const A = [0, 0]; const B = [c, 0];
    const cx = (b * b + c * c - a * a) / (2 * c); const cy = Math.sqrt(Math.max(0, b * b - cx * cx));
    const C = [cx, cy];
    const xs = [A[0], B[0], C[0]]; const ys = [A[1], B[1], C[1]];
    const w = Math.max(...xs) - Math.min(...xs); const h = Math.max(...ys) - Math.min(...ys);
    const k = size / Math.max(w, h);
    const ox = (Math.max(...xs) + Math.min(...xs)) / 2; const oy = (Math.max(...ys) + Math.min(...ys)) / 2;
    return [A, B, C].map((p) => [(p[0] - ox) * k, (p[1] - oy) * k]);
  }
  const angleAt = (P, Q, R) => { const u = [Q[0] - P[0], Q[1] - P[1]]; const v = [R[0] - P[0], R[1] - P[1]]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v))))); };

  const B = {};

  B.graph = (THREE, mat, spec) => {
    let fn; try { fn = parseFn(spec.fn); } catch (_) { fn = (x) => x; }
    const m = { fn, label: spec.label || `y = ${spec.fn}` };
    const root = new THREE.Group(); const g = new THREE.Group(); g.position.y = 0.2; root.add(g);
    const { add, label } = kit(THREE, mat, g);
    const HALF = 1.1; const XMAX = 5; const sx = HALF / XMAX;
    let big = 0;
    for (let x = -3; x <= 3; x += 0.5) { const v = Math.abs(m.fn(x)); if (Number.isFinite(v)) big = Math.max(big, v); }
    const YMAX = [5, 10, 20, 25, 50, 100].find((n) => n >= big * 0.9) || 100;
    const sy = HALF / YMAX;
    add(new THREE.BoxGeometry(HALF * 2.2, 0.03, 0.03), COL.ink);
    add(new THREE.BoxGeometry(0.03, HALF * 2.2, 0.03), COL.ink);
    for (let k = -XMAX; k <= XMAX; k += 1) if (k) add(new THREE.BoxGeometry(0.01, HALF * 2, 0.01), 0xcbd5e1, k * sx, 0, -0.02);
    for (let k = -5; k <= 5; k += 1) if (k) add(new THREE.BoxGeometry(HALF * 2, 0.01, 0.01), 0xcbd5e1, 0, k * (YMAX / 5) * sy, -0.02);
    add(new THREE.PlaneGeometry(HALF * 2.1, HALF * 2.1), COL.white, 0, 0, -0.04);
    const inWin = (y) => Number.isFinite(y) && Math.abs(y) <= YMAX * 1.02;
    let run = [];
    const flush = () => { if (run.length > 1) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run), Math.max(8, run.length * 2), 0.04, 8, false), mat(COL.blue))); run = []; };
    for (let x = -XMAX; x <= XMAX + 1e-9; x += 0.1) { const y = m.fn(x); if (inWin(y)) run.push(new THREE.Vector3(x * sx, y * sy, 0.04)); else flush(); }
    flush();
    const y0 = m.fn(0);
    if (inWin(y0)) add(new THREE.SphereGeometry(0.075, 16, 12), COL.green, 0, y0 * sy, 0.06);
    const dot = add(new THREE.SphereGeometry(0.09, 16, 12), COL.orange, 0, 0, 0.07);
    label(m.label.replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/\*/g, '·'), { at: [0, HALF + 0.3, 0.05], color: '#1d4ed8', size: 0.32 });
    return { group: root, sway: true, update(t) { const x = Math.sin(t * 0.5) * XMAX * 0.9; const y = m.fn(x); dot.visible = inWin(y); if (dot.visible) dot.position.set(x * sx, y * sy, 0.07); } };
  };

  // One triangle: filled face, coloured sides, vertex letters, side lengths.
  function triangleMesh(THREE, mat, P, opts) {
    const grp = new THREE.Group();
    const k = kit(THREE, mat, grp);
    const sh = new THREE.Shape(); sh.moveTo(P[0][0], P[0][1]); sh.lineTo(P[1][0], P[1][1]); sh.lineTo(P[2][0], P[2][1]); sh.lineTo(P[0][0], P[0][1]);
    const face = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false }), mat(opts.fill, { transparent: true, opacity: opts.opacity == null ? 0.85 : opts.opacity }));
    face.position.z = -0.03; grp.add(face);
    const sides = [[0, 1], [1, 2], [0, 2]];
    sides.forEach(([i, j], s) => {
      k.seg([P[i][0], P[i][1], 0.05], [P[j][0], P[j][1], 0.05], opts.sideColors ? opts.sideColors[s] : COL.ink, 0.032);
      if (opts.ticks) {
        // Tick marks: 1, 2 or 3 short bars across the middle of each side, so matching sides read the same.
        const mx = (P[i][0] + P[j][0]) / 2; const my = (P[i][1] + P[j][1]) / 2;
        const dx = P[j][0] - P[i][0]; const dy = P[j][1] - P[i][1]; const L = Math.hypot(dx, dy) || 1;
        const ux = dx / L; const uy = dy / L; const nx = -uy; const ny = ux;
        for (let q = 0; q <= s; q += 1) {
          const off = (q - s / 2) * 0.07;
          k.seg([mx + ux * off - nx * 0.07, my + uy * off - ny * 0.07, 0.06], [mx + ux * off + nx * 0.07, my + uy * off + ny * 0.07, 0.06], opts.sideColors ? opts.sideColors[s] : COL.ink, 0.014);
        }
      }
    });
    const cx = (P[0][0] + P[1][0] + P[2][0]) / 3; const cy = (P[0][1] + P[1][1] + P[2][1]) / 3;
    if (opts.names) {
      opts.names.split('').forEach((ch, i) => {
        const dx = P[i][0] - cx; const dy = P[i][1] - cy; const L = Math.hypot(dx, dy) || 1;
        k.label(ch, { at: [P[i][0] + (dx / L) * 0.2, P[i][1] + (dy / L) * 0.2, 0.1], size: 0.2, bg: null, color: '#ffffff' });
      });
    }
    if (opts.lengths) {
      sides.forEach(([i, j], s) => {
        const mx = (P[i][0] + P[j][0]) / 2; const my = (P[i][1] + P[j][1]) / 2;
        const dx = mx - cx; const dy = my - cy; const L = Math.hypot(dx, dy) || 1;
        k.label(fmt(opts.lengths[s]), { at: [mx + (dx / L) * 0.2, my + (dy / L) * 0.2, 0.1], size: 0.19, color: '#' + (opts.sideColors ? opts.sideColors[s] : COL.ink).toString(16).padStart(6, '0') });
      });
    }
    return grp;
  }

  B.triangles = (THREE, mat, spec) => {
    const g = new THREE.Group(); const { label } = kit(THREE, mat, g);
    const sa = spec.a.sides.length === 3 ? spec.a.sides : [3, 4, 5];
    const sb = spec.b.sides.length === 3 ? spec.b.sides : sa;
    const similar = spec.rule === 'similar';
    const scaleB = similar ? clamp(sb[0] / sa[0], 0.4, 2.5) : 1;
    const base = 1.0;
    const PA = corners(sa, base); const PB = corners(sa, base * (similar ? Math.min(1.25, scaleB) : 1));
    const t1 = triangleMesh(THREE, mat, PA, { fill: 0x1e3a8a, sideColors: SIDE, ticks: true, names: spec.a.name || 'ABC', lengths: sa });
    const t2 = triangleMesh(THREE, mat, PB, { fill: 0x7c2d12, opacity: 0.7, sideColors: SIDE, ticks: true, names: spec.b.name || 'DEF', lengths: sb });
    t1.position.set(-0.68, -0.05, 0); t2.position.set(0.72, -0.05, 0.12);
    g.add(t1, t2);
    const rule = { sss: 'SSS: all 3 sides match', sas: 'SAS: 2 sides and the angle between', asa: 'ASA: 2 angles and the side between', aas: 'AAS: 2 angles and a side', hl: 'HL: hypotenuse and a leg', similar: `Similar: scale × ${fmt(scaleB)}`, congruent: 'Congruent: same size, same shape' }[spec.rule] || 'Congruent';
    label(`${spec.a.name || 'ABC'} ${similar ? '~' : '≅'} ${spec.b.name || 'DEF'}`, { at: [0, 0.95, 0.1], size: 0.3, color: '#1d4ed8' });
    label(rule, { at: [0, -0.98, 0.1], size: 0.19 });
    // The second triangle slides over the first to show they match, then back.
    return { group: g, sway: true, update(t) { const p = pingpong(t, 7); t2.position.set(0.72 - 1.4 * p, -0.05, 0.12); t2.scale.setScalar(similar ? 1 - (1 - 1 / Math.min(1.25, scaleB)) * p : 1); } };
  };

  B.triangle = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    let s = spec.sides && spec.sides.length === 3 ? spec.sides : [3, 4, 5];
    if (spec.squares) s = [s[0], s[1], s[2]].sort((a, b) => a - b);
    // For squares on the sides, legs on the axes: AB = leg 1 on x, AC = hyp, BC = leg 2.
    const P = spec.squares ? (() => { const sc = 1.0 / Math.max(s[0], s[1]); return [[-0.5, -0.35], [-0.5 + s[1] * sc, -0.35], [-0.5, -0.35 + s[0] * sc]]; })() : corners(s, 1.5);
    const lengths = spec.squares ? [s[1], Math.hypot(s[0], s[1]), s[0]] : s;
    g.add(triangleMesh(THREE, mat, P, { fill: 0xfbbf24, opacity: 0.95, sideColors: SIDE, names: spec.name || 'ABC', lengths: spec.squares ? null : lengths }));
    if (spec.squares) {
      const sq = (a, b, color, text) => {
        const dx = b[0] - a[0]; const dy = b[1] - a[1]; const L = Math.hypot(dx, dy);
        // Square on the outside of side a->b.
        const nx = dy / L; const ny = -dx / L;
        const shp = new THREE.Shape(); shp.moveTo(a[0], a[1]); shp.lineTo(b[0], b[1]); shp.lineTo(b[0] + nx * L, b[1] + ny * L); shp.lineTo(a[0] + nx * L, a[1] + ny * L); shp.lineTo(a[0], a[1]);
        const m = new THREE.Mesh(new THREE.ShapeGeometry(shp), mat(color, { transparent: true, opacity: 0.8, side: THREE.DoubleSide })); m.position.z = -0.02; g.add(m);
        k.label(text, { at: [(a[0] + b[0]) / 2 + nx * L / 2, (a[1] + b[1]) / 2 + ny * L / 2, 0.1], size: 0.2 });
      };
      sq(P[0], P[1], SIDE[0], `${fmt(s[1])}² = ${fmt(s[1] * s[1])}`);
      sq(P[2], P[0], SIDE[2], `${fmt(s[0])}² = ${fmt(s[0] * s[0])}`);
      sq(P[1], P[2], SIDE[1], `${fmt(lengths[1])}² = ${fmt(lengths[1] * lengths[1])}`);
      g.scale.setScalar(0.62); g.position.set(-0.05, -0.05, 0);
    }
    return { group: g, sway: true, update: null };
  };

  B.angles = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const arc = (cx, cy, a0, a1, r, color, text) => {
      const pts = []; for (let i = 0; i <= 24; i += 1) { const a = a0 + (a1 - a0) * (i / 24); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.06]); }
      k.tube(pts, color, 0.022);
      const sh = new THREE.Shape(); sh.moveTo(cx, cy); pts.forEach((p) => sh.lineTo(p[0], p[1])); sh.lineTo(cx, cy);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mat(color, { transparent: true, opacity: 0.35, side: THREE.DoubleSide })); m.position.z = 0.03; g.add(m);
      if (text) { const am = (a0 + a1) / 2; k.label(text, { at: [cx + Math.cos(am) * (r + 0.2), cy + Math.sin(am) * (r + 0.2), 0.1], size: 0.18, color: '#' + color.toString(16).padStart(6, '0') }); }
    };
    let update = null;
    if (spec.kind === 'parallel') {
      const a = (spec.values[0] || 65) * Math.PI / 180;
      k.seg([-1.2, 0.45], [1.2, 0.45], COL.ink, 0.03); k.seg([-1.2, -0.45], [1.2, -0.45], COL.ink, 0.03);
      const dx = 0.45 / Math.tan(a);
      k.seg([-dx * 2.4, -1.08], [dx * 2.4, 1.08], COL.purple, 0.03);
      k.label('∥', { at: [1.05, 0.62, 0.1], size: 0.18, bg: null, color: '#0f1e35' });
      const deg = Math.round(spec.values[0] || 65);
      arc(dx, 0.45, 0, a, 0.28, COL.orange, `${deg}°`);
      arc(-dx, -0.45, 0, a, 0.28, COL.orange, `${deg}°`);
      arc(dx, 0.45, a, Math.PI, 0.2, COL.sky, `${180 - deg}°`);
      k.label('corresponding angles match', { at: [0, -0.98, 0.1], size: 0.17 });
    } else if (spec.kind === 'triangle') {
      const v = spec.values.slice(0, 3);
      const A = v[0] * Math.PI / 180; const Bv = v[1] * Math.PI / 180;
      const c = 1.8; const P0 = [-0.9, -0.55]; const P1 = [0.9, -0.55];
      const t = Math.sin(Bv) * c / Math.sin(Math.PI - A - Bv);
      const P2 = [P0[0] + Math.cos(A) * t, P0[1] + Math.sin(A) * t];
      const ymax = Math.max(P2[1], 0.6); const sc = Math.min(1, 1.25 / (ymax + 0.55));
      const P = [P0, P1, P2].map((p) => [p[0] * sc, (p[1] + 0.55) * sc - 0.6]);
      g.add(triangleMesh(THREE, mat, P, { fill: 0xfde68a, opacity: 0.9 }));
      const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
      arc(P[0][0], P[0][1], 0, ang(P[0], P[2]), 0.22, COL.blue, `${fmt(v[0])}°`);
      arc(P[1][0], P[1][1], ang(P[1], P[2]), Math.PI, 0.22, COL.green, `${fmt(v[1])}°`);
      const a2 = ang(P[2], P[0]); const b2 = ang(P[2], P[1]);
      arc(P[2][0], P[2][1], Math.min(a2, b2), Math.max(a2, b2), 0.2, COL.pink, `${fmt(v[2])}°`);
      k.label(`${v.map(fmt).join(' + ')} = ${fmt(v[0] + v[1] + v[2])}°`, { at: [0, 0.98, 0.1], size: 0.2 });
    } else {
      const v = spec.values;
      let a0 = 0;
      k.seg([-1.1, -0.3], [1.1, -0.3], COL.ink, 0.03);
      v.slice(0, 3).forEach((d, i) => {
        const a1 = a0 + d * Math.PI / 180;
        k.seg([0, -0.3], [Math.cos(a1) * 1.0, -0.3 + Math.sin(a1) * 1.0], COL.ink, 0.025);
        arc(0, -0.3, a0, a1, 0.3 + i * 0.06, [COL.blue, COL.orange, COL.green][i], `${fmt(d)}°`);
        a0 = a1;
      });
      const total = v.reduce((s, d) => s + d, 0);
      k.label(`${v.map(fmt).join(' + ')} = ${fmt(total)}°`, { at: [0, 0.95, 0.1], size: 0.2 });
      update = null;
    }
    return { group: g, sway: true, update };
  };

  B.fraction = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const parts = spec.parts.slice(0, 3);
    const n = parts.length; const R = n === 1 ? 0.72 : n === 2 ? 0.5 : 0.36;
    const cols = [COL.orange, COL.blue, COL.green];
    const slices = [];
    parts.forEach(([num0, den], idx) => {
      const pies = Math.max(1, Math.ceil(num0 / den));
      const x0 = (idx - (n - 1) / 2) * (R * 2.4);
      for (let p = 0; p < Math.min(pies, 3); p += 1) {
        const pg = new THREE.Group(); pg.position.set(x0 + (pies > 1 ? (p - (Math.min(pies, 3) - 1) / 2) * R * 0.7 : 0), -0.05 - p * 0.05, p * 0.12); pg.rotation.x = 1.15; g.add(pg);
        for (let s = 0; s < den; s += 1) {
          const filled = p * den + s < num0;
          const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.16, 32, 1, false, (s * 2 * Math.PI) / den + 0.01, (2 * Math.PI) / den - 0.02), mat(filled ? cols[idx] : 0xe2e8f0));
          m.position.y = filled ? 0.03 : 0; pg.add(m);
          if (filled) slices.push({ m, phase: s * 0.4 + idx });
        }
      }
      k.label(`${num0}/${den}`, { at: [x0, R + 0.35, 0.2], size: 0.3, color: '#' + cols[idx].toString(16).padStart(6, '0') });
    });
    if (n === 2 && /\+/.test(spec.op || '')) k.label('+', { at: [0, 0, 0.3], size: 0.3, bg: null });
    return { group: g, sway: false, update(t) { slices.forEach(({ m, phase }) => { m.position.y = 0.03 + Math.max(0, Math.sin(t * 1.4 - phase)) * 0.06; }); } };
  };

  B.percent = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const v = Math.round(spec.value); const cells = [];
    for (let i = 0; i < 100; i += 1) {
      const r = Math.floor(i / 10); const c = i % 10;
      const on = i < v;
      const m = k.add(new THREE.BoxGeometry(0.15, 0.15, on ? 0.1 : 0.04), on ? COL.green : 0xe2e8f0, (c - 4.5) * 0.17, (4.5 - r) * 0.17 - 0.1, on ? 0.03 : 0);
      if (on) cells.push({ m, i });
    }
    k.label(`${fmt(spec.value)}% = ${fmt(spec.value)} out of 100`, { at: [0, 0.98, 0.1], size: 0.22 });
    return { group: g, sway: true, update(t) { const lit = (t * 30) % 130; cells.forEach(({ m, i }) => { m.scale.z = i < lit ? 1 : 0.4; }); } };
  };

  B.balance = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const L = linearOf(spec.left) || { a: 1, b: 0 }; const R = linearOf(spec.right) || { a: 0, b: 0 };
    k.add(new THREE.ConeGeometry(0.22, 0.5, 4), 0x475569, 0, -0.75, 0);
    k.add(new THREE.BoxGeometry(0.9, 0.06, 0.4), 0x334155, 0, -1.0, 0);
    const beam = new THREE.Group(); beam.position.y = -0.48; g.add(beam);
    const kb = kit(THREE, mat, beam);
    kb.add(new THREE.BoxGeometry(2.3, 0.06, 0.08), 0x64748b, 0, 0, 0);
    const pan = (x, side) => {
      const p = new THREE.Group(); p.position.set(x, 0, 0); beam.add(p);
      const kp = kit(THREE, mat, p);
      kp.seg([0, 0], [0, -0.05], 0x64748b, 0.01);
      kp.add(new THREE.CylinderGeometry(0.5, 0.42, 0.06, 28), 0xcbd5e1, 0, -0.04, 0);
      // x boxes (purple) and unit blocks (orange); a red block means minus one.
      const items = [];
      const ax = Math.abs(Math.round(side.a)); const bx = Math.round(side.b);
      for (let i = 0; i < Math.min(ax, 4); i += 1) items.push({ kind: 'x', neg: side.a < 0 });
      for (let i = 0; i < Math.min(Math.abs(bx), 12); i += 1) items.push({ kind: '1', neg: bx < 0 });
      items.forEach((it, i) => {
        const col = i % 4; const row = Math.floor(i / 4);
        if (it.kind === 'x') {
          const m = kp.add(new THREE.BoxGeometry(0.2, 0.24, 0.2), it.neg ? COL.red : COL.purple, (col - 1.5) * 0.22, 0.1 + row * 0.26, 0);
          kp.label(it.neg ? '−x' : 'x', { at: [m.position.x, m.position.y, 0.14], size: 0.14, bg: null, color: '#ffffff' });
        } else {
          kp.add(new THREE.BoxGeometry(0.15, 0.15, 0.15), it.neg ? COL.red : COL.orange, (col - 1.5) * 0.2, 0.06 + row * 0.17, 0.12 - (row % 2) * 0.1);
        }
      });
      if (Math.abs(bx) > 12 || ax > 4) kp.label(spec[x < 0 ? 'left' : 'right'], { at: [0, 0.75, 0.1], size: 0.18 });
      return p;
    };
    const pl = pan(-0.85, L); const pr = pan(0.85, R);
    const sol = L.a !== R.a ? (R.b - L.b) / (L.a - R.a) : null;
    k.label(`${spec.left} = ${spec.right}`, { at: [0, 0.82, 0.1], size: 0.28, color: '#1d4ed8' });
    if (sol != null && Number.isFinite(sol)) k.label(`keep it balanced → x = ${fmt(sol)}`, { at: [0, 0.48, 0.1], size: 0.17 });
    return { group: g, sway: false, update(t) { const a = Math.sin(t * 1.3) * 0.03; beam.rotation.z = a; pl.rotation.z = -a; pr.rotation.z = -a; } };
  };

  B.numberline = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const vals = (spec.points || []).concat(spec.hop || []).concat(spec.shade ? [spec.shade.from] : []);
    const big = Math.max(5, ...vals.map((v) => Math.abs(v) + 1));
    const span = big <= 10 ? 10 : Math.ceil(big / 5) * 5;
    const step = span <= 10 ? 1 : span <= 25 ? 5 : 10;
    const sx = 1.15 / span;
    k.add(new THREE.BoxGeometry(2.5, 0.05, 0.05), COL.ink);
    k.add(new THREE.ConeGeometry(0.06, 0.14, 12), COL.ink, 1.28, 0, 0).rotation.z = -Math.PI / 2;
    k.add(new THREE.ConeGeometry(0.06, 0.14, 12), COL.ink, -1.28, 0, 0).rotation.z = Math.PI / 2;
    for (let v = -span; v <= span; v += step) {
      k.add(new THREE.BoxGeometry(0.02, v ? 0.14 : 0.26, 0.02), v < 0 ? COL.red : v > 0 ? COL.blue : COL.ink, v * sx, 0, 0);
      if (v % (step * (span > 10 ? 1 : 2)) === 0) k.label(String(v), { at: [v * sx, -0.22, 0.05], size: 0.13, bg: null, color: '#ffffff' });
    }
    (spec.points || []).forEach((v, i) => { k.add(new THREE.SphereGeometry(0.07, 16, 12), [COL.orange, COL.green, COL.pink, COL.purple][i % 4], v * sx, 0, 0.04); k.label(fmt(v), { at: [v * sx, 0.34, 0.05], size: 0.15 }); });
    let update = null;
    if (spec.shade) {
      const f = spec.shade.from * sx; const end = spec.shade.dir === 'left' ? -1.25 : 1.25;
      const len = Math.abs(end - f);
      k.add(new THREE.BoxGeometry(len, 0.08, 0.08), COL.green, (f + end) / 2, 0.1, 0.02);
      k.add(new THREE.TorusGeometry(0.07, 0.022, 8, 24), COL.green, f, 0.1, 0.05);
      if (spec.shade.closed) k.add(new THREE.SphereGeometry(0.065, 14, 10), COL.green, f, 0.1, 0.05);
      k.label(`x ${spec.shade.dir === 'left' ? (spec.shade.closed ? '≤' : '<') : (spec.shade.closed ? '≥' : '>')} ${fmt(spec.shade.from)}`, { at: [0, 0.7, 0.05], size: 0.26, color: '#15803d' });
    }
    if (spec.hop) {
      const [a, b] = spec.hop;
      const ball = k.add(new THREE.SphereGeometry(0.09, 16, 12), COL.orange, a * sx, 0.1, 0.06);
      const pts = []; for (let i = 0; i <= 20; i += 1) { const x = a + (b - a) * (i / 20); pts.push([x * sx, 0.1 + Math.sin(Math.PI * i / 20) * 0.45, 0.02]); }
      k.tube(pts, COL.orange, 0.012);
      k.label(`${fmt(a)} ${b - a >= 0 ? '+' : '−'} ${fmt(Math.abs(b - a))} = ${fmt(b)}`, { at: [0, 0.82, 0.05], size: 0.24 });
      update = (t) => { const p = pingpong(t, 5); const x = a + (b - a) * p; ball.position.set(x * sx, 0.1 + Math.sin(Math.PI * p) * 0.45, 0.06); };
    }
    return { group: g, sway: true, update };
  };

  B.points = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const big = Math.max(5, ...spec.points.flat().map((v) => Math.abs(v) + 1));
    const span = big <= 6 ? 6 : Math.ceil(big / 5) * 5;
    const s = 1.05 / span;
    k.add(new THREE.PlaneGeometry(2.25, 2.25), COL.white, 0, 0, -0.04);
    k.add(new THREE.BoxGeometry(2.3, 0.03, 0.03), COL.ink); k.add(new THREE.BoxGeometry(0.03, 2.3, 0.03), COL.ink);
    const st = span <= 6 ? 1 : 5;
    for (let v = -span; v <= span; v += st) if (v) { k.add(new THREE.BoxGeometry(0.008, 2.1, 0.008), 0xcbd5e1, v * s, 0, -0.02); k.add(new THREE.BoxGeometry(2.1, 0.008, 0.008), 0xcbd5e1, 0, v * s, -0.02); }
    const dots = [];
    spec.points.forEach(([x, y], i) => {
      const c = [COL.orange, COL.blue, COL.green, COL.pink, COL.purple, COL.red][i % 6];
      dots.push(k.add(new THREE.SphereGeometry(0.08, 16, 12), c, x * s, y * s, 0.06));
      if (spec.origin) { k.arrow([0, 0, 0.04], [x * s, y * s, 0.04], c, 0.02); k.label(`length ${fmt(Math.hypot(x, y))}`, { at: [x * s / 2 + 0.3, y * s / 2 - 0.05, 0.1], size: 0.13 }); }
      k.label(`(${fmt(x)}, ${fmt(y)})`, { at: [x * s, y * s + 0.2, 0.1], size: 0.14 });
    });
    if (spec.line && spec.points.length >= 2) {
      const [p, q] = spec.points; const dx = q[0] - p[0];
      if (dx) {
        const m = (q[1] - p[1]) / dx; const b = p[1] - m * p[0];
        const x0 = -span; const x1 = span;
        k.seg([x0 * s, clamp(m * x0 + b, -span, span) * s, 0.03], [x1 * s, clamp(m * x1 + b, -span, span) * s, 0.03], COL.blue, 0.02);
        k.label(`slope = ${fmt(q[1] - p[1])}/${fmt(dx)} = ${fmt(m)}`, { at: [0, 1.32, 0.1], size: 0.2 });
      }
    }
    return { group: g, sway: true, update(t) { dots.forEach((d, i) => d.scale.setScalar(1 + Math.max(0, Math.sin(t * 2 - i)) * 0.35)); } };
  };

  B.bars = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const v = spec.values.slice(0, 10); const n = v.length;
    const max = Math.max(1, ...v.map(Math.abs)); const H = 1.5; const w = Math.min(0.3, 2.1 / n - 0.05);
    k.add(new THREE.BoxGeometry(2.3, 0.04, 0.5), COL.ink, 0, -0.75, 0);
    const bars = v.map((val, i) => {
      const h = Math.max(0.02, (Math.abs(val) / max) * H);
      const x = (i - (n - 1) / 2) * (2.1 / n);
      const m = k.add(new THREE.BoxGeometry(w, h, 0.3), [COL.blue, COL.green, COL.orange, COL.pink, COL.purple, COL.teal][i % 6], x, h / 2 - 0.73, 0);
      k.label(fmt(val), { at: [x, h - 0.6, 0.2], size: 0.13 });
      if (spec.labels && spec.labels[i]) k.label(spec.labels[i], { at: [x, -0.92, 0.2], size: 0.11, bg: null, color: '#ffffff' });
      m.userData.h = h; return m;
    });
    if (spec.mean) {
      const mean = v.reduce((a, b) => a + b, 0) / n;
      const y = (Math.abs(mean) / max) * H - 0.73;
      k.add(new THREE.BoxGeometry(2.25, 0.025, 0.36), COL.red, 0, y, 0.01);
      k.label(`mean = ${fmt(mean)}`, { at: [0.85, y + 0.14, 0.2], size: 0.15, color: '#b91c1c' });
    }
    return { group: g, sway: true, update(t) { bars.forEach((m, i) => { const s = Math.min(1, Math.max(0.05, (t * 0.8 - i * 0.12) % 6)); m.scale.y = s; m.position.y = (m.userData.h * s) / 2 - 0.73; }); } };
  };

  B.solid = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    let m; const sh = spec.shape;
    const edges = (mesh) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), new THREE.LineBasicMaterial({ color: COL.ink })); l.position.copy(mesh.position); l.rotation.copy(mesh.rotation); g.add(l); };
    const tag = [];
    if (sh === 'cube' || sh === 'prism') {
      const s = spec.s || null;
      let L = s || spec.l || 4; let W = s || spec.w || 3; let H = s || spec.h || 2;
      const sc = 1.4 / Math.max(L, W, H); const l = L * sc; const w = W * sc; const h = H * sc;
      m = k.add(new THREE.BoxGeometry(l, h, w), COL.sky, 0, -0.1, 0, { transparent: true, opacity: 0.85 }); edges(m);
      tag.push(k.label(`${fmt(L)}`, { at: [0, -0.1 - h / 2 - 0.16, w / 2], size: 0.17 }), k.label(`${fmt(H)}`, { at: [l / 2 + 0.18, -0.1, w / 2], size: 0.17 }), k.label(`${fmt(W)}`, { at: [l / 2 + 0.15, -0.1 - h / 2, 0], size: 0.17 }));
      k.label(`V = ${fmt(L)} × ${fmt(W)} × ${fmt(H)} = ${fmt(L * W * H)}`, { at: [0, 0.95, 0], size: 0.2 });
    } else if (sh === 'cylinder' || sh === 'cone') {
      const R = spec.r || 2; const H = spec.h || 4; const sc = 1.3 / Math.max(2 * R, H); const r = R * sc; const h = H * sc;
      m = k.add(sh === 'cone' ? new THREE.ConeGeometry(r, h, 40) : new THREE.CylinderGeometry(r, r, h, 40), sh === 'cone' ? COL.pink : COL.orange, 0, -0.1, 0, { transparent: true, opacity: 0.85 });
      k.seg([0, -0.1 - h / 2, 0], [r, -0.1 - h / 2, 0], COL.red, 0.018);
      k.seg([-r - 0.12, -0.1 - h / 2, 0], [-r - 0.12, -0.1 + h / 2, 0], COL.blue, 0.018);
      k.label(`r = ${fmt(R)}`, { at: [r / 2, -0.1 - h / 2 - 0.15, 0.2], size: 0.16, color: '#b91c1c' });
      k.label(`h = ${fmt(H)}`, { at: [-r - 0.38, -0.1, 0], size: 0.16, color: '#1d4ed8' });
      const V = sh === 'cone' ? (Math.PI * R * R * H) / 3 : Math.PI * R * R * H;
      k.label(sh === 'cone' ? `V = ⅓πr²h ≈ ${fmt(V)}` : `V = πr²h ≈ ${fmt(V)}`, { at: [0, 0.95, 0], size: 0.2 });
    } else if (sh === 'sphere') {
      const R = spec.r || 3; const r = 0.7;
      m = k.add(new THREE.SphereGeometry(r, 36, 24), COL.green, 0, -0.1, 0, { transparent: true, opacity: 0.8 });
      k.seg([0, -0.1, 0], [r, -0.1, 0], COL.red, 0.018);
      k.label(`r = ${fmt(R)}`, { at: [r / 2, 0.05, 0.6], size: 0.16, color: '#b91c1c' });
      k.label(`V = 4/3·πr³ ≈ ${fmt((4 / 3) * Math.PI * R * R * R)}`, { at: [0, 0.95, 0], size: 0.2 });
    } else {
      const S = spec.s || spec.l || 4; const H = spec.h || 3; const sc = 1.3 / Math.max(S, H);
      m = k.add(new THREE.ConeGeometry((S * sc) / Math.SQRT2, H * sc, 4), COL.yellow, 0, -0.1, 0); m.rotation.y = Math.PI / 4; edges(m);
      k.label(`V = ⅓ × base × h = ${fmt((S * S * H) / 3)}`, { at: [0, 0.95, 0], size: 0.2 });
    }
    return { group: g, sway: false, update(t, dt) { m.rotation.y += dt * 0.25; } };
  };

  B.circle = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const r = 0.72; const R = spec.r;
    const disk = k.add(new THREE.CylinderGeometry(r, r, 0.06, 64), COL.sky, 0, 0.05, 0, { transparent: true, opacity: spec.show === 'area' ? 0.95 : 0.5 }); disk.rotation.x = Math.PI / 2;
    k.add(new THREE.TorusGeometry(r, 0.025, 8, 80), COL.blue, 0, 0.05, 0.03);
    k.add(new THREE.SphereGeometry(0.04, 12, 8), COL.ink, 0, 0.05, 0.06);
    const arm = new THREE.Group(); arm.position.set(0, 0.05, 0.06); g.add(arm);
    const ka = kit(THREE, mat, arm);
    let text = '';
    if (spec.show === 'diameter') { ka.seg([-r, 0], [r, 0], COL.red, 0.022); text = `d = ${fmt(R * 2)} = 2 × r`; }
    else { ka.seg([0, 0], [r, 0], COL.red, 0.022); }
    if (spec.show === 'radius') text = `r = ${fmt(R)}`;
    if (spec.show === 'circumference') text = `C = 2πr ≈ ${fmt(2 * Math.PI * R)}`;
    if (spec.show === 'area') text = `A = πr² ≈ ${fmt(Math.PI * R * R)}`;
    k.label(text, { at: [0, 1.0, 0.1], size: 0.24 });
    return { group: g, sway: false, update(t) { arm.rotation.z = t * 0.5; } };
  };

  B.rect = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const W = spec.w; const H = spec.h; const sc = Math.min(2.0 / W, 1.5 / H); const w = W * sc; const h = H * sc;
    const grid = W * H <= 144;
    if (grid) for (let i = 0; i < W; i += 1) for (let j = 0; j < H; j += 1) k.add(new THREE.BoxGeometry(sc * 0.92, sc * 0.92, 0.06), (i + j) % 2 ? COL.sky : 0x7dd3fc, -w / 2 + (i + 0.5) * sc, -h / 2 + (j + 0.5) * sc - 0.1, 0);
    else k.add(new THREE.BoxGeometry(w, h, 0.06), COL.sky, 0, -0.1, 0);
    k.label(fmt(W), { at: [0, -h / 2 - 0.28, 0.1], size: 0.18 }); k.label(fmt(H), { at: [w / 2 + 0.22, -0.1, 0.1], size: 0.18 });
    const tracer = k.add(new THREE.SphereGeometry(0.06, 14, 10), COL.orange, -w / 2, -h / 2 - 0.1, 0.08);
    k.label(spec.show === 'perimeter' ? `P = 2 × (${fmt(W)} + ${fmt(H)}) = ${fmt(2 * (W + H))}` : `A = ${fmt(W)} × ${fmt(H)} = ${fmt(W * H)}`, { at: [0, h / 2 + 0.28, 0.1], size: 0.22 });
    return { group: g, sway: true, update(t) {
      if (spec.show !== 'perimeter') { tracer.visible = false; return; }
      const per = 2 * (w + h); let d = (t * 0.5 % 1) * per; let x = -w / 2; let y = -h / 2;
      if (d < w) x += d; else if ((d -= w) < h) { x = w / 2; y += d; } else if ((d -= h) < w) { x = w / 2 - d; y = h / 2; } else { d -= w; x = -w / 2; y = h / 2 - d; }
      tracer.position.set(x, y - 0.1, 0.08);
    } };
  };

  B.power = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const b = clamp(spec.base, 1, 6); const e = spec.exp;
    const dims = e >= 3 ? [b, b, b] : e === 2 ? [b, b, 1] : e === 1 ? [b, 1, 1] : [1, 1, 1];
    const s = 1.3 / Math.max(...dims); const cubes = [];
    for (let i = 0; i < dims[0]; i += 1) for (let j = 0; j < dims[1]; j += 1) for (let q = 0; q < dims[2]; q += 1) {
      const c = k.add(new THREE.BoxGeometry(s * 0.88, s * 0.88, s * 0.88), [0x60a5fa, 0x3b82f6, 0x2563eb][(i + j + q) % 3], (i - (dims[0] - 1) / 2) * s, (j - (dims[1] - 1) / 2) * s - 0.1, (q - (dims[2] - 1) / 2) * s);
      cubes.push({ c, d: i + j + q });
    }
    const val = Math.pow(spec.base, spec.exp);
    k.label(`${spec.base}${e === 2 ? '²' : e === 3 ? '³' : `^${e}`} = ${spec.base > 6 ? val : Array(e).fill(spec.base).join(' × ') + ' = ' + val}`, { at: [0, 1.0, 0.3], size: 0.22 });
    return { group: g, sway: false, update(t) { g.rotation.y = -0.5 + Math.sin(t * 0.3) * 0.35; cubes.forEach(({ c, d }) => c.scale.setScalar(Math.min(1, Math.max(0.01, (t * 1.5) - d * 0.25)))); } };
  };

  B.probability = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    let update = null;
    if (spec.kind === 'coin') {
      const coin = k.add(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 48), 0xeab308, 0, 0, 0, { emissive: 0x3f2d00 });
      coin.rotation.x = Math.PI / 2;
      k.label('heads ½ · tails ½', { at: [0, 0.95, 0.1], size: 0.22 });
      update = (t) => { coin.rotation.y = t * 4; coin.position.y = Math.abs(Math.sin(t * 1.2)) * 0.25 - 0.1; };
    } else if (spec.kind === 'spinner') {
      const n = Math.round(spec.sections || 4); const cols = [COL.red, COL.blue, COL.green, COL.yellow, COL.purple, COL.orange, COL.pink, COL.teal];
      const disc = new THREE.Group(); g.add(disc);
      for (let i = 0; i < n; i += 1) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 32, 1, false, (i * 2 * Math.PI) / n, (2 * Math.PI) / n), mat(cols[i])); m.rotation.x = Math.PI / 2; disc.add(m); }
      const needle = k.add(new THREE.ConeGeometry(0.06, 0.7, 10), COL.ink, 0, 0.3, 0.08);
      k.label(`each colour: 1/${n}`, { at: [0, 1.0, 0.1], size: 0.22 });
      update = (t) => { const a = t * 3 + Math.sin(t) * 2; needle.position.set(Math.sin(-a) * 0.3, Math.cos(a) * 0.3, 0.08); needle.rotation.z = a; };
    } else if (spec.kind === 'marbles') {
      const counts = spec.counts || { red: 3, blue: 2 };
      const C = { red: COL.red, blue: COL.blue, green: COL.green, yellow: COL.yellow, purple: COL.purple, orange: COL.orange };
      k.add(new THREE.CylinderGeometry(0.75, 0.6, 1.0, 32, 1, true), 0xffffff, 0, -0.3, 0, { transparent: true, opacity: 0.25, side: THREE.DoubleSide });
      const list = []; Object.keys(counts).forEach((c) => { for (let i = 0; i < counts[c]; i += 1) list.push(c); });
      const balls = list.map((c, i) => k.add(new THREE.SphereGeometry(0.11, 16, 12), C[c], ((i % 5) - 2) * 0.22, -0.68 + Math.floor(i / 5) * 0.22, ((i * 37) % 3 - 1) * 0.12));
      const total = list.length;
      k.label(Object.keys(counts).map((c) => `P(${say(c)}) = ${counts[c]}/${total}`).join('  '), { at: [0, 0.75, 0.1], size: 0.19 });
      update = (t) => { const i = Math.floor(t / 1.5) % Math.max(1, balls.length); balls.forEach((b, j) => { b.position.y = -0.68 + Math.floor(j / 5) * 0.22 + (j === i ? Math.sin((t % 1.5) / 1.5 * Math.PI) * 0.75 : 0); }); };
    } else {
      const face = (n) => {
        const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext && c.getContext('2d');
        if (x && x.fillRect) {
          x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#0f1e35';
          const P = { 1: [[64, 64]], 2: [[34, 34], [94, 94]], 3: [[30, 30], [64, 64], [98, 98]], 4: [[34, 34], [94, 34], [34, 94], [94, 94]], 5: [[30, 30], [98, 30], [64, 64], [30, 98], [98, 98]], 6: [[34, 28], [94, 28], [34, 64], [94, 64], [34, 100], [94, 100]] };
          P[n].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 11, 0, Math.PI * 2); x.fill(); });
        }
        return new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) });
      };
      const mats = [1, 6, 2, 5, 3, 4].map(face);
      const d1 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.65), mats); d1.position.set(-0.45, -0.1, 0); g.add(d1);
      const d2 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.65), mats); d2.position.set(0.45, 0, 0.1); g.add(d2);
      k.label('each face: 1/6', { at: [0, 0.95, 0.1], size: 0.22 });
      update = (t, dt) => { d1.rotation.x += dt * 1.3; d1.rotation.z += dt * 0.9; d2.rotation.y += dt * 1.1; d2.rotation.x -= dt * 0.7; };
    }
    return { group: g, sway: false, update };
  };

  B.ratio = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const rows = [[spec.a, COL.orange], [spec.b, COL.blue]]; const dots = [];
    rows.forEach(([n, c], r) => {
      for (let i = 0; i < n; i += 1) dots.push(k.add(new THREE.SphereGeometry(0.1, 16, 12), c, (i - (Math.max(spec.a, spec.b) - 1) / 2) * 0.24, 0.25 - r * 0.5, 0));
      if (spec.labels && spec.labels[r]) k.label(spec.labels[r], { at: [-1.15, 0.25 - r * 0.5, 0], size: 0.14 });
    });
    k.label(`${spec.a} : ${spec.b}`, { at: [0, 0.9, 0.1], size: 0.32, color: '#1d4ed8' });
    k.label(`for every ${spec.a}, there are ${spec.b}`, { at: [0, -0.75, 0.1], size: 0.17 });
    return { group: g, sway: true, update(t) { dots.forEach((d, i) => { d.position.z = Math.sin(t * 2 + i * 0.5) * 0.06; }); } };
  };

  B.atom = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const Z = spec.element ? ELEMENTS.indexOf(spec.element) + 1 : spec.protons;
    const sym = ELEMENTS[Z - 1] || '?'; const N = (MASS[Z - 1] || Z * 2) - Z;
    const nucleus = new THREE.Group(); g.add(nucleus);
    const total = Math.min(Z + N, 40);
    for (let i = 0; i < total; i += 1) {
      const phi = Math.acos(1 - 2 * (i + 0.5) / total); const th = Math.PI * (1 + Math.sqrt(5)) * i; const rr = 0.07 * Math.cbrt(total);
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), mat(i % 2 && i / 2 < Z ? COL.red : (i < Z * 2 && i % 2 === 0 ? COL.red : 0x93c5fd)));
      m.position.set(Math.sin(phi) * Math.cos(th) * rr, Math.cos(phi) * rr, Math.sin(phi) * Math.sin(th) * rr); nucleus.add(m);
    }
    const shells = []; let left = Z; [2, 8, 8, 2].forEach((cap) => { if (left > 0) { shells.push(Math.min(cap, left)); left -= cap; } });
    const electrons = [];
    shells.forEach((count, s) => {
      const r = 0.42 + s * 0.24;
      const ring = k.add(new THREE.TorusGeometry(r, 0.008, 6, 80), COL.grey); void ring;
      for (let e = 0; e < count; e += 1) electrons.push({ m: k.add(new THREE.SphereGeometry(0.05, 12, 10), COL.yellow, 0, 0, 0, { emissive: 0x6b5300 }), r, a: (e / count) * Math.PI * 2, sp: 1.2 / (s + 1) });
    });
    k.label(`${ELEMENT_NAMES[Z - 1] ? ELEMENT_NAMES[Z - 1][0].toUpperCase() + ELEMENT_NAMES[Z - 1].slice(1) : 'Atom'} (${sym})`, { at: [0, 1.15, 0.1], size: 0.26 });
    k.label(`${Z} protons · ${N} neutrons · ${Z} electrons`, { at: [0, -1.12, 0.1], size: 0.16 });
    return { group: g, sway: true, update(t) { electrons.forEach((o) => { const a = o.a + t * o.sp; o.m.position.set(Math.cos(a) * o.r, Math.sin(a) * o.r, 0); }); nucleus.rotation.y = t * 0.4; } };
  };

  const ATOM_COL = { H: 0xf8fafc, O: COL.red, C: 0x334155, N: COL.blue, Cl: COL.green, Na: COL.purple };
  B.molecule = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const M = MOLECULES[spec.formula] || MOLECULES.H2O;
    const inner = new THREE.Group(); g.add(inner); const ki = kit(THREE, mat, inner);
    const R = { H: 0.16, O: 0.26, C: 0.26, N: 0.25, Cl: 0.3, Na: 0.3 };
    if (M.lattice) {
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) for (let q = 0; q < 3; q += 1) { const na = (i + j + q) % 2 === 0; ki.add(new THREE.SphereGeometry(na ? 0.13 : 0.2, 16, 12), na ? COL.purple : COL.green, (i - 1) * 0.45, (j - 1) * 0.45, (q - 1) * 0.45); }
    } else if (M.ring) {
      for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2; ki.add(new THREE.SphereGeometry(i === 5 ? 0.2 : 0.18, 16, 12), i === 5 ? COL.red : 0x334155, Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0); const b = ((i + 1) / 6) * Math.PI * 2; ki.seg([Math.cos(a) * 0.6, Math.sin(a) * 0.6], [Math.cos(b) * 0.6, Math.sin(b) * 0.6], 0xcbd5e1, 0.04); }
    } else {
      const P = M.atoms.map((a) => [a[1] * 1.15, a[2] * 1.15, a[3] * 1.15]);
      M.bonds.forEach(([a, b, order]) => {
        const n = order || 1;
        for (let q = 0; q < n; q += 1) { const off = (q - (n - 1) / 2) * 0.08; ki.seg([P[a][0], P[a][1] + off, P[a][2]], [P[b][0], P[b][1] + off, P[b][2]], 0xcbd5e1, 0.035); }
      });
      M.atoms.forEach((a, i) => { ki.add(new THREE.SphereGeometry(R[a[0]] || 0.2, 24, 16), ATOM_COL[a[0]] || COL.grey, P[i][0], P[i][1], P[i][2]); ki.label(a[0], { at: [P[i][0], P[i][1], P[i][2] + (R[a[0]] || 0.2) + 0.05], size: 0.16, bg: null, color: a[0] === 'H' ? '#0f1e35' : '#ffffff' }); });
    }
    const pretty = spec.formula.replace(/(\d+)/g, (d) => d.split('').map((c) => '₀₁₂₃₄₅₆₇₈₉'[Number(c)]).join(''));
    k.label(`${pretty} · ${M.name}`, { at: [0, 1.0, 0.1], size: 0.24 });
    return { group: g, sway: false, update(t) { inner.rotation.y = t * 0.5; } };
  };

  B.cell = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const plant = spec.kind === 'plant'; const parts = {};
    const glow = (m, name) => { parts[name] = m; return m; };
    if (plant) { glow(k.add(new THREE.BoxGeometry(1.9, 1.4, 0.7), 0x65a30d, 0, -0.05, 0, { transparent: true, opacity: 0.25, depthWrite: false }), 'cell wall'); }
    glow(k.add(plant ? new THREE.BoxGeometry(1.75, 1.25, 0.6) : new THREE.SphereGeometry(0.95, 32, 24), 0x86efac, 0, -0.05, 0, { transparent: true, opacity: 0.3, depthWrite: false }), 'membrane');
    if (!plant) parts.membrane.scale.set(1, 0.75, 0.6);
    glow(k.add(new THREE.SphereGeometry(0.28, 24, 16), COL.purple, 0.15, 0.05, 0), 'nucleus');
    const mito = []; [[-0.55, -0.25, 0.1], [0.45, -0.35, -0.05], [-0.3, 0.35, 0.05]].forEach(([x, y, z], i) => { const m = k.add(new THREE.SphereGeometry(0.12, 16, 12), COL.orange, x, y, z); m.scale.set(1.8, 0.9, 0.9); m.rotation.z = i; mito.push(m); });
    parts.mitochondria = mito[0];
    if (plant) { const ch = []; [[0.6, 0.3, 0.1], [-0.65, 0.05, 0.1], [0.05, -0.4, 0.15]].forEach(([x, y, z]) => { const m = k.add(new THREE.SphereGeometry(0.11, 16, 12), COL.green, x, y, z); m.scale.set(1.7, 1, 0.7); ch.push(m); }); parts.chloroplast = ch[0]; glow(k.add(new THREE.BoxGeometry(0.7, 0.5, 0.35), 0x7dd3fc, -0.3, 0.15, -0.1, { transparent: true, opacity: 0.5 }), 'vacuole'); }
    for (let i = 0; i < 14; i += 1) { const m = k.add(new THREE.SphereGeometry(0.025, 8, 6), 0x1e293b, Math.sin(i * 2.3) * 0.65, Math.cos(i * 1.7) * 0.4 - 0.05, Math.sin(i) * 0.15); if (i === 0) parts.ribosome = m; }
    parts.cytoplasm = parts.membrane;
    const focus = spec.focus && parts[spec.focus];
    k.label(`${plant ? 'Plant' : 'Animal'} cell${spec.focus ? ` · ${spec.focus}` : ''}`, { at: [0, 0.95, 0.2], size: 0.24 });
    if (focus) k.label(spec.focus, { at: [focus.position.x, focus.position.y + 0.3, 0.45], size: 0.16, color: '#b45309' });
    return { group: g, sway: true, update(t) { if (focus) focus.scale.setScalar((focus === parts.membrane && !plant ? 1 : 1) * (1 + Math.sin(t * 3) * 0.08)); if (focus === parts.mitochondria) focus.scale.set(1.8 * (1 + Math.sin(t * 3) * 0.1), 0.9, 0.9); } };
  };

  B.photosynthesis = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    k.add(new THREE.CylinderGeometry(0.06, 0.08, 0.9, 10), 0x65a30d, -0.1, -0.5, 0);
    [[-0.35, -0.25, 0.6], [0.15, -0.05, -0.6], [-0.15, 0.1, 0.3]].forEach(([x, y, r]) => { const lf = k.add(new THREE.SphereGeometry(0.28, 20, 12), 0x16a34a, x, y, 0); lf.scale.set(1.4, 0.45, 0.8); lf.rotation.z = r; });
    k.add(new THREE.CylinderGeometry(0.35, 0.28, 0.3, 20), 0x92400e, -0.1, -1.0, 0);
    const sun = k.add(new THREE.SphereGeometry(0.22, 20, 14), COL.yellow, 0.85, 0.75, 0, { emissive: 0xb45309 });
    const flow = [];
    const stream = (from, to, color, name) => { const a = k.arrow(from, to, color, 0.025); const dots = []; for (let i = 0; i < 3; i += 1) dots.push(k.add(new THREE.SphereGeometry(0.045, 10, 8), color, from[0], from[1], 0.05)); flow.push({ dots, from, to, name, a }); };
    stream([0.7, 0.6], [0.05, 0.05], COL.yellow, 'light');
    stream([-1.05, 0.25], [-0.45, 0.0], COL.grey, 'co2');
    stream([-0.6, -0.95], [-0.2, -0.45], COL.sky, 'water');
    stream([0.15, 0.15], [0.85, -0.2], COL.red, 'oxygen');
    stream([-0.05, -0.1], [0.55, -0.65], COL.orange, 'glucose');
    k.label('sunlight', { at: [0.85, 1.05, 0.1], size: 0.14 }); k.label('CO₂ in', { at: [-1.05, 0.42, 0.1], size: 0.14 });
    k.label('water in', { at: [-0.75, -1.12, 0.1], size: 0.14 }); k.label('O₂ out', { at: [0.95, -0.05, 0.1], size: 0.14 }); k.label('glucose', { at: [0.62, -0.8, 0.1], size: 0.14 });
    k.label('CO₂ + water + light → glucose + O₂', { at: [0, 1.25, 0.1], size: 0.16 });
    return { group: g, sway: true, update(t) {
      sun.scale.setScalar(1 + Math.sin(t * 2) * 0.06);
      flow.forEach((f) => { const on = !spec.focus || spec.focus === f.name || (spec.focus === 'chlorophyll' && f.name === 'light'); f.dots.forEach((d, i) => { const p = ((t * 0.5 + i / 3) % 1); d.visible = on; d.position.set(f.from[0] + (f.to[0] - f.from[0]) * p, f.from[1] + (f.to[1] - f.from[1]) * p, 0.05); }); f.a.visible = on || !spec.focus; });
    } };
  };

  B.watercycle = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    k.add(new THREE.BoxGeometry(1.2, 0.12, 0.8), 0x0284c7, -0.55, -0.85, 0);
    const hill = k.add(new THREE.ConeGeometry(0.6, 0.8, 24), 0x3f6212, 0.6, -0.5, 0); void hill;
    k.add(new THREE.SphereGeometry(0.18, 18, 12), COL.yellow, -1.0, 0.85, 0, { emissive: 0xb45309 });
    const cloud = new THREE.Group(); cloud.position.set(0.25, 0.65, 0); g.add(cloud);
    [[0, 0, 0.22], [0.22, 0.05, 0.18], [-0.22, 0.02, 0.18], [0.08, 0.15, 0.16]].forEach(([x, y, r]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(0xf1f5f9)); m.position.set(x, y, 0); cloud.add(m); });
    const stages = { evaporation: [[-0.55, -0.75], [-0.1, 0.45]], condensation: [[-0.1, 0.5], [0.15, 0.6]], precipitation: [[0.4, 0.45], [0.55, -0.15]], collection: [[0.4, -0.7], [-0.2, -0.8]] };
    const drops = [];
    Object.keys(stages).forEach((name) => {
      const [a, b] = stages[name]; const on = !spec.focus || spec.focus === name;
      k.arrow([a[0], a[1], 0.2], [b[0], b[1], 0.2], on ? COL.blue : 0x475569, on ? 0.022 : 0.012);
      for (let i = 0; i < 4; i += 1) drops.push({ m: k.add(new THREE.SphereGeometry(0.04, 10, 8), name === 'evaporation' ? 0xbae6fd : COL.sky, a[0], a[1], 0.25), a, b, i, on });
      k.label(name, { at: [(a[0] + b[0]) / 2 + (name === 'precipitation' ? 0.32 : name === 'evaporation' ? -0.35 : 0), (a[1] + b[1]) / 2 + 0.1, 0.3], size: on && spec.focus ? 0.17 : 0.13, color: on ? '#0c4a6e' : '#334155' });
    });
    k.label('The water cycle', { at: [0, 1.15, 0.1], size: 0.22 });
    return { group: g, sway: true, update(t) { cloud.position.x = 0.25 + Math.sin(t * 0.4) * 0.08; drops.forEach((d) => { const p = (t * 0.4 + d.i / 4) % 1; d.m.visible = d.on; d.m.position.set(d.a[0] + (d.b[0] - d.a[0]) * p, d.a[1] + (d.b[1] - d.a[1]) * p, 0.25); }); } };
  };

  B.space = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    let update = null;
    const earthTex = () => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext && c.getContext('2d');
      if (x && x.fillRect) { x.fillStyle = '#2563eb'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#16a34a'; [[40, 40, 30, 22], [70, 85, 18, 26], [140, 45, 34, 20], [150, 80, 16, 22], [205, 60, 26, 18]].forEach(([a, b, w, h]) => { x.beginPath(); x.ellipse(a, b, w, h, 0.3, 0, Math.PI * 2); x.fill(); }); x.fillStyle = '#f8fafc'; x.fillRect(0, 0, 256, 8); x.fillRect(0, 120, 256, 8); }
      return new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) });
    };
    if (spec.kind === 'moon' || spec.kind === 'eclipse') {
      k.add(new THREE.SphereGeometry(0.28, 24, 16), COL.yellow, -1.05, 0, 0, { emissive: 0xb45309 });
      const earth = new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 20), earthTex()); earth.position.set(0.25, 0, 0); g.add(earth);
      const moon = k.add(new THREE.SphereGeometry(0.1, 20, 14), 0xe2e8f0, 0.25, 0, 0);
      k.add(new THREE.TorusGeometry(0.62, 0.005, 6, 80), COL.grey, 0.25, 0, 0).rotation.x = Math.PI / 2;
      const phases = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'third quarter', 'waning crescent'];
      const tag = k.label(spec.kind === 'eclipse' ? 'eclipse: Sun, Earth and Moon line up' : 'moon phases', { at: [0, 0.95, 0.1], size: 0.2 });
      void tag; void phases;
      g.rotation.x = 0.45;
      update = (t) => { const a = t * 0.4; moon.position.set(0.25 + Math.cos(a + Math.PI) * 0.62, 0, Math.sin(a + Math.PI) * 0.62); earth.rotation.y = t; };
    } else if (spec.kind === 'seasons') {
      k.add(new THREE.SphereGeometry(0.3, 24, 16), COL.yellow, 0, 0, 0, { emissive: 0xb45309 });
      k.add(new THREE.TorusGeometry(0.95, 0.005, 6, 96), COL.grey).rotation.x = Math.PI / 2;
      const pivot = new THREE.Group(); g.add(pivot);
      const earth = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), earthTex()); earth.rotation.z = 0.41; pivot.add(earth);
      const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.62, 6), mat(COL.ink)); axis.rotation.z = 0.41; pivot.add(axis);
      k.label('Earth is tilted 23.5°: seasons', { at: [0, 0.95, 0.1], size: 0.2 });
      g.rotation.x = 0.45;
      update = (t) => { const a = t * 0.35; pivot.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95); earth.rotation.y = t * 2; };
    } else {
      k.add(new THREE.SphereGeometry(0.22, 24, 16), COL.yellow, 0, 0, 0, { emissive: 0xb45309 });
      const P = [[0.32, 0.035, 0x94a3b8, 2.4], [0.42, 0.05, 0xfbbf24, 1.8], [0.54, 0.055, 0x2563eb, 1.4], [0.64, 0.045, 0xdc2626, 1.1], [0.82, 0.11, 0xd97706, 0.6], [0.99, 0.09, 0xfde68a, 0.45], [1.12, 0.07, 0x67e8f9, 0.32], [1.24, 0.07, 0x3b82f6, 0.25]];
      const planets = P.map(([r, s, c, sp], i) => {
        const ring = k.add(new THREE.TorusGeometry(r, 0.004, 6, 96), 0x475569); ring.rotation.x = Math.PI / 2;
        const focus = spec.focus === PLANETS[i];
        const p = k.add(new THREE.SphereGeometry(focus ? s * 1.8 : s, 16, 12), c, r, 0, 0, focus ? { emissive: 0x333333 } : null);
        if (i === 5) { const rg = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.015, 6, 32), mat(0xfde68a)); rg.rotation.x = 1.2; p.add(rg); }
        return { p, r, sp, a: i * 1.3 };
      });
      const fi = PLANETS.indexOf(spec.focus);
      const tag = fi >= 0 ? k.label(spec.focus[0].toUpperCase() + spec.focus.slice(1), { at: [0, 0.6, 0.1], size: 0.2 }) : null;
      k.label('The solar system', { at: [0, 0.95, 0.1], size: 0.2 });
      g.rotation.x = 0.45;
      update = (t) => { planets.forEach((o) => o.p.position.set(Math.cos(o.a + t * o.sp * 0.4) * o.r, 0, Math.sin(o.a + t * o.sp * 0.4) * o.r)); if (tag) { const p = planets[fi].p.position; tag.position.set(p.x, 0.25, p.z); } };
    }
    return { group: g, sway: false, update };
  };

  // Gravity, as the old story tells it: an apple drops from a tree, faster and
  // faster, leaving a glowing trail; then the same pull keeps the Moon going round
  // the Earth. kind 'apple' starts with the tree, 'orbit' with the Earth and Moon.
  B.gravity = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    // A grassy floating island with a tree.
    const isle = new THREE.Group(); isle.position.set(-0.45, -0.55, 0); g.add(isle); const ki = kit(THREE, mat, isle);
    ki.add(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 28), COL.green, 0, 0, 0);
    const rock = ki.add(new THREE.ConeGeometry(0.62, 0.55, 28), 0x8b5e3c, 0, -0.33, 0); rock.rotation.x = Math.PI;
    ki.add(new THREE.CylinderGeometry(0.06, 0.09, 0.75, 10), 0x7c4a1e, -0.1, 0.42, 0);
    [[-0.1, 0.95, 0, 0.36], [-0.34, 0.82, 0.08, 0.24], [0.14, 0.84, -0.05, 0.26], [-0.12, 0.78, 0.25, 0.22]].forEach(([x, y, z, r]) => ki.add(new THREE.SphereGeometry(r, 18, 14), 0x22a34a, x, y, z));
    [[-0.3, 0.72, 0.22], [0.12, 0.98, 0.22], [-0.24, 1.05, 0.16]].forEach(([x, y, z]) => ki.add(new THREE.SphereGeometry(0.045, 12, 10), COL.red, x, y, z));
    // The falling apple and its trail.
    const apple = new THREE.Group(); isle.add(apple);
    const ka = kit(THREE, mat, apple);
    ka.add(new THREE.SphereGeometry(0.075, 18, 14), 0xef2b2b, 0, 0, 0, { emissive: 0x3a0000 });
    ka.add(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), 0x5b3a1e, 0, 0.08, 0);
    const lf = ka.add(new THREE.SphereGeometry(0.025, 8, 6), COL.green, 0.03, 0.09, 0); lf.scale.set(1.6, 0.5, 1);
    const TRAIL = 14; const trail = [];
    for (let i = 0; i < TRAIL; i += 1) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.03 * (1 - i / TRAIL) + 0.008, 8, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xfde047 : 0xfb923c, transparent: true, opacity: 0.8 * (1 - i / TRAIL), depthWrite: false }));
      isle.add(m); trail.push(m);
    }
    const arrow = k.arrow([0, 0, 0.3], [0, -0.3, 0.3], COL.blue, 0.02); arrow.visible = false;
    const gTag = k.label('g = 9.8 m/s²: faster every second', { at: [-0.4, 0.98, 0.1], size: 0.15 });
    // The Earth and the Moon, held by the same pull.
    const sys = new THREE.Group(); sys.position.set(0.78, 0.22, 0); g.add(sys); const ks = kit(THREE, mat, sys);
    const earthMat = (() => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext && c.getContext('2d');
      if (x && x.fillRect) { x.fillStyle = '#2563eb'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#22c55e'; [[20, 22, 15, 11], [34, 44, 9, 13], [70, 22, 17, 10], [76, 42, 8, 11], [104, 30, 13, 9]].forEach(([a, b, w, h]) => { x.beginPath(); x.ellipse(a, b, w, h, 0.3, 0, Math.PI * 2); x.fill(); }); }
      return new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) });
    })();
    const earth = new THREE.Mesh(new THREE.SphereGeometry(0.26, 28, 20), earthMat); sys.add(earth);
    ks.add(new THREE.SphereGeometry(0.3, 20, 14), 0x7dd3fc, 0, 0, 0, { transparent: true, opacity: 0.18, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.008, 6, 90), new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.7 }));
    ring.rotation.x = Math.PI / 2 - 0.35; sys.add(ring);
    const moon = ks.add(new THREE.SphereGeometry(0.08, 16, 12), 0xe2e8f0, 0.55, 0, 0);
    const pull = new THREE.Group(); sys.add(pull);
    kit(THREE, mat, pull).arrow([0, 0, 0], [0, 0.23, 0], COL.blue, 0.012);
    const yUnit = new THREE.Vector3(0, 1, 0);
    k.label(spec.kind === 'orbit' ? 'gravity keeps the Moon in orbit' : 'the same pull holds the Moon', { at: [0.78, -0.25, 0.2], size: 0.13 });
    const tilt = new THREE.Vector3(1, 0, 0);
    function update(t) {
      // The apple: a fall that speeds up (distance grows with time squared), then a short pause.
      const T = 2.2; const u = (t % T) / T; const fall = Math.min(1, u * 1.35);
      const y0 = 0.72; const y1 = 0.1; const x0 = 0.12; const x1 = 0.42;
      const y = y0 - (y0 - y1) * fall * fall; const x = x0 + (x1 - x0) * fall;
      apple.position.set(x, y, 0.22);
      apple.rotation.z = fall * 2.5;
      trail.forEach((m, i) => {
        const f = Math.max(0, fall - (i + 1) * 0.045);
        m.position.set(x0 + (x1 - x0) * f, y0 - (y0 - y1) * f * f, 0.22);
        m.visible = fall > 0 && f > 0 && fall < 1;
      });
      arrow.visible = fall > 0.05 && fall < 1;
      if (arrow.visible) { const wp = apple.getWorldPosition(new THREE.Vector3()); g.worldToLocal(wp); arrow.position.set(wp.x, wp.y - 0.1, 0); arrow.scale.y = 0.6 + fall; }
      void gTag;
      // The Moon goes round; a faint arrow points it back at the Earth.
      const a = t * (spec.kind === 'orbit' ? 0.9 : 0.6);
      moon.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55).applyAxisAngle(tilt, -0.35);
      earth.rotation.y = t * 0.8;
      pull.position.copy(moon.position);
      pull.quaternion.setFromUnitVectors(yUnit, moon.position.clone().multiplyScalar(-1).normalize());
    }
    update(0);
    return { group: g, sway: false, update };
  };

  // A rocket lifting off: the exhaust pushes down, the gas pushes the rocket up
  // (Newton's third law). Thrust beats weight, so it climbs, faster and faster.
  B.rocket = (THREE, mat, spec) => {
    void spec;
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    k.add(new THREE.CylinderGeometry(0.5, 0.56, 0.1, 24), 0x64748b, 0, -0.85, 0);
    k.add(new THREE.BoxGeometry(0.05, 1.0, 0.05), 0xdc2626, -0.32, -0.35, 0);
    k.add(new THREE.BoxGeometry(0.2, 0.03, 0.03), 0xdc2626, -0.22, -0.1, 0);
    const ship = new THREE.Group(); g.add(ship); const kr = kit(THREE, mat, ship);
    kr.add(new THREE.CylinderGeometry(0.11, 0.12, 0.5, 18), 0xf8fafc, 0, 0, 0);
    kr.add(new THREE.ConeGeometry(0.11, 0.22, 18), COL.red, 0, 0.36, 0);
    const win = kr.add(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14), 0x38bdf8, 0, 0.1, 0.11); win.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i += 1) { const a = (i / 3) * Math.PI * 2; const fin = kr.add(new THREE.BoxGeometry(0.02, 0.16, 0.12), COL.red, Math.sin(a) * 0.12, -0.2, Math.cos(a) * 0.12); fin.rotation.y = a; }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.32, 14), new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.9 }));
    flame.rotation.x = Math.PI; flame.position.y = -0.42; ship.add(flame);
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    core.rotation.x = Math.PI; core.position.y = -0.36; ship.add(core);
    const up = kr.arrow([0.3, -0.1, 0.15], [0.3, 0.35, 0.15], COL.green, 0.022);
    const down = kr.arrow([-0.3, -0.1, 0.15], [-0.3, -0.32, 0.15], COL.blue, 0.022);
    void up; void down;
    k.label('thrust', { at: [0.62, 0.15, 0.2], size: 0.13, parent: ship });
    k.label('weight', { at: [-0.64, -0.25, 0.2], size: 0.13, parent: ship });
    k.label('gas pushed down, rocket pushed up', { at: [0, 1.05, 0.1], size: 0.16 });
    const puffs = [];
    for (let i = 0; i < 12; i += 1) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshLambertMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.8, depthWrite: false }));
      g.add(m); puffs.push({ m, a: (i / 12) * Math.PI * 2, s: 0.5 + (i % 4) * 0.2, ph: i / 12 });
    }
    function update(t) {
      const T = 4.5; const u = (t % T) / T;
      const lift = u < 0.25 ? 0 : (u - 0.25) / 0.75;
      ship.position.y = -0.48 + lift * lift * 1.9 + (u < 0.25 ? Math.sin(t * 60) * 0.004 : 0);
      ship.position.x = Math.sin(t * 50) * 0.003;
      flame.scale.set(1, 0.7 + Math.abs(Math.sin(t * 25)) * 0.6 + lift, 1);
      core.scale.y = flame.scale.y;
      puffs.forEach((p) => {
        const f = (u * 2 + p.ph) % 1;
        p.m.position.set(Math.cos(p.a) * (0.12 + f * 0.6 * p.s), -0.8 + f * 0.12, Math.sin(p.a) * (0.12 + f * 0.5 * p.s));
        p.m.scale.setScalar(0.5 + f * 1.4);
        p.m.material.opacity = 0.75 * (1 - f) * (u < 0.85 ? 1 : (1 - u) / 0.15);
      });
    }
    update(0);
    return { group: g, sway: false, update };
  };

  // A car going round a little track, with its speed along the track and the pull to the center.
  B.circular = (THREE, mat) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const track = k.add(new THREE.RingGeometry(0.62, 0.98, 48), 0x3f3f46, 0, -0.55, 0); track.rotation.x = -Math.PI / 2;
    const field = k.add(new THREE.CircleGeometry(0.62, 40), 0x3f8f4a, 0, -0.56, 0); field.rotation.x = -Math.PI / 2;
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8), 0xf8fafc, 0, -0.35, 0);
    const car = new THREE.Group(); g.add(car); const kc = kit(THREE, mat, car);
    kc.add(new THREE.BoxGeometry(0.34, 0.12, 0.18), COL.red, 0, 0, 0); kc.add(new THREE.BoxGeometry(0.17, 0.09, 0.16), 0xfca5a5, -0.02, 0.1, 0);
    const pull = new THREE.Group(); g.add(pull); kit(THREE, mat, pull).arrow([0, 0, 0], [0.55, 0, 0], COL.red, 0.025);
    const vel = new THREE.Group(); g.add(vel); kit(THREE, mat, vel).arrow([0, 0, 0], [0.45, 0, 0], COL.green, 0.025);
    let a = 0; const R = 0.8;
    return { group: g, sway: false, update(t, dt) {
      a += dt * 1.2;
      const x = Math.cos(a) * R; const z = -Math.sin(a) * R;
      car.position.set(x, -0.46, z); car.rotation.y = a + Math.PI / 2;
      pull.position.set(x, -0.3, z); pull.rotation.y = Math.atan2(z, -x);
      vel.position.set(x, -0.2, z); vel.rotation.y = a + Math.PI / 2;
    } };
  };
  B.forces = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    k.add(new THREE.BoxGeometry(2.4, 0.06, 0.6), 0x78716c, 0, -0.55, 0);
    const obj = new THREE.Group(); obj.position.y = -0.25; g.add(obj); const ko = kit(THREE, mat, obj);
    if (spec.object === 'car') { ko.add(new THREE.BoxGeometry(0.62, 0.22, 0.34), COL.red, 0, 0.02, 0); ko.add(new THREE.BoxGeometry(0.34, 0.16, 0.3), 0xfca5a5, -0.04, 0.2, 0); [-0.2, 0.2].forEach((x) => [0.17, -0.17].forEach((z) => { const w = ko.add(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 16), COL.ink, x, -0.1, z); w.rotation.x = Math.PI / 2; })); }
    else if (spec.object === 'ball') ko.add(new THREE.SphereGeometry(0.25, 24, 16), COL.orange, 0, 0, 0);
    else ko.add(new THREE.BoxGeometry(0.5, 0.5, 0.5), 0xc08a4b, 0, 0, 0);
    const D = { right: [1, 0], left: [-1, 0], up: [0, 1], down: [0, -1] };
    const max = Math.max(...spec.arrows.map((a) => a.size || 1), 1);
    let net = 0;
    spec.arrows.forEach((a, i) => {
      const d = D[a.dir]; const len = 0.25 + 0.55 * ((a.size || 1) / max);
      const start = [d[0] * 0.3, d[1] * 0.3 + 0.02]; const end = [start[0] + d[0] * len, start[1] + d[1] * len];
      ko.arrow([start[0], start[1], 0.3], [end[0], end[1], 0.3], [COL.blue, COL.red, COL.green, COL.purple][i % 4], 0.03);
      ko.label(a.label || `${fmt(a.size)} N`, { at: [end[0] + d[0] * 0.15, end[1] + d[1] * 0.15 + (d[1] ? 0 : 0.14), 0.35], size: 0.14 });
      if (d[1] === 0) net += d[0] * (a.size || 0);
    });
    k.label(net === 0 ? 'balanced forces: no change in motion' : `net force ${fmt(Math.abs(net))} N to the ${net > 0 ? 'right' : 'left'}`, { at: [0, 0.95, 0.1], size: 0.19 });
    return { group: g, sway: false, update(t) { obj.position.x = net === 0 ? 0 : (((t * 0.25 * Math.sign(net)) % 1.2) + 1.2) % 1.2 - 0.6; } };
  };

  B.circuit = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const W = 1.0; const H = 0.6;
    const loop = [[-W, -H], [W, -H], [W, H], [-W, H], [-W, -H]];
    for (let i = 0; i < 4; i += 1) k.seg([loop[i][0], loop[i][1], 0], [loop[i + 1][0], loop[i + 1][1], 0], 0xb45309, 0.02);
    const bat = k.add(new THREE.CylinderGeometry(0.14, 0.14, 0.5, 20), 0x1e293b, -W, 0, 0.0); void bat;
    k.add(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 20), COL.orange, -W, 0.2, 0);
    k.label('+', { at: [-W - 0.25, 0.22, 0.1], size: 0.16, bg: null, color: '#ffffff' });
    const bulbs = [];
    const n = spec.bulbs || 1;
    for (let i = 0; i < n; i += 1) {
      const x = spec.kind === 'parallel' ? 0.2 : (i - (n - 1) / 2) * 0.55 + 0.1; const y = spec.kind === 'parallel' ? H - i * 0.55 : H;
      if (spec.kind === 'parallel' && i > 0) { k.seg([-W, y, 0], [W, y, 0], 0xb45309, 0.02); }
      const b = k.add(new THREE.SphereGeometry(0.13, 20, 14), 0xfef9c3, x, y + 0.12, 0, { emissive: spec.closed ? 0xfacc15 : 0x000000, emissiveIntensity: spec.closed ? (spec.kind === 'series' ? 1 / n : 1) : 0 });
      k.add(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12), COL.grey, x, y, 0);
      bulbs.push(b);
    }
    // Switch on the bottom wire.
    const sw = k.seg([0.3, -H, 0.02], [0.62, -H + (spec.closed ? 0 : 0.22), 0.02], COL.ink, 0.025); void sw;
    const electrons = [];
    if (spec.closed) for (let i = 0; i < 12; i += 1) electrons.push(k.add(new THREE.SphereGeometry(0.035, 10, 8), COL.sky, 0, 0, 0.05));
    k.label(`${spec.kind} circuit · switch ${spec.closed ? 'closed' : 'open'}`, { at: [0, 1.05, 0.1], size: 0.19 });
    const per = 4 * W + 4 * H;
    return { group: g, sway: true, update(t) {
      electrons.forEach((e, i) => { let d = ((t * 0.35 + i / 12) % 1) * per; let x; let y;
        if (d < 2 * W) { x = -W + d; y = -H; } else if ((d -= 2 * W) < 2 * H) { x = W; y = -H + d; } else if ((d -= 2 * H) < 2 * W) { x = W - d; y = H; } else { d -= 2 * W; x = -W; y = H - d; }
        e.position.set(x, y, 0.05); });
      if (spec.closed) bulbs.forEach((b) => { b.material.emissiveIntensity = (spec.kind === 'series' ? 1 / n : 1) * (0.85 + Math.sin(t * 8) * 0.05); });
    } };
  };

  B.wave = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    let update = null;
    if (spec.kind === 'longitudinal') {
      const rings = []; for (let i = 0; i < 26; i += 1) rings.push(k.add(new THREE.TorusGeometry(0.22, 0.015, 6, 24), COL.purple, -1.2 + i * 0.096, 0, 0));
      rings.forEach((r) => { r.rotation.y = Math.PI / 2; });
      k.label('sound: a longitudinal wave', { at: [0, 0.75, 0.1], size: 0.2 });
      k.label('compression', { at: [-0.6, -0.45, 0.1], size: 0.14 }); k.label('rarefaction', { at: [0.5, -0.45, 0.1], size: 0.14 });
      update = (t) => rings.forEach((r, i) => { r.position.x = -1.2 + i * 0.096 + Math.sin(i * 0.6 - t * 3) * 0.05; });
    } else {
      const N = 60; const beads = [];
      for (let i = 0; i < N; i += 1) beads.push(k.add(new THREE.SphereGeometry(0.035, 10, 8), COL.purple, -1.25 + (2.5 * i) / (N - 1), 0, 0));
      const A = 0.4; const lam = 1.0;
      const on = (f) => !spec.focus || spec.focus === f;
      if (on('amplitude')) { k.arrow([-0.875, 0, 0.05], [-0.875, A, 0.05], COL.red, 0.018); k.label('amplitude', { at: [-0.62, 0.55, 0.1], size: 0.14, color: '#b91c1c' }); }
      if (on('wavelength')) { k.seg([-0.875 + 0.0, A + 0.15, 0.05], [-0.875 + lam, A + 0.15, 0.05], COL.green, 0.012); k.label('wavelength', { at: [-0.375, A + 0.32, 0.1], size: 0.14, color: '#15803d' }); }
      if (on('frequency')) k.label('frequency: waves per second', { at: [0, -0.95, 0.1], size: 0.14 });
      k.add(new THREE.BoxGeometry(2.5, 0.006, 0.006), COL.grey, 0, 0, -0.02);
      k.label('crest', { at: [0.62, A + 0.18, 0.1], size: 0.13 }); k.label('trough', { at: [0.12, -A - 0.18, 0.1], size: 0.13 });
      update = (t) => beads.forEach((b, i) => { const x = -1.25 + (2.5 * i) / (N - 1); b.position.y = Math.sin(((x + 0.875) / lam) * 2 * Math.PI + Math.PI / 2 * 0 - t * (spec.focus === 'frequency' ? 4 : 1.5)) * A * (spec.focus === 'amplitude' ? (0.8 + Math.sin(t * 0.6) * 0.25) : 1); });
    }
    return { group: g, sway: true, update };
  };

  B.matter = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    k.add(new THREE.BoxGeometry(1.4, 1.4, 1.4), 0xffffff, 0, -0.1, 0, { transparent: true, opacity: 0.12, depthWrite: false });
    const P = []; const s = spec.state;
    const n = s === 'solid' ? 27 : s === 'liquid' ? 22 : 12;
    for (let i = 0; i < n; i += 1) {
      const home = s === 'solid' ? [((i % 3) - 1) * 0.3, (Math.floor(i / 3) % 3 - 1) * 0.3 - 0.1, (Math.floor(i / 9) - 1) * 0.3] : [((i * 37) % 11 / 10 - 0.5) * 1.1, s === 'liquid' ? -0.55 + ((i * 13) % 5) * 0.12 : ((i * 17) % 11 / 10 - 0.5) * 1.1 - 0.1, ((i * 29) % 7 / 6 - 0.5) * 1.1];
      P.push({ m: k.add(new THREE.SphereGeometry(0.11, 14, 10), s === 'solid' ? COL.blue : s === 'liquid' ? COL.sky : 0xa5b4fc, home[0], home[1], home[2]), home, v: [Math.sin(i) * 0.6, Math.cos(i * 1.3) * 0.6, Math.sin(i * 2.1) * 0.6] });
    }
    k.label(s === 'solid' ? 'Solid: packed tight, they only jiggle' : s === 'liquid' ? 'Liquid: close, but they slide past' : 'Gas: far apart, moving fast', { at: [0, 0.95, 0.1], size: 0.18 });
    return { group: g, sway: true, update(t, dt) {
      P.forEach((p, i) => {
        if (s === 'solid') p.m.position.set(p.home[0] + Math.sin(t * 9 + i) * 0.02, p.home[1] + Math.cos(t * 11 + i) * 0.02, p.home[2]);
        else if (s === 'liquid') p.m.position.set(p.home[0] + Math.sin(t * 1.2 + i) * 0.12, p.home[1] + Math.sin(t * 2 + i * 0.7) * 0.03, p.home[2] + Math.cos(t + i) * 0.1);
        else { const q = p.m.position; for (let a = 0; a < 3; a += 1) { const key = 'xyz'[a]; q[key] += p.v[a] * (dt || 0.016); const lim = 0.6; const c = a === 1 ? -0.1 : 0; if (q[key] > c + lim || q[key] < c - lim) p.v[a] *= -1; } }
      });
    } };
  };

  function iconCard(THREE, mat, k, word, x, y, size) {
    const c = document.createElement('canvas'); c.width = 192; c.height = 224; const x2 = c.getContext && c.getContext('2d');
    if (x2 && x2.fillRect) {
      x2.fillStyle = '#ffffff'; roundRect(x2, 0, 0, 192, 224, 30); x2.fill && x2.fill();
      x2.textAlign = 'center'; x2.textBaseline = 'middle';
      const icon = ICONS[word.toLowerCase()];
      if (icon) { x2.font = '96px serif'; x2.fillText(icon, 96, 92); }
      x2.fillStyle = '#0f1e35'; x2.font = `800 ${icon ? 32 : 44}px Inter, system-ui, sans-serif`;
      const shown = say(word);
      x2.fillText(shown.length > 11 ? shown.slice(0, 10) + '…' : shown, 96, icon ? 186 : 112);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
    sp.scale.set(size * 0.86, size, 1); sp.position.set(x, y, 0.1);
    return sp;
  }

  B.chain = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const items = spec.items.slice(0, 5); const n = items.length; const cards = [];
    if (spec.loop) {
      // A cycle (like the engineering design process): cards on a ring, arrows round it.
      const R = 0.78; const at = (i) => { const a = Math.PI / 2 - (i / n) * Math.PI * 2; return [Math.cos(a) * R * 1.25, Math.sin(a) * R - 0.05]; };
      items.forEach((w, i) => {
        const [x, y] = at(i); const c = iconCard(THREE, mat, k, w, x, y, 0.5); g.add(c); cards.push(c);
        const [x2, y2] = at((i + 1) % n); const dx = x2 - x; const dy = y2 - y; const L = Math.hypot(dx, dy);
        k.arrow([x + (dx / L) * 0.3, y + (dy / L) * 0.3, 0], [x2 - (dx / L) * 0.3, y2 - (dy / L) * 0.3, 0], COL.orange, 0.022);
      });
      k.label('test, learn, improve', { at: [0, -0.12, 0.1], size: 0.12 });
    } else {
      items.forEach((w, i) => {
        const x = (i - (n - 1) / 2) * (2.3 / Math.max(n, 2)); const y = (i % 2 ? 0.1 : -0.15);
        const c = iconCard(THREE, mat, k, w, x, y, n > 4 ? 0.48 : 0.58); g.add(c); cards.push(c);
        if (i < n - 1) { const x2 = ((i + 1) - (n - 1) / 2) * (2.3 / Math.max(n, 2)); k.arrow([x + 0.2, y, 0], [x2 - 0.2, (i + 1) % 2 ? 0.1 : -0.15, 0], COL.orange, 0.025); }
      });
      k.label('energy flows along the arrows', { at: [0, 0.85, 0.1], size: 0.17 });
    }
    return { group: g, sway: false, update(t) { cards.forEach((c, i) => { c.position.z = 0.1 + Math.max(0, Math.sin(t * 1.5 - i)) * 0.2; }); } };
  };
  // Natural selection: four generations of beetles. The trait that helps
  // (green, hidden on the leaves) becomes more common each generation.
  B.population = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    k.add(new THREE.BoxGeometry(2.5, 1.9, 0.05), 0x15803d, 0, -0.05, -0.08);
    const share = [0.25, 0.5, 0.75, 0.92]; const bugs = [];
    share.forEach((f, row) => {
      const y = 0.62 - row * 0.42;
      k.label(`gen ${row + 1}`, { at: [-1.02, y, 0.1], size: 0.12 });
      for (let i = 0; i < 8; i += 1) {
        const green = i / 8 < f; const x = -0.62 + i * 0.22;
        const bug = new THREE.Group(); bug.position.set(x, y, 0.02); g.add(bug);
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), mat(green ? 0x16a34a : 0xb45309)); body.scale.set(0.8, 1, 0.5); bug.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), mat(0x1f2937)); head.position.set(0, 0.08, 0.01); bug.add(head);
        bugs.push({ bug, row, i, green });
      }
    });
    k.label(spec.trait === 'chosen' ? 'breeders pick the trait they want' : 'the trait that helps survival spreads', { at: [0, 1.12, 0.1], size: 0.17 });
    k.label('green beetles hide on leaves', { at: [0, -1.12, 0.1], size: 0.14, color: '#166534' });
    return { group: g, sway: true, update(t) { const show = Math.floor(t * 0.6) % 5; bugs.forEach((b) => { b.bug.visible = b.row <= show - 1 || show === 0; b.bug.rotation.z = Math.sin(t * 3 + b.i + b.row) * 0.2; }); } };
  };

  B.punnett = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const a = spec.p1.split(''); const b = spec.p2.split('');
    const cell = 0.52;
    const dominant = (s) => /[A-Z]/.test(s);
    for (let i = 0; i < 2; i += 1) for (let j = 0; j < 2; j += 1) {
      const pair = [a[j], b[i]].sort((p, q) => (dominant(q) ? 1 : 0) - (dominant(p) ? 1 : 0)).join('');
      const col = dominant(pair) ? COL.blue : COL.orange;
      k.add(new THREE.BoxGeometry(cell * 0.95, cell * 0.95, 0.06), col, (j - 0.5) * cell + 0.15, (0.5 - i) * cell - 0.15, 0, { transparent: true, opacity: 0.85 });
      k.label(pair, { at: [(j - 0.5) * cell + 0.15, (0.5 - i) * cell - 0.15, 0.1], size: 0.2, bg: null, color: '#ffffff' });
    }
    a.forEach((x, j) => k.label(x, { at: [(j - 0.5) * cell + 0.15, 0.48, 0.1], size: 0.2 }));
    b.forEach((x, i) => k.label(x, { at: [-0.55, (0.5 - i) * cell - 0.15, 0.1], size: 0.2 }));
    const kids = []; for (let j = 0; j < 2; j += 1) for (let i = 0; i < 2; i += 1) kids.push([a[j], b[i]].join(''));
    const dom = kids.filter((p) => dominant(p)).length;
    k.label(`${spec.p1} × ${spec.p2}: ${dom}/4 show the dominant trait`, { at: [0, 0.95, 0.1], size: 0.18 });
    return { group: g, sway: true, update: null };
  };

  B.dna = (THREE, mat) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    for (let i = 0; i < 22; i += 1) {
      const y = (i - 11) * 0.09; const a = i * 0.55;
      k.add(new THREE.SphereGeometry(0.06, 10, 8), COL.blue, Math.cos(a) * 0.4, y, Math.sin(a) * 0.4);
      k.add(new THREE.SphereGeometry(0.06, 10, 8), COL.pink, -Math.cos(a) * 0.4, y, -Math.sin(a) * 0.4);
      const rung = k.add(new THREE.CylinderGeometry(0.018, 0.018, 0.8, 6), [COL.orange, COL.green][i % 2], 0, y, 0);
      rung.rotation.set(0, -a, Math.PI / 2);
    }
    k.label('DNA: a twisted ladder of base pairs', { at: [0, 1.2, 0.3], size: 0.18 });
    return { group: g, sway: false, update(t, dt) { g.rotation.y += dt * 0.3; } };
  };

  B.magnet = (THREE, mat) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    k.add(new THREE.BoxGeometry(0.7, 0.3, 0.3), COL.red, -0.35, 0, 0); k.add(new THREE.BoxGeometry(0.7, 0.3, 0.3), COL.blue, 0.35, 0, 0);
    k.label('N', { at: [-0.45, 0, 0.2], size: 0.2, bg: null, color: '#ffffff' }); k.label('S', { at: [0.45, 0, 0.2], size: 0.2, bg: null, color: '#ffffff' });
    const filings = [];
    [0.35, 0.55, 0.75].forEach((r) => [-1, 1].forEach((s) => { const arc = k.add(new THREE.TorusGeometry(r + 0.4, 0.01, 6, 48, Math.PI), COL.grey); arc.rotation.z = s > 0 ? 0 : Math.PI; arc.scale.y = 0.75; for (let q = 0; q < 3; q += 1) filings.push({ m: k.add(new THREE.SphereGeometry(0.03, 8, 6), COL.ink), r: r + 0.4, s, q }); }));
    k.label('field lines run from N to S', { at: [0, 1.05, 0.1], size: 0.18 });
    return { group: g, sway: true, update(t) { filings.forEach((f) => { const a = ((t * 0.3 + f.q / 3) % 1) * Math.PI; const ang = f.s > 0 ? Math.PI - a : Math.PI + a; f.m.position.set(Math.cos(ang) * f.r, Math.sin(ang) * f.r * 0.75, 0); }); } };
  };

  B.earthlayers = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const ball = new THREE.Group(); g.add(ball);
    // A quarter is cut away (facing the class) so every layer shows.
    const L = [['crust', 0.9, 0x2563eb], ['mantle', 0.82, 0xc2410c], ['outer core', 0.5, 0xf59e0b], ['inner core', 0.26, 0xfde047]];
    L.forEach(([name, r, c]) => {
      const hot = spec.focus === name;
      ball.add(new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28, Math.PI * 0.75, Math.PI * 1.5), mat(c, { side: THREE.DoubleSide, emissive: hot ? 0x553300 : 0x000000 })));
    });
    // green land patches on the crust
    [[0.4, 0.5], [-0.6, -0.2], [0.1, -0.7], [-0.3, 0.75]].forEach(([u, v]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mat(0x15803d)); const th = u * Math.PI; m.position.set(Math.sin(th) * 0.86 * Math.cos(v), Math.sin(v) * 0.86, -Math.cos(th) * 0.86 * Math.cos(v)); m.scale.set(1, 0.6, 0.25); m.lookAt(0, 0, 0); ball.add(m); });
    ball.rotation.set(0.25, 0.5, 0);
    L.forEach(([name, r], i) => {
      const hot = spec.focus === name; const y = 0.62 - i * 0.42; const tx = (i === 0 ? 0.86 : r * 0.55) * 0.9;
      k.seg([tx, y * 0.5 + (i === 0 ? 0.25 : 0), 0.5], [1.05, y, 0.5], 0xe2e8f0, 0.008);
      k.label(name, { at: [1.35, y, 0.55], size: hot ? 0.19 : 0.14, color: hot ? '#b45309' : '#0f1e35' });
    });
    k.label("Earth's layers", { at: [0, 1.15, 0.1], size: 0.22 });
    return { group: g, sway: false, update(t) { ball.rotation.y = 0.5 + Math.sin(t * 0.3) * 0.15; } };
  };

  B.energy = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const keBar = k.add(new THREE.BoxGeometry(0.16, 1, 0.16), COL.red, 0.95, -0.4, 0); const peBar = k.add(new THREE.BoxGeometry(0.16, 1, 0.16), COL.blue, 1.18, -0.4, 0);
    k.label('KE', { at: [0.95, -1.05, 0.1], size: 0.13 }); k.label('PE', { at: [1.18, -1.05, 0.1], size: 0.13 });
    const ball = k.add(new THREE.SphereGeometry(0.1, 18, 12), COL.orange, 0, 0, 0.05);
    let pos;
    if (spec.kind === 'pendulum') {
      k.add(new THREE.BoxGeometry(0.8, 0.04, 0.1), COL.ink, -0.3, 0.75, 0);
      const rod = k.seg([-0.3, 0.75], [-0.3, -0.45], COL.grey, 0.01);
      pos = (t) => { const a = Math.sin(t * 1.8) * 0.7; const x = -0.3 + Math.sin(a) * 1.2; const y = 0.75 - Math.cos(a) * 1.2; rod.position.set((x - 0.3) / 2, (y + 0.75) / 2, 0); rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x + 0.3, y - 0.75, 0).normalize()); return [x, y]; };
    } else {
      const f = (x) => 0.35 * Math.cos(x * 2.4) - 0.1 + (x < -0.8 ? (-(x + 0.8)) * 0.6 : 0);
      const pts = []; for (let x = -1.2; x <= 0.7; x += 0.05) pts.push([x, f(x), 0]);
      k.tube(pts, 0x64748b, 0.03);
      pos = (t) => { const x = -1.1 + (Math.sin(t * 0.7) * 0.5 + 0.5) * 1.75; return [x, f(x) + 0.12]; };
    }
    k.label(spec.kind === 'pendulum' ? 'high = more potential, low = more kinetic' : 'energy changes form, the total stays the same', { at: [0, 1.0, 0.1], size: 0.16 });
    return { group: g, sway: false, update(t) { const [x, y] = pos(t); ball.position.set(x, y, 0.05); const pe = clamp((y + 0.5) / 1.2, 0.05, 1); peBar.scale.y = pe; keBar.scale.y = 1.05 - pe; peBar.position.y = -0.9 + pe / 2; keBar.position.y = -0.9 + (1.05 - pe) / 2; } };
  };

  B.plant = (THREE, mat) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    k.add(new THREE.CylinderGeometry(0.1, 0.16, 0.9, 12), 0x78350f, 0, -0.45, 0);
    [[0, 0.25, 0, 0.5], [-0.3, 0.05, 0.1, 0.35], [0.3, 0.1, -0.1, 0.38], [0, 0.55, 0, 0.32]].forEach(([x, y, z, r]) => k.add(new THREE.IcosahedronGeometry(r, 1), 0x16a34a, x, y, z));
    const roots = []; for (let i = 0; i < 5; i += 1) roots.push(k.seg([0, -0.9], [(i - 2) * 0.18, -1.15], 0x92400e, 0.015));
    const sunBall = k.add(new THREE.SphereGeometry(0.15, 16, 12), COL.yellow, 0.85, 0.8, 0, { emissive: 0xb45309 });
    return { group: g, sway: false, update(t) { sunBall.position.y = 0.8 + Math.sin(t) * 0.1; g.rotation.y = Math.sin(t * 0.3) * 0.3; } };
  };

  // A real organ: shows a picture card at once, then swaps in the lifelike model when it
  // has loaded. If the model can't load (old phone, no connection), the card stays.
  B.organ = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const card = iconCard(THREE, mat, k, spec.organ, 0, 0, 0.9); g.add(card);
    const O = typeof window !== 'undefined' ? window.BoardsyOrgans : null;
    let live = null; let tag = null; let focus = spec.focus || ''; let credit = null;
    const named = () => { const n = focus || spec.organ; return n.charAt(0).toUpperCase() + n.slice(1); };
    const retag = () => { if (tag) g.remove(tag); tag = k.label(named(), { at: [0, -1.3, 0.3], size: 0.2 }); };
    retag();
    if (O && O.ready()) {
      O.load(THREE, spec.organ).then((m) => {
        live = m; m.setFocus(focus); g.remove(card); g.add(m.group);
        credit = k.label('3D model: HuBMAP Human Reference Atlas, CC BY 4.0', { at: [0, -1.58, 0.3], size: 0.075, bg: 'rgba(15,30,53,0.55)', color: '#e2e8f0', bold: 600 });
      }).catch((e) => { if (typeof console !== 'undefined') console.warn('[theater] organ model', e && e.message); });
    }
    return {
      group: g, sway: true, organ: spec.organ,
      // A new step about the same organ only moves the glow, so the model stays put.
      setFocus(f) { focus = f || ''; if (live) live.setFocus(focus); retag(); },
      update(t, dt) { if (live) live.update(t, dt); else card.position.y = Math.sin(t * 1.2) * 0.06; },
    };
  };

  B.cards = (THREE, mat, spec) => {
    const g = new THREE.Group(); const k = kit(THREE, mat, g);
    const terms = (spec.terms || []).slice(0, 3); const n = terms.length || 1; const cards = [];
    terms.forEach((w, i) => { const c = iconCard(THREE, mat, k, String(w), (i - (n - 1) / 2) * 0.8, 0, 0.75); g.add(c); cards.push(c); });
    return { group: g, sway: false, update(t) { cards.forEach((c, i) => { c.position.y = Math.sin(t * 1.2 + i) * 0.08; }); } };
  };

  function build(THREE, mat, spec) {
    const fn = B[spec && spec.type] || B.cards;
    const out = fn(THREE, mat, spec || { type: 'cards', terms: [] });
    out.kind = spec ? spec.type : 'cards';
    return out;
  }

  // What the AI is told it can pick from (kept short; the server adds it to the prompt).
  const PROMPT = `Each beat may also have "model": the 3D model the class sees beside the board for that step. Use the real numbers from that beat. Pick one:
{"type":"graph","fn":"2x+3"} | {"type":"triangles","a":{"name":"ABC","sides":[3,4,5]},"b":{"name":"DEF","sides":[3,4,5]},"rule":"sss|sas|asa|aas|hl|similar|congruent"} | {"type":"triangle","name":"ABC","sides":[3,4,5],"squares":true} | {"type":"angles","kind":"parallel|triangle|pair","values":[65]} | {"type":"fraction","parts":[[3,4],[1,2]]} | {"type":"percent","value":35} | {"type":"balance","left":"2x+3","right":"11"} | {"type":"numberline","points":[-3,2],"hop":[-3,2]} | {"type":"points","points":[[2,3],[-1,4]],"line":true} | {"type":"bars","values":[3,5,7],"mean":true} | {"type":"solid","shape":"cube|prism|cylinder|cone|sphere|pyramid","r":2,"h":5,"l":4,"w":3} | {"type":"circle","r":3,"show":"radius|diameter|circumference|area"} | {"type":"rect","w":6,"h":4,"show":"area|perimeter"} | {"type":"power","base":2,"exp":3} | {"type":"probability","kind":"coin|dice|spinner|marbles","counts":{"red":3,"blue":2}} | {"type":"ratio","a":3,"b":2} | {"type":"atom","element":"C"} | {"type":"molecule","formula":"H2O|CO2|O2|H2|N2|CH4|NH3|NaCl|HCl|O3|C6H12O6"} | {"type":"cell","kind":"plant|animal","focus":"nucleus|mitochondria|chloroplast|cell wall|membrane|vacuole"} | {"type":"photosynthesis","focus":"light|water|co2|oxygen|glucose"} | {"type":"watercycle","focus":"evaporation|condensation|precipitation|collection"} | {"type":"space","kind":"solar|moon|seasons|eclipse","focus":"mars"} | {"type":"gravity","kind":"apple|orbit"} (an apple falling from a tree, or the Moon held in orbit by the same pull) | {"type":"rocket"} (a rocket lifting off: thrust up, weight down) | {"type":"circular"} (a car going round a track: speed along the track, centripetal force toward the center) | {"type":"forces","arrows":[{"dir":"right","size":10,"label":"push"}],"object":"box|car|ball"} | {"type":"circuit","kind":"series|parallel","bulbs":2,"closed":true} | {"type":"wave","kind":"transverse|longitudinal","focus":"amplitude|wavelength|frequency"} | {"type":"matter","state":"solid|liquid|gas"} | {"type":"chain","items":["grass","rabbit","fox"]} | {"type":"population","trait":"survive|chosen"} | {"type":"punnett","p1":"Bb","p2":"bb"} | {"type":"dna"} | {"type":"magnet"} | {"type":"earthlayers","focus":"crust|mantle|outer core|inner core"} | {"type":"energy","kind":"pendulum|coaster"} | {"type":"plant"} | {"type":"organ","organ":"heart|lungs|brain|kidney|liver|eye|intestine","focus":"left ventricle"} (a lifelike organ; focus is one of its parts, e.g. heart: right atrium, left atrium, right ventricle, left ventricle, septum, valves, aorta, pulmonary artery, pulmonary veins, vena cava, coronary arteries; lungs: trachea, bronchi, left lung, right lung; brain: frontal lobe, parietal lobe, temporal lobe, occipital lobe, cerebellum, brainstem; eye: cornea, iris, pupil, lens, retina, optic nerve)
Leave "model" out when none of these fits the beat.`;

  return { specFor, fromText: fromTextAny, topicSpec, sanitize, relevant, build, mathOf, parseFn, linearOf, organOf, ORGANS, ORGAN_PARTS, TYPES, PROMPT, FITS };
}));
