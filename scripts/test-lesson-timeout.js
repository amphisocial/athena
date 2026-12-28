/*
 * A lesson never hangs on a stuck AI.
 *
 * Boots the real server with a stand-in AI (scripts/helpers/stub-ai.js) that
 * hangs, and checks that /api/tutor/explain still answers within its time
 * limit with the hand-written lesson. Then checks that when the first Groq
 * model hangs, the next one still gets a turn.
 *
 * Needs DATABASE_URL like the server does.
 * Run: node scripts/test-lesson-timeout.js
 */
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let pass = 0; let fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log(`  ok   ${name}`); } else { fail++; console.log(`  FAIL ${name}${detail ? ` (${detail})` : ''}`); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function request(port, method, p, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } }, (res) => {
      let out = '';
      res.on('data', (c) => { out += c; });
      res.on('end', () => { let json = null; try { json = JSON.parse(out); } catch (_) {} resolve({ status: res.statusCode, json }); });
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('no answer in 60 s')));
    req.end(data);
  });
}

async function boot(port, stub, extra) {
  const srv = spawn(process.execPath, ['-r', path.join(__dirname, 'helpers', 'stub-ai.js'), path.join(ROOT, 'server', 'server.js')], {
    env: {
      ...process.env, PORT: String(port), SESSION_SECRET: 'timeout-test', APP_BASE_URL: '',
      AI_PROVIDER: 'groq', GROQ_API_KEY: 'test-key', GROQ_MODEL: '', STUB_AI: stub, ...extra
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  srv.stdout.on('data', (c) => { log += c; });
  srv.stderr.on('data', (c) => { log += c; });
  for (let i = 0; i < 60; i++) {
    try { const r = await request(port, 'GET', '/api/health'); if (r.status === 200) return { srv, log: () => log }; } catch (_) {}
    await wait(250);
  }
  srv.kill();
  throw new Error(`server never came up:\n${log}`);
}

async function firstTopic(port) {
  const r = await request(port, 'GET', '/api/learning/topics?grade=11&subject=ap');
  const t = r.json && r.json.strands && r.json.strands[0] && r.json.strands[0].topics[0];
  return t && t.id;
}

(async () => {
  console.log('every model hangs: the hand-written lesson comes back in time');
  {
    const port = 3141;
    const { srv, log } = await boot(port, 'hang', { TUTOR_WAIT_MS: '6000' });
    try {
      const id = await firstTopic(port);
      ok('found a grade 11 AP topic', Boolean(id));
      const t0 = Date.now();
      const r = await request(port, 'POST', '/api/tutor/explain', { topicId: id, style: 'normal' });
      const took = Date.now() - t0;
      ok('answered within the time limit', took < 9000, `${took} ms`);
      ok('answered with a lesson', r.status === 200 && r.json && r.json.lesson && Array.isArray(r.json.lesson.beats) && r.json.lesson.beats.length > 0, `status ${r.status}`);
      ok('the lesson is the hand-written one', r.json && r.json.lesson && r.json.lesson.source !== 'ai', r.json && r.json.lesson && r.json.lesson.source);
      ok('the server logged that the AI took too long', /took longer than/.test(log()));
    } finally { srv.kill(); }
  }

  console.log('\nthe first model hangs, the next one answers');
  {
    const port = 3142;
    const { srv } = await boot(port, 'hang,ok', { TUTOR_WAIT_MS: '15000' });
    try {
      const id = await firstTopic(port);
      const t0 = Date.now();
      const r = await request(port, 'POST', '/api/tutor/explain', { topicId: id, style: 'normal' });
      const took = Date.now() - t0;
      ok('answered before the whole limit ran out', took < 14000, `${took} ms`);
      ok('the lesson came from the second model', r.json && r.json.lesson && r.json.lesson.hook === 'Stub hook from the second model', r.json && r.json.lesson && r.json.lesson.hook);
    } finally { srv.kill(); }
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
