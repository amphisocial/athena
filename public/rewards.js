/* rewards.js: coins and badges on every learning page.
 *
 * Signed in, each lesson, practice set, 3D lesson or homework photo earns
 * coins on the student's account (the server decides how many), and a small
 * note pops up for coins and new badges. Signed out, nothing is kept; once a
 * day a note offers a free account to start collecting.
 *
 *   BoardsyRewards.earn('lesson', topicId)
 *   BoardsyRewards.ready.then((s) => s.signedIn ...)
 *   BoardsyRewards.on((state) => ...)   // after every change
 */
(function () {
  'use strict';
  if (window.BoardsyRewards) return;

  const css = `
.bz-toasts{position:fixed;left:50%;top:max(12px,env(safe-area-inset-top));transform:translateX(-50%);z-index:2147483000;display:grid;gap:8px;justify-items:center;pointer-events:none;width:min(92vw,420px)}
.bz-toast{pointer-events:auto;display:flex;align-items:center;gap:10px;background:#1f1640;color:#fff;border-radius:16px;padding:10px 14px;font:600 15px/1.3 Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(20,10,50,.28);animation:bz-in .35s cubic-bezier(.2,1.4,.4,1)}
.bz-toast.out{opacity:0;transform:translateY(-8px);transition:.3s}
.bz-toast .bz-ico{font-size:22px}
.bz-toast small{display:block;font-weight:500;color:#d9d0ff;font-size:13px}
.bz-toast a{color:#fde68a;font-weight:700}
.bz-coins{color:#fde68a}
@keyframes bz-in{from{opacity:0;transform:translateY(-14px) scale(.9)}to{opacity:1;transform:none}}
.bz-pill{display:inline-flex;align-items:center;gap:6px;background:#fff7d6;border:1.5px solid #f5d76e;color:#7a5200;border-radius:999px;padding:5px 11px;font:700 14px/1 Inter,system-ui,sans-serif;text-decoration:none;white-space:nowrap}
.bz-pill i{font-style:normal;color:#a16207;font-weight:600}`;

  let state = { signedIn: false, summary: null, user: null };
  const listeners = [];
  const emit = () => listeners.forEach((f) => { try { f(state); } catch (_) {} });

  function style() {
    if (document.getElementById('bz-style')) return;
    const s = document.createElement('style');
    s.id = 'bz-style';
    s.textContent = css;
    document.head.appendChild(s);
  }
  function toasts() {
    let box = document.querySelector('.bz-toasts');
    if (!box) { box = document.createElement('div'); box.className = 'bz-toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    return box;
  }
  function toast(html, ms) {
    style();
    const t = document.createElement('div');
    t.className = 'bz-toast';
    t.innerHTML = html;
    toasts().appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 350); }, ms || 3200);
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ready = fetch('/api/progress', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : { signedIn: false }))
    .catch(() => ({ signedIn: false }))
    .then((d) => { state = d; emit(); return state; });

  // Earnings are sent in small batches, so a run of right answers is one request.
  let queue = [];
  let timer = null;
  function flush() {
    timer = null;
    const items = queue.splice(0, 40);
    if (!items.length) return;
    fetch('/api/progress/earn', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) applyEarned(d); })
      .catch(() => {});
  }

  function applyEarned(d) {
    if (!d || !d.summary) return;
    state = Object.assign({}, state, { signedIn: true, summary: d.summary });
    if (d.coins > 0) {
      const lv = d.summary.level;
      toast(`<span class="bz-ico">🪙</span><span><span class="bz-coins">+${d.coins} coins</span><small>${d.summary.coins} coins · Level ${lv}</small></span>`);
    }
    (d.newBadges || []).forEach((b, i) => setTimeout(() => toast(`<span class="bz-ico">${esc(b.icon)}</span><span>New badge: ${esc(b.name)}<small>${esc(b.how)}</small></span>`, 4200), 600 + i * 900));
    emit();
  }

  function nudge() {
    const key = 'boardsy.nudge';
    const day = new Date().toISOString().slice(0, 10);
    try { if (localStorage.getItem(key) === day) return; localStorage.setItem(key, day); } catch (_) { return; }
    toast('<span class="bz-ico">⭐</span><span>Nice work! <a href="/start?account=1">Make a free account</a> to collect coins and badges.</span>', 6000);
  }

  function earn(kind, ref) {
    ready.then(() => {
      if (!state.signedIn) { if (kind !== 'right' && kind !== 'world') nudge(); return; }
      queue.push({ kind, ref: ref == null ? '' : String(ref) });
      if (!timer) timer = setTimeout(flush, 400);
    });
  }

  // A small coin chip, for pages that have room for one in their header.
  function pill(el) {
    style();
    const paint = () => {
      if (!state.signedIn || !state.summary) { el.hidden = true; return; }
      el.hidden = false;
      el.className = 'bz-pill';
      el.innerHTML = `🪙 ${state.summary.coins} <i>Lv ${state.summary.level}</i>`;
      el.title = `${state.summary.coins} coins, level ${state.summary.level}`;
    };
    listeners.push(paint);
    paint();
  }

  window.BoardsyRewards = {
    ready, earn, pill, toast, applyEarned,
    on: (f) => { listeners.push(f); },
    state: () => state,
    refresh: () => fetch('/api/progress', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => { state = d; emit(); return d; }),
  };
})();
