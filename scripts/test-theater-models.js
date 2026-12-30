#!/usr/bin/env node
// Tests for public/theater-models.js: the 3D model beside the theater's board
// must fit what the lesson is saying on each step, never a stand-in shape.
const path = require('path');
const M = require('../public/theater-models.js');
const tutor = require('../server/tutor.js');
const { CURRICULUM } = require('../server/curriculum-data.js');
const { LIB, detectKey } = require('../server/topic-examples.js');

let pass = 0; let fail = 0;
const ok = (name, cond, extra) => { if (cond) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ''}`); } };
const typeOf = (text, topicText) => { const s = M.fromText(text, topicText || ''); return s ? s.type : null; };

// 1. A step's own words pick the model.
const corpus = [
  ['For example, if AB=3, BC=4, AC=5 and DE=3, EF=4, DF=5, then the triangles match perfectly.', 'triangles'],
  ['SSS: if all three pairs of sides match, the triangles are congruent.', 'triangles'],
  ['f(x) = 2x + 3', 'graph'],
  ['Solve 2x + 3 = 11 by doing the same thing to both sides.', 'balance'],
  ['3/4 of the pizza is left.', 'fraction'],
  ['35% of 200 is 70.', 'percent'],
  ['Carbon has 6 protons in its nucleus.', 'atom'],
  ['Plants use sunlight to make glucose in photosynthesis.', 'photosynthesis'],
  ['The sun heats the lake and the water evaporates.', 'watercycle'],
  ['Cross Bb x bb to see the offspring.', 'punnett'],
  ['A 10 N push to the right and 4 N of friction to the left.', 'forces'],
  ['A car going round a circular track needs a centripetal force toward the center.', 'circular'],
  ['x > 3 means every number bigger than 3.', 'numberline'],
  ['The points (2, 3) and (4, 7) give a slope of 2.', 'points'],
  ['The mean of 3, 5, 7, 7, 9 is 6.2.', 'bars'],
  ['2³ = 2 × 2 × 2 = 8', 'power'],
  ['A cylinder with radius 2 and height 5.', 'solid'],
  ['A circle with radius 4 has circumference 8π.', 'circle'],
  ['A rectangle 6 by 4 has area 24.', 'rect'],
  ['Grass is eaten by a rabbit, which a fox eats: a food chain.', 'chain'],
  ['-3 + 5 = 2 on the number line.', 'numberline'],
  ['Flip a coin: heads or tails?', 'probability'],
  ['Two parallel lines cut by a transversal make a 65° angle.', 'angles'],
  ['A triangle has angles of 50° and 60°, so the third is 70°.', 'angles'],
  ['Water is H₂O: two hydrogens and one oxygen.', 'molecule'],
  ['A series circuit with 2 bulbs and a battery.', 'circuit'],
  ['The amplitude is the height of the wave.', 'wave'],
  ['Ice is a solid: its particles stay in place.', 'matter'],
  ['An apple falls from the tree because gravity pulls it down at 9.8 m/s².', 'gravity'],
  ['Gravity keeps the Moon in orbit around the Earth.', 'gravity'],
  ['The rocket pushes gas down, so the gas pushes the rocket up: action and reaction.', 'rocket']
];
corpus.forEach(([text, want]) => ok(`"${text.slice(0, 40)}…" → ${want}`, typeOf(text) === want, `got ${typeOf(text)}`));
ok('"solve 2x × 3" is not mistaken for a genetics cross', typeOf('solve 2x × 3') !== 'punnett');

// 2. The screenshot case: a congruence lesson shows two matching triangles, at every step.
const congruence = { title: 'Prove geometric theorems', strand: 'Congruence', subject: 'math', grade: 10 };
ok('a congruence topic with no lesson yet shows two triangles', M.specFor({ topic: congruence }).type === 'triangles');
const lesson = { hook: 'Are these two triangles the same?', beats: [
  { say: 'Congruent triangles are the same size and shape.', board: 'Congruent = same size, same shape' },
  { say: 'Match the sides in order.', board: 'AB ↔ DE, BC ↔ EF, AC ↔ DF' },
  { say: 'For example, if AB=3, BC=4, AC=5 and DE=3, EF=4, DF=5, then the triangles match perfectly.', board: 'AB=3, BC=4, AC=5; DE=3, EF=4, DF=5' },
  { say: 'So the triangles are congruent by SSS.', board: 'SSS' }
], check: { q: 'Which rule uses three pairs of sides?', choices: ['SSS', 'SAS', 'ASA'], answer: 0 } };
for (let st = -1; st <= 4; st += 1) {
  const s = M.specFor({ lesson, step: st, topic: congruence });
  ok(`congruence lesson step ${st} shows triangles`, s.type === 'triangles', `got ${s.type}`);
}
const s3 = M.specFor({ lesson, step: 2, topic: congruence });
ok('step 3 uses its own side lengths', JSON.stringify(s3.a.sides) === '[3,4,5]' && JSON.stringify(s3.b.sides) === '[3,4,5]');
const lesson2 = { hook: 'Same shape, different size?', beats: [{ say: 'Triangle ABC has sides 3, 4 and 5.', board: 'AB=3, BC=4, AC=5' }, { say: 'If DE=6, EF=8 and DF=10, the triangles are similar with scale factor 2.', board: 'DE=6, EF=8, DF=10' }] };
ok('the model changes when a step brings new numbers', M.specFor({ lesson: lesson2, step: 1, topic: congruence }).key !== M.specFor({ lesson, step: 2, topic: congruence }).key && M.specFor({ lesson: lesson2, step: 1, topic: congruence }).rule === 'similar');

// 3. Every topic in the curriculum gets a model that fits it (only body-system topics use picture cards).
const topics = []; CURRICULUM.forEach((u) => (u.topics || []).forEach((t) => topics.push({ title: t.title, strand: u.strand, subject: u.subject, grade: u.grade })));
const cardsOk = /body|homeostasis|feedback|sensory|circulatory|digestive|nervous|skeletal|organization of the human/i;
// AP history, English and the like get word cards (no model fits them).
const Subjects = require('../public/subjects.js');
const fam = (t) => Subjects.family(t.subject, t.strand);
const misses = topics.filter((t) => { const s = M.specFor({ topic: t }); if (fam(t) === 'other') return !s || s.type !== 'cards'; return !s || !M.TYPES.includes(s.type) || (s.type === 'cards' && !cardsOk.test(t.title)); });
ok(`all ${topics.length} curriculum topics get a fitting model`, misses.length === 0, misses.slice(0, 5).map((t) => t.title).join('; '));
const wrongKind = topics.filter((t) => fam(t) !== 'other').filter((t) => { const s = M.specFor({ topic: t }); return (fam(t) === 'math') !== ['graph', 'triangles', 'triangle', 'angles', 'fraction', 'percent', 'balance', 'numberline', 'points', 'bars', 'solid', 'circle', 'rect', 'power', 'probability', 'ratio', 'wave'].includes(s.type) && !(fam(t) === 'science' && ['wave', 'bars'].includes(s.type)); });
ok('math topics get math models and science topics get science models', wrongKind.length === 0, wrongKind.slice(0, 5).map((t) => `${t.subject}:${t.title}`).join('; '));
const spot = { 'Triangle congruence criteria': 'triangles', 'The Pythagorean theorem': 'triangle', 'The water cycle': 'watercycle', 'Natural selection': 'population', 'Plate tectonics': 'earthlayers', 'Seasons and Earth\'s tilt': 'space', 'Electric circuits': 'circuit', 'Mendelian inheritance': 'punnett', 'Photosynthesis': 'photosynthesis', 'Absolute value': 'numberline', 'Measures of center: mean, median, mode': 'bars', 'Volume of cylinders, cones, and spheres': 'solid' };
Object.keys(spot).forEach((title) => { const t = topics.find((x) => x.title === title); const s = t && M.specFor({ topic: t }); ok(`"${title}" → ${spot[title]}`, s && s.type === spot[title], s ? s.type : 'missing'); });

// 4. Library lessons (used when the AI is busy): every step gets a real model.
let libSteps = 0; const libBad = [];
Object.keys(LIB).forEach((key) => {
  const t = topics.find((x) => detectKey(x.title, x.subject) === key) || { title: key.replace(/_/g, ' '), subject: 'math' };
  const l = tutor.fallbackLesson(t, 'normal');
  if (!l) return;
  for (let st = -1; st <= l.beats.length; st += 1) { libSteps += 1; const s = M.specFor({ lesson: l, step: st, topic: t }); if (!s || !M.TYPES.includes(s.type)) libBad.push(`${key}:${st}`); }
});
ok(`library lessons get a model on every step (${libSteps} steps)`, libSteps > 100 && libBad.length === 0, libBad.slice(0, 5).join(', '));

// 5. Models named by the AI are checked: real types only, safe values, and they must fit the step.
ok('sanitize keeps a good model', M.sanitize({ type: 'triangles', a: { name: 'ABC', sides: [3, 4, 5] }, b: { name: 'DEF', sides: [3, 4, 5] }, rule: 'sss' }).type === 'triangles');
ok('sanitize drops unknown types', M.sanitize({ type: 'cube' }) === null && M.sanitize({ type: 'script', src: 'x' }) === null);
ok('sanitize drops bad values', M.sanitize({ type: 'percent', value: 'lots' }) === null && M.sanitize({ type: 'graph', fn: 'alert(1)' }) === null && M.sanitize(null) === null);
ok('sanitize keeps names short and plain', (() => { const s = M.sanitize({ type: 'chain', items: ['grass', '<img src=x>', 'fox'] }); return s && !s.items.some((x) => /</.test(x)); })());
ok('a model that does not fit the step is refused', M.relevant({ type: 'atom', element: 'C' }, 'Solve 2x + 3 = 11') === false && M.relevant({ type: 'balance', left: '2x+3', right: '11' }, 'Solve 2x + 3 = 11') === true);
const quad = { id: 1, title: 'Prove geometric theorems', strand: 'Congruence', subject: 'math', grade: 10 };
const raw = { hook: 'h', beats: [
  { say: 'Two triangles with sides 3, 4, 5 are congruent.', board: 'SSS', model: { type: 'triangles', a: { name: 'ABC', sides: [3, 4, 5] }, b: { name: 'DEF', sides: [3, 4, 5] }, rule: 'sss' } },
  { say: 'Now look at the corresponding angles carefully.', board: 'angles match', model: { type: 'atom', element: 'C' } },
  { say: 'And here is something risky to keep out.', board: 'x', model: { type: 'graph', fn: 'process.exit()' } }
] };
const n = tutor.normalizeLesson(raw, quad);
ok('normalizeLesson keeps a fitting model and drops the rest', n && n.beats[0].model && n.beats[0].model.type === 'triangles' && !n.beats[1].model && !n.beats[2].model);
ok('the AI prompt lists the models', tutor.buildPrompt(quad, 'normal').includes('"type":"triangles"'));

// 6. Every model builds without errors (a stand-in 3D library; real renders are checked by hand).
const stub = () => {
  const handler = { get(t, k) { if (k === Symbol.toPrimitive) return () => 1; if (k === 'x' || k === 'y' || k === 'z') return 0.5; if (k === 'length' || k === 'name') return new Proxy(function () {}, handler); if (!(k in t)) t[k] = new Proxy(function () {}, handler); return t[k]; }, apply() { return new Proxy(function () {}, handler); }, construct() { return new Proxy(function () {}, handler); } };
  return new Proxy(function () {}, handler);
};
// Real organs: the step's words pick the organ and the part that lights up.
[
  ['The left ventricle pumps blood out through the aorta.', 'heart', 'left ventricle'],
  ['Air goes down the trachea into the bronchi.', 'lungs', 'trachea'],
  ['The occipital lobe at the back handles vision.', 'brain', 'occipital lobe'],
  ['Light bends as it passes through the cornea.', 'eye', 'cornea'],
  ['Your kidneys filter blood and make urine.', 'kidney', ''],
  ['Most nutrients are absorbed in the small intestine.', 'intestine', ''],
].forEach(([text, organ, focus]) => {
  const s = M.fromText(text);
  ok(`organ for "${text}"`, s && s.type === 'organ' && s.organ === organ && s.focus === focus, JSON.stringify(s));
});
ok('"the heart of the problem" is not a heart', !(M.fromText('The heart of the problem is the slope.') || {}).organ);
ok('a model can ask for an organ', (M.sanitize({ type: 'organ', organ: 'heart', focus: 'aorta' }) || {}).focus === 'aorta');
ok('an unknown organ is refused', !M.sanitize({ type: 'organ', organ: 'spleen' }));
ok('body systems topic gets a real organ', M.specFor({ topic: { title: 'Human body systems', subject: 'science' } }).type === 'organ');

// Grades 10–12: physics, chemistry and biology use the science models; AP
// history and English get word cards, not a model read from their words.
ok('a gravity topic gets the falling apple', M.specFor({ topic: { title: 'Gravity and falling objects', subject: 'physics' } }).type === 'gravity');
ok('a rocket topic gets the lift-off', M.specFor({ topic: { title: 'Rockets and space exploration', subject: 'physics' } }).type === 'rocket');
ok('a model can ask for gravity or a rocket', (M.sanitize({ type: 'gravity', kind: 'orbit' }) || {}).kind === 'orbit' && (M.sanitize({ type: 'rocket' }) || {}).type === 'rocket');
ok('a push in newtons is still a forces model', typeOf('Gravity pulls the box down with 8 N.') === 'forces');
ok('a physics topic gets a science model', M.specFor({ topic: { title: 'Electric circuits', subject: 'physics' } }).type === 'circuit');
ok('a biology topic gets a real organ', M.specFor({ topic: { title: 'The circulatory and respiratory systems', subject: 'biology' } }).type === 'organ');
ok('an AP Biology unit gets a science model', M.specFor({ topic: { title: 'Cell structure and function', subject: 'ap', strand: 'AP Biology' } }).type !== 'cards');
ok('an AP history unit gets cards', M.specFor({ topic: { title: 'The Civil War and Reconstruction', subject: 'ap', strand: 'AP US History' } }).type === 'cards');
ok('a history lesson about an air force is not a physics force', M.specFor({ topic: { title: 'Global conflict in the twentieth century', subject: 'ap', strand: 'AP World History: Modern' }, lesson: { hook: 'War', beats: [{ say: 'The air force and the navy grew fast, and energy from oil moved armies.', board: 'Air force' }] }, step: 0 }).type === 'cards');

global.document = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
const THREE = stub(); const mat = () => stub();
const samples = M.TYPES.filter((t) => t !== 'cards' && t !== 'plant').map((t) => ({ t, s: topics.map((x) => M.specFor({ topic: x })).find((s) => s.type === t) || corpus.map(([x]) => M.fromText(x)).find((s) => s && s.type === t) }))
  .concat([{ t: 'plant', s: { type: 'plant' } }, { t: 'cards', s: { type: 'cards', terms: ['heart', 'lungs'] } }]);
samples.forEach(({ t, s }) => {
  if (!s) { ok(`a sample for ${t}`, false); return; }
  let err = null; try { const m = M.build(THREE, mat, s); m.update && m.update(1.5, 0.016); } catch (e) { err = e.message; }
  ok(`builds ${t}`, !err, err);
});


// Shows acted out on the stage: the step's words pick the scene.
const SH = require('../public/stage-shows.js');
[
  ['The car brakes hard and skids to a stop: friction from the road slows it.', 'friction'],
  ['Brake on ice and the car slides a long way.', 'friction'],
  ['In uniform circular motion a centripetal force points to the center.', 'circular'],
  ['Going round a bend you feel pushed outward, a centrifugal feeling.', 'circular'],
  ['The planets orbit the Sun in our solar system.', 'solar'],
  ['A 10 N push moves the box.', ''],
  ['3/4 of the pizza is left.', '']
].forEach(([text, want]) => ok(`show for "${text.slice(0, 40)}"`, SH.pick(null, text) === want, SH.pick(null, text)));
ok('a circular motion topic picks the race track', SH.pickTopic('Uniform circular motion') === 'circular');
ok('ice gives the two-lane friction run', SH.optionsFor('friction', 'brake on ice').ice === true);
ok('a planet named gets the spotlight', SH.optionsFor('solar', 'Mars is the red planet').focus === 'mars');
ok('circular motion gets its own model', typeOf('Centripetal force keeps the car on the round track.') === 'circular');
try {
  const THREE = require('/home/user/vendor/package/build/three.min.js');
  ['friction', 'circular', 'solar'].forEach((id) => {
    const sh = SH.build(THREE, id, {});
    let threw = null;
    try { for (let i = 0; i < 400; i += 1) sh.update(i * 0.05, 0.05); } catch (e) { threw = e; }
    ok(`the ${id} show builds and runs`, sh && sh.group && !threw, threw && threw.message);
  });
} catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

// A three.js object's position, rotation and scale can only be set, never replaced:
// Object.assign(mesh, { position }) throws, and on a phone that stopped every
// chemistry lesson on "Getting the lesson ready".
const fs = require('fs');
const pub = path.join(__dirname, '..', 'public');
fs.readdirSync(pub).filter((f) => f.endsWith('.js')).forEach((f) => {
  const src = fs.readFileSync(path.join(pub, f), 'utf8');
  const hit = src.match(/Object\.assign\(\s*new THREE\.[\s\S]{0,200}?\{\s*(position|rotation|scale|quaternion)\s*:/);
  ok(`${f} never replaces a 3D object's position, rotation or scale`, !hit, hit && hit[0].slice(0, 80));
});
const theaterSrc = fs.readFileSync(path.join(pub, 'theater.js'), 'utf8');
ok('a stage piece that fails to build never stops the lesson', /try \{ setTheme\(/.test(theaterSrc) && /T\.loading = false; T\.slow = false;\s*if \(scene3d\) \{ try \{ scene3d\.stepModel\(\); \}/.test(theaterSrc));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
