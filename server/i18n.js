// Languages for students: English, Spanish or French.
//
// The student picks one on the first screen of /start. The page sends it with
// every request (the X-Boardsy-Lang header), and Athena writes lessons,
// answers and practice in it. Topic names from the curriculum are translated
// once per grade and subject, and kept in memory.
'use strict';

const LANGS = { en: 'English', es: 'Spanish', fr: 'French' };
const norm = (v) => {
  const s = String(v || '').trim().toLowerCase().slice(0, 2);
  return LANGS[s] ? s : 'en';
};

// The language a request asks for: header first, then ?lang=, then the body.
function fromReq(req) {
  if (!req) return 'en';
  const h = req.get ? req.get('x-boardsy-lang') : req.headers && req.headers['x-boardsy-lang'];
  return norm(h || (req.query && req.query.lang) || (req.body && req.body.lang));
}

// A line added to an AI prompt so everything the student reads or hears is in their language.
function instruction(lang) {
  const L = norm(lang);
  if (L === 'en') return '';
  const name = LANGS[L];
  return `\n\nLANGUAGE: The student reads and listens in ${name}. Write every word the student reads or hears (every text value in the JSON) in natural, friendly ${name} for a young student${L === 'es' ? ' (Latin American Spanish)' : ''}. Keep numbers, math symbols and equations as they are. Keep the JSON keys, and any "type", "rule", "kind" or other model field values, in English exactly as described.`;
}

// ---- translating short lines (topic names) --------------------------------------
const lines = { es: new Map(), fr: new Map() };   // English line -> translation
const MAX = 6000;
const inflight = new Map();
const pausedUntil = { es: 0, fr: 0 };   // after a failed call, wait a bit before trying again

function safeJson(text) {
  if (!text) return null;
  if (typeof text === 'object') return text;
  const s = String(text);
  const a = s.indexOf('{'); const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (_) { return null; }
}

// Translates a list of short English lines (topic and unit names). Returns the
// same list with each line translated where it could be; anything that fails
// stays in English.
async function translateList(lang, texts, callAI) {
  const L = norm(lang);
  const list = (texts || []).map((t) => String(t || ''));
  if (L === 'en') return list;
  const cache = lines[L];
  const missing = Array.from(new Set(list.filter((t) => t && !cache.has(t))));
  if (missing.length && typeof callAI === 'function' && Date.now() >= pausedUntil[L]) {
    const key = `${L}|${missing.join('\n')}`;
    if (!inflight.has(key)) {
      inflight.set(key, (async () => {
        for (let i = 0; i < missing.length; i += 60) {
          const part = missing.slice(i, i + 60);
          try {
            // eslint-disable-next-line no-await-in-loop
            const out = safeJson(await callAI(`Translate these school math and science topic names from English to ${LANGS[L]}${L === 'es' ? ' (Latin American Spanish)' : ''}, the way a teacher would write them for students. Keep numbers and math symbols as they are. Keep the same order and the same count.

${JSON.stringify(part)}

Return ONLY JSON: {"t": ["translation 1", "translation 2", ...]}`));
            const got = out && Array.isArray(out.t) ? out.t : null;
            if (!got || got.length !== part.length) pausedUntil[L] = Date.now() + 5 * 60 * 1000;
            if (got && got.length === part.length) {
              part.forEach((en, k) => {
                const v = String(got[k] || '').trim().slice(0, 200);
                if (v) { if (cache.size >= MAX) cache.delete(cache.keys().next().value); cache.set(en, v); }
              });
            }
          } catch (e) {
            pausedUntil[L] = Date.now() + 5 * 60 * 1000;
            console.warn(`[i18n] topic names (${L}) failed: ${e.message}`);
          }
        }
      })().finally(() => inflight.delete(key)));
    }
    await inflight.get(key);
  }
  return list.map((t) => cache.get(t) || t);
}

// getTopics' answer with topic and unit names in the student's language.
// The English names stay as titleEn and strandEn (the 3D models are picked from them).
async function localTopics(data, lang, callAI) {
  const L = norm(lang);
  if (L === 'en' || !data || !Array.isArray(data.strands)) return data;
  const texts = [];
  data.strands.forEach((s) => { texts.push(s.strand); (s.topics || []).forEach((t) => texts.push(t.title)); });
  const got = await translateList(L, texts, callAI);
  const at = new Map(texts.map((t, i) => [t, got[i]]));
  return Object.assign({}, data, {
    lang: L,
    strands: data.strands.map((s) => Object.assign({}, s, {
      strand: at.get(s.strand) || s.strand, strandEn: s.strand,
      topics: (s.topics || []).map((t) => Object.assign({}, t, { title: at.get(t.title) || t.title, titleEn: t.title }))
    }))
  });
}

// One topic ({ id, title, strand, ... }) with its names in the student's language.
async function localTopic(topic, lang, callAI) {
  const L = norm(lang);
  if (L === 'en' || !topic) return topic;
  const [title, strand] = await translateList(L, [topic.title, topic.strand || ''], callAI);
  return Object.assign({}, topic, { title: title || topic.title, titleEn: topic.title, strand: strand || topic.strand, strandEn: topic.strand });
}

// A whole lesson written in English (the hand-written library) in another language.
async function translateLesson(lesson, lang, callAI) {
  const L = norm(lang);
  if (L === 'en' || !lesson || typeof callAI !== 'function') return lesson;
  const texts = [lesson.hook || '', lesson.tryIt || ''];
  (lesson.beats || []).forEach((b) => { texts.push(b.say || '', b.board || ''); });
  const c = lesson.check || null;
  if (c) { texts.push(c.q || '', c.reveal || '', c.why || ''); (c.choices || []).forEach((x) => texts.push(x)); }
  const pr = lesson.predict || null;
  if (pr) { texts.push(pr.q || '', pr.reveal || ''); (pr.choices || []).forEach((x) => texts.push(x)); }
  try {
    const out = safeJson(await callAI(`Translate each line of this short math or science lesson from English to ${LANGS[L]}${L === 'es' ? ' (Latin American Spanish)' : ''} for a young student. Keep numbers, math symbols and equations as they are. Keep empty lines empty. Keep the same order and the same count.

${JSON.stringify(texts)}

Return ONLY JSON: {"t": ["...", "..."]}`));
    const got = out && Array.isArray(out.t) && out.t.length === texts.length ? out.t.map((x) => String(x || '')) : null;
    if (!got) return lesson;
    let i = 0; const next = () => got[i++];
    const res = Object.assign({}, lesson, { hook: next() || lesson.hook, tryIt: lesson.tryIt ? next() : (next(), null) });
    res.beats = (lesson.beats || []).map((b) => Object.assign({}, b, { say: next() || b.say, board: next() || b.board }));
    if (c) {
      const q = next(); const reveal = next(); const why = next();
      res.check = Object.assign({}, c, { q: q || c.q });
      if (c.reveal) res.check.reveal = reveal || c.reveal;
      if (c.why) res.check.why = why || c.why;
      if (c.choices) res.check.choices = c.choices.map((x) => next() || x);
    }
    if (pr) {
      const q = next(); const reveal = next();
      res.predict = Object.assign({}, pr, { q: q || pr.q, reveal: reveal || pr.reveal, choices: (pr.choices || []).map((x) => next() || x) });
    }
    res.lang = L;
    return res;
  } catch (e) {
    console.warn(`[i18n] lesson (${L}) failed: ${e.message}`);
    return lesson;
  }
}

module.exports = { LANGS, norm, fromReq, instruction, translateList, localTopics, localTopic, translateLesson, _lines: lines, _paused: pausedUntil };
