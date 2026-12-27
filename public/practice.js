/* practice.js — the practice player behind /practice.
 *
 *   /practice?kind=flashcards&t=TOPIC_ID
 *   /practice?kind=questions&level=easy|medium|hard&t=ID
 *   /practice?kind=word&level=hard&t=ID
 *   /practice?kind=test&level=mixed&n=15&min=15&t=ID1,ID2,ID3   (min = timed)
 *
 * Asks /api/practice/make for the set (Athena writes it on the fly), then
 * plays it: flip cards, one question at a time with the answer explained, or
 * a test that is scored at the end. Anyone can print it or save it as PDF;
 * signed-in users can save it to their library, email a link and make slides.
 */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(document.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LETTERS = 'ABCDE';

  const q = new URLSearchParams(location.search);
  const req = {
    kind: ['flashcards', 'questions', 'word', 'test'].includes(q.get('kind')) ? q.get('kind') : 'questions',
    level: q.get('level') || '',
    topicIds: String(q.get('t') || '').split(',').filter(Boolean),
    count: Number(q.get('n')) || undefined
  };
  const minutes = Math.max(0, Math.min(120, Number(q.get('min')) || 0));
  let profile = {};
  try { profile = JSON.parse(localStorage.getItem('boardsy.start.v1') || '{}') || {}; } catch (_) {}
  const role = profile.role || 'student';

  let data = null;        // { kind, level, title, items, topics }
  let me = null;
  let saved = null;       // { setId, url }
  let i = 0;
  let answers = [];       // picked choice per question
  let checked = [];       // questions/word: answer shown
  let timerId = null;
  let endsAt = 0;

  const KIND_LABEL = { flashcards: 'Flashcards', questions: role === 'student' ? 'Quiz' : 'Practice', word: 'Word problems', test: minutes ? 'Timed test' : 'Test' };
  const isTest = () => req.kind === 'test';

  function show(id, on) { $(id).hidden = !on; }

  // ---- load --------------------------------------------------------------------
  async function make(fresh) {
    stopTimer();
    ['#cardsView', '#quizView', '#doneView', '#tools', '#head', '#error'].forEach((s) => show(s, false));
    show('#loading', true);
    if (window.AthenaAvatar) { window.AthenaAvatar.mountAll(); window.AthenaAvatar.mood('think'); }
    $('#loadingText').textContent = fresh ? 'Athena is writing a new set…' : 'Athena is writing your practice…';
    try {
      if (!req.topicIds.length) throw new Error('Pick a topic first.');
      const r = await fetch('/api/practice/make', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({}, req, { fresh: !!fresh }))
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Athena couldn't make that just now. Try again.");
      data = d;
      saved = null;
      start();
    } catch (e) {
      show('#loading', false);
      show('#error', true);
      $('#errorText').textContent = e.message;
    }
  }

  function start() {
    show('#loading', false);
    show('#head', true);
    show('#tools', true);
    $('#setTitle').textContent = data.title;
    const titles = (data.topics || []).map((t) => t.title);
    const g = data.topics && data.topics[0] ? `Grade ${data.topics[0].grade} · ` : '';
    const lv = data.level && data.level !== 'mixed' ? (data.level === 'hard' ? ' · Hard, SAT style' : ` · ${cap(data.level)}`) : data.level === 'mixed' ? ' · Easy to hard' : '';
    $('#setSub').textContent = `${g}${titles.length > 2 ? `${titles.length} topics` : titles.join(', ')}${lv}`;
    $('#kindLabel').textContent = KIND_LABEL[data.kind] || 'Practice';
    paintTools();
    i = 0;
    answers = new Array(data.items.length).fill(null);
    checked = new Array(data.items.length).fill(false);
    if (data.kind === 'flashcards') { show('#cardsView', true); paintCard(); return; }
    show('#quizView', true);
    paintQuestion();
    if (isTest() && minutes) startTimer(minutes);
  }

  const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);

  const earn = (kind, ref) => { if (window.BoardsyRewards) window.BoardsyRewards.earn(kind, ref); };
  const hashQ = (q) => { let h = 0; String(q || '').split('').forEach((c) => { h = ((h << 5) - h + c.charCodeAt(0)) | 0; }); return (h >>> 0).toString(36); };

  // ---- flashcards ----------------------------------------------------------------
  function paintCard() {
    const c = data.items[i];
    $('#flip').classList.remove('is-back');
    $('#cardFront').textContent = c.front;
    $('#cardBack').textContent = c.back;
    $('#cardCount').textContent = `${i + 1} / ${data.items.length}`;
    $('#prevCard').disabled = i === 0;
    $('#nextCard').textContent = i === data.items.length - 1 ? 'Start over' : 'Next';
  }

  // ---- questions, word problems, tests -----------------------------------------------
  function paintQuestion() {
    const it = data.items[i];
    const n = data.items.length;
    $('#qNum').textContent = `${data.kind === 'word' ? 'Problem' : 'Question'} ${i + 1} of ${n}`;
    $('#qLvl').textContent = it.level || '';
    $('#qLvl').className = `pr-lvl ${it.level || ''}`;
    $('#qText').textContent = it.q;
    $('#quizProg').style.width = `${Math.round((i / n) * 100)}%`;
    const shown = checked[i];
    $('#qChoices').innerHTML = it.choices.map((c, k) => {
      let cls = '';
      if (shown) cls = k === it.answer ? 'is-right' : (k === answers[i] ? 'is-wrong' : '');
      else if (answers[i] === k) cls = 'is-picked';
      return `<button type="button" data-k="${k}" class="${cls}"${shown ? ' disabled' : ''}><b>${LETTERS[k]}.</b> ${esc(c)}</button>`;
    }).join('');
    $$('#qChoices button').forEach((b) => b.addEventListener('click', () => { answers[i] = Number(b.dataset.k); paintQuestion(); }));
    $('#qExplain').hidden = !shown;
    if (shown) $('#qExplain').innerHTML = explainHtml(it, answers[i] === it.answer);
    $('#qPrev').hidden = !isTest() || i === 0;
    const last = i === n - 1;
    const btn = $('#qNext');
    if (isTest()) {
      btn.textContent = last ? 'Finish' : 'Next';
      btn.disabled = false;
    } else if (!shown) {
      btn.textContent = 'Check';
      btn.disabled = answers[i] == null;
    } else {
      btn.textContent = last ? 'See my score' : 'Next';
      btn.disabled = false;
    }
  }

  function explainHtml(it, right) {
    const head = right == null ? '' : `<b class="${right ? 'pr-ok' : 'pr-no'}">${right ? 'Right!' : `Not quite. The answer is ${LETTERS[it.answer]}.`}</b> `;
    const steps = it.steps && it.steps.length ? `<ol>${it.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : '';
    return `${head}${esc(it.why || '')}${steps}`;
  }

  function next() {
    const n = data.items.length;
    if (!isTest() && !checked[i]) {
      if (answers[i] == null) return;
      checked[i] = true;
      if (window.AthenaAvatar) window.AthenaAvatar.mood(answers[i] === data.items[i].answer ? 'happy' : 'think');
      paintQuestion();
      return;
    }
    if (i < n - 1) { i += 1; paintQuestion(); window.scrollTo(0, 0); return; }
    if (isTest()) {
      const blank = answers.filter((a) => a == null).length;
      if (blank && !confirm(`${blank} question${blank > 1 ? 's are' : ' is'} still blank. Finish anyway?`)) return;
    }
    finish();
  }

  function finish() {
    stopTimer();
    show('#quizView', false);
    show('#doneView', true);
    const n = data.items.length;
    const right = data.items.reduce((s, it, k) => s + (answers[k] === it.answer ? 1 : 0), 0);
    const pct = Math.round((right / n) * 100);
    // Coins (signed in only): each right answer, the finished set, and a perfect score.
    data.items.forEach((it, k) => { if (answers[k] === it.answer) earn('right', `${it.topic || req.topicIds[0] || ''}:${hashQ(it.q)}`); });
    const setRef = `${data.kind}:${req.level || ''}:${req.topicIds.join(',')}`;
    earn('practice', setRef);
    if (pct === 100 && n >= 5) earn('perfect', setRef);
    $('#scoreBig').textContent = `${right} / ${n}`;
    $('#scoreSub').textContent = pct >= 90 ? 'Amazing work!' : pct >= 70 ? 'Nice work! Look over the ones you missed.' : pct >= 40 ? 'Good try. The answers below show how each one works.' : 'This one is worth another look. Read the answers below, then try a new set.';
    const missed = [];
    $('#review').innerHTML = data.items.map((it, k) => {
      const ok = answers[k] === it.answer;
      if (!ok && it.topic) missed.push(it.topic);
      const yours = answers[k] == null ? 'left blank' : `${LETTERS[answers[k]]}. ${esc(it.choices[answers[k]])}`;
      return `<div class="pr-q"><h3>${k + 1}. ${esc(it.q)}</h3>
        <p class="${ok ? 'pr-ok' : 'pr-no'}">${ok ? 'Right' : 'Your answer: ' + yours}</p>
        ${ok ? '' : `<p><b>Answer:</b> ${LETTERS[it.answer]}. ${esc(it.choices[it.answer])}</p>`}
        <p>${explainHtml(it, null)}</p></div>`;
    }).join('');
    window.scrollTo(0, 0);
  }

  // ---- timer -----------------------------------------------------------------------
  function startTimer(min) {
    endsAt = Date.now() + min * 60000;
    show('#timer', true);
    show('#timerSpacer', false);
    tick();
    timerId = setInterval(tick, 500);
  }
  function tick() {
    const left = Math.max(0, endsAt - Date.now());
    const s = Math.ceil(left / 1000);
    $('#timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    $('#timer').classList.toggle('is-low', s <= 60);
    if (left <= 0) { stopTimer(); finish(); $('#scoreSub').textContent = `Time's up! ${$('#scoreSub').textContent}`; }
  }
  function stopTimer() { if (timerId) clearInterval(timerId); timerId = null; }

  // ---- tools -----------------------------------------------------------------------
  function paintTools() {
    const signedIn = !!(me && me.user);
    $('#saveBtn').hidden = !!saved;
    $('#saveBtn').textContent = signedIn ? 'Save to my library' : 'Sign in to save and share';
    $('#openLib').hidden = !saved;
    if (saved) $('#openLib').href = saved.url;
    $('#emailBtn').hidden = !saved || role === 'student';
    $('#slidesBtn').hidden = data.kind !== 'flashcards' || role === 'student';
    $('#keyWrap').hidden = data.kind === 'flashcards';
    $('#newBtn').textContent = data.kind === 'flashcards' ? 'New cards' : 'New questions';
  }

  function note(text) { $('#toolNote').hidden = !text; $('#toolNote').innerHTML = text || ''; }

  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'That did not work. Try again.');
    return d;
  }

  function needSignIn(what) {
    note(`<a href="/?login=1">Sign in</a> or <a href="/?login=0">make a free account</a> to ${what}. Printing works without one.`);
  }

  async function save(as) {
    if (!(me && me.user)) { needSignIn('save, email or make slides'); return null; }
    note(as === 'slides' ? 'Making your slides…' : 'Saving…');
    try {
      const d = await post('/api/practice/save', { kind: data.kind, items: data.items, title: data.title, topicId: req.topicIds[0], as });
      if (as !== 'slides') { saved = d; paintTools(); note('Saved to your library.'); }
      return d;
    } catch (e) { note(esc(e.message)); return null; }
  }

  function buildPrint() {
    const withKey = $('#withKey').checked && data.kind !== 'flashcards';
    const items = data.items;
    let body;
    if (data.kind === 'flashcards') {
      const rows = [];
      for (let k = 0; k < items.length; k++) rows.push(`<tr><td><b>${esc(items[k].front)}</b></td><td>${esc(items[k].back)}</td></tr>`);
      body = `<p class="pp-sub">Cut along the dashed lines and fold: question on the left, answer on the right.</p><table class="pp-cards">${rows.join('')}</table>`;
    } else {
      body = `<div class="pp-name"><span>Name</span><span>Date</span></div><ol class="pp-items">${items.map((it) =>
        `<li>${esc(it.q)}<ol class="pp-choices">${it.choices.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>${data.kind === 'word' ? '<p>Show your work:</p><br><br>' : ''}</li>`).join('')}</ol>`;
      if (withKey) {
        body += `<div class="pp-key"><h2>Answer key</h2><ol>${items.map((it) =>
          `<li><b>${LETTERS[it.answer]}. ${esc(it.choices[it.answer])}</b> ${esc(it.why || '')}${it.steps && it.steps.length ? ` Steps: ${esc(it.steps.join('; '))}` : ''}</li>`).join('')}</ol></div>`;
      }
    }
    $('#printSheet').innerHTML = `<h1>${esc(data.title)}</h1><p class="pp-sub">${esc($('#setSub').textContent)}${minutes ? ` · ${minutes} minutes` : ''}</p>${body}`;
  }

  // ---- wiring ------------------------------------------------------------------------
  function wire() {
    $('#flip').addEventListener('click', () => $('#flip').classList.toggle('is-back'));
    $('#prevCard').addEventListener('click', () => { if (i > 0) { i -= 1; paintCard(); } });
    $('#nextCard').addEventListener('click', () => {
      if (i === data.items.length - 1) earn('flashcards', req.topicIds.join(','));
      i = i < data.items.length - 1 ? i + 1 : 0;
      paintCard();
    });
    $('#qNext').addEventListener('click', next);
    $('#qPrev').addEventListener('click', () => { if (i > 0) { i -= 1; paintQuestion(); } });
    $('#retryBtn').addEventListener('click', () => make(false));
    $('#newBtn').addEventListener('click', () => make(true));
    $('#printBtn').addEventListener('click', () => { buildPrint(); window.print(); });
    window.addEventListener('beforeprint', () => { if (data) buildPrint(); });
    $('#saveBtn').addEventListener('click', () => save());
    $('#slidesBtn').addEventListener('click', async () => {
      const d = await save('slides');
      if (d && d.url) location.href = d.url;
    });
    $('#emailBtn').addEventListener('click', () => { $('#mailForm').hidden = false; $('#mailTo').focus(); });
    $('#mailForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!saved) return;
      note('Sending…');
      try {
        const d = await post(`/api/sets/${encodeURIComponent(saved.setId)}/share-email`, { emails: $('#mailTo').value });
        const link = d.url ? ` Link: <a href="${esc(d.url)}">${esc(d.url)}</a>` : '';
        note(d.sent ? `Sent the link to ${d.sent} of ${d.total}.${d.sent < d.total ? link : ''}` : `The email didn't go out. You can share the link yourself.${link}`);
        $('#mailForm').hidden = true;
      } catch (err) { note(esc(err.message)); }
    });
    // Back goes to the topic list this came from.
    if (document.referrer && /\/(start|learn)(\?|$)/.test(new URL(document.referrer, location.href).pathname + '?')) {
      $('#backLink').addEventListener('click', (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } });
    }
  }

  wire();
  fetch('/api/me', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => { me = d; if (data) paintTools(); }).catch(() => {});
  make(false);
})();
