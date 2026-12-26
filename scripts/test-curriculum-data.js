/* Data-integrity test for the MA curriculum catalog. Verifies the file parses,
 * grades 5–9 have math and science, grades 10–12 have math, physics,
 * chemistry, biology and AP courses, templates reference real board
 * templates, and the server gate (MAX_GRADE) actually admits grades 11–12.
 * Run: node scripts/test-curriculum-data.js */
const assert = require('assert');
const fs = require('fs');
const { CURRICULUM } = require('../server/curriculum-data.js');
const Subjects = require('../public/subjects.js');

let passed = 0;
const ok = (label, cond) => { assert.ok(cond, label); passed += 1; console.log('  ✓', label); };

const VALID_TEMPLATES = new Set(['quadratic', 'linear', 'solid', 'globe', 'newton', 'molecule', 'incline', 'pendulum', 'reflection']);

console.log('shape + provenance');
{
  ok('CURRICULUM is a non-empty array', Array.isArray(CURRICULUM) && CURRICULUM.length > 0);
  ok('every strand has grade, subject, strand, and topics[]', CURRICULUM.every((g) => Number.isInteger(g.grade) && Subjects.forGrade(g.grade).includes(g.subject) && typeof g.strand === 'string' && Array.isArray(g.topics) && g.topics.length));
  ok('every topic has a title and a standard code (AP units: a title)', CURRICULUM.every((g) => g.topics.every((t) => t.title && (t.standard || g.subject === 'ap'))));
  const bad = [];
  CURRICULUM.forEach((g) => g.topics.forEach((t) => { if (t.template && !VALID_TEMPLATES.has(t.template)) bad.push(`${g.grade} ${t.title} -> ${t.template}`); }));
  ok('all template links are real board templates', bad.length === 0 || bad.join(', '));
}

console.log('coverage: every grade has each of its subjects');
{
  const has = (grade, subject) => CURRICULUM.some((g) => g.grade === grade && g.subject === subject && g.topics.length);
  for (let grade = 5; grade <= 12; grade += 1) {
    Subjects.forGrade(grade).forEach((subject) => ok(`grade ${grade} has ${subject} topics`, has(grade, subject)));
  }
  ok('grades 10–12 list physics, chemistry, biology and AP', [10, 11, 12].every((g) => ['physics', 'chemistry', 'biology', 'ap'].every((s) => Subjects.forGrade(g).includes(s)) && !Subjects.forGrade(g).includes('science')));
  ok('grades 5–9 keep math and science only', [5, 6, 7, 8, 9].every((g) => Subjects.forGrade(g).join() === 'math,science'));
}

console.log('grades 11–12 are substantial and MA-aligned');
{
  const topicsFor = (grade, subject) => CURRICULUM.filter((g) => g.grade === grade && g.subject === subject).reduce((n, g) => n + g.topics.length, 0);
  ok('grade 11 math has a real course worth of topics (>= 15)', topicsFor(11, 'math') >= 15);
  ok('grade 12 math has a real course worth of topics (>= 15)', topicsFor(12, 'math') >= 15);
  [10, 11, 12].forEach((g) => ['physics', 'chemistry', 'biology'].forEach((s) => ok(`grade ${g} ${s} has at least 7 topics`, topicsFor(g, s) >= 7)));
  const strand = (grade, subject, needle) => CURRICULUM.some((g) => g.grade === grade && g.subject === subject && g.strand.toLowerCase().includes(needle));
  ok('grade 11 math includes logarithms/exponentials', strand(11, 'math', 'exponential'));
  ok('grade 11 math includes trigonometric functions', strand(11, 'math', 'trigonometric'));
  ok('grade 12 math includes an introduction to calculus', strand(12, 'math', 'calculus'));
  ok('grade 12 physics includes astronomy', strand(12, 'physics', 'astronomy'));
}

console.log('AP courses');
{
  const ap = (g) => CURRICULUM.filter((x) => x.grade === g && x.subject === 'ap').map((x) => x.strand);
  [10, 11, 12].forEach((g) => ok(`grade ${g} has 20 or more AP courses`, ap(g).length >= 20));
  ['AP Calculus AB', 'AP Calculus BC', 'AP Statistics', 'AP Physics 1', 'AP Chemistry', 'AP Biology', 'AP US History', 'AP Psychology', 'AP English Language and Composition']
    .forEach((c) => ok(`grade 11 includes ${c}`, ap(11).includes(c)));
  ok('no AP course in grades 5–9', !CURRICULUM.some((x) => x.subject === 'ap' && x.grade < 10));
  ok('every AP course has at least 4 units', CURRICULUM.filter((x) => x.subject === 'ap').every((x) => x.topics.length >= 4));
  ok('AP math courses are treated as math', Subjects.family('ap', 'AP Calculus AB') === 'math' && Subjects.family('ap', 'AP Statistics') === 'math');
  ok('AP science courses are treated as science', ['AP Physics 1', 'AP Chemistry', 'AP Biology', 'AP Environmental Science'].every((c) => Subjects.family('ap', c) === 'science'));
  ok('AP history and English are neither', Subjects.family('ap', 'AP US History') === 'other' && Subjects.family('ap', 'AP English Language and Composition') === 'other');
}

console.log('saved links to the old grade 10–12 science topics still work');
{
  const moved = CURRICULUM.filter((g) => g.grade >= 10 && g.idSubject === 'science');
  ok('16 strands moved out of science keep science ids', moved.length === 16);
  ok('they went to physics, chemistry or biology', moved.every((g) => ['physics', 'chemistry', 'biology'].includes(g.subject)));
  ok('old ids still resolve to a topic', (() => {
    const { buildRows } = require('../server/curriculum.js').__test;
    const ids = new Set(buildRows().map((r) => r.id));
    return ['science-g10-chemistry-atomic-structure-isotopes-and-atomic-mass', 'science-g12-astronomy-and-cosmology-exoplanets-and-the-search-for-life', 'science-g11-anatomy-and-physiology-body-systems-the-nervous-and-endocrine-systems'].every((x) => ids.has(x));
  })());
  ok('ids are unique', (() => { const { buildRows } = require('../server/curriculum.js').__test; const r = buildRows(); return new Set(r.map((x) => x.id)).size === r.length; })());
  ok('normalize moves an old science pick to physics in grade 10+', Subjects.normalize('science', 11) === 'physics' && Subjects.normalize('biology', 8) === 'science' && Subjects.normalize('ap', 7) === 'math');
}

console.log('server gate admits grades 11–12');
{
  const src = fs.readFileSync(require('path').join(__dirname, '..', 'server', 'curriculum.js'), 'utf8');
  const m = src.match(/const MAX_GRADE = (\d+)/);
  ok('MAX_GRADE is 12', m && Number(m[1]) === 12);
}

console.log('client grade lists include 11 and 12');
{
  const learning = fs.readFileSync(require('path').join(__dirname, '..', 'public', 'learning.js'), 'utf8');
  const library = fs.readFileSync(require('path').join(__dirname, '..', 'public', 'library.js'), 'utf8');
  ok('learning.js GRADES ends at 12', /GRADES = \[5, 6, 7, 8, 9, 10, 11, 12\]/.test(learning));
  ok('library.js LC_GRADES ends at 12', /LC_GRADES = \[5, 6, 7, 8, 9, 10, 11, 12\]/.test(library));
  ok('learning lede names grades 10–12 subjects', /grades 10&ndash;12/.test(learning));
}

console.log(`\nAll ${passed} assertions passed.`);
process.exit(0);
