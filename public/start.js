/* start.js — Boardsy's simple first visit.
 *
 * Three questions, one per screen: who are you (student, parent, teacher),
 * which grade (one for a student, one or more for parents and teachers), and
 * which subject. Then a home screen with that grade's topics from the
 * curriculum, where tapping a topic offers a few big buttons for that role:
 * learn it with the owl, flashcards, practice at easy / medium / hard, word
 * problems, and tests made from several topics.
 *
 * The answers live in this browser (localStorage 'boardsy.start.v1'), so it
 * works signed out. index.html sends first-time visitors here.
 */
(function () {
  'use strict';

  const KEY = 'boardsy.start.v1';
  const LEARN_KEY = 'athena.learn.v1';
  const GRADES = [5, 6, 7, 8, 9, 10, 11, 12];
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(document.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } };
  const store = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (_) {} };

  let P = load();                       // saved profile, or null
  let draft = { role: null, grades: [], subject: 'math' };
  let topicsCache = {};                 // `${grade}|${subject}` -> strands
  let sheetTopic = null;
  let level = 'medium';
  let multi = { kind: 'test', picked: new Set() };

  const ROLE_LABEL = { student: 'Student', parent: 'Parent', teacher: 'Teacher' };

  // ---- screens ----------------------------------------------------------------
  const VIEWS = ['langView', 'roleView', 'modeView', 'gradeView', 'subjectView', 'homeView', 'multiView'];
  function show(id) {
    VIEWS.forEach((v) => { $('#' + v).hidden = v !== id; });
    window.scrollTo(0, 0);
    if (window.AthenaAvatar) window.AthenaAvatar.mountAll();
  }

  function askRole() { show('roleView'); }

  // The very first question: which language. The page reloads in it.
  const I18N = window.BoardsyI18n || null;
  function askLang() { show('langView'); }
  function pickLang(l) {
    if (!I18N) { askRole(); return; }
    const same = I18N.lang() === l && I18N.chosen();
    I18N.set(l);
    if (same) askRole(); else location.href = '/start';
  }

  // Students can walk a 3D school (/world) or use the lists here.
  function askMode() { show('modeView'); }

  function askGrade() {
    const many = draft.role !== 'student';
    $('#gradeQ').textContent = draft.role === 'student' ? 'What grade are you in?'
      : draft.role === 'parent' ? 'Which grade is your child in?' : 'Which grades do you teach?';
    $('#gradeHint').hidden = !many;
    $('#gradeHint').textContent = draft.role === 'parent' ? 'Pick one, or more if you have more than one child.' : 'Pick one or more.';
    $('#gradeNext').hidden = !many;
    paintGrades();
    show('gradeView');
  }

  function paintGrades() {
    const many = draft.role !== 'student';
    $('#gradePick').innerHTML = GRADES.map((g) =>
      `<button type="button" data-grade="${g}" class="${draft.grades.includes(g) ? 'on' : ''}" aria-pressed="${draft.grades.includes(g)}">${g}<small>${g >= 9 ? 'High school' : 'Grade'}</small></button>`).join('');
    $$('#gradePick button').forEach((b) => b.addEventListener('click', () => {
      const g = Number(b.dataset.grade);
      if (!many) { draft.grades = [g]; askSubject(); return; }
      draft.grades = draft.grades.includes(g) ? draft.grades.filter((x) => x !== g) : draft.grades.concat(g).sort((a, b2) => a - b2);
      paintGrades();
    }));
    $('#gradeNext').disabled = !draft.grades.length;
  }

  // Grades 10 to 12 split science into physics, chemistry and biology and add AP courses.
  const SUBJ = window.BoardsySubjects;
  const subjButton = (s, cls) => `<button type="button" class="${cls}" data-subject="${s}"><span aria-hidden="true">${SUBJ.icon(s)}</span><b>${esc(SUBJ.label(s))}</b></button>`;
  function askSubject() {
    $('#subjectView .st-subjects').innerHTML = SUBJ.forGrades(draft.grades).map((s) => subjButton(s, 'st-subject')).join('');
    show('subjectView');
  }

  function finishSetup(subject) {
    const g0 = draft.grades.find((g) => SUBJ.forGrade(g).includes(subject)) || draft.grades[0];
    P = { role: draft.role, grades: draft.grades.slice(), grade: g0, subject: SUBJ.normalize(subject, g0), at: Date.now() };
    store(P);
    syncLearn();
    home();
  }

  // The owl lesson page (/learn) keeps its own grade and subject: keep them in step.
  function syncLearn() {
    try {
      const L = JSON.parse(localStorage.getItem(LEARN_KEY) || '{}');
      L.grade = P.grade; L.subject = P.subject;
      localStorage.setItem(LEARN_KEY, JSON.stringify(L));
    } catch (_) {}
  }

  // ---- home ------------------------------------------------------------------
  function home() {
    show('homeView');
    $('#whoRole').textContent = ROLE_LABEL[P.role] || 'Me';
    const tabs = $('#gradeTabs');
    tabs.innerHTML = P.grades.map((g) => `<button role="tab" type="button" data-grade="${g}" aria-selected="${g === P.grade}">Grade ${g}</button>`).join('');
    $$('#gradeTabs button').forEach((b) => b.addEventListener('click', () => { P.grade = Number(b.dataset.grade); store(P); syncLearn(); home(); }));
    const fixed = SUBJ.normalize(P.subject, P.grade);
    if (fixed !== P.subject) { P.subject = fixed; store(P); syncLearn(); }
    $('#homeView .lx-seg').innerHTML = SUBJ.forGrade(P.grade).map((s) =>
      `<button role="tab" type="button" data-subject="${s}" aria-selected="${s === P.subject}">${esc(SUBJ.label(s))}</button>`).join('');
    paintQuick();
    paintMe();
    paintTopics();
  }

  // ---- coins, level and badges (account only) --------------------------------
  const R = window.BoardsyRewards;
  function paintMe() {
    const box = $('#meCard');
    if (!R || !P || P.role === 'teacher') { box.hidden = true; return; }
    const st = R.state();
    if (st.signedIn && st.summary) {
      const s = st.summary;
      const pct = Math.round(((s.coins % 100) / 100) * 100);
      box.innerHTML = `<div class="st-me-top"><span class="st-me-coin" aria-hidden="true">🪙</span><b>${s.coins} coins</b><span>Level ${s.level}</span>${s.streak > 1 ? `<span>🔥 ${s.streak} days</span>` : ''}<button type="button" class="st-me-out" id="meOut">Sign out ${esc(st.user ? st.user.name : '')}</button></div>
        <div class="st-me-bar" aria-hidden="true"><i style="width:${pct}%"></i></div><small>${s.nextLevelAt - s.coins} coins to level ${s.level + 1}</small>
        <div class="st-badges">${s.badges.map((b) => `<button type="button" class="st-badge${b.earned ? '' : ' off'}" title="${esc(b.name)}: ${esc(b.how)}" aria-label="${esc(b.name)}${b.earned ? ', earned' : ', not yet'}" data-badge="${esc(b.id)}">${b.icon}</button>`).join('')}</div>`;
      $('#meOut').addEventListener('click', () => window.BoardsyAccount && window.BoardsyAccount.signOut());
      box.querySelectorAll('[data-badge]').forEach((b) => b.addEventListener('click', () => {
        const x = s.badges.find((y) => y.id === b.dataset.badge);
        if (x) R.toast(`<span class="bz-ico">${x.icon}</span><span>${esc(x.name)}<small>${x.earned ? 'Earned!' : esc(x.how)}</small></span>`);
      }));
    } else {
      const waiting = window.BoardsyAccount && window.BoardsyAccount.pending();
      box.innerHTML = `<div class="st-me-save"><p><b>${waiting ? 'Waiting for your grown-up' : 'Collect coins and badges'}</b>${waiting ? 'Once they say yes, pick your username.' : 'Make a free account to save your progress.'}</p><button type="button" class="lx-btn" data-account="${waiting ? 'signup' : 'choose'}">${waiting ? 'Check' : 'Save my progress'}</button></div>`;
    }
    box.hidden = false;
    paintDone();
  }

  // Lessons finished on any device show a tick.
  function paintDone() {
    const st = R && R.state();
    const done = Object.assign({}, (st && st.summary && st.summary.done) || {});
    try { Object.assign(done, (JSON.parse(localStorage.getItem(LEARN_KEY) || '{}') || {}).done || {}); } catch (_) {}
    $$('#topicList .st-topic').forEach((b) => b.classList.toggle('is-done', Boolean(done[b.dataset.id])));
  }

  function paintQuick() {
    const q = $('#quickRow');
    const subj = SUBJ.describe(P.subject);
    if (P.role === 'student') {
      q.innerHTML = `
        <a class="is-main" href="/learn"><b>Learn today's idea with Athena</b><small>${P.subject === 'ap' ? 'The owl explains one AP unit at a time' : `The owl explains one ${subj} topic at a time`}</small></a>
        <a href="/world#${new URLSearchParams({ grade: P.grade, subject: P.subject }).toString()}"><b>🎮 Game mode</b><small>Walk the 3D school to your topics</small></a>
        <button type="button" data-multi="test"><b>Timed test</b><small>Pick topics you've covered</small></button>
        <button type="button" data-multi="questions"><b>Quiz me</b><small>Mixed questions, no clock</small></button>
        <button type="button" data-snap><b>📸 Snap my homework</b><small>Jump straight into that topic</small></button>`;
    } else if (P.role === 'parent') {
      q.innerHTML = `
        <button type="button" class="is-main" data-multi="questions"><b>Practice from this year's topics</b><small>Pick topics, get easy, medium and hard questions</small></button>
        <button type="button" data-multi="word"><b>Word problems</b><small>Real-life problems with steps</small></button>
        <button type="button" data-multi="test"><b>Printable test</b><small>Print it or save as PDF</small></button>
        <button type="button" data-snap><b>📸 Snap homework</b><small>Help with tonight's questions</small></button>`;
    } else {
      q.innerHTML = `
        <button type="button" class="is-main" data-multi="test"><b>Make a test from several topics</b><small>Print, save as PDF, or save to your library to share</small></button>
        <a href="/library"><b>My library</b><small>Saved sets, slides, links</small></a>
        <a href="/teach"><b>Teach a lesson</b><small>The owl on your board</small></a>`;
    }
    $$('#quickRow [data-multi]').forEach((b) => b.addEventListener('click', () => openMulti(b.dataset.multi)));
  }

  async function getStrands(grade, subject) {
    const k = `${grade}|${subject}`;
    if (topicsCache[k]) return topicsCache[k];
    const r = await fetch(`/api/learning/topics?grade=${grade}&subject=${subject}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('topics');
    const d = await r.json();
    topicsCache[k] = d.strands || [];
    return topicsCache[k];
  }

  async function paintTopics() {
    const box = $('#topicList');
    box.innerHTML = '<p class="lx-sub">Loading topics…</p>';
    let strands;
    try { strands = await getStrands(P.grade, P.subject); } catch (_) {
      box.innerHTML = '<p class="lx-sub">Topics didn\'t load. Check your connection and try again.</p>';
      return;
    }
    if (!strands.length) { box.innerHTML = `<p class="lx-sub">No ${esc(P.subject)} topics for grade ${P.grade} yet.</p>`; return; }
    box.innerHTML = strands.map((s) => `<div class="lx-strand"><h3>${esc(s.strand)} <span>${s.topics.length}</span></h3>${
      s.topics.map((t) => `<button type="button" class="st-topic" data-id="${esc(t.id)}">${esc(t.title)}</button>`).join('')}</div>`).join('');
    const byId = {};
    strands.forEach((s) => s.topics.forEach((t) => { byId[t.id] = Object.assign({ strand: s.strand }, t); }));
    $$('#topicList .st-topic').forEach((b) => b.addEventListener('click', () => openSheet(byId[b.dataset.id])));
    paintDone();
  }

  // ---- topic sheet: a few big buttons per role -----------------------------------
  const practiceUrl = (kind, ids, extra) => `/practice?${new URLSearchParams(Object.assign({ kind, t: [].concat(ids).join(',') }, extra || {})).toString()}`;

  function openSheet(t) {
    if (!t) return;
    sheetTopic = t;
    $('#sheetStrand').textContent = `Grade ${P.grade} · ${t.strand}`;
    $('#sheetTitle').textContent = t.title;
    paintSheet();
    const d = $('#topicSheet');
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }

  function paintSheet() {
    const t = sheetTopic;
    const lv = { level };
    const row = (href, ico, title, sub, main) => `<a href="${esc(href)}"${main ? ' class="is-main"' : ''}><span class="st-ico" aria-hidden="true">${ico}</span><span>${esc(title)}<small>${esc(sub)}</small></span></a>`;
    const learn = row(`/learn?t=${encodeURIComponent(t.id)}`, '🦉', P.role === 'parent' ? 'Have Athena explain it' : 'Learn it with Athena', 'A short lesson with a picture you can play with', P.role === 'student');
    const cards = row(practiceUrl('flashcards', t.id), '🃏', 'Flashcards', P.role === 'teacher' ? 'Flip, print, or turn into slides' : 'Flip through the key ideas');
    const quiz = row(practiceUrl('questions', t.id, lv), '✅', P.role === 'student' ? 'Quiz me' : 'Practice questions', `${levelText(level)} questions with answers explained`, P.role === 'parent');
    const word = row(practiceUrl('word', t.id, lv), '📝', 'Word problems', `${levelText(level)} real-life problems with steps`);
    const test = row(practiceUrl('test', t.id, { level: 'mixed', n: '12' }), '🖨️', P.role === 'teacher' ? 'Test or handout' : 'Printable test', 'Easy to hard, print it or save as PDF', P.role === 'teacher');
    const theater = row(`/theater?t=${encodeURIComponent(t.id)}${P.role === 'teacher' ? '&live=1' : ''}`, '🎭', P.role === 'teacher' ? 'Teach it live in 3D' : 'Watch it in 3D',
      P.role === 'teacher' ? 'Athena explains on a big stage, your class joins with a code' : 'Sit in the theater while Athena explains on a big stage');
    const parts = P.role === 'student' ? [learn, theater, cards, quiz, word]
      : P.role === 'parent' ? [quiz, cards, word, learn, theater, test]
        : [test, cards, quiz, word, learn, theater];
    $('#sheetActions').innerHTML = parts.join('');
    $('#levelRow').hidden = false;
  }

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const levelText = (l) => (l === 'hard' ? 'Hard, SAT-style' : cap(l));

  // ---- several topics -> one test or quiz -------------------------------------------
  async function openMulti(kind) {
    multi = { kind, picked: new Set() };
    const title = { test: P.role === 'student' ? 'Timed test' : 'Test', questions: P.role === 'student' ? 'Quiz me' : 'Practice', word: 'Word problems' }[kind];
    $('#multiTitle').textContent = title;
    $('#multiQ').textContent = P.role === 'student' ? 'Which topics have you covered?' : 'Which topics should it cover?';
    $('#multiTimeWrap').hidden = !(kind === 'test' && P.role === 'student');
    $('#multiCount').innerHTML = (kind === 'word' ? [3, 5, 8] : kind === 'test' ? [10, 15, 20, 25] : [5, 8, 12, 15])
      .map((n, i) => `<option${i === 1 ? ' selected' : ''}>${n}</option>`).join('');
    $('#multiGo').textContent = kind === 'test' ? (P.role === 'student' ? 'Start the test' : 'Make the test') : 'Start';
    show('multiView');
    const box = $('#multiList');
    box.innerHTML = '<p class="lx-sub">Loading topics…</p>';
    let strands;
    try { strands = await getStrands(P.grade, P.subject); } catch (_) { box.innerHTML = '<p class="lx-sub">Topics didn\'t load.</p>'; return; }
    box.innerHTML = strands.map((s, i) => `<div class="lx-strand"><h3>${esc(s.strand)} <button type="button" class="st-strand-all" data-strand="${i}">All</button></h3>${
      s.topics.map((t) => `<button type="button" class="st-topic" data-id="${esc(t.id)}" aria-pressed="false"><span class="lx-tick" aria-hidden="true"></span>${esc(t.title)}</button>`).join('')}</div>`).join('');
    $$('#multiList .st-topic').forEach((b) => b.addEventListener('click', () => toggle(b)));
    $$('#multiList .st-strand-all').forEach((b) => b.addEventListener('click', () => {
      const rows = $$(`#multiList .lx-strand:nth-child(${Number(b.dataset.strand) + 1}) .st-topic`);
      const allOn = rows.every((r) => r.classList.contains('on'));
      rows.forEach((r) => setPicked(r, !allOn));
      paintGo();
    }));
    paintGo();
  }

  function setPicked(b, on) {
    if (on && multi.picked.size >= 12 && !multi.picked.has(b.dataset.id)) return;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    if (on) multi.picked.add(b.dataset.id); else multi.picked.delete(b.dataset.id);
  }
  function toggle(b) { setPicked(b, !b.classList.contains('on')); paintGo(); }
  function paintGo() {
    const n = multi.picked.size;
    $('#multiGo').disabled = !n;
    const base = multi.kind === 'test' ? (P.role === 'student' ? 'Start the test' : 'Make the test') : 'Start';
    $('#multiGo').textContent = n ? `${base} · ${n} topic${n > 1 ? 's' : ''}` : 'Pick at least one topic';
  }

  function goMulti() {
    const extra = { level: $('#multiLevel').value, n: $('#multiCount').value };
    if (multi.kind === 'test' && P.role === 'student') extra.min = $('#multiMinutes').value;
    location.href = practiceUrl(multi.kind, Array.from(multi.picked), extra);
  }

  // ---- wiring ------------------------------------------------------------------
  function wire() {
    $$('.st-role[data-role]').forEach((b) => b.addEventListener('click', () => {
      draft = { role: b.dataset.role, grades: P && P.role === b.dataset.role && Array.isArray(P.grades) ? P.grades.slice() : [], subject: (P && P.subject) || 'math' };
      if (draft.role === 'student') askMode(); else askGrade();
    }));
    $('#gradeNext').addEventListener('click', () => draft.grades.length && askSubject());
    $('#subjectView .st-subjects').addEventListener('click', (e) => { const b = e.target.closest('.st-subject'); if (b) finishSetup(b.dataset.subject); });
    $$('[data-back]').forEach((b) => b.addEventListener('click', () => {
      if (!$('#subjectView').hidden) { if (draft.role === 'student') draft.grades = []; askGrade(); } else if (!$('#gradeView').hidden && draft.role === 'student') askMode(); else askRole();
    }));
    $('#changeBtn').addEventListener('click', askRole);
    $$('.st-lang').forEach((b) => b.addEventListener('click', () => pickLang(b.dataset.lang)));
    $('#langLink').addEventListener('click', (e) => { e.preventDefault(); askLang(); });
    $('#modeSimple').addEventListener('click', askGrade);
    // Game mode picks grade and subject inside the 3D school; saving now keeps
    // the home page from sending them back here.
    $('#modeGame').addEventListener('click', () => { store(Object.assign({}, P || {}, { role: 'student', mode: 'game', at: Date.now() })); });
    $('#homeView .lx-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-subject]'); if (!b) return; P.subject = b.dataset.subject; store(P); syncLearn(); home(); });
    $('#sheetClose').addEventListener('click', () => $('#topicSheet').close());
    $('#topicSheet').addEventListener('click', (e) => { if (e.target === $('#topicSheet')) $('#topicSheet').close(); });
    $$('#levelRow button').forEach((b) => b.addEventListener('click', () => {
      level = b.dataset.level;
      $$('#levelRow button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      paintSheet();
    }));
    $('#multiBack').addEventListener('click', home);
    $('#multiGo').addEventListener('click', goMulti);
    // Skipping still counts as a visit, so the full site doesn't send them back here.
    $('#skipLink').addEventListener('click', () => { if (!P) store({ skipped: true, at: Date.now() }); });
    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-account]');
      if (a && window.BoardsyAccount) { e.preventDefault(); window.BoardsyAccount.open(a.dataset.account); }
    });
    if (R) R.on(() => { if (!$('#homeView').hidden) paintMe(); });
  }

  wire();
  const qs = new URLSearchParams(location.search);
  const wantsChange = qs.get('change') === '1';
  const hasGrades = P && P.role && Array.isArray(P.grades) && P.grades.length;
  if (qs.get('restart') === '1' || (I18N && !I18N.chosen())) {
    // Home on any page starts over here, from the language question.
    P = null; draft = { role: null, grades: [], subject: 'math' };
    askLang();
  } else if (qs.get('pick') === '1') {
    // The Boardsy logo on every page lands here: skip what we already know
    // (who they are, then their grades) and ask the next thing, ending at the
    // subject. Picking a subject then opens the topics as usual.
    if (P && P.role) {
      draft = { role: P.role, grades: hasGrades ? P.grades.slice() : [], subject: P.subject || 'math' };
      if (hasGrades) askSubject(); else if (P.role === 'student') askMode(); else askGrade();
    } else askRole();
  } else if (hasGrades && !wantsChange) home(); else askRole();
  if (qs.get('account') === '1' && window.BoardsyAccount) window.BoardsyAccount.open('choose');
})();
