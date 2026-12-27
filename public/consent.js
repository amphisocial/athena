/* consent.js: the page a parent opens from the email (/consent?id=&token=).
 * They read what Boardsy keeps, then say yes or no. Later the same link shows
 * the account and lets them delete it with its data. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const q = new URLSearchParams(location.search);
  const id = q.get('id') || '';
  const token = q.get('token') || '';
  const box = $('#cn');

  const KEEPS = `
    <h2>What Boardsy keeps with an account</h2>
    <ul class="cn-list">
      <li>A username your child picks. We ask them not to use their real name.</li>
      <li>A password, stored scrambled so nobody can read it.</li>
      <li>Their grade, the lessons they finish, and the coins, badges and streak they earn.</li>
    </ul>
    <h2>What it doesn't keep</h2>
    <ul class="cn-list">
      <li>We don't ask your child for their email or real name.</li>
      <li>If they snap a photo of homework, the AI service Boardsy uses reads it to find the topic, and the photo is then thrown away.</li>
    </ul>
    <p class="cn-small">You can come back to this link any time to see the account or delete it and all its data.</p>`;

  async function call(method, url, body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
    return d;
  }

  async function load() {
    let d;
    try { d = await call('GET', `/api/consent/parent?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`); } catch (e) { box.innerHTML = `<h1>This link isn't working</h1><p>${esc(e.message)}</p>`; return; }
    const g = d.grade ? ` in grade ${d.grade}` : '';
    if (d.status === 'pending') {
      pending(g);
    } else if (d.status === 'approved') {
      const c = d.child;
      box.innerHTML = `
        <h1>You said yes</h1>
        ${c ? `<div class="cn-kid"><p><b>Username:</b> ${esc(c.username)}</p><p><b>Lessons finished:</b> ${c.lessons}</p><p><b>Coins:</b> ${c.coins}</p><p><b>Badges:</b> ${c.badges.length ? esc(c.badges.join(', ')) : 'none yet'}</p></div>`
          : '<p>Your child can now pick a username and password on their device.</p>'}
        ${KEEPS}
        <p class="ac-err" id="cnErr" role="alert"></p>
        <button class="lx-btn lx-btn-ghost cn-del" id="cnDel" type="button">Delete the account and its data</button>`;
      $('#cnDel').addEventListener('click', del);
    } else if (d.status === 'declined') {
      box.innerHTML = '<h1>You said no</h1><p>No account was made. Your child can still use Boardsy without one, and nothing is saved about them.</p><p><button class="lx-btn lx-btn-ghost" id="cnUndo" type="button">I changed my mind</button></p>';
      $('#cnUndo').addEventListener('click', () => pending(g));
    } else {
      box.innerHTML = '<h1>The account is deleted</h1><p>The account and its data have been removed. Thanks for checking in.</p>';
    }
  }
  function pending(g) {
    box.innerHTML = `
      <h1>Your child would like a Boardsy account</h1>
      <p>A student${esc(g)} asked to make an account and gave your email. Because they're under 13, they need your permission first.</p>
      ${KEEPS}
      <label class="cn-check"><input type="checkbox" id="cnMe" /> I am this child's parent or legal guardian.</label>
      <p class="ac-err" id="cnErr" role="alert"></p>
      <div class="cn-btns"><button class="lx-btn lx-btn-big" id="cnYes" type="button">Yes, they can have an account</button><button class="lx-btn lx-btn-ghost" id="cnNo" type="button">No thanks</button></div>`;
    $('#cnYes').addEventListener('click', () => decide(true));
    $('#cnNo').addEventListener('click', () => decide(false));
  }

  async function decide(yes) {
    if (yes && !$('#cnMe').checked) { $('#cnErr').textContent = "Please tick the box to confirm you're the parent or guardian."; return; }
    try { await call('POST', '/api/consent/parent', { id, token, approve: yes, iAmParent: yes ? true : undefined }); load(); } catch (e) { $('#cnErr').textContent = e.message; }
  }
  async function del() {
    if (!confirm('Delete this account and everything saved in it? This can\'t be undone.')) return;
    try { await call('POST', '/api/consent/parent/delete', { id, token }); load(); } catch (e) { $('#cnErr').textContent = e.message; }
  }
  load();
})();
