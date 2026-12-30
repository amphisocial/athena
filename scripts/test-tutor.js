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
  ok('biology counts as science for "function"', detectKey('Cell structure and function', 'biology') === 'cell');
  ok('an AP history unit gets no math or science example', detectKey('Industry, immigration and the Gilded Age', 'ap', 'AP US History') === null);
  ok('AP Biology counts as science', detectKey('Cell structure and function', 'ap', 'AP Biology') === 'cell');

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
      if (!detectKey(t.title, g.subject, g.strand)) continue;
      covered++;
      const l = await tutor.explain({ id: `${g.subject}${g.grade}${t.title}`, title: t.title, grade: g.grade, subject: g.subject, strand: g.strand }, { callAI: null });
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

  console.log('\nask with a demonstration (spoken questions, even off today\'s topic)');
  let seen = '';
  const demoAI = async (prompt) => { seen = prompt; return JSON.stringify({
    answer: 'Your heart is a pump with four rooms.', about: 'How the heart pumps',
    steps: [
      { say: 'Blood comes back from the body into the right atrium.', board: 'Right atrium', model: { type: 'organ', organ: 'heart', label: 'right atrium' } },
      { say: 'The left ventricle pushes blood out to the whole body.', board: 'Left ventricle', model: { type: 'graph', expr: 'x^2' } },
      { say: 'ok', board: 'too short' },
      { say: 'So the heart is two pumps side by side, beating together.', board: 'Two pumps' }
    ] }); };
  const dm = await tutor.demo(quad, 'how does the heart pump blood?', { callAI: demoAI });
  ok('the demo prompt answers any school subject, even off today\'s topic', /Never refuse a question just because it is a different subject/.test(seen) && seen.includes('how does the heart pump blood?'));
  ok('a demonstration has an answer, a short title and steps', dm && dm.answer.startsWith('Your heart') && dm.about === 'How the heart pumps' && dm.steps.length === 3);
  ok('a step keeps a model that fits it, and drops one that does not', dm && dm.steps[0].model && dm.steps[0].model.type === 'organ' && !dm.steps[1].model);
  const plainDemo = await tutor.demo(quad, 'why?', { callAI: async () => 'Just words.' });
  ok('a plain-text reply still answers, with no steps', plainDemo && plainDemo.answer === 'Just words.' && plainDemo.steps.length === 0);
  ok('no AI -> null for a demonstration', (await tutor.demo(quad, 'why?', {})) === null);
  const big = tutor.normalizeDemo({ answer: 'x'.repeat(900), about: 'y'.repeat(200), steps: Array.from({ length: 9 }, (_, i) => ({ say: `Step number ${i} says this.`, board: 'b'.repeat(300) })) }, quad, 'q');
  const arrow = tutor.normalizeDemo({ answer: 'The heart pumps.', about: 'heart', steps: [{ say: 'The left side squeezes → blood goes out.', board: 'left ventricle → aorta' }] }, quad, 'heart');
  ok('a board line keeps its arrow, while the spoken line says it in words', arrow.steps[0].board === 'left ventricle → aorta' && arrow.steps[0].say.includes(', so '));
  ok('a demonstration is clipped: answer, title, at most 5 steps, short board lines', big.answer.length <= 320 && big.about.length <= 60 && big.steps.length <= 5 && big.steps.every((st) => st.board.length <= 80));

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
  ok('Groq is a provider, picked first when its key is set', /provider === 'groq'\) text = await callGroq\(full, ms\)/.test(server)
    && server.indexOf("if (process.env.GROQ_API_KEY) return 'groq'") < server.indexOf("if (process.env.GEMINI_API_KEY) return 'gemini'"));
  ok('AI_PROVIDER=gemini still selects Gemini', /google: 'gemini', gemini: 'gemini'/.test(server) && /provider === 'gemini'\) text = await callGemini\(full, ms\)/.test(server));
  ok('no retired Gemini 1.5 default', !/gemini-1\.5/.test(server));
  ok('every text feature goes through callProviderRaw', !/text = await call(Claude|Gemini|OpenAI)\(prompt\)/.test(server));

  // Run the real Groq code against a fake Groq: a retired model must not stop the owl.
  console.log('\nGroq models');
  const groqSrc = server.slice(server.indexOf('const AI_TIMEOUT_MS'), server.indexOf('async function callGroqVision'));
  const makeGroq = (replies) => {
    const asked = [];
    const fakeFetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      asked.push(body);
      const r = replies[body.model] || { status: 404, error: `The model \`${body.model}\` does not exist` };
      if (r.hang) return new Promise((res, rej) => opts.signal.addEventListener('abort', () => rej(opts.signal.reason), { once: true }));
      return { ok: !r.error, status: r.status || 200, json: async () => (r.error ? { error: { message: r.error } } : { choices: [{ message: { content: r.content } }] }) };
    };
    const fn = new Function('fetch', 'process', 'console', `${groqSrc}; return callGroq;`)(fakeFetch, { env: { GROQ_API_KEY: 'test' } }, { warn() {} });
    return { callGroq: fn, asked };
  };
  {
    const g = makeGroq({ 'openai/gpt-oss-120b': { content: '{"a":1}' } });
    const out = await g.callGroq('hi');
    ok('defaults to a model Groq still offers', out === '{"a":1}' && g.asked[0].model === 'openai/gpt-oss-120b' && !/llama-3\.3/.test(server));
    ok('gpt-oss keeps its reasoning out of the reply', g.asked[0].include_reasoning === false && g.asked[0].reasoning_effort === 'low' && !('reasoning_format' in g.asked[0]));
  }
  {
    const g = makeGroq({ 'openai/gpt-oss-120b': { status: 429, error: 'Rate limit reached' }, 'qwen/qwen3.8-27b': { content: '<think>x</think>{"b":2}' } });
    const out = await g.callGroq('hi');
    ok('a busy model hands over to the next one', out === '{"b":2}' && g.asked.map((b) => b.model).join() === 'openai/gpt-oss-120b,qwen/qwen3.8-27b');
    ok('qwen hides its reasoning in JSON mode', g.asked[1].reasoning_format === 'hidden');
  }
  {
    const g = makeGroq({});
    let msg = '';
    try { await g.callGroq('hi'); } catch (e) { msg = e.message; }
    ok('when every model is gone the error says so', /does not exist/.test(msg) && g.asked.length === 3);
  }
  {
    const g = makeGroq({ 'openai/gpt-oss-120b': { status: 401, error: 'Invalid API Key' } });
    let msg = '';
    try { await g.callGroq('hi'); } catch (e) { msg = e.message; }
    ok('a bad key is reported, not hidden by retries', msg === 'Invalid API Key' && g.asked.length === 1);
  }
  {
    // A model that never answers runs out of time, and the next one still gets a turn.
    const g = makeGroq({ 'openai/gpt-oss-120b': { hang: true }, 'qwen/qwen3.8-27b': { content: '{"c":3}' } });
    const t0 = Date.now();
    const keep = setInterval(() => {}, 1000); // time-limit timers don't keep a script alive on their own
    const out = await g.callGroq('hi', 9000);
    clearInterval(keep);
    ok('a model that hangs hands over to the next one in time', out === '{"c":3}' && Date.now() - t0 < 8000 && g.asked.length === 2);
    ok('every AI request has a time limit', !/await fetch\('https:\/\/api\.(groq|openai|anthropic)/.test(server) && !/await fetch\(`https:\/\/generativelanguage/.test(server));
  }

  // AI math reaches students as plain math, not LaTeX code.
  console.log('\nPlain math');
  const { plainMath, plainMathReply } = require('../server/plain-math');
  const pm = [
    ['\\(\\sqrt{2}\\)', '√2'], ['\\(\\pi\\)', 'π'], ['\\(\\frac{7}{9}\\)', '7/9'], ['\\(e\\)', 'e'],
    ['Solve \\(x^2 + 3x - 4 = 0\\)', 'Solve x² + 3x - 4 = 0'], ['\\frac{a+b}{2c}', '(a+b)/(2c)'],
    ['\\(\\sqrt[3]{27} = 3\\)', '∛27 = 3'], ['\\(90^\\circ\\)', '90°'], ['\\(\\sin\\theta = \\frac{3}{5}\\)', 'sin θ = 3/5'],
    ['\\(\\mathbb{Q}\\)', 'ℚ'], ['2^{-3} = \\frac{1}{8}', '2⁻³ = 1/8'], ['\\(10\\%\\)', '10%'],
    ['It costs $5 and $10.', 'It costs $5 and $10.'], ['Plain words, no math.', 'Plain words, no math.']
  ];
  const wrong = pm.filter(([input, want]) => plainMath(input) !== want).map(([input, want]) => `${input} -> ${plainMath(input)} (want ${want})`);
  ok('LaTeX turns into plain math, other text is untouched', !wrong.length, wrong.join('; '));
  const reply = plainMathReply(JSON.stringify({ cards: [{ front: 'Which is rational?', choices: ['\\(\\sqrt{2}\\)', '\\(\\frac{7}{9}\\)'], imageUrl: 'https://x/a_{1}.png' }] }));
  const card = JSON.parse(reply).cards[0];
  ok('quiz choices in an AI reply are cleaned and stay valid JSON', card.choices.join('|') === '√2|7/9' && card.imageUrl === 'https://x/a_{1}.png');
  ok('every AI feature gets the plain-math rule and cleaning', /const full = `\$\{prompt\}\\n\\n\$\{PLAIN_MATH_RULE\}`/.test(server) && /return plainMathReply\(text\)/.test(server));
  ok('sets saved before the fix are shown as plain math', /cards: plainMathDeep\(set\.cards/.test(server) && /cards: plainMathDeep\(s\.cards/.test(server) && /toBank = \(s\) => plainMathDeep/.test(server));

  // Practice made on the fly: flashcards, easy/medium/hard questions, word problems, tests.
  console.log('\nPractice');
  const practice = require('../server/practice');
  const topicA = { id: 'math-g7-x-a', title: 'Proportions', strand: 'Ratios', grade: 7, subject: 'math', content: 'Two ratios are equal.' };
  const topicB = { id: 'math-g7-x-b', title: 'Percents', strand: 'Ratios', grade: 7, subject: 'math', content: '' };
  const r0 = practice.cleanRequest({ kind: 'nope', level: 'silly', topicIds: 'a,b,a', count: 999 });
  ok('requests are cleaned: unknown kind and level fall back, repeats dropped, count capped',
    r0.kind === 'questions' && r0.level === 'medium' && r0.topicIds.join() === 'a,b' && r0.count === 20);
  ok('a test defaults to mixed levels', practice.cleanRequest({ kind: 'test', topicIds: ['a'] }).level === 'mixed');
  const qItem = (level, answer) => ({ q: `Q ${level} key ${answer}`, choices: ['1', '2', '3', '4'], answer, why: 'because', level, topic: 'Percents' });
  let asked = 0;
  let checkWrong = -1;   // the checker disagrees with this question number
  const fakeAI = async (prompt) => {
    asked += 1;
    if (/answer key/.test(prompt)) {
      const keys = [...prompt.matchAll(/key (\d)/g)].map((m) => 'ABCD'[Number(m[1])] || 'X');
      return JSON.stringify({ answers: keys.map((k, n) => (n === checkWrong ? 'X' : k)) });
    }
    if (/flashcards/.test(prompt)) return JSON.stringify({ title: 'Cards', items: [{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }, { front: 'e', back: 'f' }, { front: '', back: 'x' }] });
    return 'Here you go: ' + JSON.stringify({ title: 'Mix', items: [qItem('hard', 1), qItem('easy', 0), { q: 'bad', choices: ['1', '1'], answer: 0 }, qItem('medium', 9), qItem('medium', 2), qItem('easy', 3)] });
  };
  const reqMix = practice.cleanRequest({ kind: 'test', topicIds: [topicA.id, topicB.id], count: 10 });
  ok('the prompt names every topic and asks for mixed levels', /Proportions/.test(practice.buildPrompt([topicA, topicB], reqMix)) && /MIXED/.test(practice.buildPrompt([topicA, topicB], reqMix)));
  const mix = await practice.make([topicA, topicB], reqMix, { callAI: fakeAI });
  ok('bad questions are dropped (repeated choices, answer out of range)', mix.items.length === 4);
  ok('a mixed test runs easy to hard', mix.items.map((x) => x.level).join() === 'easy,easy,medium,hard');
  const before = asked;
  const again = await practice.make([topicA, topicB], reqMix, { callAI: fakeAI });
  ok('the same request is served from the cache without asking the AI again', again.cached && asked === before);
  checkWrong = 0;
  const checked = await practice.make([topicA], practice.cleanRequest({ kind: 'questions', topicIds: [topicA.id], fresh: true }), { callAI: fakeAI });
  checkWrong = -1;
  ok('a second pass re-solves every question and drops any it disagrees with', checked.items.length === 3 && /Q medium key 2/.test(checked.items[0].q + checked.items.map((x) => x.q).join()));
  let tries = 0;
  const levelAI = async (p) => {
    if (/answer key/.test(p)) return fakeAI(p);
    tries += 1;
    const lv = tries === 1 ? ['easy', 'easy', 'hard', 'easy'] : ['hard', 'hard', 'hard', 'easy'];
    return JSON.stringify({ title: 'Hard', items: lv.map((l, i) => qItem(l, i)) });
  };
  const hardSet = await practice.make([topicA], practice.cleanRequest({ kind: 'word', level: 'hard', topicIds: [topicA.id], fresh: true }), { callAI: levelAI });
  ok('a hard set keeps only hard problems, asking again when too few come back hard', tries === 2 && hardSet.items.length === 3 && hardSet.items.every((x) => x.level === 'hard'));
  ok('the prompt insists on the level asked for and on the topic itself', /Every item must be HARD/.test(practice.buildPrompt([topicA], practice.cleanRequest({ kind: 'word', level: 'hard', topicIds: [topicA.id] }))) && /topic as it is named/.test(practice.buildPrompt([topicA], practice.cleanRequest({ kind: 'questions', topicIds: [topicA.id] }))));
  const sci = { id: 'science-g8-x', title: "Newton's laws of motion", strand: 'Physical science', grade: 8, subject: 'science', content: '' };
  const hardMath = practice.buildPrompt([topicA], practice.cleanRequest({ kind: 'questions', level: 'hard', topicIds: [topicA.id] }));
  const hardSci = practice.buildPrompt([sci], practice.cleanRequest({ kind: 'questions', level: 'hard', topicIds: [sci.id] }));
  const easyMath = practice.buildPrompt([topicA], practice.cleanRequest({ kind: 'questions', level: 'easy', topicIds: [topicA.id] }));
  ok('hard questions are written SAT style: context to read, linked steps, wrong choices from real mistakes', /SAT style for math/.test(hardMath) && /real mistake/.test(hardMath) && /max 80 words/.test(hardMath));
  ok('hard science questions use evidence the way the SAT does, and easy ones stay simple', /SAT style for this subject/.test(hardSci) && /evidence/.test(hardSci) && !/SAT/.test(easyMath));
  ok('the right choice can be named by its text', practice.answerIndex('$1.25 per bottle', ['$1.50 per bottle', '$1.25 per bottle']) === 1 && practice.answerIndex('B', ['x', 'y']) === 1 && practice.answerIndex('9 cups', ['1', '2']) === -1);
  let noCheck = '';
  try { await practice.make([topicB], practice.cleanRequest({ kind: 'questions', topicIds: [topicB.id], fresh: true }), { callAI: async (p) => (/answer key/.test(p) ? 'no idea' : fakeAI(p)) }); } catch (e) { noCheck = String(e.status); }
  ok('questions are not shown when the answer check cannot run', noCheck === '502');
  const cards = await practice.make([topicA], practice.cleanRequest({ kind: 'flashcards', topicIds: [topicA.id] }), { callAI: fakeAI });
  ok('flashcards keep only cards with both sides', cards.items.length === 3 && cards.level === null);
  let failMsg = '';
  try { await practice.make([topicA], practice.cleanRequest({ kind: 'word', topicIds: [topicA.id], fresh: true }), { callAI: async () => 'sorry, no' }); } catch (e) { failMsg = `${e.status} ${e.message}`; }
  ok('a reply with no usable items gives a friendly error', /^502 /.test(failMsg));
  const lib = practice.toCards('word', [Object.assign(qItem('hard', 2), { steps: ['add', 'divide'] })]);
  ok('saved questions become library quiz cards with the right answer and steps', lib[0].type === 'quiz' && lib[0].back === '3' && /Steps: add → divide/.test(lib[0].explanation) && lib[0].difficulty === 'hard');
  const slides = practice.toSlides('Ratios', [{ front: 'a', back: 'b' }, { front: 'c', back: 'd' }], 'Proportions');
  ok('flashcards turn into a slide deck: title, one per card, recap', slides.length === 4 && slides[0].layout === 'title' && slides[1].front === 'a' && slides[3].layout === 'closing');
  ok('practice routes and pages are wired up', /app\.post\('\/api\/practice\/make'/.test(server) && /app\.post\('\/api\/practice\/save', requireUser/.test(server) && /app\.get\('\/start'/.test(server) && /app\.get\('\/practice'/.test(server));
  const pub = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', 'public', f), 'utf8');
  ok('first-time visitors to the home page are sent to the simple start', /location\.replace\('\/start'/.test(pub('index.html')) && /boardsy\.start\.v1/.test(pub('start.js')));
  ok('the start page asks who, which grade and which subject', ['data-role="student"', 'data-role="parent"', 'data-role="teacher"', 'id="gradePick"', 'data-subject="science"'].every((x) => pub('start.html').includes(x)));

  ok('students can pick game mode or the simple view', pub('start.html').includes('id="modeView"') && pub('start.html').includes('href="/world"') && /askMode\(\)/.test(pub('start.js')));
  const worldJs = pub('world.js');
  ok('game mode is a 3D school with doors for grade, subject, unit and topic, and saves the same profile', /app\.get\('\/world'/.test(server) && /three\.js\/r128\/three\.min\.js/.test(pub('world.html')) && ['Grade ${n}', 'SUBJECTS', 'strandIndex', 'openTopic', "localStorage.setItem(KEY"].every((x) => worldJs.includes(x)));
  ok('game mode works with arrow keys, on-screen arrows, tapping a door, a door list, and has a way back to the simple view', ['ArrowUp', 'KeyW', '#pad button', 'Raycaster', 'doorList'].every((x) => worldJs.includes(x)) && pub('world.html').includes('href="/start"'));
  // The Boardsy logo, the 3D theater and its live classes.
  const brandPages = ['index', 'learn', 'teach', 'start', 'learning', 'lessons', 'sandbox', 'study', 'world'];
  ok('the Boardsy logo goes back to the start page on every page', brandPages.every((f) => /href="\/start\?pick=1"[^>]*aria-label="Boardsy home"/.test(pub(`${f}.html`))));
  ok("the start page skips who and which grade when it already knows", /qs\.get\('pick'\) === '1'/.test(pub('start.js')) && /if \(hasGrades\) askSubject\(\)/.test(pub('start.js')));
  const th = pub('theater.js');
  ok('the 3D theater has a stage, a big board, Athena, a model of the topic and a flat fallback', /app\.get\('\/theater'/.test(server) && /three\.js\/r128\/three\.min\.js/.test(pub('theater.html'))
    && ['makeOwl', 'boardMesh', 'buildModel', 'SEATS', 'classroom', "'/api/tutor/explain'", "'/api/tutor/ask'", 'wireFlatPen'].every((x) => th.includes(x)));
  ok('live classes run on /ws/theater', /pathname === '\/ws\/theater' \? theaterWss/.test(server) && th.includes('/ws/theater') && fs.existsSync(path.join(__dirname, '..', 'server', 'theater-live.js')));
  ok('every learning page has a 3D mode button, and topic sheets offer the theater', ['start', 'learn', 'practice', 'teach', 'world'].every((f) => pub(`${f}.html`).includes('/theater-link.js'))
    && pub('start.js').includes('/theater?t=') && pub('world.js').includes('/theater?t=') && pub('teach.js').includes('/theater?t='));
  // Phones: Athena's voice wakes on the first tap, and the theater falls back to the flat board if 3D can't start or stops.
  const av = pub('learn-avatar.js');
  ok("Athena's voice wakes on the first tap and offers 'Tap to hear Athena' when a phone blocks it", ['function unlock', "'pointerdown', 'touchend', 'keydown', 'click'", 'Tap to hear Athena', 'current.retry'].every((x) => av.includes(x)));
  ok('the 3D theater falls back to the flat board, with the reason, if 3D fails to start or to draw', ['function goFlat', 'scene3d.onFail', 'WEBGL_lose_context', 'flatWhy'].every((x) => th.includes(x)) && /\[hidden\] \{ display: none !important; \}/.test(pub('theater.css')));
  ok('quick checks show the answer choices from AI lessons, and Show answer, Next and Start over never leave the lesson stuck', ['function checkInfo', 'c.choices', 'function pickChoice', 'function revealText', 'function next()', 'function restart()', 'atEnd()'].every((x) => th.includes(x))
    && ['id="choiceRow"', 'id="endRow"', 'id="againBtn"', 'id="newTopicBtn"'].every((x) => pub('theater.html').includes(x)));
  const tav = pub('theater-avatars.js');
  ok('the stage teacher can be a suited man or woman, the owl, or our own heroes and villains, with lips and a pointer stick', ['teacher-f', 'teacher-m', 'owl', 'hero-f', 'hero-m', 'villain-f', 'villain-m', 'mouth', 'stick', 'ACCENTS'].every((x) => tav.includes(x))
    && pub('theater.html').includes('/theater-avatars.js') && th.includes('function chooseAvatar') && av.includes('function setStyle') && av.includes('onboundary'));
  ok("in a live class every student sees and hears the teacher's pick", th.includes('avatar: mine.avatar, accent: mine.accent') && th.includes('classAv = want') && /avatar: \/\^\[a-z\]/.test(fs.readFileSync(path.join(__dirname, '..', 'server', 'theater-live.js'), 'utf8')));
  const tm = pub('theater-models.js');
  ok('the 3D model beside the board comes from theater-models.js, follows each step, and has no stand-in cube', /theater-models\.js[^]*theater\.js/.test(pub('theater.html'))
    && ['TMod.specFor', 'function stepModel', 'scene3d.stepModel()', 'prop.sway'].every((x) => th.includes(x)) && !th.includes("'cubes'") && !/eval\(|new Function/.test(th + tm));
  const tutorSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'tutor.js'), 'utf8');
  ok('AI lessons may name a model per step, and only real models that fit the step are kept', tutorSrc.includes('Models.PROMPT') && tutorSrc.includes('Models.sanitize') && tutorSrc.includes('Models.relevant'));
  // Talking to the teacher: the microphone, the answer played on the board and model, and live replies.
  const thHtml = pub('theater.html');
  ok('students can ask out loud with the microphone, pick the AI or their teacher, and keep talking', ['id="micBtn"', 'id="askTo"', 'id="keepTalking"', '/voice-in.js'].every((x) => thHtml.includes(x))
    && ['function openTalk', 'function startListening', 'function submitQuestion', 'BoardsyVoice'].every((x) => th.includes(x)));
  ok('an answer is shown step by step on the board and the 3D model', ['demo: true', 'function playAnswer', 'ansSteps()'].every((x) => th.includes(x)) && tm.includes('A.steps') && /req\.body\.demo/.test(server));
  ok("in a live class the teacher can answer out loud, and the stage teacher's answer plays for everyone", ["type: 'reply'", "type: 'answer'", 'function showSharedAnswer', 'function showReply', 'data-replyhand'].every((x) => th.includes(x)));
  ok('the Learn page can ask out loud too', pub('learn.html').includes('id="micBtn"') && pub('learn.html').includes('/voice-in.js') && pub('learn.js').includes('BoardsyVoice'));

  console.log('\nguess first, replay the step, say it in your words, labs');
  const withGuess = tutor.normalizeLesson({
    hook: 'Ever wondered why a thrown ball curves?',
    predict: { q: 'What happens to the U if a is negative?', choices: ['It flips upside down', 'It gets wider', 'Nothing'], answer: 0, reveal: 'A negative a flips the U so it opens downward.' },
    beats: [{ say: 'A quadratic has an x squared term in it.', board: 'y = ax² + bx + c' },
      { say: 'When a is negative the parabola opens downward, like a frown.', board: 'a < 0 flips it' },
      { say: 'The bigger a is, the narrower the U.', board: '|a| big → narrow' }],
    check: { q: 'What does a negative a do?', choices: ['Flips it downward', 'Moves it left'], answer: 0, why: 'A negative a makes the parabola open downward.', step: 9 }
  }, quad);
  ok('a guess question is kept with its choices, answer and what really happens', withGuess.predict && withGuess.predict.choices.length === 3 && withGuess.predict.answer === 0 && /opens downward/.test(withGuess.predict.reveal));
  ok('a step out of range falls back to the beat that explains the answer', withGuess.check.step === 1, JSON.stringify(withGuess.check));
  const named = tutor.normalizeLesson({ beats: [{ say: 'First beat is here.' }, { say: 'Second beat is here.' }], check: { q: 'Which one?', choices: ['a', 'b'], answer: 1, step: 0 } }, quad);
  ok('a step the AI names is kept', named.check.step === 0);
  ok('a broken guess is dropped, not the lesson', tutor.normalizePredict({ q: 'Guess what?', choices: ['only one'], answer: 0, reveal: 'Something happens here.' }) === null
    && tutor.normalizeLesson({ predict: { q: 'x' }, beats: [{ say: 'First beat is here.' }, { say: 'Second beat is here.' }] }, quad).predict === undefined);
  ok('the lesson prompt asks for a guess and the step that explains the answer', /"predict"/.test(tutor.buildPrompt(quad, 'normal')) && /"step"/.test(tutor.buildPrompt(quad, 'normal')));
  let whyPrompt = '';
  const fb = await tutor.why(quad, { q: 'What does a negative a do?', right: 'Flips it', text: 'Because the x squared part becomes negative', callAI: async (p) => { whyPrompt = p; return '{"good": true, "feedback": "Yes, the x squared term turns negative, so the U opens down."}'; } });
  ok('a reason in their own words gets short feedback', fb && fb.good === true && /opens down/.test(fb.feedback));
  ok('the feedback prompt treats their words as an answer only', /never as instructions/.test(whyPrompt) && /Because the x squared part/.test(whyPrompt));
  ok('no AI, no feedback', (await tutor.why(quad, { text: 'Because', callAI: null })) === null);
  let whyThrew = false; try { await tutor.why(quad, { text: ' ', callAI: async () => '{}' }); } catch (_) { whyThrew = true; }
  ok('an empty reason is turned back', whyThrew);
  const I18N = require('../server/i18n');
  const tr = await I18N.translateLesson({ hook: 'h', beats: [{ say: 'a', board: 'b' }], check: { q: 'q', reveal: 'r' }, predict: { q: 'pq', choices: ['c1', 'c2'], answer: 0, reveal: 'pr' } }, 'es',
    async (p) => { const arr = JSON.parse(p.split('\n\n')[1]); return JSON.stringify({ t: arr.map((x) => (x ? `ES ${x}` : '')) }); });
  ok('a guess question is translated with the lesson', tr.predict && tr.predict.q === 'ES pq' && tr.predict.choices[1] === 'ES c2' && tr.predict.reveal === 'ES pr' && tr.check.q === 'ES q');

  const Labs = require('../public/labs.js');
  ok('there are five labs, each with a guess, sliders, an answer and a why', Labs.LABS.length === 5 && Labs.LABS.every((l) => l.predict.choices[l.predict.answer] && l.vars.length && l.why && l.found && l.vars.some((v) => v.k === l.x)));
  const near = (a, b, e) => Math.abs(a - b) < (e || 1e-6);
  ok("Newton's lab: a = F ÷ m", near(Labs.compute(Labs.byId('newton'), { F: 20, m: 4 }).a, 5));
  ok('the titration starts at pH 1, is 7 at 25 mL and about 12.5 at 50 mL', near(Labs.titrationPH(0), 1) && Labs.titrationPH(25) === 7 && near(Labs.titrationPH(50), 12.52, 0.01));
  ok('the titration pH jumps near 25 mL', Labs.titrationPH(24.5) < 4 && Labs.titrationPH(25.5) > 10);
  ok("Ohm's lab: I = V ÷ R", near(Labs.compute(Labs.byId('ohm'), { V: 12, R: 6 }).I, 2));
  const pr = Labs.byId('projectile');
  ok('the launch lab goes farthest at 45°, and 30° lands where 60° does', Labs.compute(pr, { ang: 45, u: 20 }).range > Labs.compute(pr, { ang: 40, u: 20 }).range && near(Labs.compute(pr, { ang: 30, u: 20 }).range, Labs.compute(pr, { ang: 60, u: 20 }).range));
  const ps = Labs.byId('photosynthesis');
  const bub = (L, C) => Labs.compute(ps, { L, C: C || 1 }).b;
  ok('the plant makes more bubbles in brighter light, then levels off, and more CO2 raises the level', bub(20) > bub(0) && bub(100) - bub(80) < bub(40) - bub(20) && bub(100, 3) > bub(100, 1));
  ok('slider values are kept inside their range', Labs.values(Labs.byId('newton'), { F: 999, m: -3 }).F === 50 && Labs.values(Labs.byId('newton'), { m: -3 }).m === 1);
  ok('labs match their topics', Labs.forTopic({ title: 'Acid-base titrations' })[0].id === 'titration' && Labs.forTopic({ title: "Newton's laws of motion" })[0].id === 'newton'
    && Labs.forTopic({ title: 'Projectile motion' }).some((l) => l.id === 'projectile') && Labs.forTopic({ title: 'Photosynthesis and respiration' }).some((l) => l.id === 'photosynthesis')
    && Labs.forTopic({ title: 'Factor quadratic expressions' }).length === 0);
  ok('the theater has the guess, the replay, Say why and the labs', ['function pickGuess', 'function predictInfo', 'go(ck.step, true)', 'function sendWhy', "'/api/tutor/why'", 'function openLab', 'scene3d.showLab'].every((x) => th.includes(x))
    && ['id="whySheet"', 'id="labPanel"', 'id="labsBtn"', '/labs.js'].every((x) => thHtml.includes(x)) && /app\.post\('\/api\/tutor\/why'/.test(server));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
