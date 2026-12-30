// Tests for English / Spanish / French: the page dictionary, the server's
// language handling, and the stage characters' lines in each language.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

let passed = 0; let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- load public/i18n.js with a tiny pretend browser -----------------------------
function loadClient(lang) {
  const store = { 'boardsy.lang': lang };
  const sandbox = {
    window: {},
    location: { search: '', origin: 'https://example.test', href: '' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { readyState: 'loading', documentElement: { setAttribute() {}, removeAttribute() {} }, addEventListener() {}, createElement: () => ({}), head: { appendChild() {} } },
    URLSearchParams
  };
  const code = fs.readFileSync(path.join(__dirname, '../public/i18n.js'), 'utf8');
  // eslint-disable-next-line no-new-func
  new Function('window', 'location', 'localStorage', 'document', 'URLSearchParams', code)(sandbox.window, sandbox.location, sandbox.localStorage, sandbox.document, URLSearchParams);
  return { T: sandbox.window.BoardsyI18n, store };
}

const es = loadClient('es').T;
const fr = loadClient('fr').T;
const en = loadClient('en').T;

test('the saved language is used', () => { assert.strictEqual(es.lang(), 'es'); assert.strictEqual(fr.lang(), 'fr'); assert.strictEqual(en.lang(), 'en'); });
test('an unknown saved language falls back to English', () => assert.strictEqual(loadClient('de').T.lang(), 'en'));
test('three languages are offered', () => assert.deepStrictEqual(es.LANGS.map((l) => l.id), ['en', 'es', 'fr']));
test('every dictionary line has English, Spanish and French', () => {
  es._words.forEach((w) => { assert.strictEqual(w.length, 3, w[0]); w.forEach((x) => assert.ok(typeof x === 'string' && x.length, w[0])); });
});
test('no English line is listed twice with different words', () => {
  const seen = new Map();
  es._words.forEach((w) => { if (seen.has(w[0])) assert.deepStrictEqual(seen.get(w[0]), w, w[0]); seen.set(w[0], w); });
});
test('first screens read in Spanish and French', () => {
  assert.strictEqual(es.tr("Hi! Who's here today?"), '¡Hola! ¿Quién está hoy?');
  assert.strictEqual(fr.tr("I'm a student"), 'Je suis élève');
  assert.strictEqual(es.tr('What grade are you in?'), '¿En qué grado estás?');
});
test('English stays as it is', () => assert.strictEqual(en.tr("Hi! Who's here today?"), "Hi! Who's here today?"));
test('spaces around a line are kept', () => assert.strictEqual(es.tr('  Next  '), '  Siguiente  '));
test('lines with numbers and names', () => {
  assert.strictEqual(es.tr('Step 2 of 5'), 'Paso 2 de 5');
  assert.strictEqual(fr.tr('Question 3 of 10'), 'Question 3 sur 10');
  assert.strictEqual(es.tr('Grade 7 · Science'), 'Grado 7 · Ciencias');
  assert.strictEqual(fr.tr('Grade 9'), '9e année');
  assert.strictEqual(es.tr('3 days in a row!'), '¡3 días seguidos!');
  assert.strictEqual(fr.tr('✋ Maya raised a hand'), '✋ Maya a levé la main');
  assert.strictEqual(es.tr('No science topics for grade 6 yet.'), 'Todavía no hay temas de ciencias para el grado 6.');
});
test('words it does not know stay in English', () => assert.strictEqual(es.tr('Pythagorean theorem'), 'Pythagorean theorem'));
test('Home and language words exist', () => { assert.strictEqual(es.tr('Home'), 'Inicio'); assert.strictEqual(fr.tr('Home'), 'Accueil'); });
test('speech language follows the pick', () => { assert.strictEqual(es.speech(), 'es-MX'); assert.strictEqual(fr.speech(), 'fr-FR'); assert.strictEqual(en.speech(), 'en-US'); });
test('?lang= in the address sets the language', () => {
  const store = {};
  const w = {};
  const code = fs.readFileSync(path.join(__dirname, '../public/i18n.js'), 'utf8');
  // eslint-disable-next-line no-new-func
  new Function('window', 'location', 'localStorage', 'document', 'URLSearchParams', code)(w, { search: '?lang=fr', origin: 'x' },
    { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem() {} },
    { readyState: 'loading', documentElement: { setAttribute() {}, removeAttribute() {} }, addEventListener() {}, createElement: () => ({}), head: { appendChild() {} } }, URLSearchParams);
  assert.strictEqual(w.BoardsyI18n.lang(), 'fr');
  assert.strictEqual(store['boardsy.lang'], 'fr');
});

// ---- server -----------------------------------------------------------------------
const i18n = require('../server/i18n');
const tutor = require('../server/tutor');
const practice = require('../server/practice');

test('the request header picks the language', () => {
  assert.strictEqual(i18n.fromReq({ headers: { 'x-boardsy-lang': 'es' } }), 'es');
  assert.strictEqual(i18n.fromReq({ headers: {}, query: { lang: 'fr' } }), 'fr');
  assert.strictEqual(i18n.fromReq({ headers: { 'x-boardsy-lang': 'xx' } }), 'en');
  assert.strictEqual(i18n.fromReq(null), 'en');
});
test('the AI is told to write in the language, keeping model names in English', () => {
  assert.strictEqual(i18n.instruction('en'), '');
  assert.ok(/Spanish/.test(i18n.instruction('es')));
  assert.ok(/French/.test(i18n.instruction('fr')));
  assert.ok(/"type"/.test(i18n.instruction('fr')) && /English/.test(i18n.instruction('fr')));
});
test('English lessons keep their old cache key; other languages get their own', () => {
  const t = { id: 'math-x', title: 'X' };
  assert.strictEqual(tutor.cacheKey(t, 'normal', 'en'), 'math-x|normal');
  assert.strictEqual(tutor.cacheKey(t, 'normal', 'es'), 'math-x|normal|es');
  assert.notStrictEqual(practice.cacheKey([t], { kind: 'quiz', level: 'easy', count: 5 }, 'fr'), practice.cacheKey([t], { kind: 'quiz', level: 'easy', count: 5 }, 'en'));
});

const asyncTests = [];
const atest = (name, fn) => asyncTests.push([name, fn]);

atest('a Spanish lesson is asked for in Spanish', async () => {
  let seen = '';
  const callAI = async (p) => { seen = p; return JSON.stringify({ hook: 'Hola', beats: [{ say: 'Los triángulos congruentes son iguales.', board: 'ABC ≅ DEF' }, { say: 'Lado, lado, lado lo prueba.', board: 'LLL' }] }); };
  const topic = { id: 'math-test-es', title: 'Triangle congruence criteria', grade: 10, subject: 'math', strand: 'Congruence' };
  const L = await tutor.explain(topic, { lang: 'es', callAI });
  assert.ok(/Spanish/.test(seen));
  assert.strictEqual(L.lang, 'es');
  assert.ok(tutor._cache.has('math-test-es|normal|es'));
  assert.ok(!tutor._cache.has('math-test-es|normal'));
});
atest('an English lesson prompt has no language line', async () => {
  let seen = '';
  const callAI = async (p) => { seen = p; return JSON.stringify({ hook: 'Hi', beats: [{ say: 'Congruent triangles match exactly.', board: 'ABC ≅ DEF' }, { say: 'Side side side proves it.', board: 'SSS' }] }); };
  await tutor.explain({ id: 'math-test-en', title: 'Triangle congruence criteria', grade: 10, subject: 'math' }, { callAI });
  assert.ok(!/LANGUAGE:/.test(seen));
});
atest('topic names are translated once and the English names kept', async () => {
  let calls = 0;
  const callAI = async (p) => { calls++; const list = JSON.parse(p.match(/\n(\[.*\])\n/)[1]); return JSON.stringify({ t: list.map((x) => `FR:${x}`) }); };
  const data = { grade: 7, subject: 'math', strands: [{ strand: 'Ratios', topics: [{ id: 'a', title: 'Unit rates' }, { id: 'b', title: 'Percents' }] }] };
  const out = await i18n.localTopics(data, 'fr', callAI);
  assert.strictEqual(out.strands[0].strand, 'FR:Ratios');
  assert.strictEqual(out.strands[0].strandEn, 'Ratios');
  assert.strictEqual(out.strands[0].topics[1].title, 'FR:Percents');
  assert.strictEqual(out.strands[0].topics[1].titleEn, 'Percents');
  await i18n.localTopics(data, 'fr', callAI);
  assert.strictEqual(calls, 1);
  assert.strictEqual(data.strands[0].topics[0].title, 'Unit rates');   // the original is not changed
});
atest('if translating fails, names stay in English', async () => {
  const out = await i18n.localTopic({ id: 'z', title: 'Mitosis', strand: 'Cells' }, 'es', async () => { throw new Error('down'); });
  assert.strictEqual(out.title, 'Mitosis');
  assert.strictEqual(out.titleEn, 'Mitosis');
});
atest('the English library lesson is translated when the AI lesson fails', async () => {
  const L = { hook: 'Hi', beats: [{ say: 'One', board: '1' }, { say: 'Two', board: '2' }], tryIt: null, check: { q: 'Q?', reveal: 'A' } };
  const callAI = async (p) => { const list = JSON.parse(p.match(/\n(\[.*\])\n/)[1]); return JSON.stringify({ t: list.map((x) => (x ? `ES:${x}` : '')) }); };
  const out = await i18n.translateLesson(L, 'es', callAI);
  assert.strictEqual(out.beats[1].say, 'ES:Two');
  assert.strictEqual(out.check.reveal, 'ES:A');
  assert.strictEqual(out.lang, 'es');
});
atest('practice is asked for in French', async () => {
  let first = '';
  const callAI = async (p) => { if (!first) first = p; return JSON.stringify({ title: 'Cartes', items: [{ front: 'Q1 ?', back: 'R1' }, { front: 'Q2 ?', back: 'R2' }, { front: 'Q3 ?', back: 'R3' }] }); };
  const r = practice.cleanRequest({ topicIds: ['x'], kind: 'flashcards', level: 'easy', count: 3 });
  await practice.make([{ id: 'x', title: 'Ratios', grade: 6, subject: 'math', strand: 'Ratios' }], r, { callAI, lang: 'fr' });
  assert.ok(/French/.test(first));
});

// ---- characters in each language ---------------------------------------------------
const AV = require('../public/theater-avatars.js');
test('ten characters, each with lines in all three languages', () => {
  assert.strictEqual(AV.LIST.length, 10);
  AV.LIST.forEach((c) => ['en', 'es', 'fr'].forEach((l) => {
    const x = c.lines[l];
    assert.ok(x && x.hello && x.right && x.wrong && Array.isArray(x.quips) && x.quips.length, `${c.id} ${l}`);
    assert.ok(c.blurb[l], `${c.id} blurb ${l}`);
  }));
});
test('no character is named after a film or comic character', () => {
  const banned = /doom|widow|natasha|spider|hulk|terminator|marvel|avenger|stark|banner|parker/i;
  AV.LIST.forEach((c) => { assert.ok(!banned.test(c.name), c.name); ['en', 'es', 'fr'].forEach((l) => assert.ok(!banned.test(JSON.stringify(c.lines[l])), `${c.id} ${l}`)); });
});
test('classmates and walkers can be built', () => { assert.strictEqual(typeof AV.buildKid, 'function'); assert.strictEqual(typeof AV.buildWalker, 'function'); });

// ---- labels that were still in English (Dec 26) ----------------------------------------
test('a label with an icon in front keeps the icon and translates the words', () => {
  assert.strictEqual(es.tr('🌐 Language'), '🌐 Idioma');
  assert.strictEqual(fr.tr('🌐 Language'), '🌐 Langue');
  assert.strictEqual(es.tr('🏠 Home'), '🏠 Inicio');
  assert.strictEqual(es.tr('🌐 Pythagorean theorem'), '🌐 Pythagorean theorem');
});
test('the board heading with a grade and a unit name', () => {
  assert.strictEqual(es.tr('Grade 10 · Congruencia'), 'Grado 10 · Congruencia');
  assert.strictEqual(fr.tr('Grade 10 · Congruence'), '10e année · Congruence');
});
test('3D model captions read in Spanish and French', () => {
  assert.strictEqual(es.tr('Plant cell · chloroplast'), 'Célula vegetal · cloroplasto');
  assert.strictEqual(fr.tr('8 protons · 8 neutrons · 8 electrons'), '8 protons · 8 neutrons · 8 électrons');
  assert.strictEqual(es.tr('Carbon (C)'), 'Carbono (C)');
  assert.strictEqual(es.tr('H₂O · water'), 'H₂O · agua');
  assert.strictEqual(fr.tr('keep it balanced → x = 4'), 'garde l’équilibre → x = 4');
  assert.strictEqual(es.tr('SSS: all 3 sides match'), 'LLL: los 3 lados son iguales');
  assert.strictEqual(es.tr('net force 6 N to the right'), 'fuerza neta de 6 N hacia la derecha');
  assert.strictEqual(fr.tr('25% = 25 out of 100'), '25 % = 25 sur 100');
});
test('every 3D model caption is translated in Spanish', () => {
  const MP = require.resolve('../public/theater-models.js');
  const prevWin = global.window; const prevDoc = global.document;
  global.window = { BoardsyI18n: es };
  const drawn = new Set();
  global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({ measureText: (x) => ({ width: String(x).length * 30 }), fillText: (x) => drawn.add(String(x)) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true }) }) };
  delete require.cache[MP];
  const MM = require(MP);
  const stub = () => { const h = { get(t, k) { if (k === Symbol.toPrimitive) return () => 1; if (k === 'x' || k === 'y' || k === 'z') return 0.5; if (!(k in t)) t[k] = new Proxy(function () {}, h); return t[k]; }, apply() { return new Proxy(function () {}, h); }, construct() { return new Proxy(function () {}, h); } }; return new Proxy(function () {}, h); };
  const specs = [{ type: 'photosynthesis' }, { type: 'cell', plant: true, focus: 'chloroplast' }, { type: 'watercycle', focus: 'evaporation' }, { type: 'earthlayers', focus: 'mantle' }, { type: 'wave' }, { type: 'chain', items: ['sun', 'grass', 'rabbit', 'fox'] }, { type: 'triangles', a: { name: 'ABC', sides: [3, 4, 5] }, b: { name: 'DEF', sides: [3, 4, 5] }, rule: 'sss' }, { type: 'atom', element: 'C' }];
  try {
    specs.forEach((s) => { try { const m = MM.build(stub(), () => stub(), s); if (m && m.update) m.update(1.5, 0.016); } catch (_) {} });
  } finally { global.window = prevWin; global.document = prevDoc; delete require.cache[MP]; }
  const english = /\b(sunlight|water in|glucose \+|Plant cell|chloroplast|evaporation|mantle|crust|wavelength|crest|sun|grass|rabbit|fox|all 3 sides|Carbon)\b/;
  const left = [...drawn].filter((t) => english.test(t));
  assert.ok(drawn.size > 10, `drew ${drawn.size} captions`);
  assert.deepStrictEqual(left, []);
});

(async () => {
  for (const [name, fn] of tests) {
    try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
  }
  for (const [name, fn] of asyncTests) {
    try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
