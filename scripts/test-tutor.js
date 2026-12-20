/*
 * Checks for the /learn avatar explainer (server/tutor.js) and the /learn and
 * /teach pages. No network, no database, no browser: the AI is a stub.
 */
const fs = require('fs');
const path = require('path');
const tutor = require('../server/tutor');
const { CURRICULUM } = require('../server/curriculum-data');
const { detectKey } = require('../server/topic-examples');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

const quad = { id: 't-quad', title: 'Factor quadratic expressions', grade: 9, subject: 'math', strand: 'Algebra' };
const unknown = { id: 't-unk', title: 'Properties of rational and irrational numbers', grade: 9, subject: 'math' };

(async () => {
  console.log('live picture for a topic');
  ok('quadratics get the parabola', tutor.visualFor('Factor quadratic expressions') === 'parabola');
  ok('slope gets the line', tutor.visualFor('Slope and linear equations') === 'line');
  ok('energy gets the pendulum', tutor.visualFor('Kinetic and potential energy') === 'pendulum');
  ok('waves get the wave', tutor.visualFor('Properties of waves') === 'wave');
  ok('cells get no picture', tutor.visualFor('Cell structure and function', 'science') === null);
  ok('"rational" is not a ratio', detectKey('Properties of rational and irrational numbers') === null);
  ok('science "function" is about cells', detectKey('Cell structure and function', 'science') === 'cell');

  console.log('\nAI reply is validated');
  const good = JSON.stringify({
    hook: 'Ever wondered why a thrown ball curves?',
    beats: [{ say: 'A quadratic has an x squared term in it.', board: 'y = ax² + bx + c' },
      { say: 'Drag a below zero and the U flips upside down.', board: 'a < 0 flips it' }],
    tryIt: 'Drag a to minus one.',
    check: { q: 'What does a negative a do?', choices: ['Flips it', 'Moves it left'], answer: 0, why: 'The sign of a sets which way it opens.' }
  });
  const l1 = tutor.normalizeLesson(tutor.safeJson('```json\n' + good + '\n```'), quad);
  ok('accepts a well-formed reply (even fenced)', l1 && l1.beats.length === 2 && l1.check.answer === 0 && l1.source === 'ai');
  ok('carries the visual from the topic, not the model', l1 && l1.visual === 'parabola');
  ok('rejects one beat', tutor.normalizeLesson({ beats: [{ say: 'Only one beat here.' }] }, quad) === null);
  const badCheck = tutor.normalizeLesson({ beats: [{ say: 'First beat is here.' }, { say: 'Second beat is here.' }], check: { q: 'Q?', choices: ['a', 'b'], answer: 5 } }, quad);
  ok('drops a check whose answer is out of range', badCheck && badCheck.check === null);
  const md = tutor.normalizeLesson({ beats: [{ say: '**Bold** words here.' }, { say: 'x = 2 → done here.' }] }, quad);
  ok('strips markdown and arrows from spoken text', md && md.beats[0].say === 'Bold words here.' && !/→/.test(md.beats[1].say));
  ok('garbage is not JSON', tutor.safeJson('no json here') === null);

  console.log('\nexplain: AI, fallback, cache');
  tutor._cache.clear();
  let calls = 0;
  const ai = async () => { calls++; return good; };
  const a = await tutor.explain(quad, { callAI: ai });
  const b = await tutor.explain(quad, { callAI: ai });
  ok('uses the AI', a.source === 'ai' && calls === 1);
  ok('second call is cached (no AI cost)', b.cached === true && calls === 1);
  const s = await tutor.explain(quad, { style: 'simpler', callAI: ai });
  ok('"I\'m lost" is a separate generation', calls === 2 && s.source === 'ai');

  tutor._cache.clear();
  const broken = async () => { throw new Error('provider down'); };
  const f = await tutor.explain(quad, { callAI: broken });
  ok('AI failure falls back to the hand-written library', f && f.source === 'library' && f.beats.length >= 2);
  ok('library check offers a revealed answer', f && f.check && typeof f.check.reveal === 'string');
  ok('library try-it matches the picture', f && /a slider/.test(f.tryIt));
  const fs2 = await tutor.explain(quad, { style: 'simpler', callAI: null });
  ok('simpler fallback opens gently', fs2 && /slow down/.test(fs2.beats[0].say));
  ok('no AI and no library entry -> null (page shows a retry)', (await tutor.explain(unknown, { callAI: null })) === null);
  ok('unknown style is treated as normal', (await tutor.explain(quad, { style: 'evil', callAI: null })).source === 'library');

  console.log('\nevery library-covered curriculum topic gets a lesson without AI');
  tutor._cache.clear();
  let covered = 0, built = 0, longest = 0;
  for (const g of CURRICULUM) {
    for (const t of g.topics) {
      if (!detectKey(t.title)) continue;
      covered++;
      const l = await tutor.explain({ id: `${g.subject}${g.grade}${t.title}`, title: t.title, grade: g.grade, subject: g.subject }, { callAI: null });
      if (l && l.beats.length >= 2 && l.beats.every((x) => x.say && x.say.length <= 320)) built++;
      if (l) longest = Math.max(longest, ...l.beats.map((x) => x.say.length));
    }
  }
  ok(`${built}/${covered} built`, covered > 150 && built === covered);
  ok('spoken lines stay short', longest <= 320, `longest ${longest}`);

  console.log('\nask');
  const ans = await tutor.ask(quad, 'why does it flip?', { callAI: async () => '{"answer":"Because **a** is negative."}' });
  ok('reads the JSON answer and strips markdown', ans === 'Because a is negative.');
  const raw = await tutor.ask(quad, 'why?', { callAI: async () => 'Plain text answer here.' });
  ok('accepts a plain-text answer', raw === 'Plain text answer here.');
  ok('no AI -> null', (await tutor.ask(quad, 'why?', {})) === null);
  let threw = false; try { await tutor.ask(quad, '   ', { callAI: ai }); } catch (_) { threw = true; }
  ok('empty question is refused', threw);

  console.log('\npages reference only elements that exist');
  const root = path.join(__dirname, '..', 'public');
  const pairs = [['learn.html', 'learn.js'], ['teach.html', 'teach.js']];
  for (const [h, j] of pairs) {
    const html = fs.readFileSync(path.join(root, h), 'utf8');
    const js = fs.readFileSync(path.join(root, j), 'utf8');
    const ids = new Set((html.match(/id="([^"]+)"/g) || []).map((m) => m.slice(4, -1)));
    const made = new Set((js.match(/id="([\w-]+)"/g) || []).map((m) => m.slice(4, -1)));
    const used = [...new Set((js.match(/\$\('#([A-Za-z][\w-]*)/g) || []).map((m) => m.slice(4)))].filter((id) => !made.has(id));
    const missing = used.filter((id) => !ids.has(id));
    ok(`${j} -> ${h}`, !missing.length, `missing #${missing.join(', #')}`);
    ok(`${h} loads its scripts`, /learn-avatar\.js/.test(html) && html.includes(`/${j}`));
  }
  const server = fs.readFileSync(path.join(__dirname, '..', 'server', 'server.js'), 'utf8');
  ok('server serves /learn and /teach', /app\.get\('\/learn'/.test(server) && /app\.get\('\/teach'/.test(server));
  ok('tutor endpoints are rate-limited', /tutorAllowed\(req, TUTOR_EXPLAIN_PER_HOUR\)/.test(server) && /tutorAllowed\(req, TUTOR_ASK_PER_HOUR\)/.test(server));
  ok('tutor AI calls share a site-wide budget', /TUTOR_AI_PER_MINUTE/.test(server) && /TUTOR_AI_PER_DAY/.test(server) && /tutorCalls\.push/.test(server));

  console.log('\nAI provider choice');
  ok('Groq is a provider, picked first when its key is set', /provider === 'groq'\) return callGroq\(prompt\)/.test(server)
    && server.indexOf("if (process.env.GROQ_API_KEY) return 'groq'") < server.indexOf("if (process.env.GEMINI_API_KEY) return 'gemini'"));
  ok('AI_PROVIDER=gemini still selects Gemini', /google: 'gemini', gemini: 'gemini'/.test(server) && /provider === 'gemini'\) return callGemini\(prompt\)/.test(server));
  ok('no retired Gemini 1.5 default', !/gemini-1\.5/.test(server));
  ok('every text feature goes through callProviderRaw', !/text = await call(Claude|Gemini|OpenAI)\(prompt\)/.test(server));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
