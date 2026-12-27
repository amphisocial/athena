// The talking voice: how lines are turned into speakable sentences with pauses
// (public/speech-text.js) and the optional lifelike voice on the server (server/tts.js).
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../public/speech-text.js');
const { createTts, request } = require('../server/tts.js');

let pass = 0; let fail = 0;
const ok = (n, c) => { c ? pass++ : fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}`); };
const texts = (t, l) => S.chunks(t, l).map((c) => c.text);

(async () => {
  // ---- saying math and symbols out loud ----
  ok('an equation is said in words', texts('Solve 2x - 3 = 7.')[0] === 'Solve 2x minus 3 equals 7.');
  ok('a fraction is said as "over"', S.speakable('you ate 3/8 of it') === 'you ate 3 over 8 of it');
  ok('a dash becomes a pause, not "minus"', S.speakable('a well-known fact - really') === 'a well-known fact, really');
  ok('powers and roots are said', /x squared/.test(S.speakable('x^2 + √9')) && /square root of 9/.test(S.speakable('x^2 + √9')));
  ok('Spanish says math in Spanish', texts('Resuelve 2x - 3 = 7.', 'es')[0] === 'Resuelve 2x menos 3 es igual a 7.');
  ok('a decimal is not split as a sentence', texts('Pi is about 3.14 here.').length === 1);
  ok('markdown never reaches the voice', !/[*#_`]/.test(S.speakable('**Bold** and `code` # title')));

  // ---- sentences, pauses and questions ----
  const c = S.chunks('Ever split a pizza with friends? Each slice is a fraction. Wow!');
  ok('a line is split into its sentences', c.length === 3);
  ok('a question gets a longer pause than a statement', c[0].kind === 'q' && c[0].pause > c[1].pause);
  ok('the last sentence has no pause after it', c[2].pause === 0);
  ok('a sentence without an ending gets one', texts('Look at the board')[0] === 'Look at the board.');
  const long = S.chunks('When you multiply both sides of the equation by the same number, the two sides stay equal, and that is why the answer still works at the end of the problem.');
  ok('a very long sentence is broken at a comma for breath', long.length >= 2);

  // ---- the voice moves: pitch rises on questions and settles at the end ----
  const v = { pitch: 1, rate: 1, lilt: 0.1 };
  const q = S.prosody(c[0], 0, 3, v); const s = S.prosody(c[1], 1, 3, v); const e = S.prosody(c[2], 2, 3, v);
  ok('a question is said higher', q.pitch > 1.05);
  ok('each sentence has its own pitch', new Set([q.pitch, s.pitch, e.pitch].map((x) => x.toFixed(3))).size === 3);
  ok('a flat robot voice barely moves', Math.abs(S.prosody(c[0], 0, 3, { pitch: 1, rate: 1, lilt: 0.01 }).pitch - 1) < 0.03);
  ok('pitch and speed stay in a safe range', S.prosody(c[0], 0, 3, { pitch: 3, rate: 3, lilt: 1 }).pitch <= 1.8 && S.prosody(c[0], 0, 3, { pitch: 3, rate: 3, lilt: 1 }).rate <= 1.6);
  ok('long text fits the AI voice limit', S.fit('word '.repeat(120), 190).every((p) => p.length <= 190));

  // ---- the lifelike voice on the server ----
  ok('brackets in a line cannot add their own directions', !/\[/.test(request({ text: '[shout] hi [whisper]' }).input));
  ok('an unknown voice or mood falls back safely', request({ text: 'hi', voice: 'x', mood: 'y' }).voice === 'autumn' && request({ text: 'hi', voice: 'x', mood: 'y' }).mood === '');
  ok('a mood goes in front as a direction', request({ text: 'Behold.', voice: 'troy', mood: 'dramatic' }).input === '[dramatic] Behold.');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-'));
  let calls = 0; let sent = null;
  const fakeFetch = async (url, o) => { calls += 1; sent = { url, body: JSON.parse(o.body) }; return { ok: true, arrayBuffer: async () => Buffer.from('RIFFfake') }; };
  const off = createTts({ env: { GROQ_API_KEY: 'k' }, fetch: fakeFetch });
  ok('the lifelike voice is off unless turned on', off.status().on === false && (await off.speech({ text: 'hi' })).status === 404 && calls === 0);
  const on = createTts({ env: { GROQ_API_KEY: 'k', TTS_PROVIDER: 'groq', TTS_CACHE_DIR: dir, TTS_CHARS_PER_DAY: '60' }, fetch: fakeFetch });
  ok('turned on, it says so', on.status().on === true);
  let r = await on.speech({ text: 'Hello there, class.', voice: 'hannah' }, '1.1.1.1');
  ok('it asks Groq for a wav in the chosen voice', r.status === 200 && calls === 1 && sent.body.voice === 'hannah' && sent.body.response_format === 'wav' && /groq\.com/.test(sent.url));
  r = await on.speech({ text: 'Hello there, class.', voice: 'hannah' }, '1.1.1.1');
  ok('the same sentence is made once and then kept', r.status === 200 && r.cached && calls === 1);
  r = await on.speech({ text: 'This sentence is long enough to go past the tiny daily budget we set.' }, '1.1.1.1');
  ok('past the daily budget it stops spending', r.status === 503 && calls === 1);
  const bad = createTts({ env: { GROQ_API_KEY: 'k', TTS_PROVIDER: 'groq', TTS_CACHE_DIR: dir }, fetch: async () => ({ ok: false, status: 400, text: async () => 'terms' }) });
  r = await bad.speech({ text: 'Fresh line.' });
  ok('a refusal from Groq is an error the page can fall back from', r.status === 502);
  fs.rmSync(dir, { recursive: true, force: true });

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
