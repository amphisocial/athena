/* account.js: the "Save my progress" account dialog on /start.
 *
 * 13 and up: email and password. Under 13: a parent's email first; the parent
 * says yes from the email, then the student picks a username and password
 * (no email from the child). Signing in takes an email or a username.
 *
 * The birth month and year are only used to pick the path and are kept on
 * this device, so going back can't change the answer.
 */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const AGE_KEY = 'boardsy.age.v1';
  const CONSENT_KEY = 'boardsy.consent.v1';
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } };
  const put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

  const dlg = $('#acctDialog');
  if (!dlg) return;
  let poll = null;
  let onDone = null;

  function step(name) {
    dlg.querySelectorAll('[data-step]').forEach((s) => { s.hidden = s.dataset.step !== name; });
    dlg.querySelectorAll('.ac-err').forEach((e) => { e.textContent = ''; });
    clearInterval(poll); poll = null;
    if (name === 'wait') { check(); poll = setInterval(check, 5000); }
    const f = dlg.querySelector(`[data-step="${name}"] input, [data-step="${name}"] select`);
    if (f) setTimeout(() => f.focus(), 50);
  }

  function age() {
    const a = get(AGE_KEY);
    if (!a) return null;
    const now = new Date();
    let years = now.getFullYear() - a.y;
    if (now.getMonth() + 1 < a.m) years -= 1;
    return years;
  }

  function startSignup() {
    if (get(CONSENT_KEY)) { step('wait'); return; }
    const a = age();
    if (a == null) step('age'); else step(a >= 13 ? 'adult' : 'parent');
  }

  function open(which, done) {
    onDone = done || null;
    if (dlg.showModal && !dlg.open) dlg.showModal(); else dlg.setAttribute('open', '');
    if (which === 'signin') step('signin'); else if (which === 'signup') startSignup(); else step('choose');
  }
  function close() { clearInterval(poll); poll = null; if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }

  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
    return d;
  }
  const val = (f, n) => f.elements[n].value;
  function busy(form, on) { form.querySelectorAll('button, input, select').forEach((x) => { x.disabled = on; }); }
  function err(form, msg) { const e = form.querySelector('.ac-err'); if (e) e.textContent = msg; }

  async function finished(name) {
    close();
    put(CONSENT_KEY, null);
    if (window.BoardsyRewards) { await window.BoardsyRewards.refresh().catch(() => {}); window.BoardsyRewards.toast(`<span class="bz-ico">🎉</span><span>Welcome${name ? `, ${String(name).replace(/[<>&"]/g, '')}` : ''}!<small>Coins and badges start now.</small></span>`); }
    if (onDone) onDone();
  }

  function grade() { try { return (JSON.parse(localStorage.getItem('boardsy.start.v1') || '{}') || {}).grade || null; } catch (_) { return null; } }

  // Waiting for the parent's yes.
  async function check() {
    const c = get(CONSENT_KEY);
    if (!c) { step('parent'); return; }
    try {
      const r = await fetch(`/api/consent/status?id=${encodeURIComponent(c.id)}&key=${encodeURIComponent(c.key)}`, { credentials: 'same-origin' });
      if (r.status === 404) { put(CONSENT_KEY, null); step('parent'); return; }
      const d = await r.json();
      if (d.status === 'approved' && !d.hasAccount) step('kid');
      else if (d.status === 'declined' || d.status === 'deleted') { $('#acWaitMsg').textContent = "Your grown-up said no for now. That's OK, you can keep learning without an account."; clearInterval(poll); poll = null; }
      else if (d.hasAccount) { put(CONSENT_KEY, null); step('signin'); }
    } catch (_) {}
  }

  function wire() {
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    $('#acMonth').innerHTML = '<option value="">Month</option>' + months.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
    const y0 = new Date().getFullYear();
    let ys = '<option value="">Year</option>';
    for (let y = y0 - 4; y >= y0 - 100; y--) ys += `<option>${y}</option>`;
    $('#acYear').innerHTML = ys;

    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) close();
      const go = e.target.closest('[data-go]');
      if (go) { e.preventDefault(); if (go.dataset.go === 'signup') startSignup(); else step(go.dataset.go); }
    });
    $('#acClose').addEventListener('click', close);

    $('#acAgeForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const m = Number($('#acMonth').value);
      const y = Number($('#acYear').value);
      if (!m || !y) { err(e.target, 'Pick a month and a year.'); return; }
      put(AGE_KEY, { m, y });
      startSignup();
    });

    $('#acAdultForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      busy(f, true);
      try {
        const d = await post('/api/auth/register', { email: val(f, 'email'), password: val(f, 'password'), firstName: val(f, 'firstName') });
        await finished(d.user && d.user.firstName);
      } catch (x) { err(f, x.message); } finally { busy(f, false); }
    });

    $('#acParentForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      busy(f, true);
      try {
        const d = await post('/api/consent/request', { parentEmail: val(f, 'parentEmail'), grade: grade() });
        put(CONSENT_KEY, { id: d.id, key: d.key });
        $('#acWaitMsg').textContent = 'We emailed your grown-up. Ask them to open it and say yes. This page will notice.';
        step('wait');
      } catch (x) { err(f, x.message); } finally { busy(f, false); }
    });
    $('#acRestart').addEventListener('click', (e) => { e.preventDefault(); put(CONSENT_KEY, null); step('parent'); });
    $('#acCheck').addEventListener('click', check);

    $('#acKidForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const c = get(CONSENT_KEY);
      if (!c) { step('parent'); return; }
      busy(f, true);
      try {
        const d = await post('/api/kids/register', { id: c.id, key: c.key, username: val(f, 'username'), password: val(f, 'password') });
        await finished(d.user && d.user.name);
      } catch (x) { err(f, x.message); } finally { busy(f, false); }
    });

    $('#acSigninForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      busy(f, true);
      try {
        const d = await post('/api/auth/login', { email: val(f, 'who'), password: val(f, 'password') });
        await finished(d.user && d.user.firstName);
      } catch (x) { err(f, x.message); } finally { busy(f, false); }
    });
  }

  wire();
  window.BoardsyAccount = {
    open, close,
    pending: () => Boolean(get(CONSENT_KEY)),
    signOut: () => fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).then(() => window.BoardsyRewards && window.BoardsyRewards.refresh()),
  };
})();
