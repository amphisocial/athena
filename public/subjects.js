/*
 * subjects.js — which subjects each grade has, shared by the server and the pages.
 *
 * Grades 5 to 9 have Math and Science. Grades 10 to 12 split science into
 * Physics, Chemistry and Biology, and add AP courses (each AP course is a
 * strand of the 'ap' subject, and its units are the topics).
 *
 * family(subject, strand) says how a topic should be treated by code that only
 * knows math and science (3D models, practice style, lesson slides):
 *   'math' | 'science' | 'other' (history, English, psychology and the like).
 *
 * window.BoardsySubjects / module.exports = {
 *   ALL, LOWER, UPPER, forGrade(g), forGrades([g]), normalize(subject, g),
 *   label(subject), icon(subject), family(subject, strand), isScience(subject, strand),
 *   describe(subject, strand)
 * }
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BoardsySubjects = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LOWER = ['math', 'science'];
  const UPPER = ['math', 'physics', 'chemistry', 'biology', 'ap'];
  const ALL = ['math', 'science', 'physics', 'chemistry', 'biology', 'ap'];
  const SPLIT_FROM = 10; // first grade where science splits up and AP starts

  const LABELS = { math: 'Math', science: 'Science', physics: 'Physics', chemistry: 'Chemistry', biology: 'Biology', ap: 'AP courses' };
  const ICONS = { math: '➗', science: '🔬', physics: '🧲', chemistry: '⚗️', biology: '🧬', ap: '🎓' };

  function forGrade(g) {
    const n = Number(g);
    return Number.isFinite(n) && n >= SPLIT_FROM ? UPPER.slice() : LOWER.slice();
  }
  // A teacher with several grades sees every subject any of them has, in order.
  function forGrades(gs) {
    const set = new Set();
    (Array.isArray(gs) && gs.length ? gs : [null]).forEach((g) => forGrade(g).forEach((s) => set.add(s)));
    return ALL.filter((s) => set.has(s));
  }
  // A subject that this grade doesn't have becomes its nearest one.
  function normalize(subject, g) {
    const s = String(subject || '').toLowerCase();
    const list = forGrade(g);
    if (list.includes(s)) return s;
    if (s === 'science') return 'physics';
    if (s === 'physics' || s === 'chemistry' || s === 'biology') return 'science';
    if (s === 'ap') return list.includes('ap') ? 'ap' : 'math';
    return list[0];
  }
  const label = (s) => LABELS[String(s || '').toLowerCase()] || String(s || '');
  const icon = (s) => ICONS[String(s || '').toLowerCase()] || '📘';

  function family(subject, strand) {
    const s = String(subject || '').toLowerCase();
    if (s === 'math') return 'math';
    if (s === 'science' || s === 'physics' || s === 'chemistry' || s === 'biology') return 'science';
    if (s === 'ap') {
      const t = String(strand || '').toLowerCase();
      if (/calculus|precalculus|statistics/.test(t)) return 'math';
      if (/physics|chemistry|biology|environmental/.test(t)) return 'science';
      return 'other';
    }
    return 'other';
  }
  const isScience = (subject, strand) => family(subject, strand) === 'science';
  // Words for a prompt or a heading: "biology", or the AP course's own name.
  function describe(subject, strand) {
    const s = String(subject || '').toLowerCase();
    if (s === 'ap') return strand ? String(strand) : 'AP';
    return s === 'math' ? 'math' : label(s).toLowerCase() || s;
  }

  return { ALL, LOWER, UPPER, SPLIT_FROM, forGrade, forGrades, normalize, label, icon, family, isScience, describe };
});
