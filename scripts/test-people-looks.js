// The looks students can pick (public/people3d.js) and the files each one needs.
const fs = require('fs');
const path = require('path');
const P = require('../public/people3d.js');

let failed = 0;
const ok = (name, cond) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); if (!cond) failed += 1; };
const dir = path.join(__dirname, '..', 'public', 'people3d');

ok('there are 5 looks to pick from', P.LOOKS.length === 5);
ok('each look has a name, a model and a picture', P.LOOKS.every((l) => l.name && fs.existsSync(path.join(dir, `${l.file}.glb`)) && fs.existsSync(path.join(dir, 'looks', `${l.id}.jpg`))));
ok('two looks are skirts', P.LOOKS.filter((l) => l.skirt).length === 2);
ok('a look is found by its id', P.look('kid-5').skirt === 'denim');
ok('a number still picks a look', P.LOOKS.some((l) => l.id === P.look(7).id));
ok('with no saved pick, there is no look yet', P.mine() === '');
const credits = fs.readFileSync(path.join(dir, 'CREDITS.md'), 'utf8');
ok('every model is in the credits', P.LOOKS.every((l) => credits.includes(`${l.file}.glb`)));
ok('the headscarf model is no longer used', !credits.includes('Female_Child_02'));
ok('the woman teacher wears her own fitted skirt (no added cone) and is built from Female_Adult_15', !P.CAST['teacher-f'].skirt && credits.includes('| teacher-f.glb | Adults/Female_Adult_15 |'));
// High school students are teenagers; grades 5 to 8 are children.
ok('there are 6 high school looks, each with a model, a picture and credits', P.TEEN_LOOKS.length === 6 && P.TEEN_LOOKS.every((l) => l.name && fs.existsSync(path.join(dir, `${l.file}.glb`)) && fs.existsSync(path.join(dir, 'looks', `${l.id}.jpg`)) && credits.includes(`| ${l.file}.glb |`)));
ok('grade 9 and up get the teenage looks', P.forGrade(9) === P.TEEN_LOOKS && P.forGrade(12) === P.TEEN_LOOKS);
ok('grades 5 to 8 get the children', [5, 6, 7, 8].every((g) => P.forGrade(g) === P.LOOKS));
ok('a child look turns into the same style for high school and back', P.ageLook('kid-3', 10) === 'teen-3' && P.ageLook('teen-3', 6) === 'kid-3' && P.ageLook('kid-2', 7) === 'kid-2');
ok('every child look has a teenage match', P.LOOKS.every((l) => /^teen-/.test(P.ageLook(l.id, 11))));
ok('every teenage look has a child match', P.TEEN_LOOKS.every((l) => /^kid-/.test(P.ageLook(l.id, 5))));
ok('older grades stand taller', [5, 6, 7, 8, 9, 10, 11, 12].every((g, i, a) => !i || P.heightFor(g) > P.heightFor(a[i - 1])) && P.heightFor(12) < 1.85);
ok('a number picks a teenager for high school', /^teen-/.test(P.look(3, 10).id) && /^kid-/.test(P.look(3, 6).id));
ok('a teenage look is found by its id', P.look('teen-4').teen === true);
ok('the skirt looks have bare legs and blonde hair in the credits, no tights', /bare legs/.test(credits) && /blonde hair/.test(credits) && !/tights/.test(credits));
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'people3d.js'), 'utf8');
ok('the teacher aims the pointer stick at the board', /R\.aim\('RUpperArm', toward, point\)/.test(src) && /aim: new THREE\.Vector3\(3\.3, 1\.05, -2\.8\)/.test(src));

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
