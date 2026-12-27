/*
 * learn.js — the simple student experience at /learn.
 *
 * Home: one "Today's idea" card, a few topics to keep going on, a streak, and
 * everything else folded away. Topic: one idea at a time, explained out loud
 * by Athena the owl (learn-avatar.js) with a live picture when the topic has
 * one (learn-viz.js), an "I'm lost" button, "Ask Athena", and a one-question
 * check. Progress lives in this browser (localStorage), so it works signed out.
 *
 * /learn?t=<topicId> opens a topic directly (that's the link teachers share);
 * add &present=1 for the big-screen layout teachers use on a class board.
 */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Grades 10 to 12 have physics, chemistry, biology and AP courses in place of science.
  const SUBJ = window.BoardsySubjects;
  function paintSubjects() {
    const fixed = SUBJ.normalize(P.subject, P.grade);
    if (fixed !== P.subject) { P.subject = fixed; save(); }
    document.querySelector('.lx-seg').innerHTML = SUBJ.forGrade(P.grade).map((x) =>
      `<button role="tab" type="button" data-subject="${x}" aria-selected="${x === P.subject}">${esc(SUBJ.label(x))}</button>`).join('');
  }
  const Owl = window.AthenaAvatar;
  const API = window.LEARN_API || {
    async topics(grade, subject) { return getJson(`/api/learning/topics?grade=${grade}&subject=${subject}`); },
    async explain(topicId, style) { return postJson('/api/tutor/explain', { topicId, style }); },
    async ask(topicId, question, beat) { return postJson('/api/tutor/ask', { topicId, question, beat }); },
    async me() { try { return await getJson('/api/me'); } catch (_) { return { user: null }; } }
  };

  async function getJson(url) {
    const r = await fetch(url, { credentials: 'same-origin' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong.'), { data: d, status: r.status });
    return d;
  }
  async function postJson(url, body) {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong.'), { data: d, status: r.status });
    return d;
  }

  // ---- progress (this browser) ---------------------------------------------
  const KEY = 'athena.learn.v1';
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function load() {
    try { return Object.assign({ grade: null, subject: 'math', done: {}, started: {}, streak: { last: null, count: 0 } }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { return { grade: null, subject: 'math', done: {}, started: {}, streak: { last: null, count: 0 } }; }
  }
  const P = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (_) {} };
  const streakNow = () => (P.streak.last === today() || P.streak.last === yesterday() ? P.streak.count : 0);
  function markDone(topicId) {
    P.done[topicId] = today();
    delete P.started[topicId];
    if (P.streak.last !== today()) {
      P.streak.count = P.streak.last === yesterday() ? P.streak.count + 1 : 1;
      P.streak.last = today();
    }
    save();
  }

  // ---- state ----------------------------------------------------------------
  const params = new URLSearchParams(location.search);
  const present = params.get('present') === '1';
  if (present) document.body.classList.add('is-present');
  let strands = [];       // current grade+subject topics
  let flat = [];          // ordered topic list
  let me = null;

  // ======================= HOME =======================
  function show(view) {
    $('#homeView').hidden = view !== 'home';
    $('#topicView').hidden = view !== 'topic';
    window.scrollTo(0, 0);
  }

  function renderGradeGrid() {
    const grid = $('#gradeGrid');
    grid.innerHTML = [5, 6, 7, 8, 9, 10, 11, 12].map((g) => `<button type="button" data-grade="${g}" class="${P.grade === g ? 'on' : ''}">${g}</button>`).join('');
    $$('button', grid).forEach((b) => b.addEventListener('click', () => {
      P.grade = Number(b.dataset.grade); save();
      $('#gradeDialog').close();
      loadHome();
    }));
  }

  async function loadHome() {
    show('home');
    Owl.mood('happy');
    $('#streakCount').textContent = streakNow();
    $('#streakPill').classList.toggle('is-lit', streakNow() > 0 && P.streak.last === today());
    const name = me && me.user && me.user.firstName;
    $('#helloLine').textContent = P.streak.last === today()
      ? `${name ? `Nice, ${name}!` : 'Nice!'} Today's done. Want another?`
      : `${name ? `Hi ${name}!` : 'Hi!'} Ready for today's idea?`;
    $('#libraryLink').hidden = !(me && me.user);
    paintSubjects();
    if (!P.grade) { renderGradeGrid(); $('#gradeDialog').showModal(); $('#gradeLabel').textContent = '—'; return; }
    $('#gradeLabel').textContent = P.grade;
    $('#todayTitle').textContent = 'Loading…'; $('#todayStrand').textContent = '';
    try {
      const data = await API.topics(P.grade, P.subject);
      strands = data.strands || [];
    } catch (e) {
      strands = [];
    }
    flat = [];
    strands.forEach((s) => s.topics.forEach((t) => flat.push(Object.assign({ strand: s.strand }, t))));
    if (!flat.length) {
      $('#todayTitle').textContent = `No ${SUBJ.describe(P.subject)} topics for grade ${P.grade} yet.`;
      $('#todayStart').hidden = true;
      $('#keepGoing').hidden = true; $('#strandList').innerHTML = ''; $('#doneCount').textContent = '';
      return;
    }
    $('#todayStart').hidden = false;
    const startedHere = flat.filter((t) => P.started[t.id] && !P.done[t.id]).sort((a, b) => P.started[b.id] - P.started[a.id]);
    const next = startedHere[0] || flat.find((t) => !P.done[t.id]) || flat[0];
    $('#todayTitle').textContent = next.title;
    $('#todayStrand').textContent = next.strand;
    $('#todayStart').textContent = P.started[next.id] ? 'Keep going' : 'Start';
    $('#todayStart').onclick = () => openTopic(next.id);

    const keep = startedHere.filter((t) => t.id !== next.id).slice(0, 3);
    $('#keepGoing').hidden = !keep.length;
    $('#keepRow').innerHTML = keep.map((t) => `<button type="button" class="lx-keep-card" data-id="${esc(t.id)}"><span>${esc(t.title)}</span><small>${esc(t.strand)}</small></button>`).join('');
    $$('.lx-keep-card').forEach((b) => b.addEventListener('click', () => openTopic(b.dataset.id)));

    const doneN = flat.filter((t) => P.done[t.id]).length;
    $('#doneCount').textContent = `${doneN} of ${flat.length} done`;
    $('#strandList').innerHTML = strands.map((s) => {
      const d = s.topics.filter((t) => P.done[t.id]).length;
      return `<div class="lx-strand"><h3>${esc(s.strand)} <span>${d}/${s.topics.length}</span></h3><div class="lx-bar-prog"><i style="width:${Math.round((d / s.topics.length) * 100)}%"></i></div>${s.topics.map((t) =>
        `<button type="button" class="lx-topic-row${P.done[t.id] ? ' is-done' : ''}" data-id="${esc(t.id)}"><span class="lx-tick" aria-hidden="true"></span>${esc(t.title)}</button>`).join('')}</div>`;
    }).join('');
    $$('.lx-topic-row').forEach((b) => b.addEventListener('click', () => openTopic(b.dataset.id)));
  }

  // ======================= TOPIC =======================
  const T = { id: null, topic: null, lesson: null, step: -1, viz: null, style: 'normal', checked: false, phase: 'intro' };

  function setSay(html, opts) {
    $('#sayText').innerHTML = html;
    $('#bubble').classList.toggle('is-answer', Boolean(opts && opts.answer));
  }
  function say(text, opts) {
    setSay(esc(text), opts);
    return Owl.speak(text);
  }

  function renderDots() {
    const n = T.lesson ? T.lesson.beats.length : 0;
    $('#dots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < T.step ? 'past' : i === T.step ? 'now' : ''}"></i>`).join('');
  }

  function setBoard(text) {
    const hasViz = Boolean(T.lesson && T.lesson.visual);
    if (hasViz) {
      $('#boardText').hidden = true;
      $('#caption').hidden = !text;
      $('#caption').textContent = text || '';
    } else {
      $('#caption').hidden = true;
      $('#boardText').hidden = false;
      $('#boardText').textContent = text || (T.topic ? T.topic.title : '');
    }
  }

  function resetPanels() {
    $('#checkCard').hidden = true;
    $('#doneCard').hidden = true;
    $('#controls').hidden = false;
    $('#prevBtn').hidden = true;
  }

  async function openTopic(id, opts) {
    Owl.stop();
    if (T.viz) { T.viz.dispose(); T.viz = null; }
    Object.assign(T, { id, topic: null, lesson: null, step: -1, style: 'normal', checked: false, phase: 'intro' });
    show('topic');
    resetPanels();
    if (!(opts && opts.noPush)) history.pushState({ t: id }, '', `/learn?t=${encodeURIComponent(id)}${present ? '&present=1' : ''}`);
    const known = flat.find((t) => t.id === id);
    $('#topicTitle').textContent = known ? known.title : '';
    $('#topicMeta').textContent = known ? known.strand : '';
    $('#viz').hidden = true; $('#caption').hidden = true;
    $('#boardText').hidden = false; $('#boardText').textContent = known ? known.title : '';
    $('#nextBtn').textContent = 'Explain it'; $('#nextBtn').disabled = true;
    $('#dots').innerHTML = '';
    Owl.mood('think');
    setSay('Let me think about the best way to explain this…');
    P.started[id] = P.started[id] || Date.now(); save();
    await fetchLesson('normal');
  }

  async function fetchLesson(style) {
    $('#owl').classList.add('is-thinking');
    $('#lostBtn').disabled = true;
    try {
      const d = await API.explain(T.id, style);
      T.topic = d.topic; T.lesson = d.lesson; T.style = style;
      $('#topicTitle').textContent = d.topic.title;
      $('#topicMeta').textContent = [d.topic.grade ? `Grade ${d.topic.grade}` : '', d.topic.strand].filter(Boolean).join(' · ');
      document.title = `${d.topic.title} | Learn with Athena`;
      if (d.lesson.visual && !T.viz) {
        $('#viz').hidden = false;
        T.viz = window.LearnViz.mount($('#viz'), d.lesson.visual);
      }
      Owl.mood('happy');
      T.step = -1; T.phase = 'intro';
      setBoard(T.lesson.visual ? '' : d.topic.title);
      setSay(esc(d.lesson.hook));
      renderDots();
      $('#nextBtn').disabled = false;
      $('#nextBtn').textContent = style === 'normal' ? 'Explain it' : 'Explain it again';
      return true;
    } catch (e) {
      Owl.mood('');
      if (e.data && e.data.topic) {
        $('#topicTitle').textContent = e.data.topic.title;
        $('#boardText').textContent = e.data.topic.title;
      }
      setSay(esc(e.message || "I couldn't load this one. Try again in a minute."));
      $('#nextBtn').disabled = false;
      $('#nextBtn').textContent = 'Try again';
      T.phase = 'error';
      return false;
    } finally {
      $('#owl').classList.remove('is-thinking');
      $('#lostBtn').disabled = false;
    }
  }

  function goBeat(i) {
    const L = T.lesson;
    T.step = i;
    T.phase = 'beats';
    const b = L.beats[i];
    renderDots();
    setBoard(b.board);
    $('#prevBtn').hidden = i <= 0;
    $('#nextBtn').textContent = 'Next';
    // Let the picture move by itself on the second beat, so they see it before they touch it.
    if (T.viz && i === 1) T.viz.demo();
    say(b.say);
  }

  function goTry() {
    T.phase = 'try';
    T.step = T.lesson.beats.length;
    renderDots();
    setBoard('Your turn');
    $('#prevBtn').hidden = false;
    $('#nextBtn').textContent = T.lesson.check ? 'Quick check' : 'Finish';
    $('#viz').classList.add('is-try');
    setTimeout(() => $('#viz').classList.remove('is-try'), 2400);
    say(T.lesson.tryIt);
  }

  function goCheck() {
    T.phase = 'check';
    Owl.stop();
    const c = T.lesson.check;
    $('#controls').hidden = true;
    $('#checkCard').hidden = false;
    $('#checkQ').textContent = c.q;
    $('#checkWhy').hidden = true;
    if (Array.isArray(c.choices)) {
      $('#checkReveal').hidden = true;
      $('#checkChoices').hidden = false;
      $('#checkChoices').innerHTML = c.choices.map((x, i) => `<button type="button" data-i="${i}">${esc(x)}</button>`).join('');
      $$('#checkChoices button').forEach((b) => b.addEventListener('click', () => answer(Number(b.dataset.i))));
    } else {
      $('#checkChoices').hidden = true;
      $('#checkReveal').hidden = false;
      $('#revealBtn').hidden = false;
      $('#revealText').hidden = true;
      $('#selfRate').hidden = true;
    }
    say(c.q);
    $('#checkCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function answer(i) {
    const c = T.lesson.check;
    const right = i === c.answer;
    $$('#checkChoices button').forEach((b, k) => {
      b.disabled = true;
      b.classList.toggle('is-right', k === c.answer);
      b.classList.toggle('is-wrong', k === i && !right);
    });
    Owl.mood(right ? 'happy' : 'think');
    const msg = right ? `That's right! ${c.why || ''}` : `Not quite. The answer is "${c.choices[c.answer]}". ${c.why || ''}`;
    $('#checkWhy').hidden = false;
    $('#checkWhy').innerHTML = `${esc(msg)} <button type="button" class="lx-btn lx-btn-big" id="finishBtn">${right ? 'Finish' : 'Finish anyway'}</button>`;
    $('#finishBtn').addEventListener('click', finish);
    say(msg);
  }

  function finish() {
    Owl.stop();
    markDone(T.id);
    if (window.BoardsyRewards) window.BoardsyRewards.earn('lesson', T.id);
    $('#checkCard').hidden = true;
    $('#controls').hidden = true;
    $('#doneCard').hidden = false;
    $('#doneStreak').textContent = P.streak.count;
    const nextT = nextTopic();
    $('#doneTitle').textContent = P.streak.count > 1 ? `${P.streak.count} days in a row!` : 'Nice work!';
    $('#doneSub').textContent = nextT ? `Up next: ${nextT.title}` : 'You finished every topic here!';
    $('#nextTopicBtn').hidden = !nextT;
    $('#nextTopicBtn').onclick = () => nextT && openTopic(nextT.id);
    document.querySelectorAll('#moreHelp a').forEach((a) => { a.href = `/practice?kind=${a.dataset.kind}&t=${encodeURIComponent(T.id)}`; });
    Owl.mood('happy');
    Owl.speak(P.streak.count > 1 ? `Great job! That's ${P.streak.count} days in a row. See you tomorrow!` : 'Great job! Come back tomorrow and we will keep going.');
    $('#doneCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function nextTopic() {
    const i = flat.findIndex((t) => t.id === T.id);
    const rest = i >= 0 ? flat.slice(i + 1).concat(flat.slice(0, i)) : flat;
    return rest.find((t) => !P.done[t.id]) || null;
  }

  function onNext() {
    if (T.phase === 'error') { fetchLesson(T.style); return; }
    const L = T.lesson;
    if (!L) return;
    if (T.phase === 'intro') return goBeat(0);
    if (T.phase === 'beats') {
      if (T.step < L.beats.length - 1) return goBeat(T.step + 1);
      if (L.tryIt && T.viz) return goTry();
      if (L.check) return goCheck();
      return finish();
    }
    if (T.phase === 'try') return L.check ? goCheck() : finish();
  }
  function onPrev() {
    if (T.phase === 'try') return goBeat(T.lesson.beats.length - 1);
    if (T.phase === 'beats' && T.step > 0) goBeat(T.step - 1);
  }

  async function onLost() {
    Owl.stop();
    resetPanels();
    Owl.mood('think');
    setSay("No problem. Let's try it a simpler way…");
    const ok = await fetchLesson('simpler');
    if (ok) goBeat(0);
  }

  async function onAsk(e) {
    e.preventDefault();
    const q = $('#askInput').value.trim();
    if (!q || !T.id) return;
    $('#askInput').value = '';
    Owl.stop();
    Owl.mood('think');
    setSay(`<span class="lx-q">You asked: ${esc(q)}</span>Hmm, let me think…`);
    $('#owl').classList.add('is-thinking');
    try {
      const beat = T.lesson && T.step >= 0 && T.lesson.beats[T.step] ? T.lesson.beats[T.step].say : '';
      const d = await API.ask(T.id, q, beat);
      Owl.mood('happy');
      setSay(`<span class="lx-q">You asked: ${esc(q)}</span>${esc(d.answer)}`, { answer: true });
      Owl.speak(d.answer);
    } catch (err) {
      Owl.mood('');
      setSay(`<span class="lx-q">You asked: ${esc(q)}</span>${esc(err.message)}`, { answer: true });
    } finally {
      $('#owl').classList.remove('is-thinking');
    }
  }

  // Ask out loud: the browser turns speech into text, which is asked like a typed question.
  let mic = null;
  function wireMic() {
    const V = window.BoardsyVoice;
    const btn = $('#micBtn');
    if (!btn || !V || !V.supported) return;
    btn.hidden = false;
    const done = () => { mic = null; btn.setAttribute('aria-pressed', 'false'); btn.classList.remove('is-on'); $('#askInput').placeholder = 'Ask Athena about this…'; };
    btn.addEventListener('click', () => {
      if (mic) { mic.stop(); return; }
      Owl.stop();
      btn.setAttribute('aria-pressed', 'true'); btn.classList.add('is-on');
      $('#askInput').value = ''; $('#askInput').placeholder = 'Listening…';
      mic = V.listen({
        onText: (t) => { $('#askInput').value = t; },
        onError: (msg) => { setSay(esc(msg)); },
        onEnd: (t) => {
          done();
          if (t) { $('#askInput').value = t; $('#askForm').requestSubmit ? $('#askForm').requestSubmit() : onAsk(new Event('submit')); }
        }
      });
    });
  }

  // ======================= wiring =======================
  function wire() {
    Owl.mountAll();
    $('#nextBtn').addEventListener('click', onNext);
    $('#prevBtn').addEventListener('click', onPrev);
    $('#lostBtn').addEventListener('click', onLost);
    $('#askForm').addEventListener('submit', onAsk);
    wireMic();
    $('#backBtn').addEventListener('click', () => { Owl.stop(); if (present) { history.back(); return; } history.pushState({}, '', '/learn'); loadHome(); });
    $('#homeBtn').addEventListener('click', () => { Owl.stop(); history.pushState({}, '', '/learn'); loadHome(); });
    $('#gradeChip').addEventListener('click', () => { renderGradeGrid(); $('#gradeDialog').showModal(); });
    $('#gradeDialog').addEventListener('cancel', (e) => { if (!P.grade) e.preventDefault(); });
    $('.lx-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-subject]'); if (!b) return; P.subject = b.dataset.subject; save(); loadHome(); });
    $('#revealBtn').addEventListener('click', () => {
      $('#revealBtn').hidden = true;
      $('#revealText').hidden = false;
      $('#revealText').textContent = T.lesson.check.reveal;
      $('#selfRate').hidden = false;
      say(T.lesson.check.reveal);
    });
    $$('#selfRate button').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.got === 'yes') return finish();
      onLost();
    }));
    const soundBtn = $('#soundBtn');
    const paintSound = () => {
      const m = Owl.isMuted();
      soundBtn.setAttribute('aria-pressed', String(!m));
      soundBtn.setAttribute('aria-label', m ? 'Turn voice on' : 'Turn voice off');
      soundBtn.classList.toggle('is-muted', m);
    };
    soundBtn.addEventListener('click', () => { Owl.setMuted(!Owl.isMuted()); paintSound(); });
    paintSound();
    window.addEventListener('popstate', route);
  }

  async function route() {
    const t = new URLSearchParams(location.search).get('t');
    if (t) {
      if (!flat.length && P.grade) {
        try { const d = await API.topics(P.grade, P.subject); flat = []; (d.strands || []).forEach((s) => s.topics.forEach((x) => flat.push(Object.assign({ strand: s.strand }, x)))); } catch (_) {}
      }
      // ?ask= comes from a homework photo: ask Athena that question once the lesson is up.
      const ask = new URLSearchParams(location.search).get('ask');
      if (ask) history.replaceState(history.state, '', `/learn?t=${encodeURIComponent(t)}${present ? '&present=1' : ''}`);
      await openTopic(t, { noPush: true });
      if (ask && T.id === t) {
        $('#askInput').value = ask.slice(0, 500);
        if ($('#askForm').requestSubmit) $('#askForm').requestSubmit(); else onAsk(new Event('submit'));
      }
    } else {
      loadHome();
    }
  }

  wire();
  API.me().then((d) => { me = d; if (!$('#homeView').hidden) loadHome(); });
  route();
})();
