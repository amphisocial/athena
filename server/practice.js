'use strict';
// Practice made on the fly for one or more curriculum topics: flashcards,
// multiple-choice questions at easy / medium / hard, word problems with worked
// steps, and mixed timed tests. The AI writes them (callAI is injected, the
// server's callProviderRaw behind the tutor budget); everything it returns is
// checked and trimmed here so the pages only ever see well-formed items.

const Subjects = require('../public/subjects.js');
const KINDS = ['flashcards', 'questions', 'word', 'test'];
const LEVELS = ['easy', 'medium', 'hard', 'mixed'];
const MAX_TOPICS = 12;

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const gradeText = (g) => (Number(g) >= 9 ? `high school grade ${g}` : `grade ${g}`);

function cleanRequest(body) {
  const b = body || {};
  const kind = KINDS.includes(b.kind) ? b.kind : 'questions';
  const level = LEVELS.includes(b.level) ? b.level : (kind === 'test' ? 'mixed' : 'medium');
  const ids = (Array.isArray(b.topicIds) ? b.topicIds : String(b.topicIds || '').split(','))
    .map((s) => String(s).trim()).filter(Boolean);
  const topicIds = [...new Set(ids)].slice(0, MAX_TOPICS);
  const dflt = kind === 'flashcards' ? 10 : kind === 'test' ? 12 : kind === 'word' ? 5 : 8;
  const count = Math.max(3, Math.min(kind === 'test' ? 30 : 20, Number(b.count) || dflt));
  return { kind, level, topicIds, count, fresh: Boolean(b.fresh) };
}

const LEVEL_WORDS = {
  easy: 'EASY: one step, recall and direct use of the idea, small friendly numbers.',
  medium: 'MEDIUM: two steps, apply the idea in a slightly new situation, with the kind of numbers the topic is about.',
  hard: 'HARD, written like a hard SAT question but using only what this grade has learned.',
  mixed: 'MIXED: about a third easy, a third medium and a third hard, easiest first. Write the hard ones like hard SAT questions: context to read, linked steps, and wrong choices from real mistakes.'
};

// What makes a Hard item feel like the SAT, by subject.
function satStyle(subject, strand) {
  const common = ' Every wrong choice must be the answer a student gets from a real mistake: a skipped step, the wrong operation, or answering a different question than the one asked. No trick wording, and nothing beyond this grade.';
  if (Subjects.family(subject, strand) === 'math') {
    return ' SAT style for math: give context to read carefully (a short real situation, or a small table of values written in the text). It takes two or three linked steps and one idea to notice, not long arithmetic. Sometimes ask for something the student has to reason toward, like an expression, "which of these must be true", or the value of a combination such as x + y. Use the numbers the topic is about (fractions, decimals, negatives).' + common;
  }
  return ' SAT style for this subject: give a short passage, an experiment or a small data table written in the text, and ask which conclusion, claim or reason it best supports, or what would happen next. The student has to use the evidence given, not just recall a fact.' + common;
}

function buildPrompt(topics, req) {
  const t0 = topics[0];
  const list = topics.map((t) => `- ${t.title} (${t.strand})`).join('\n');
  const background = topics.length === 1 && t0.content ? `\nTeacher notes for this topic (use for accuracy, do not copy):\n${clip(t0.content, 2500)}\n` : '';
  const who = `${gradeText(t0.grade)} ${Subjects.describe(t0.subject, t0.strand)} students`;
  const head = `You write practice for ${who}.\nTopic${topics.length > 1 ? 's' : ''}:\n${list}\n${background}`;
  const n = req.count;
  const levelRule = req.level === 'mixed' ? '' : ` Every item must be ${req.level.toUpperCase()}: set "level" to "${req.level}" on each, and do not slip in easier items.`;
  // AP courses: hard means like the course's own exam, not the SAT.
  const ap = t0.subject === 'ap';
  const levelWords = ap ? LEVEL_WORDS[req.level].replace(/SAT/g, `${t0.strand} exam`).replace('using only what this grade has learned', 'covering only this unit') : LEVEL_WORDS[req.level];
  const sat = req.level === 'hard' || req.level === 'mixed'
    ? (ap ? satStyle(t0.subject, t0.strand).replace(/SAT style/g, `${t0.strand} exam style`).replace('nothing beyond this grade', 'nothing beyond this course') : satStyle(t0.subject, t0.strand)) : '';
  const qWords = req.level === 'hard' ? 80 : 40;
  const wWords = req.level === 'hard' ? 90 : 60;
  const focus = ' Each item must practise the topic as it is named (if the topic says fractions, use fractions), not an easier skill from an earlier grade.';
  if (req.kind === 'flashcards') {
    return `${head}
Write ${n} flashcards. The front is a short question, term or problem (max 20 words). The back is the answer a student should give, in one or two plain sentences (max 35 words). Cover the most important ideas${topics.length > 1 ? ', spread across the topics' : ''}. Use small numbers and everyday words.

Return JSON only: {"title": "short set title", "items": [{"front": "...", "back": "..."}]}`;
  }
  if (req.kind === 'word') {
    return `${head}
Write ${n} word problems set in real life a ${who.replace(' students', '')} student knows (school, sports, shopping, cooking, travel, games). ${levelWords}${levelRule}${sat}${focus}
For each problem, first work it out yourself in 2 to 5 short steps, then write 4 answer choices: the correct result and three wrong results from common mistakes. The last step must state the correct result, and "answer" must be copied exactly from that choice.

Return JSON only: {"title": "short set title", "items": [{"q": "the problem (max ${wWords} words)", "steps": ["step 1", "step 2"], "choices": ["...", "...", "...", "..."], "answer": "the exact text of the correct choice", "why": "one sentence on the key idea", "level": "easy|medium|hard", "topic": "which topic it is from"}]}`;
  }
  return `${head}
Write ${n} multiple-choice questions. ${levelWords}${levelRule}${sat}${focus}${topics.length > 1 ? ' Spread the questions across the topics.' : ''}
For each question, first work out the correct answer yourself, then write 4 choices: the correct one and three wrong ones from mistakes students really make. "answer" must be copied exactly from the correct choice.

Return JSON only: {"title": "short set title", "items": [{"q": "the question (max ${qWords} words)", "why": "one sentence on why the answer is right", "choices": ["...", "...", "...", "..."], "answer": "the exact text of the correct choice", "level": "easy|medium|hard", "topic": "which topic it is from"}]}`;
}

function safeJson(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch (_) { return null; }
}

// The model names the right choice by its text (or, from older prompts, its
// index). Returns the index, or -1 when it matches no choice.
const norm = (v) => String(v == null ? '' : v).toLowerCase().replace(/^[a-e][.)]\s+/, '').replace(/[\s$,]+/g, '').replace(/\.$/, '');
function answerIndex(answer, choices) {
  if (typeof answer === 'number') return Number.isInteger(answer) ? answer : -1;
  const a = String(answer == null ? '' : answer).trim();
  if (/^\d$/.test(a)) return Number(a);
  if (/^[A-E]$/.test(a)) return 'ABCDE'.indexOf(a);
  const exact = choices.findIndex((c) => c === clip(a, 160));
  if (exact >= 0) return exact;
  return choices.findIndex((c) => norm(c) === norm(a));
}

function normalize(payload, topics, req) {
  if (!payload || !Array.isArray(payload.items)) return null;
  const topicTitles = topics.map((t) => t.title);
  const fallbackLevel = req.level === 'mixed' ? 'medium' : req.level;
  let items;
  if (req.kind === 'flashcards') {
    items = payload.items
      .map((it) => ({ front: clip(it && it.front, 220), back: clip(it && it.back, 400) }))
      .filter((it) => it.front && it.back);
  } else {
    items = payload.items.map((it) => {
      if (!it) return null;
      const choices = (Array.isArray(it.choices) ? it.choices : []).map((c) => clip(c, 160)).filter(Boolean).slice(0, 5);
      const answer = answerIndex(it.answer, choices);
      if (choices.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= choices.length) return null;
      if (new Set(choices.map((c) => c.toLowerCase())).size !== choices.length) return null;
      const out = {
        q: clip(it.q || it.question, 900),
        choices,
        answer,
        why: clip(it.why || it.explanation, 400),
        level: ['easy', 'medium', 'hard'].includes(it.level) ? it.level : fallbackLevel,
        topic: topicTitles.find((t) => t.toLowerCase() === String(it.topic || '').trim().toLowerCase()) || (topics.length === 1 ? topicTitles[0] : clip(it.topic, 120))
      };
      if (req.kind === 'word') out.steps = (Array.isArray(it.steps) ? it.steps : []).map((s) => clip(s, 200)).filter(Boolean).slice(0, 6);
      return out.q ? out : null;
    }).filter(Boolean);
    if (req.level === 'mixed') {
      const rank = { easy: 0, medium: 1, hard: 2 };
      items.sort((a, b) => rank[a.level] - rank[b.level]);
    }
  }
  items = items.slice(0, req.count);
  if (items.length < Math.min(3, req.count)) return null;
  const title = clip(payload.title, 90) || (topics.length === 1 ? topics[0].title : `${topics.length} topics`);
  return { kind: req.kind, level: req.kind === 'flashcards' ? null : req.level, title, items };
}

// A second, separate pass solves every question again without seeing the
// answer. Only questions where both passes agree are kept, so a student is
// never told a right answer is wrong.
function buildCheckPrompt(items, topics) {
  const t0 = topics[0] || {};
  const list = items.map((it, k) => `${k + 1}. ${it.q}\n${it.choices.map((c, j) => `   ${'ABCDE'[j]}. ${c}`).join('\n')}`).join('\n');
  return `You are checking a ${gradeText(t0.grade)} ${Subjects.describe(t0.subject, t0.strand)} answer key. Solve each problem carefully on your own, then pick the one correct choice. If no choice is correct, or more than one is, answer "X".

${list}

Return JSON only: {"answers": ["A", "C", ...]} with one letter per problem, in order.`;
}

async function verify(items, topics, callAI) {
  let reply;
  try { reply = safeJson(await callAI(buildCheckPrompt(items, topics))); } catch (_) { return null; }
  const got = reply && Array.isArray(reply.answers) ? reply.answers : null;
  if (!got || got.length !== items.length) return null;
  return items.filter((it, k) => 'ABCDE'.indexOf(String(got[k] || '').trim().toUpperCase().charAt(0)) === it.answer);
}

const I18N = require('./i18n');
const cache = new Map();
const CACHE_MAX = 300;
const cacheKey = (topics, req, lg) => `${topics.map((t) => t.id).sort().join(',')}|${req.kind}|${req.level}|${req.count}${lg && lg !== 'en' ? `|${lg}` : ''}`;

// Returns { kind, level, title, items, topics } or throws with .status.
async function make(topics, req, { callAI, lang = 'en' } = {}) {
  if (!topics.length) throw Object.assign(new Error('Pick a topic first.'), { status: 400 });
  const lg = I18N.norm(lang);
  const key = cacheKey(topics, req, lg);
  if (!req.fresh && cache.has(key)) return { ...cache.get(key), cached: true };
  if (!callAI) throw Object.assign(new Error('Athena is busy right now. Try again in a minute.'), { status: 503 });
  let result = null;
  const need = Math.min(3, req.count);
  // A set asked for at one level keeps only items at that level; a second
  // try is made when too few match, and only then are off-level items kept.
  const onLevel = (items) => (req.level === 'mixed' ? items : items.filter((it) => it.level === req.level));
  let fallback = null;
  for (let attempt = 0; attempt < 2 && !result; attempt++) {
    // eslint-disable-next-line no-await-in-loop
    const draft = normalize(safeJson(await callAI(buildPrompt(topics, req) + I18N.instruction(lg))), topics, req);
    if (!draft || req.kind === 'flashcards') { result = draft; continue; }
    // eslint-disable-next-line no-await-in-loop
    const checked = await verify(draft.items, topics, callAI);
    // If the check itself could not run, nothing is shown rather than an unchecked key.
    if (!checked || checked.length < need) continue;
    const matching = onLevel(checked);
    if (matching.length >= need) result = Object.assign(draft, { items: matching });
    else if (!fallback) fallback = Object.assign(draft, { items: checked });
  }
  if (!result) result = fallback;
  if (!result) throw Object.assign(new Error("Athena couldn't write these just now. Try again."), { status: 502 });
  result.topics = topics.map((t) => ({ id: t.id, title: t.title, grade: t.grade, subject: t.subject }));
  cache.set(key, result);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return { ...result, cached: false };
}

// Flashcards as a slide deck, with no AI call: a title slide, then one slide
// per card (the front as the heading, the back as the body), then a recap.
function toSlides(title, items, topicTitle) {
  const cards = items.filter((it) => it && it.front && it.back);
  return [
    { type: 'slide', layout: 'title', front: clip(title, 120), back: clip(topicTitle ? `${topicTitle}: ${cards.length} key ideas` : `${cards.length} key ideas`, 300), kicker: 'Boardsy' },
    ...cards.map((it, i) => ({ type: 'slide', layout: 'content', front: clip(it.front, 200), back: clip(it.back, 1200), kicker: `Idea ${i + 1}` })),
    { type: 'slide', layout: 'closing', front: 'Quick check', back: clip(cards.slice(0, 4).map((it) => it.front).join(' • '), 600), kicker: 'Recap' }
  ];
}

// Turns practice items into the study-set cards the library, PDF export,
// slides and share links already understand.
function toCards(kind, items) {
  if (kind === 'flashcards') {
    return items.map((it) => ({ type: 'flashcard', front: clip(it.front, 500), back: clip(it.back, 1200) }));
  }
  return items.map((it) => {
    const choices = (it.choices || []).map((c) => clip(c, 300)).slice(0, 5);
    const steps = Array.isArray(it.steps) && it.steps.length ? `Steps: ${it.steps.join(' → ')}. ` : '';
    return {
      type: 'quiz',
      front: clip(it.q, 900),
      choices,
      back: choices[it.answer] || '',
      explanation: clip(`${steps}${it.why || ''}`, 1200),
      difficulty: ['easy', 'medium', 'hard'].includes(it.level) ? it.level : ''
    };
  });
}

module.exports = { KINDS, LEVELS, cacheKey, cleanRequest, buildPrompt, buildCheckPrompt, normalize, answerIndex, verify, make, toCards, toSlides, _cache: cache };
