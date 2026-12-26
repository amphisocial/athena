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

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');
