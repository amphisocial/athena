/*
 * stub-ai.js — test helper, loaded with `node -r` in front of the server.
 *
 * Stands in for the AI provider so tests can make it hang or answer without a
 * real key or network. STUB_AI picks what each Groq model does, in order:
 *   STUB_AI=hang         every model hangs (never answers until the request is cancelled)
 *   STUB_AI=hang,ok      the first model hangs, the second answers with a lesson
 * Anything that isn't a Groq request goes to the real fetch.
 */
const realFetch = globalThis.fetch;
const plan = String(process.env.STUB_AI || 'hang').split(',');
let n = 0;

const LESSON = {
  hook: 'Stub hook from the second model',
  beats: [
    { say: 'This is the first step of the stub lesson.', board: 'Step one' },
    { say: 'This is the second step of the stub lesson.', board: 'Step two' }
  ],
  check: { q: 'Which step came first?', choices: ['Step one', 'Step two'], answer: 0, why: 'It was first.' }
};

globalThis.fetch = function stubFetch(url, options = {}) {
  if (!/api\.groq\.com/.test(String(url))) return realFetch(url, options);
  const what = plan[Math.min(n, plan.length - 1)];
  n += 1;
  if (what === 'ok') {
    return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(LESSON) } }] }), {
      status: 200, headers: { 'Content-Type': 'application/json' }
    }));
  }
  // Hang until the caller cancels, the way a stuck provider behaves.
  return new Promise((resolve, reject) => {
    const signal = options.signal;
    if (!signal) return; // no time limit: this would wait forever
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
};
