/*
 * teach.js — the simple teacher screen at /teach.
 * Pick grade, subject and a topic; then one of three big actions, as in the ad:
 * Lesson (Athena explains it on the class board), Flashcards, Quiz. A QR code
 * and a link send students the same lesson on their own devices.
 */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'athena.teach.v1';
  let pref = { grade: 9, subject: 'math' };
  try { pref = Object.assign(pref, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch (_) {} };
  let strands = [];

  if (window.AthenaAvatar) window.AthenaAvatar.mountAll();
  $('#gradeSel').innerHTML = [5, 6, 7, 8, 9, 10, 11, 12].map((g) => `<option value="${g}">Grade ${g}</option>`).join('');
  $('#gradeSel').value = String(pref.grade);
  // Grades 10 to 12 have physics, chemistry, biology and AP courses in place of science.
  const SUBJ = window.BoardsySubjects;
  function paintSubjects() {
    pref.subject = SUBJ.normalize(pref.subject, pref.grade);
    $('#subjectSel').innerHTML = SUBJ.forGrade(pref.grade).map((s) => `<option value="${s}">${esc(SUBJ.label(s))}</option>`).join('');
    $('#subjectSel').value = pref.subject;
  }
  paintSubjects();

  async function load() {
    $('#list').innerHTML = '<p class="lx-sub">Loading topics…</p>';
    try {
      const r = await fetch(`/api/learning/topics?grade=${pref.grade}&subject=${pref.subject}`);
      const d = await r.json();
      strands = d.strands || [];
    } catch (_) { strands = []; }
    render();
  }

  function render() {
    const q = $('#search').value.trim().toLowerCase();
    const html = strands.map((s) => {
      const ts = s.topics.filter((t) => !q || t.title.toLowerCase().includes(q));
      if (!ts.length) return '';
      return `<div class="lx-strand"><h3>${esc(s.strand)}</h3>${ts.map((t) =>
        `<button type="button" class="lx-topic-row" data-id="${esc(t.id)}" data-title="${esc(t.title)}" data-strand="${esc(s.strand)}">${esc(t.title)}</button>`).join('')}</div>`;
    }).join('');
    $('#list').innerHTML = html || '<p class="lx-sub">No topics match.</p>';
    $$('.lx-topic-row', $('#list')).forEach((b) => b.addEventListener('click', () => openSheet(b.dataset)));
  }

  function openSheet(t) {
    const studentUrl = `${location.origin}/learn?t=${encodeURIComponent(t.id)}`;
    $('#sheetTitle').textContent = t.title;
    $('#sheetSub').textContent = `Grade ${pref.grade} · ${t.strand}`;
    $('#actLesson').href = `/learn?t=${encodeURIComponent(t.id)}&present=1`;
    $('#actTheater').href = `/theater?t=${encodeURIComponent(t.id)}&live=1`;
    const make = (format) => {
      const q = new URLSearchParams({ subject: pref.subject === 'ap' ? t.strand : SUBJ.label(pref.subject), grade: String(pref.grade), topic: t.title, topicId: t.id, format });
      return `/app?${q.toString()}`;
    };
    $('#actCards').href = make('flashcard');
    $('#actQuiz').href = make('quiz');
    $('#qr').src = `/qr?d=${encodeURIComponent(studentUrl)}`;
    $('#copyLink').textContent = 'Copy student link';
    $('#copyLink').onclick = async () => {
      try { await navigator.clipboard.writeText(studentUrl); $('#copyLink').textContent = 'Copied'; }
      catch (_) { window.prompt('Copy this link for your students:', studentUrl); }
    };
    $('#sheet').showModal();
  }

  $('#sheetClose').addEventListener('click', () => $('#sheet').close());
  $('#sheet').addEventListener('click', (e) => { if (e.target === $('#sheet')) $('#sheet').close(); });
  $('#gradeSel').addEventListener('change', () => { pref.grade = Number($('#gradeSel').value); paintSubjects(); save(); load(); });
  $('#subjectSel').addEventListener('change', () => { pref.subject = $('#subjectSel').value; save(); load(); });
  $('#search').addEventListener('input', render);

  fetch('/api/me', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => {
    const n = d && d.user && d.user.firstName;
    if (n) $('#teachHello').textContent = `What are you teaching today, ${n}?`;
    if (!(d && d.user)) { $('#libLink').textContent = 'Sign in'; $('#libLink').href = '/?login=1'; }
  }).catch(() => {});
  load();
})();
