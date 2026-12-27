/*
 * speech-text.js: turns a written line into speech that sounds like talking.
 *
 * Voices read a long line in one flat breath. So a line is cleaned up (symbols
 * said as words, a full stop where one is missing) and cut into sentences, and
 * long sentences into phrases. Each piece says what kind it is, so the voice can
 * rise on a question, lift on an exclamation, settle at the end, and pause
 * between pieces the way people do.
 *
 * window.BoardsySpeech (and module.exports):
 *   speakable(text, lang)  the line with symbols as words, ready for a voice
 *   chunks(text, lang)     [{ text, kind, pause, words }]
 *       kind: 's' a statement, 'q' a question, 'x' an exclamation,
 *             'c' a phrase that goes on (a comma or colon), 'e' trailing off (...)
 *       pause: milliseconds of quiet after it, before the next piece
 *   prosody(chunk, i, n, voice) -> { pitch, rate }   for the browser's voice
 *   fit(text, max)          split a piece into parts of at most max characters
 */
(function () {
  'use strict';

  const WORDS = {
    en: { eq: 'equals', plus: 'plus', minus: 'minus', times: 'times', over: 'divided by', sq: 'squared', cu: 'cubed', root: 'the square root of', pct: 'percent', approx: 'about', to: 'becomes', deg: 'degrees', pi: 'pi', le: 'is at most', ge: 'is at least', lt: 'is less than', gt: 'is greater than', ne: 'does not equal', pow: 'to the power of', range: 'to', frac: 'over' },
    es: { eq: 'es igual a', plus: 'más', minus: 'menos', times: 'por', over: 'entre', sq: 'al cuadrado', cu: 'al cubo', root: 'la raíz cuadrada de', pct: 'por ciento', approx: 'aproximadamente', to: 'se convierte en', deg: 'grados', pi: 'pi', le: 'es como máximo', ge: 'es como mínimo', lt: 'es menor que', gt: 'es mayor que', ne: 'no es igual a', pow: 'elevado a', range: 'a', frac: 'sobre' },
    fr: { eq: 'égale', plus: 'plus', minus: 'moins', times: 'fois', over: 'divisé par', sq: 'au carré', cu: 'au cube', root: 'la racine carrée de', pct: 'pour cent', approx: 'environ', to: 'devient', deg: 'degrés', pi: 'pi', le: 'est au plus', ge: 'est au moins', lt: 'est inférieur à', gt: 'est supérieur à', ne: "n'est pas égal à", pow: 'puissance', range: 'à', frac: 'sur' }
  };
  const ABBR = { en: [[/\bMrs\./g, 'Mrs'], [/\bMr\./g, 'Mr'], [/\bMs\./g, 'Ms'], [/\bDr\./g, 'Doctor'], [/\be\.g\./gi, 'for example'], [/\bi\.e\./gi, 'that is'], [/\bvs\./gi, 'versus'], [/\betc\./gi, 'and so on'], [/\bapprox\./gi, 'about']],
    es: [[/\bSr\./g, 'Señor'], [/\bSra\./g, 'Señora'], [/\bp\. ?ej\./gi, 'por ejemplo'], [/\betc\./gi, 'etcétera']],
    fr: [[/\bM\./g, 'Monsieur'], [/\bMme\./g, 'Madame'], [/\bp\. ?ex\./gi, 'par exemple'], [/\betc\./gi, 'et cetera']] };

  function speakable(text, lang) {
    const W = WORDS[lang] || WORDS.en;
    let s = String(text == null ? '' : text);
    (ABBR[lang] || ABBR.en).forEach(([re, to]) => { s = s.replace(re, to); });
    s = s
      .replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, `$1 ${W.range} $2`)       // 3–5 is a range
      .replace(/(\d[a-z]?\b|\b[a-z]\b|\))\s+-\s+(\d|[a-z]\b|\()/gi, `$1 ${W.minus} $2`)   // 2x - 3 is math
      .replace(/[\u2010-\u2015]\s/g, ', ').replace(/\s[\u2010-\u2015]/g, ',')   // dashes in a sentence are pauses
      .replace(/\s-\s/g, ', ')
      .replace(/\s*\(\s*/g, ', ').replace(/\s*\)\s*([.!?,;:])/g, '$1').replace(/\s*\)\s*/g, ', ')
      .replace(/√\s*\(?/g, ` ${W.root} `)
      .replace(/(\w)\s*\^\s*2\b/g, `$1 ${W.sq}`).replace(/(\w)\s*\^\s*3\b/g, `$1 ${W.cu}`)
      .replace(/(\w)\s*\^\s*(\w+)/g, `$1 ${W.pow} $2`)
      .replace(/²/g, ` ${W.sq}`).replace(/³/g, ` ${W.cu}`)
      .replace(/(\d)\s*%/g, `$1 ${W.pct}`)
      .replace(/(\d)\s*°/g, `$1 ${W.deg}`)
      .replace(/π/g, ` ${W.pi} `)
      .replace(/≈/g, ` ${W.approx} `).replace(/[→⇒]/g, ` ${W.to} `)
      .replace(/≤/g, ` ${W.le} `).replace(/≥/g, ` ${W.ge} `).replace(/≠/g, ` ${W.ne} `)
      .replace(/(\S)\s*<\s*(\S)/g, `$1 ${W.lt} $2`).replace(/(\S)\s*>\s*(\S)/g, `$1 ${W.gt} $2`)
      .replace(/\s*=\s*/g, ` ${W.eq} `)
      .replace(/(\w)\s*\+\s*(\w)/g, `$1 ${W.plus} $2`)
      .replace(/(\w|\))\s*[−–]\s*(\w)/g, `$1 ${W.minus} $2`).replace(/(^|\s)[−–](\d)/g, `$1${W.minus} $2`)
      .replace(/(\w)\s*[×·*]\s*(\w)/g, `$1 ${W.times} $2`)
      .replace(/(\w)\s*÷\s*(\w)/g, `$1 ${W.over} $2`)
      .replace(/(\d)\s*\/\s*(\d)/g, `$1 ${W.frac} $2`)
      .replace(/[*_#`~|<>]/g, ' ')                 // markdown and stray symbols are not read out
      .replace(/\.{3,}|…/g, '…')
      .replace(/\s+([.,!?;:…])/g, '$1')
      .replace(/,\s*,+/g, ',')
      .replace(/([.!?])\s*,/g, '$1')
      .replace(/^\s*,\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    return s;
  }

  // Quiet after each kind of piece, in milliseconds.
  const PAUSE = { s: 280, q: 420, x: 320, c: 130, colon: 230, e: 480 };
  const wordCount = (t) => (String(t).match(/\S+/g) || []).length;
  const endsWith = (t) => {
    const m = String(t).match(/([.!?…,;:]+)["'»)\]]*$/);
    if (!m) return '';
    const p = m[1];
    if (p.indexOf('?') >= 0) return 'q';
    if (p.indexOf('!') >= 0) return 'x';
    if (p.indexOf('…') >= 0) return 'e';
    if (p.indexOf(':') >= 0) return 'colon';
    if (p.indexOf(',') >= 0 || p.indexOf(';') >= 0) return 'c';
    return 's';
  };

  function chunks(text, lang) {
    const s = speakable(text, lang);
    if (!s) return [];
    // Sentences: cut after . ! ? or … followed by a space (not inside 3.5).
    const sentences = s.match(/[^.!?…]+(?:[.!?…]+["'»)\]]*|$)/g) || [s];
    const merged = [];
    sentences.forEach((raw) => {
      const t = raw.trim();
      if (!t) return;
      // "3." then "5 apples" was a decimal or a list number: keep it together.
      const prev = merged[merged.length - 1];
      if (prev && /\d\.$/.test(prev) && /^\d/.test(t)) { merged[merged.length - 1] = prev + t; return; }
      merged.push(t);
    });
    const out = [];
    merged.forEach((sentence) => {
      let parts = [sentence];
      // A long sentence takes a breath at its semicolons and colons, then at commas.
      if (wordCount(sentence) > 18) {
        parts = sentence.split(/(?<=[;:])\s+/);
        parts = parts.flatMap((p) => (wordCount(p) > 18 ? splitAtCommas(p) : [p]));
      }
      parts.forEach((p) => {
        let t = p.trim();
        if (!t) return;
        let kind = endsWith(t);
        if (!kind) { t += '.'; kind = 's'; }   // a line with no full stop still ends like one
        out.push({ text: t, kind: kind === 'colon' ? 'c' : kind, pause: PAUSE[kind], words: wordCount(t) });
      });
    });
    if (out.length) out[out.length - 1].pause = 0;
    return out;
  }

  // Break at the comma nearest the middle, again while a part is still long.
  function splitAtCommas(p) {
    const idx = [];
    const re = /,\s+/g; let m;
    while ((m = re.exec(p))) idx.push(m.index + 1);
    if (!idx.length) return [p];
    const mid = p.length / 2;
    const at = idx.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
    const a = p.slice(0, at).trim(); const b = p.slice(at).trim();
    if (wordCount(a) < 4 || wordCount(b) < 4) return [p];
    return [a, b].flatMap((x) => (wordCount(x) > 18 ? splitAtCommas(x) : [x]));
  }

  // How the browser's voice says one piece: a gentle up and down from sentence to
  // sentence, questions rising, exclamations brighter, the last line settling.
  const WAVE = [0, 1, -0.5, 0.6, -0.2, 0.8, -0.6];
  function prosody(ch, i, n, voice) {
    const v = voice || {};
    const lilt = v.lilt == null ? 0.07 : v.lilt;
    let pitch = (v.pitch || 1.05) + WAVE[i % WAVE.length] * lilt * 0.6;
    let rate = v.rate || 1.0;
    if (ch.kind === 'q') { pitch += lilt * 0.9; rate *= 0.97; }
    if (ch.kind === 'x') { pitch += lilt; rate *= 1.05; }
    if (ch.kind === 'e') { pitch -= lilt * 0.5; rate *= 0.92; }
    if (ch.kind === 'c') rate *= 1.02;
    if (ch.words <= 4) rate *= 0.94;          // short lines land with weight
    if (i === 0 && n > 1) rate *= 0.97;       // ease in
    if (i === n - 1 && n > 1 && ch.kind === 's') { pitch -= lilt * 0.5; rate *= 0.96; }
    return { pitch: Math.max(0.5, Math.min(1.8, pitch)), rate: Math.max(0.6, Math.min(1.6, rate)) };
  }

  // Cut a piece into parts no longer than max characters, at commas, then spaces.
  function fit(text, max) {
    const t = String(text).trim();
    if (t.length <= max) return [t];
    let at = t.lastIndexOf(', ', max);
    if (at < max * 0.4) at = t.lastIndexOf(' ', max);
    if (at <= 0) at = max;
    return [t.slice(0, at + 1).trim()].concat(fit(t.slice(at + 1), max));
  }

  const API = { speakable, chunks, prosody, fit, PAUSE };
  if (typeof window !== 'undefined') window.BoardsySpeech = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
