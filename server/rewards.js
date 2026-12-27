/*
 * rewards.js: coins, badges and saved progress for students with an account.
 *
 * Signed-out visitors earn nothing; signing up is what keeps progress. Each
 * thing a student does is one event, kept on their account (user.progress):
 *
 *   { d: '2026-12-27', k: 'lesson', r: 'math-g9-...' }
 *
 * The coins for each kind are fixed here, never sent by the browser, and the
 * same kind and ref only count once a day, so reloading a page earns nothing.
 * Coins, the level, badges, the streak and finished lessons are all worked
 * out from the events, so nothing can drift out of step.
 */
'use strict';

const KINDS = {
  lesson: { coins: 20, label: 'Finished a lesson' },
  theater: { coins: 20, label: 'Watched a lesson in 3D' },
  practice: { coins: 10, label: 'Finished a practice set' },
  right: { coins: 5, label: 'Right answer' },
  perfect: { coins: 15, label: 'Perfect score' },
  flashcards: { coins: 10, label: 'Went through flashcards' },
  homework: { coins: 10, label: 'Snapped homework' },
  world: { coins: 5, label: 'Explored the 3D school' },
  daily: { coins: 5, label: 'Learned today' },
};
const DAY_CAP = 300;          // most coins one day can bring
const MAX_EVENTS = 5000;      // oldest are dropped past this (badges already earned stay)
const COINS_PER_LEVEL = 100;

const BADGES = [
  { id: 'first-lesson', icon: '🌱', name: 'First lesson', how: 'Finish your first lesson', test: (s) => s.lessons >= 1 },
  { id: 'five-topics', icon: '📚', name: 'Bookworm', how: 'Finish 5 different lessons', test: (s) => s.lessons >= 5 },
  { id: 'twenty-topics', icon: '🎓', name: 'Scholar', how: 'Finish 20 different lessons', test: (s) => s.lessons >= 20 },
  { id: 'sharp', icon: '🎯', name: 'Sharp shooter', how: 'Get 25 answers right', test: (s) => s.right >= 25 },
  { id: 'hundred', icon: '💯', name: 'Perfect score', how: 'Get every question right in a set', test: (s) => s.perfect >= 1 },
  { id: 'streak-3', icon: '🔥', name: 'On fire', how: 'Learn 3 days in a row', test: (s) => s.bestStreak >= 3 },
  { id: 'streak-7', icon: '⚡', name: 'Week streak', how: 'Learn 7 days in a row', test: (s) => s.bestStreak >= 7 },
  { id: 'stage', icon: '🎭', name: 'Stage star', how: 'Watch a lesson in the 3D theater', test: (s) => s.theater >= 1 },
  { id: 'explorer', icon: '🧭', name: 'Explorer', how: 'Walk the 3D school', test: (s) => s.world >= 1 },
  { id: 'snap', icon: '📸', name: 'Homework hero', how: 'Snap a photo of your homework', test: (s) => s.homework >= 1 },
  { id: 'cards', icon: '🃏', name: 'Card shark', how: 'Go through 5 flashcard sets', test: (s) => s.flashcards >= 5 },
  { id: 'scientist', icon: '🔬', name: 'Scientist', how: 'Finish 3 science lessons', test: (s) => s.science >= 3 },
  { id: 'mathlete', icon: '➗', name: 'Mathlete', how: 'Finish 3 math lessons', test: (s) => s.math >= 3 },
  { id: 'coins-500', icon: '🪙', name: 'Treasure', how: 'Collect 500 coins', test: (s) => s.coins >= 500 },
];

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const today = (now) => (now ? new Date(now) : new Date()).toISOString().slice(0, 10);
const cleanRef = (r) => String(r == null ? '' : r).replace(/[^\w.:,-]/g, '').slice(0, 160);
const evId = (e) => `${e.d}|${e.k}|${e.r}`;
const SCIENCE = /^(science|physics|chemistry|biology|ap-(bio|chem|phys|env))/;

function blank() { return { events: [], badges: {} }; }

function load(user) {
  const p = user && user.progress;
  if (!p || !Array.isArray(p.events)) return blank();
  return { events: p.events.filter((e) => e && KINDS[e.k] && DAY_RE.test(e.d)), badges: p.badges && typeof p.badges === 'object' ? p.badges : {} };
}

function dayDiff(a, b) { return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000); }

// Everything the page shows, worked out from the events.
function stats(progress, now) {
  const p = progress || blank();
  const s = { coins: 0, lessons: 0, right: 0, perfect: 0, theater: 0, world: 0, homework: 0, flashcards: 0, practice: 0, science: 0, math: 0, streak: 0, bestStreak: 0, today: 0 };
  const perDay = {};
  const lessonTopics = {};
  const done = {};
  const days = new Set();
  p.events.slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)).forEach((e) => {
    const c = KINDS[e.k].coins;
    const got = Math.min(c, Math.max(0, DAY_CAP - (perDay[e.d] || 0)));
    perDay[e.d] = (perDay[e.d] || 0) + got;
    s.coins += got;
    days.add(e.d);
    if (e.k === 'lesson') {
      done[e.r] = e.d;
      if (!lessonTopics[e.r]) { lessonTopics[e.r] = true; s.lessons += 1; if (SCIENCE.test(e.r)) s.science += 1; else if (/^math/.test(e.r)) s.math += 1; }
    } else if (s[e.k] != null) s[e.k] += 1;
  });
  // Streaks: days in a row with anything learned.
  const list = Array.from(days).sort();
  let run = 0;
  list.forEach((d, i) => { run = i && dayDiff(list[i - 1], d) === 1 ? run + 1 : 1; s.bestStreak = Math.max(s.bestStreak, run); });
  const last = list[list.length - 1];
  const t = today(now);
  s.streak = last && dayDiff(last, t) <= 1 ? run : 0;
  s.today = perDay[t] || 0;
  s.level = Math.floor(s.coins / COINS_PER_LEVEL) + 1;
  s.nextLevelAt = s.level * COINS_PER_LEVEL;
  s.done = done;
  return s;
}

function summary(progress, now) {
  const p = progress || blank();
  const s = stats(p, now);
  // A badge once earned stays, even if old events are later dropped.
  const earned = Object.assign({}, p.badges);
  BADGES.forEach((b) => { if (!earned[b.id] && b.test(s)) earned[b.id] = today(now); });
  return {
    coins: s.coins, level: s.level, nextLevelAt: s.nextLevelAt, streak: s.streak, bestStreak: s.bestStreak, today: s.today, dayCap: DAY_CAP,
    lessons: s.lessons, done: s.done,
    badges: BADGES.map((b) => ({ id: b.id, icon: b.icon, name: b.name, how: b.how, earned: earned[b.id] || null })),
    _earned: earned,
  };
}

// Record one thing done. Returns { progress, added, coins, newBadges, summary }.
function earn(progress, kind, ref, now) {
  const p = progress ? { events: progress.events.slice(), badges: Object.assign({}, progress.badges) } : blank();
  if (!KINDS[kind]) return { progress: p, added: false, coins: 0, newBadges: [], summary: summary(p, now) };
  const d = today(now);
  const before = summary(p, now);
  const add = (k, r) => {
    const e = { d, k, r: cleanRef(r) };
    if (p.events.some((x) => evId(x) === evId(e))) return false;
    p.events.push(e);
    return true;
  };
  const added = add(kind, ref);
  if (added) add('daily', '');
  if (p.events.length > MAX_EVENTS) p.events = p.events.slice(p.events.length - MAX_EVENTS);
  const after = summary(p, now);
  p.badges = after._earned;
  const newBadges = after.badges.filter((b) => b.earned && !before._earned[b.id]);
  delete after._earned;
  return { progress: p, added, coins: after.coins - before.coins, newBadges, summary: after };
}

function publicSummary(progress, now) { const s = summary(progress, now); delete s._earned; return s; }

module.exports = { KINDS, BADGES, DAY_CAP, COINS_PER_LEVEL, load, stats, summary: publicSummary, earn, cleanRef, today };
