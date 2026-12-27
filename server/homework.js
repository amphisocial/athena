/*
 * homework.js: read a photo of homework and find the topic it belongs to.
 *
 * The photo goes to the AI provider the site already uses, which writes back
 * the problems it can read and a guess at the subject, grade and topic. That
 * guess is matched against our own curriculum so the student lands on a real
 * topic, with its lessons, practice, flashcards and 3D theater. The photo is
 * never saved.
 */
'use strict';

const PROMPT = `You are helping a school student with homework. Look at the photo.
Write back ONLY a JSON object, with no other words, in this shape:
{"subject":"math|science|physics|chemistry|biology","grade":7,"topic":"short school topic name, like Solving two-step equations","keywords":["5 to 8 words a teacher would use for this topic"],"problems":["each homework question you can read, copied as plain text, at most 4"]}
Rules: copy the questions exactly as written, using plain math (x^2, 3/4, sqrt(2)), not LaTeX. Never solve them. Leave out names, faces, school names and anything else about the student. If the photo is not school work or you can't read it, write {"unreadable":true}.`;

const SUBJECTS = ['math', 'science', 'physics', 'chemistry', 'biology'];
const STOP = new Set('a an and are as at be by for from how in into is it its of on or the to with what which using use your you find solve write each this that their between'.split(' '));

const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function tokens(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ')
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

// What the model wrote back, cleaned up and limited.
function sanitize(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  if (o.unreadable) return { unreadable: true };
  const subj = String(o.subject || '').toLowerCase();
  const g = Math.round(Number(o.grade));
  const problems = (Array.isArray(o.problems) ? o.problems : []).map((p) => clip(p, 400)).filter(Boolean).slice(0, 4);
  const keywords = (Array.isArray(o.keywords) ? o.keywords : []).map((k) => clip(k, 40)).filter(Boolean).slice(0, 10);
  const topic = clip(o.topic, 120);
  if (!topic && !problems.length) return { unreadable: true };
  return { subject: SUBJECTS.includes(subj) ? subj : null, grade: g >= 1 && g <= 12 ? g : null, topic, keywords, problems };
}

// Best curriculum topics for what the photo shows.
//   rows: curriculum rows (id, grade, subject, strand, title, blurb)
//   grade: the student's own grade, if we know it, beats the model's guess
function match(rows, read, grade) {
  const want = Number(grade) || read.grade || null;
  const q = tokens([read.topic, read.topic, (read.keywords || []).join(' '), (read.problems || []).join(' ')].join(' '));
  if (!q.length) return [];
  const qset = {};
  q.forEach((w) => { qset[w] = (qset[w] || 0) + 1; });
  const sci = (s) => (s === 'math' ? 'math' : 'science');
  const scored = rows.filter((r) => r.subject !== 'ap').map((r) => {
    const title = tokens(r.title);
    const rest = tokens(`${r.strand} ${r.blurb}`);
    let score = 0;
    title.forEach((w) => { if (qset[w]) score += 3 * Math.min(qset[w], 2); });
    rest.forEach((w) => { if (qset[w]) score += 1; });
    if (!score) return null;
    if (read.subject) score += read.subject === r.subject ? 3 : sci(read.subject) === sci(r.subject) ? 1 : -6;
    if (want) score -= Math.abs(r.grade - want) * 1.5;
    return { r, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  const out = [];
  const seen = new Set();
  for (const s of scored) {
    if (seen.has(s.r.title)) continue;
    seen.add(s.r.title);
    out.push({ id: s.r.id, grade: s.r.grade, subject: s.r.subject, strand: s.r.strand, title: s.r.title });
    if (out.length >= 3) break;
  }
  return out;
}

module.exports = { PROMPT, sanitize, match, tokens };
