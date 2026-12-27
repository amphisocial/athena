/* snap.js: "Snap my homework" on /start.
 *
 * The student takes or picks a photo; it is shrunk here and sent to
 * /api/homework/read, which reads the questions and finds the matching topic.
 * Then one tap opens that topic: explained by Athena, solved in the 3D
 * theater, a quiz, flashcards or more problems like it. The photo isn't saved.
 */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const file = $('#snapFile');
  if (!file) return;
  let shown = null;          // the view to go back to
  let result = null;
  let pick = 0;

  const profile = () => { try { return JSON.parse(localStorage.getItem('boardsy.start.v1') || '{}') || {}; } catch (_) { return {}; } };

  // Shrink to at most 1280px on the long side, as a JPEG.
  function shrink(f) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file isn\'t a photo we can open.')); };
      img.src = url;
    });
  }

  function showView() {
    shown = Array.prototype.find.call(document.querySelectorAll('.lx-view'), (v) => !v.hidden && v.id !== 'hwView');
    document.querySelectorAll('.lx-view').forEach((v) => { v.hidden = v.id !== 'hwView'; });
    window.scrollTo(0, 0);
  }
  function back() {
    $('#hwView').hidden = true;
    if (shown) shown.hidden = false; else $('#roleView').hidden = false;
    if (window.AthenaAvatar) window.AthenaAvatar.mountAll();
  }

  async function read(f) {
    showView();
    const box = $('#hwBody');
    box.innerHTML = '<div class="hw-reading"><div class="lx-owl-sm" data-owl></div><p>Athena is reading your homework…</p></div>';
    if (window.AthenaAvatar) window.AthenaAvatar.mountAll();
    let image;
    try { image = await shrink(f); } catch (e) { fail(e.message); return; }
    $('#hwPhoto').src = image;
    $('#hwPhoto').hidden = false;
    try {
      const r = await fetch('/api/homework/read', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image, grade: profile().grade || null }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { fail(d.error || 'Something went wrong. Try again.'); return; }
      if (d.unreadable || !d.topics || !d.topics.length) { fail("Athena couldn't find school work in that photo. Try again with the page flat, in good light, and close up."); return; }
      result = d;
      pick = 0;
      if (d.earned && window.BoardsyRewards) window.BoardsyRewards.applyEarned(d.earned);
      paint();
    } catch (_) { fail('Check your connection and try again.'); }
  }

  function fail(msg) {
    $('#hwBody').innerHTML = `<div class="hw-fail"><p>${esc(msg)}</p><button type="button" class="lx-btn lx-btn-big" data-snap>📸 Try another photo</button></div>`;
  }

  const practiceUrl = (kind, id, extra) => `/practice?${new URLSearchParams(Object.assign({ kind, t: id }, extra || {})).toString()}`;

  function paint() {
    const d = result;
    const t = d.topics[pick];
    const id = encodeURIComponent(t.id);
    const ask = (p) => encodeURIComponent(`Help me with this homework question: ${p}`.slice(0, 450));
    const subj = window.BoardsySubjects ? window.BoardsySubjects.label(t.subject) : t.subject;
    const problems = d.problems.length ? `<h2 class="st-h2">The questions I can see</h2><ol class="hw-probs">${d.problems.map((p) => `<li><p>${esc(p)}</p><div class="hw-pbtns"><a class="lx-chip" href="/learn?t=${id}&ask=${ask(p)}">🦉 Explain it</a><a class="lx-chip" href="/theater?t=${id}&ask=${ask(p)}">🎭 Work it out in 3D</a></div></li>`).join('')}</ol>` : '';
    const alts = d.topics.map((x, i) => (i === pick ? '' : `<button type="button" class="lx-chip" data-alt="${i}">${esc(x.title)} <small>· Grade ${x.grade}</small></button>`)).join('');
    $('#hwBody').innerHTML = `
      <div class="hw-topic">
        <p class="lx-kicker">Grade ${t.grade} · ${esc(subj)} · ${esc(t.strand)}</p>
        <h2>${esc(t.title)}</h2>
        <div class="st-actions">
          <a class="is-main" href="/learn?t=${id}"><span class="st-ico" aria-hidden="true">🦉</span><span>Learn it with Athena<small>A short lesson, then ask about your question</small></span></a>
          <a href="/theater?t=${id}"><span class="st-ico" aria-hidden="true">🎭</span><span>Watch it in 3D<small>Athena explains it on the big stage</small></span></a>
          <a href="${practiceUrl('questions', t.id, { level: 'medium' })}"><span class="st-ico" aria-hidden="true">✅</span><span>Quiz me<small>Questions with the answers explained</small></span></a>
          <a href="${practiceUrl('flashcards', t.id)}"><span class="st-ico" aria-hidden="true">🃏</span><span>Flashcards<small>The key ideas to flip through</small></span></a>
          <a href="${practiceUrl('word', t.id, { level: 'medium' })}"><span class="st-ico" aria-hidden="true">📝</span><span>More problems like these<small>With every step shown</small></span></a>
        </div>
        ${alts ? `<p class="hw-alts">Not quite right? Try ${alts}</p>` : ''}
      </div>
      ${problems}
      <p class="hw-note">Your photo isn't saved. <button type="button" class="hw-link" data-snap>Snap another</button></p>`;
  }

  function wire() {
    document.addEventListener('click', (e) => {
      const s = e.target.closest('[data-snap]');
      if (s) { e.preventDefault(); file.value = ''; file.click(); return; }
      const a = e.target.closest('[data-alt]');
      if (a && result) { pick = Number(a.dataset.alt); paint(); window.scrollTo(0, 0); }
    });
    file.addEventListener('change', () => { const f = file.files && file.files[0]; if (f) read(f); });
    $('#hwBack').addEventListener('click', back);
  }
  wire();
})();
