'use strict';
// Kids read math the way a textbook prints it: √2, π, 7/9, x², ≤.
// Some AI models write LaTeX instead (\(\sqrt{2}\), \frac{7}{9}), and Athena
// shows text as-is, so a quiz would show the code. plainMath turns the common
// LaTeX a model writes into plain text with math symbols. Text with no LaTeX
// comes back unchanged.

const SYMBOLS = {
  pi: 'π', Pi: 'Π', theta: 'θ', Theta: 'Θ', alpha: 'α', beta: 'β', gamma: 'γ', Gamma: 'Γ',
  delta: 'δ', Delta: 'Δ', epsilon: 'ε', varepsilon: 'ε', lambda: 'λ', Lambda: 'Λ', mu: 'μ',
  sigma: 'σ', Sigma: 'Σ', phi: 'φ', varphi: 'φ', Phi: 'Φ', omega: 'ω', Omega: 'Ω', rho: 'ρ',
  tau: 'τ', eta: 'η', zeta: 'ζ', kappa: 'κ', nu: 'ν', xi: 'ξ', chi: 'χ', psi: 'ψ', Psi: 'Ψ',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥',
  ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝', infty: '∞', degree: '°',
  circ: '°', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', emptyset: '∅',
  varnothing: '∅', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐',
  leftrightarrow: '↔', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', angle: '∠', triangle: '△',
  perp: '⊥', parallel: '∥', cong: '≅', therefore: '∴', because: '∵', forall: '∀', exists: '∃',
  neg: '¬', land: '∧', lor: '∨', sum: 'Σ', prod: 'Π', int: '∫', partial: '∂', nabla: '∇',
  ldots: '…', cdots: '…', dots: '…', ell: 'ℓ', hbar: 'ħ', prime: '′', star: '⋆', bullet: '•',
  lt: '<', gt: '>', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
  sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc', log: 'log', ln: 'ln',
  exp: 'exp', lim: 'lim', max: 'max', min: 'min', det: 'det', gcd: 'gcd', mod: 'mod',
  arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan'
};
const BLACKBOARD = { R: 'ℝ', Z: 'ℤ', Q: 'ℚ', N: 'ℕ', C: 'ℂ' };
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', '°': '°' };
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎' };

// Reads a {group} starting at text[i] === '{'. Returns [inner, indexAfter].
function readGroup(text, i) {
  if (text[i] !== '{') return null;
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    if (text[j] === '{') depth++;
    else if (text[j] === '}') { depth--; if (depth === 0) return [text.slice(i + 1, j), j + 1]; }
  }
  return null;
}

// The argument of \frac, \sqrt, ^ or _: a {group}, or else one character.
function readArg(text, i) {
  while (text[i] === ' ') i++;
  if (text[i] === '{') return readGroup(text, i);
  if (text[i] === '\\') {
    const m = /^\\([A-Za-z]+)/.exec(text.slice(i));
    if (m) return [text.slice(i, i + m[0].length), i + m[0].length];
  }
  if (i < text.length) return [text[i], i + 1];
  return null;
}

const needsParens = (s) => /[\s+\-−=/×·÷]/.test(s.trim()) && !/^\(.*\)$/.test(s.trim());
const wrap = (s) => (needsParens(s) ? `(${s.trim()})` : s.trim());

function script(inner, table, mark) {
  const s = inner.trim();
  if (s && [...s].every((c) => table[c])) return [...s].map((c) => table[c]).join('');
  return s.length > 1 && !/^\(.*\)$/.test(s) ? `${mark}(${s})` : `${mark}${s}`;
}

// Converts LaTeX commands in one stretch of math text.
function convert(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') {
      const rest = text.slice(i);
      const m = /^\\([A-Za-z]+)\*?/.exec(rest);
      if (!m) {
        // \, \; \! \: \  are spaces; \{ \} \% \$ \# \& \_ are the characters.
        const n = text[i + 1];
        if (n === undefined) { i++; continue; }
        if (',;:! '.includes(n)) { out += n === '!' ? '' : ' '; i += 2; continue; }
        if (n === '\\') { out += ' '; i += 2; continue; }
        out += n; i += 2; continue;
      }
      const name = m[1];
      let j = i + m[0].length;
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const a = readArg(text, j); const b = a && readArg(text, a[1]);
        if (a && b) {
          const num = convert(a[0]); const den = convert(b[0]);
          out += `${wrap(num)}/${/^(√?[0-9.]+|√?\p{L}|[\p{L}0-9][⁰¹²³⁴⁵⁶⁷⁸⁹]+|.)$/u.test(den.trim()) ? den.trim() : `(${den.trim()})`}`;
          i = b[1]; continue;
        }
      }
      if (name === 'sqrt') {
        let root = '';
        while (text[j] === ' ') j++;
        if (text[j] === '[') {
          const close = text.indexOf(']', j);
          if (close > j) { root = convert(text.slice(j + 1, close)).trim(); j = close + 1; }
        }
        const a = readArg(text, j);
        if (a) {
          const body = convert(a[0]).trim();
          const sign = root === '3' ? '∛' : root === '4' ? '∜' : root ? `${script(root, SUP, '^')}√` : '√';
          out += sign + (body.length > 1 && /[^\w.]/.test(body) && !/^\(.*\)$/.test(body) ? `(${body})` : body);
          i = a[1]; continue;
        }
      }
      if (name === 'mathbb') {
        const a = readArg(text, j);
        if (a) { out += BLACKBOARD[a[0].trim()] || a[0]; i = a[1]; continue; }
      }
      if (['text', 'textrm', 'textbf', 'textit', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'operatorname', 'boldsymbol', 'bm', 'mbox', 'overline', 'underline', 'vec', 'hat', 'bar', 'boxed'].includes(name)) {
        const a = readArg(text, j);
        if (a) {
          const body = convert(a[0]);
          out += name === 'vec' ? `${body}⃗` : name === 'hat' ? `${body}̂` : (name === 'bar' || name === 'overline') ? `${body}̅` : body;
          i = a[1]; continue;
        }
      }
      if (name === 'left' || name === 'right' || name === 'big' || name === 'Big' || name === 'bigg' || name === 'Bigg' || name === 'displaystyle' || name === 'textstyle' || name === 'limits') {
        // Sizing words: keep the bracket after them, drop the word.
        if ((name === 'left' || name === 'right') && text[j] === '.') j++;
        i = j; continue;
      }
      if (name === 'quad' || name === 'qquad') { out += ' '; i = j; continue; }
      if (name === 'lvert' || name === 'rvert' || name === 'vert' || name === 'mid') { out += '|'; i = j; continue; }
      if (name === 'lbrace' || name === 'rbrace') { out += name === 'lbrace' ? '{' : '}'; i = j; continue; }
      if (name === 'percent') { out += '%'; i = j; continue; }
      if (SYMBOLS[name] !== undefined) {
        const sym = SYMBOLS[name];
        // Keep a space between a word-like function name and what follows.
        out += /^[a-z]+$/.test(sym) && /[A-Za-z0-9\\]/.test(text[j] || '') ? `${sym} ` : sym;
        i = j; continue;
      }
      // Unknown command: drop the backslash, keep the word.
      out += name; i = j; continue;
    }
    if (c === '^' || c === '_') {
      const a = readArg(text, i + 1);
      if (a) {
        const inner = convert(a[0]);
        if (c === '^' && /^\s*\\?circ\s*$/.test(a[0])) out += '°';
        else out += script(inner, c === '^' ? SUP : SUB, c);
        i = a[1]; continue;
      }
    }
    if (c === '{' || c === '}') { i++; continue; }
    out += c; i++;
  }
  return out;
}

// Math stretches wrapped in \( \), \[ \], $$ $$ or $ $ (a $ pair only when it
// holds LaTeX, so prices like "$5 and $10" stay as they are).
const DELIMITED = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]+?)\$\$|\$(?!\s)([^$\n]*?[\\^_{}][^$\n]*?)(?<!\s)\$/g;
const HAS_LATEX = /\\[A-Za-z]|\\[()[\]]|\$[^$\n]*[\\^_{}]|[\w)\]}]\^[{0-9a-z]|_\{/;

function plainMath(value) {
  if (typeof value !== 'string' || !HAS_LATEX.test(value)) return value;
  let text = value.replace(DELIMITED, (_, a, b, c, d) => convert(a ?? b ?? c ?? d));
  // LaTeX written without delimiters, like \sqrt{2} or x^{2}.
  if (/\\[A-Za-z]|[\w)\]}]\^[{0-9a-z]|_\{/.test(text)) {
    text = text.replace(/(?:\\[A-Za-z]+\*?(?:\[[^\]]*\])?(?:\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|\s*[A-Za-z0-9])*|[\w)\]}](?:[\^_](?:\{(?:[^{}]|\{[^{}]*\})*\}|[0-9a-z]+))+)/g,
      (m) => (m.startsWith('\\') ? convert(m) : m[0] + convert(m.slice(1))));
  }
  return text.replace(/[ \t]{2,}/g, ' ');
}

// Keys whose values are addresses or ids, never text a student reads.
const SKIP_KEY = /(^|_)(id|ids|url|urls|src|href|image|imageUrl|imageQuery|token|email|type|format|layout|kind)$|Id$|Url$/i;

function plainMathDeep(value, key = '') {
  if (typeof value === 'string') return SKIP_KEY.test(key) ? value : plainMath(value);
  if (Array.isArray(value)) return value.map((v) => plainMathDeep(v, key));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = plainMathDeep(v, k);
    return out;
  }
  return value;
}

// AI replies come back as text: JSON for most features, Markdown for a few.
// Clean the strings inside JSON (so escaping stays valid), or the text itself.
function plainMathReply(raw) {
  const text = String(raw ?? '');
  if (!HAS_LATEX.test(text)) return raw;
  const tryParse = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
  let parsed = tryParse(text.trim());
  if (parsed === undefined) {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) parsed = tryParse(fenced[1]);
  }
  if (parsed === undefined) {
    const a = text.indexOf('{'); const b = text.lastIndexOf('}');
    if (a >= 0 && b > a) parsed = tryParse(text.slice(a, b + 1));
  }
  if (parsed && typeof parsed === 'object') return JSON.stringify(plainMathDeep(parsed));
  return plainMath(text);
}

const PLAIN_MATH_RULE = 'Math formatting: write all math as plain text a student can read, using symbols like √2, π, x², 3/4, ×, ÷, ≤, ≥, ≠ and °. Never use LaTeX, backslash commands, or $ signs around math.';

module.exports = { plainMath, plainMathDeep, plainMathReply, PLAIN_MATH_RULE };
