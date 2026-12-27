// Tests for coins and badges (server/rewards.js), reading a homework photo's
// answer and matching it to a topic (server/homework.js), and the parent
// consent steps (server/consent.js) against a small pretend database.
'use strict';
const assert = require('assert');
const rewards = require('../server/rewards');
const homework = require('../server/homework');
const consent = require('../server/consent');
const curriculum = require('../server/curriculum');

let passed = 0; let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const D1 = '2026-12-20T15:00:00Z';
const D2 = '2026-12-21T15:00:00Z';
const D3 = '2026-12-22T15:00:00Z';
const D5 = '2026-12-24T15:00:00Z';

// ---- coins --------------------------------------------------------------------------
test('a first lesson earns lesson coins plus the daily bonus and a badge', () => {
  const r = rewards.earn(null, 'lesson', 'math-g7-x', D1);
  assert.strictEqual(r.added, true);
  assert.strictEqual(r.coins, rewards.KINDS.lesson.coins + rewards.KINDS.daily.coins);
  assert.deepStrictEqual(r.newBadges.map((b) => b.id), ['first-lesson']);
  assert.strictEqual(r.summary.level, 1);
  assert.ok(r.summary.done['math-g7-x']);
});

test('the same lesson twice in a day earns nothing the second time', () => {
  const a = rewards.earn(null, 'lesson', 'math-g7-x', D1);
  const b = rewards.earn(a.progress, 'lesson', 'math-g7-x', D1);
  assert.strictEqual(b.added, false);
  assert.strictEqual(b.coins, 0);
  assert.strictEqual(b.summary.coins, a.summary.coins);
});

test('the same lesson on another day earns again, but counts as one topic', () => {
  const a = rewards.earn(null, 'lesson', 'math-g7-x', D1);
  const b = rewards.earn(a.progress, 'lesson', 'math-g7-x', D2);
  assert.ok(b.coins > 0);
  assert.strictEqual(b.summary.lessons, 1);
});

test('unknown kinds earn nothing and are not stored', () => {
  const r = rewards.earn(null, 'free-money', 'x', D1);
  assert.strictEqual(r.coins, 0);
  assert.strictEqual(r.progress.events.length, 0);
});

test('a day caps at DAY_CAP coins', () => {
  let p = null;
  for (let k = 0; k < 200; k++) p = rewards.earn(p, 'right', `q${k}`, D1).progress;
  const s = rewards.summary(p, D1);
  assert.strictEqual(s.coins, rewards.DAY_CAP);
  assert.strictEqual(s.today, rewards.DAY_CAP);
});

test('refs are cleaned and kept short', () => {
  const r = rewards.earn(null, 'lesson', '<script>alert(1)</script>' + 'a'.repeat(400), D1);
  const e = r.progress.events.find((x) => x.k === 'lesson');
  assert.ok(!/[<>()]/.test(e.r));
  assert.ok(e.r.length <= 160);
});

test('levels go up every 100 coins', () => {
  let p = null;
  for (let k = 0; k < 6; k++) p = rewards.earn(p, 'lesson', `math-g7-t${k}`, D1).progress;
  const s = rewards.summary(p, D1);
  assert.strictEqual(s.coins, 6 * 20 + 5);
  assert.strictEqual(s.level, 2);
  assert.strictEqual(s.nextLevelAt, 200);
});

// ---- streaks and badges ------------------------------------------------------------
test('three days in a row is a streak of 3 and the On fire badge', () => {
  let p = null;
  [D1, D2, D3].forEach((d, k) => { p = rewards.earn(p, 'lesson', `science-g6-t${k}`, d).progress; });
  const s = rewards.summary(p, D3);
  assert.strictEqual(s.streak, 3);
  assert.ok(s.badges.find((b) => b.id === 'streak-3').earned);
  assert.ok(!s.badges.find((b) => b.id === 'streak-7').earned);
  assert.ok(s.badges.find((b) => b.id === 'scientist').earned);
});

test('a missed day resets the current streak but keeps the best', () => {
  let p = null;
  [D1, D2, D3].forEach((d, k) => { p = rewards.earn(p, 'lesson', `t${k}`, d).progress; });
  const s = rewards.summary(p, D5);
  assert.strictEqual(s.streak, 0);
  assert.strictEqual(s.bestStreak, 3);
});

test('badges once earned stay even if old events are dropped', () => {
  const a = rewards.earn(null, 'theater', 'math-g7-x', D1);
  const kept = { events: [], badges: a.progress.badges };
  const s = rewards.summary(kept, D2);
  assert.ok(s.badges.find((b) => b.id === 'stage').earned);
});

test('load() drops events with unknown kinds or bad dates', () => {
  const p = rewards.load({ progress: { events: [{ d: '2026-12-20', k: 'lesson', r: 'a' }, { d: 'nope', k: 'lesson', r: 'b' }, { d: '2026-12-20', k: 'bogus', r: 'c' }], badges: {} } });
  assert.strictEqual(p.events.length, 1);
  assert.deepStrictEqual(rewards.load({}).events, []);
});

test('every badge has an icon, a name and how to earn it', () => {
  const ids = new Set();
  rewards.BADGES.forEach((b) => { assert.ok(b.icon && b.name && b.how); assert.ok(!ids.has(b.id)); ids.add(b.id); });
});

// ---- homework photo ------------------------------------------------------------------
const rows = curriculum.__test.buildRows();

test('sanitize keeps at most 4 problems and a known subject', () => {
  const r = homework.sanitize({ subject: 'MATH', grade: '7', topic: 'Two-step equations', keywords: ['a'], problems: ['1', '2', '3', '4', '5'] });
  assert.strictEqual(r.subject, 'math');
  assert.strictEqual(r.grade, 7);
  assert.strictEqual(r.problems.length, 4);
});

test('sanitize turns unknown subjects and silly grades into null', () => {
  const r = homework.sanitize({ subject: 'cooking', grade: 99, topic: 'x' });
  assert.strictEqual(r.subject, null);
  assert.strictEqual(r.grade, null);
});

test('an unreadable photo stays unreadable', () => {
  assert.ok(homework.sanitize({ unreadable: true }).unreadable);
  assert.ok(homework.sanitize({}).unreadable);
  assert.ok(homework.sanitize(null).unreadable);
});

const cases = [
  [{ subject: 'math', grade: 7, topic: 'Solving two-step equations', keywords: ['equation', 'variable'], problems: ['3x + 5 = 20'] }, /two-step equations/i],
  [{ subject: 'science', grade: 6, topic: 'Photosynthesis', keywords: ['plants', 'sunlight', 'chlorophyll'], problems: [] }, /photosynthesis/i],
  [{ subject: 'math', grade: 5, topic: 'Adding fractions with unlike denominators', keywords: ['fractions'], problems: ['2/3 + 1/4'] }, /fractions with unlike denominators/i],
  [{ subject: 'chemistry', grade: 10, topic: 'Balancing chemical equations', keywords: ['reactants', 'products'], problems: [] }, /balancing chemical equations/i],
  [{ subject: 'math', grade: 9, topic: 'Solving quadratic equations', keywords: ['quadratic', 'roots'], problems: ['x^2+5x+6=0'] }, /quadratic/i],
  [{ subject: 'physics', grade: 10, topic: "Newton's second law", keywords: ['force', 'mass', 'acceleration'], problems: [] }, /newton/i],
];
cases.forEach(([read, want]) => test(`matches "${read.topic}"`, () => {
  const m = homework.match(rows, homework.sanitize(read));
  assert.ok(m.length >= 1 && m.length <= 3);
  assert.ok(want.test(m[0].title), `got ${m[0].title}`);
  assert.ok(m.every((x) => x.id && x.title && x.grade));
}));

test("the student's own grade wins over the photo's guess", () => {
  const read = homework.sanitize({ subject: 'math', grade: 9, topic: 'Solve equations', keywords: ['equation'], problems: [] });
  const m = homework.match(rows, read, 6);
  assert.ok(Math.abs(m[0].grade - 6) <= 1, `got grade ${m[0].grade}`);
});

test('nothing to match gives no topics', () => {
  assert.deepStrictEqual(homework.match(rows, { topic: '', keywords: [], problems: [] }), []);
});

test('the photo prompt asks for JSON and to leave out names', () => {
  assert.ok(/JSON/.test(homework.PROMPT));
  assert.ok(/names/.test(homework.PROMPT));
  assert.ok(/Never solve/.test(homework.PROMPT));
});

// ---- parent consent, with a pretend database ---------------------------------------
function fakeDb() {
  const rowsById = new Map();
  return {
    rows: rowsById,
    async query(sql, p) {
      if (/^\s*CREATE/.test(sql)) return { rows: [] };
      if (/SELECT count/.test(sql)) return { rows: [{ n: Array.from(rowsById.values()).filter((r) => r.parent_email === p[0]).length }] };
      if (/^INSERT/.test(sql)) { rowsById.set(p[0], { id: p[0], token_hash: p[1], key_hash: p[2], parent_email: p[3], grade: p[4], status: 'pending', child_user_id: null }); return { rows: [] }; }
      if (/^SELECT \*/.test(sql)) return { rows: rowsById.has(p[0]) ? [rowsById.get(p[0])] : [] };
      if (/SET status = \$2/.test(sql)) { rowsById.get(p[0]).status = p[1]; return { rows: [] }; }
      if (/SET child_user_id/.test(sql)) { rowsById.get(p[0]).child_user_id = p[1]; return { rows: [] }; }
      if (/SET status = 'deleted'/.test(sql)) { rowsById.get(p[0]).status = 'deleted'; return { rows: [] }; }
      throw new Error(`unexpected sql ${sql}`);
    },
  };
}

test('a request stores only hashes, and checks the email', async () => {
  const db = fakeDb();
  await assert.rejects(consent.request(db, { parentEmail: 'not-an-email' }), /doesn't look right/);
  const r = await consent.request(db, { parentEmail: ' Parent@Example.com ', grade: 4 });
  const row = db.rows.get(r.id);
  assert.strictEqual(row.parent_email, 'parent@example.com');
  assert.strictEqual(row.grade, 4);
  assert.notStrictEqual(row.key_hash, r.key);
  assert.notStrictEqual(row.token_hash, r.token);
  assert.strictEqual(row.key_hash, consent.hash(r.key));
});

test('only the right key sees the status, only the right token decides', async () => {
  const db = fakeDb();
  const r = await consent.request(db, { parentEmail: 'p@example.com' });
  assert.strictEqual(await consent.status(db, r.id, 'wrong'), null);
  assert.deepStrictEqual(await consent.status(db, r.id, r.key), { status: 'pending', hasAccount: false });
  assert.strictEqual(await consent.decide(db, r.id, r.key, true), null, 'the child key is not the parent token');
  await consent.decide(db, r.id, r.token, true);
  assert.strictEqual((await consent.status(db, r.id, r.key)).status, 'approved');
});

test('an account can be made once, and only after a yes', async () => {
  const db = fakeDb();
  const r = await consent.request(db, { parentEmail: 'p@example.com' });
  assert.strictEqual((await consent.claim(db, r.id, r.key)).error, 'not-approved');
  await consent.decide(db, r.id, r.token, true);
  const c = await consent.claim(db, r.id, r.key);
  assert.ok(c.row);
  await consent.attach(db, r.id, 'usr_1');
  assert.strictEqual((await consent.claim(db, r.id, r.key)).error, 'used');
  assert.strictEqual((await consent.claim(db, r.id, 'nope')).error, 'not-found');
});

test('a no, or a delete, closes the request', async () => {
  const db = fakeDb();
  const r = await consent.request(db, { parentEmail: 'p@example.com' });
  await consent.decide(db, r.id, r.token, false);
  assert.strictEqual((await consent.claim(db, r.id, r.key)).error, 'not-approved');
  await consent.markDeleted(db, r.id);
  const after = await consent.decide(db, r.id, r.token, true);
  assert.strictEqual(after.status, 'deleted');
});

test('no more than 5 emails to one parent a day', async () => {
  const db = fakeDb();
  for (let k = 0; k < 5; k++) await consent.request(db, { parentEmail: 'p@example.com' });
  await assert.rejects(consent.request(db, { parentEmail: 'p@example.com' }), /already emailed/);
});

test('the email explains what is kept and has the link', () => {
  const m = consent.email({ link: 'https://example.test/consent?id=a&token=b', grade: 4 });
  assert.ok(/under 13/.test(m.text));
  assert.ok(m.text.includes('https://example.test/consent?id=a&token=b'));
  assert.ok(m.html.includes('https://example.test/consent?id=a&token=b'));
  assert.ok(/thrown away/.test(m.text));
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); passed += 1; } catch (e) { failed += 1; console.error(`✗ ${name}\n   ${e.message}`); }
  }
  console.log(`rewards, homework and consent: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
