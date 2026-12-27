/*
 * consent.js: a parent's yes before a student under 13 gets an account.
 *
 * 1. On the sign-up screen a student says they are under 13 and types a
 *    parent's email. request() stores a pending row and returns an id and a
 *    secret key that stay on the student's device; the parent is emailed a
 *    link with a separate secret token.
 * 2. The parent opens /consent, reads what Boardsy keeps, and says yes or no.
 * 3. The student's device asks status() with its key. After a yes it can make
 *    an account with a username and password (no email from the child).
 * 4. The same link lets the parent see the account and delete it with its
 *    data at any time.
 *
 * Only hashes of the key and token are stored.
 */
'use strict';
const crypto = require('crypto');

const hash = (s) => crypto.createHash('sha256').update(String(s || '')).digest('hex');
const secret = () => crypto.randomBytes(24).toString('hex');
const same = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function ensure(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS parent_consents (
      id            TEXT PRIMARY KEY,
      token_hash    TEXT NOT NULL,
      key_hash      TEXT NOT NULL,
      parent_email  TEXT NOT NULL,
      grade         INT,
      status        TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | declined | deleted
      child_user_id TEXT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      decided_at    TIMESTAMPTZ
    );
  `);
  await db.query('CREATE INDEX IF NOT EXISTS idx_consents_parent ON parent_consents (lower(parent_email));');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function request(db, { parentEmail, grade }) {
  const email = String(parentEmail || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) { const e = new Error("That email doesn't look right. Check it with your grown-up."); e.status = 400; throw e; }
  const { rows } = await db.query(`SELECT count(*)::int AS n FROM parent_consents WHERE lower(parent_email) = $1 AND created_at > now() - interval '1 day'`, [email]);
  if (rows[0].n >= 5) { const e = new Error('We already emailed this grown-up a few times today. Ask them to check their inbox.'); e.status = 429; throw e; }
  const id = `pc_${crypto.randomBytes(9).toString('hex')}`;
  const key = secret();
  const token = secret();
  const g = Number(grade);
  await db.query(`INSERT INTO parent_consents (id, token_hash, key_hash, parent_email, grade) VALUES ($1, $2, $3, $4, $5)`,
    [id, hash(token), hash(key), email, Number.isInteger(g) && g >= 1 && g <= 12 ? g : null]);
  return { id, key, token, email };
}

async function row(db, id) {
  const { rows } = await db.query('SELECT * FROM parent_consents WHERE id = $1', [String(id || '')]);
  return rows[0] || null;
}

// The student's device: has the parent answered?
async function status(db, id, key) {
  const r = await row(db, id);
  if (!r || !same(r.key_hash, hash(key))) return null;
  return { status: r.status, hasAccount: Boolean(r.child_user_id) };
}

// The parent's link.
async function forParent(db, id, token) {
  const r = await row(db, id);
  if (!r || !same(r.token_hash, hash(token))) return null;
  return r;
}

async function decide(db, id, token, approve) {
  const r = await forParent(db, id, token);
  if (!r) return null;
  if (r.status === 'deleted') return r;
  const next = approve ? 'approved' : 'declined';
  await db.query('UPDATE parent_consents SET status = $2, decided_at = now() WHERE id = $1', [id, next]);
  return Object.assign({}, r, { status: next });
}

// After a yes, the student's device makes the account once.
async function claim(db, id, key) {
  const r = await row(db, id);
  if (!r || !same(r.key_hash, hash(key))) return { error: 'not-found' };
  if (r.status !== 'approved') return { error: 'not-approved' };
  if (r.child_user_id) return { error: 'used' };
  return { row: r };
}
async function attach(db, id, userId) {
  await db.query('UPDATE parent_consents SET child_user_id = $2 WHERE id = $1', [id, userId]);
}
async function markDeleted(db, id) {
  await db.query("UPDATE parent_consents SET status = 'deleted', decided_at = now() WHERE id = $1", [id]);
}

function email({ link, grade }) {
  const subject = 'Your child would like a Boardsy account';
  const g = grade ? ` in grade ${grade}` : '';
  const text = [
    'Hello,',
    '',
    `A student${g} asked to make an account on Boardsy, a free learning site, and gave your email as their parent or guardian.`,
    '',
    'Because they told us they are under 13, we need your permission first. With an account, Boardsy keeps a username, a password, their grade, the lessons they finish, and the coins and badges they earn, so their progress is saved. We never ask your child for their email, and homework photos are read to find the topic, then thrown away.',
    '',
    `To say yes or no, open this link: ${link}`,
    '',
    'You can use the same link later to see the account or delete it and all its data.',
    '',
    "If you don't know what this is about, you can ignore this email and no account will be made.",
    '',
    'Boardsy',
  ].join('\n');
  const html = `<p>Hello,</p>
<p>A student${g} asked to make an account on Boardsy, a free learning site, and gave your email as their parent or guardian.</p>
<p>Because they told us they are under 13, we need your permission first. With an account, Boardsy keeps a username, a password, their grade, the lessons they finish, and the coins and badges they earn, so their progress is saved. We never ask your child for their email, and homework photos are read to find the topic, then thrown away.</p>
<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#6d28d9;color:#fff;border-radius:10px;text-decoration:none;font-weight:600">Review and answer</a></p>
<p>You can use the same link later to see the account or delete it and all its data.</p>
<p>If you don't know what this is about, you can ignore this email and no account will be made.</p>
<p>Boardsy</p>`;
  return { subject, text, html };
}

module.exports = { ensure, request, status, forParent, decide, claim, attach, markDeleted, email, hash };
