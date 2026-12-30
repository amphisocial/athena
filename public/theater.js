/* theater.js: Boardsy's 3D theater.
 *
 * You sit in a theater (or a classroom) and Athena the owl teaches from a big
 * stage. Behind her is a large whiteboard that shows each step of the lesson,
 * and on a pedestal beside her a 3D model of the topic turns slowly: an atom
 * for matter, the planets for gravity, a right triangle with its squares for
 * Pythagoras, and so on.
 *
 *   /theater?t=TOPIC          Athena explains that topic
 *   /theater?t=TOPIC&live=1   offers to start a live class on it
 *   /theater?join=CODE        joins a live class
 *
 * The lesson is the same one /learn uses (/api/tutor/explain): a hook, a few
 * steps, then a quick check. Athena speaks with the browser's own voice
 * (learn-avatar.js). Anyone can ask her a question, and the board has a pen.
 *
 * Live classes run over /ws/theater (server/theater-live.js). The host leads:
 * play, pause, steps and pen marks reach every seat. Students see filled seats
 * and can raise a hand with a question that only the host sees.
 *
 * Devices that can't draw 3D get the same board and controls, flat.
 */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(document.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'boardsy.start.v1';
  const HOST_KEY = 'boardsy.theater.host';
  const NAME_KEY = 'boardsy.theater.name';
  const NICK_KEY = 'boardsy.theater.nick';
  const PEN = '#e11d48';
  const loadJSON = (store, k) => { try { return JSON.parse(store.getItem(k) || 'null'); } catch (_) { return null; } };
  const profile = loadJSON(localStorage, KEY) || {};
  const qs = new URLSearchParams(location.search);

  // Athena's voice. Without learn-avatar.js she still "talks" for about as
  // long as the line takes to read.
  const Owl = window.AthenaAvatar || {
    speak: (t) => new Promise((r) => setTimeout(r, Math.min(9000, 600 + String(t || '').length * 55))),
    stop() {}, setMuted() {}, isMuted: () => true, mood() {}, mountAll() {}
  };

  // ---- who teaches on the stage ---------------------------------------------------
  // The person picks a teacher (and an accent). It's saved on this device, so a
  // teacher's pick is their default, and in their live classes every student sees
  // and hears the same teacher.
  const AV = window.TheaterAvatars || null;
  const AV_KEY = 'boardsy.theater.avatar';
  const savedAv = loadJSON(localStorage, AV_KEY) || {};
  const mine = { avatar: AV ? AV.get(savedAv.avatar).id : 'owl', accent: /^[a-z]{2,5}$/.test(String(savedAv.accent || '')) ? savedAv.accent : '' };
  let classAv = null;       // in someone else's live class: the teacher's pick
  const curAv = () => classAv || mine;
  const avInfo = () => (AV ? AV.get(curAv().avatar) : { id: 'owl', name: 'Athena', emoji: '🦉', hello: '', right: 'Yes, you got it!', wrong: 'Not quite.' });
  const teacherName = () => { const n = avInfo().name; return n === 'Athena the owl' ? 'Athena' : n; };
  function applyVoice() {
    if (AV && Owl.setStyle) { try { Owl.setStyle(AV.voiceStyle(curAv().avatar, curAv().accent)); } catch (_) {} }
  }
  applyVoice();

  // ---- lesson state -------------------------------------------------------------
  const T = { topic: null, lesson: null, step: -1, playing: false, reveal: false, pick: null, answer: null, loading: false, error: '', guess: null, tries: 0, replay: false };
  let speakSeq = 0;
  let talking = false;
  let room = 'theater';
  let live = null;          // { role: 'host' | 'student', ws, code, token, count, seats, roster, hands, seat }
  let drawMode = false;
  let strokes = [];         // { beat, color, pts: [[x, y], ...] } in 0..1 board coordinates
  let pending = null;       // the stroke being drawn

  const nBeats = () => (T.lesson && Array.isArray(T.lesson.beats) ? T.lesson.beats.length : 0);
  // The quick check comes in two shapes: AI lessons give choices and the index of
  // the right one ({ q, choices, answer, why }); library lessons give { q, reveal }.
  const LETTERS = 'ABCD';
  function checkInfo() {
    const c = T.lesson && T.lesson.check;
    if (!c || !String(c.q || '').trim()) return null;
    const choices = Array.isArray(c.choices) ? c.choices.slice(0, 4).map((x) => String(x == null ? '' : x).trim()) : [];
    let answer = -1;
    if (typeof c.answer === 'number' || /^\d+$/.test(String(c.answer == null ? '' : c.answer).trim())) answer = Number(c.answer);
    else if (typeof c.answer === 'string') {
      const a = c.answer.trim().toLowerCase();
      answer = choices.findIndex((x) => x.toLowerCase() === a);
      if (answer < 0 && /^[a-d]$/.test(a)) answer = LETTERS.toLowerCase().indexOf(a);
    }
    if (!(answer >= 0 && answer < choices.length && choices[answer])) answer = -1;
    const why = String(c.why || '').trim();
    const right = answer >= 0 ? `The answer is ${LETTERS[answer]}: ${choices[answer]}.` : '';
    const reveal = String(c.reveal || '').trim() || [right, why].filter(Boolean).join(' ') || 'Talk it over: how did you work it out?';
    // The step that explains the answer, so a wrong pick can hear it again.
    let step = Number(c.step);
    if (!(Number.isInteger(step) && step >= 0 && step < nBeats())) step = answer >= 0 ? stepByWords(`${choices[answer]} ${why} ${c.q}`) : -1;
    return { q: String(c.q).trim(), choices: choices.filter(Boolean).length ? choices : [], answer, why, reveal, step };
  }
  function stepByWords(text) {
    const words = (x) => new Set(String(x || '').toLowerCase().match(/[a-z0-9\u00c0-\u024f]{4,}/g) || []);
    const want = words(text);
    let best = -1; let top = 0;
    (T.lesson.beats || []).forEach((b, i) => {
      let n = 0; words(`${b.say} ${b.board}`).forEach((w) => { if (want.has(w)) n += 1; });
      if (n > top) { top = n; best = i; }
    });
    return best;
  }
  // Fixed words that go inside longer spoken lines are translated on their own.
  const tx = (x) => (window.BoardsyI18n ? window.BoardsyI18n.tr(x) : x);
  // "Guess first": a question before the lesson starts, answered by the lesson.
  function predictInfo() {
    const p = T.lesson && T.lesson.predict;
    if (!p || !String(p.q || '').trim() || !Array.isArray(p.choices)) return null;
    const choices = p.choices.slice(0, 3).map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
    if (choices.length < 2) return null;
    const answer = Number(p.answer);
    return { q: String(p.q).trim(), choices, answer: Number.isInteger(answer) && answer >= 0 && answer < choices.length ? answer : -1, reveal: String(p.reveal || '').trim() };
  }
  const atGuess = () => Boolean(T.lesson) && !T.answer && T.step < 0 && T.guess == null && Boolean(predictInfo());
  // After the lesson: how the guess at the start went.
  function guessText() {
    const p = predictInfo();
    if (!p || T.guess == null || !p.choices[T.guess]) return '';
    const said = p.choices[T.guess];
    const right = p.answer >= 0 && T.guess === p.answer;
    return `${tx('At the start you guessed')} "${said}"${right ? `. ${tx('You were right!')}` : '.'} ${p.reveal}`.trim();
  }
  const hasCheck = () => Boolean(checkInfo());
  // What the teacher says when the answer is shown, with a word for the student's pick.
  function revealText() {
    const ck = checkInfo();
    if (!ck) return '';
    const a = avInfo();
    let pre = '';
    if (T.pick != null && ck.answer >= 0) pre = T.pick === ck.answer ? `${a.right} ` : `${a.wrong} `;
    return [pre + ck.reveal, guessText()].filter(Boolean).join(' ');
  }
  const lastStep = () => (hasCheck() ? nBeats() : nBeats() - 1);
  const isStudent = () => Boolean(live && live.role === 'student');
  const isHost = () => Boolean(live && live.role === 'host');
  // Only teachers start a live class. Students and parents join one with a code.
  // (The role is the one picked on the start page; with none picked we don't block.)
  const canHost = () => !profile.role || profile.role === 'teacher';
  const page = () => (T.answer ? -2 : T.step);

  function textFor(step) {
    const L = T.lesson;
    if (!L) return '';
    if (step < 0) {
      const p = T.guess == null ? predictInfo() : null;
      const ask = p ? `${tx('Before we start, take a guess.')} ${p.q} ${p.choices.map((c, i) => `${LETTERS[i]}, ${c}.`).join(' ')}` : '';
      return [avInfo().hello, L.hook, ask].filter(Boolean).join(' ');
    }
    if (step < nBeats()) {
      let line = (L.beats[step] && (L.beats[step].say || L.beats[step].board)) || '';
      if (T.replay) return `${tx("Not quite. Let's look at this step again.")} ${line}`;
      // With no quick check, the last step ends with how the guess went.
      if (step === nBeats() - 1 && !hasCheck() && guessText()) line = `${line} ${guessText()}`;
      // Now and then the character adds one of their fun lines.
      const q = avInfo().quips;
      return step % 2 === 1 && q && q.length && line ? `${q[Math.floor(step / 2) % q.length]} ${line}` : line;
    }
    const ck = checkInfo();
    if (ck) {
      if (T.reveal) return revealText();
      const opts = ck.choices.length ? ` ${ck.choices.map((c, i) => `${LETTERS[i]}, ${c}.`).join(' ')}` : '';
      return `${T.tries ? tx('Now try again.') : tx('Quick check.')} ${ck.q}${opts}`;
    }
    return '';
  }
  // The lesson has nothing left to say: the last step, and the answer is shown.
  const atEnd = () => Boolean(T.lesson) && !T.answer && T.step >= lastStep() && (!hasCheck() || T.reveal);
  const atCheck = () => Boolean(T.lesson) && !T.answer && hasCheck() && T.step === nBeats();

  // ---- the whiteboard (a canvas, used as a texture on the stage) ------------------
  const BW = 2048; const BH = 1024;
  const board = document.createElement('canvas');
  board.width = BW; board.height = BH;
  const bg = board.getContext('2d');
  let boardTex = null;

  function wrap(g, text, maxW) {
    const out = [];
    String(text || '').split(/\n/).forEach((para) => {
      const words = para.split(/\s+/).filter(Boolean);
      let line = '';
      words.forEach((w) => {
        const tryLine = line ? `${line} ${w}` : w;
        if (g.measureText(tryLine).width <= maxW || !line) line = tryLine;
        else { out.push(line); line = w; }
        // A single word wider than the board: cut it.
        while (g.measureText(line).width > maxW && line.length > 4) {
          let cut = line.length - 1;
          while (cut > 1 && g.measureText(line.slice(0, cut)).width > maxW) cut -= 1;
          out.push(line.slice(0, cut)); line = line.slice(cut);
        }
      });
      out.push(line);
    });
    return out;
  }

  // Write text as large as it fits in a box.
  function fitText(g, text, box, o) {
    const opt = Object.assign({ max: 120, min: 34, weight: 700, color: '#0f1e35', align: 'center', valign: 'middle' }, o || {});
    // Translate the whole line first (the page's language), then wrap it.
    if (window.BoardsyI18n) text = window.BoardsyI18n.tr(String(text == null ? '' : text));
    let size = opt.max; let lines;
    for (;;) {
      g.font = `${opt.weight} ${size}px Inter, system-ui, sans-serif`;
      lines = wrap(g, text, box.w);
      if (lines.length * size * 1.22 <= box.h || size <= opt.min) break;
      size -= 4;
    }
    const lh = size * 1.22;
    const maxLines = Math.max(1, Math.floor(box.h / lh));
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s*\S*$/, '')}…`; }
    let y = opt.valign === 'top' ? box.y + lh / 2 : box.y + box.h / 2 - (lines.length * lh) / 2 + lh / 2;
    g.fillStyle = opt.color; g.textBaseline = 'middle'; g.textAlign = opt.align;
    const x = opt.align === 'left' ? box.x : box.x + box.w / 2;
    lines.forEach((l) => { g.fillText(l, x, y); y += lh; });
    return y;
  }

  function drawStroke(g, s) {
    if (!s || !s.pts || s.pts.length < 2) return;
    g.strokeStyle = s.color || PEN; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    s.pts.forEach((p, i) => { const x = p[0] * BW; const y = p[1] * BH; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke();
  }

  function rrect(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
  }

  // The quick check: the question, then the choices as big lettered cards. Once the
  // answer is shown, the right card turns green (a wrong pick red) and the reason shows.
  function drawCheck(g, body) {
    const ck = checkInfo();
    const n = ck.choices.length;
    if (!n) {
      const yQ = fitText(g, ck.q, { x: body.x, y: body.y, w: body.w, h: T.reveal ? body.h * 0.52 : body.h }, { max: 92, min: 40, weight: 700, valign: T.reveal ? 'top' : 'middle' });
      if (T.reveal) {
        g.fillStyle = '#dcfce7'; g.fillRect(body.x - 30, yQ + 10, body.w + 60, BH - yQ - 60);
        fitText(g, ck.reveal, { x: body.x, y: yQ + 30, w: body.w, h: BH - yQ - 100 }, { max: 76, min: 32, weight: 700, color: '#166534' });
      }
      return;
    }
    const showWhy = T.reveal && (ck.why || ck.answer < 0);
    const qH = showWhy ? 190 : 250;
    fitText(g, ck.q, { x: body.x, y: body.y - 10, w: body.w, h: qH }, { max: 84, min: 36, weight: 700 });
    const whyH = showWhy ? 170 : 0;
    const top = body.y + qH + 10;
    const area = BH - 40 - top - whyH;
    const cols = n > 2 ? 2 : n; const rows = Math.ceil(n / cols);
    const gap = 28;
    const left = body.x - 40; const wAll = body.w + 80;
    const cw = (wAll - gap * (cols - 1)) / cols;
    const ch = Math.min(190, (area - gap * (rows - 1)) / rows);
    for (let i = 0; i < n; i += 1) {
      const x = left + (i % cols) * (cw + gap);
      const y = top + Math.floor(i / cols) * (ch + gap);
      const right = T.reveal && i === ck.answer;
      const wrongPick = T.reveal && T.pick === i && i !== ck.answer;
      const picked = !T.reveal && T.pick === i;
      const faded = T.reveal && !right && !wrongPick && ck.answer >= 0;
      const edge = right ? '#16a34a' : wrongPick ? '#dc2626' : picked ? '#2563eb' : faded ? '#cbd5e1' : '#93c5fd';
      g.fillStyle = right ? '#dcfce7' : wrongPick ? '#fee2e2' : picked ? '#dbeafe' : faded ? '#f8fafc' : '#eff6ff';
      rrect(g, x, y, cw, ch, 28); g.fill();
      g.lineWidth = picked || right || wrongPick ? 10 : 5; g.strokeStyle = edge; rrect(g, x, y, cw, ch, 28); g.stroke();
      const r = Math.min(ch * 0.32, 58);
      g.fillStyle = edge; g.beginPath(); g.arc(x + 30 + r, y + ch / 2, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = `800 ${Math.round(r * 1.1)}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(LETTERS[i], x + 30 + r, y + ch / 2 + 2);
      const mark = right ? '✓' : wrongPick ? '✗' : '';
      const markW = mark ? 90 : 20;
      fitText(g, ck.choices[i], { x: x + 60 + r * 2, y: y + 8, w: cw - (90 + r * 2) - markW, h: ch - 16 }, { max: 74, min: 30, weight: 700, align: 'left', color: faded ? '#94a3b8' : '#0f1e35' });
      if (mark) { g.fillStyle = edge; g.font = '800 80px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(mark, x + cw - 55, y + ch / 2 + 4); }
    }
    if (showWhy) {
      const y = BH - 40 - whyH + 14;
      g.fillStyle = '#f0fdf4'; rrect(g, left, y, wAll, whyH - 14, 24); g.fill();
      fitText(g, ck.why || ck.reveal, { x: left + 40, y: y + 6, w: wAll - 80, h: whyH - 26 }, { max: 60, min: 28, weight: 600, color: '#166534' });
    }
  }

  function drawBoard() {
    const g = bg;
    g.fillStyle = '#fdfdfb'; g.fillRect(0, 0, BW, BH);
    g.strokeStyle = 'rgba(37, 99, 235, .07)'; g.lineWidth = 2;
    for (let x = 64; x < BW; x += 64) { g.beginPath(); g.moveTo(x, 150); g.lineTo(x, BH); g.stroke(); }
    for (let y = 150; y < BH; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(BW, y); g.stroke(); }

    // Header: topic on the left, where we are on the right.
    const title = T.answer && T.answer.about && ansSteps().length ? T.answer.about : T.topic ? T.topic.title : 'Boardsy theater';
    let where = '';
    if (T.answer) where = T.answer.steps && T.answer.step >= 0 && T.answer.steps.length ? `Answer ${T.answer.step + 1} of ${T.answer.steps.length}` : 'Your question';
    else if (T.lesson) where = atGuess() ? 'Take a guess' : T.step < 0 ? 'Let\'s start' : T.step < nBeats() ? `Step ${T.step + 1} of ${nBeats()}` : 'Quick check';
    g.textBaseline = 'middle';
    g.font = '700 46px Inter, system-ui, sans-serif';
    if (where && window.BoardsyI18n) where = window.BoardsyI18n.tr(where);
    const whereW = where ? g.measureText(where).width + 60 : 0;
    if (where) {
      g.fillStyle = T.answer ? '#7c3aed' : '#2563eb';
      const x = BW - 50 - whereW;
      g.beginPath(); if (g.roundRect) g.roundRect(x, 40, whereW, 76, 38); else g.rect(x, 40, whereW, 76); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(where, x + whereW / 2, 79);
    }
    fitText(g, title, { x: 60, y: 30, w: BW - 160 - whereW, h: 96 }, { max: 64, min: 34, weight: 800, align: 'left' });
    g.fillStyle = '#e2e8f0'; g.fillRect(50, 140, BW - 100, 6);

    const body = { x: 110, y: 190, w: BW - 220, h: BH - 260 };
    const L = T.lesson;
    if (T.loading) fitText(g, 'Getting the lesson ready…', body, { max: 84, color: '#64748b', weight: 600 });
    else if (T.error) fitText(g, T.error, body, { max: 70, color: '#b91c1c', weight: 600 });
    else if (!L) fitText(g, `Pick a topic, and ${teacherName()} will explain it here.`, body, { max: 90, color: '#475569', weight: 700 });
    else if (T.answer) {
      const A = T.answer; const st = A.steps && A.step >= 0 ? A.steps[A.step] : null;
      const asked = `${A.from ? `${A.from} asked` : 'You asked'}: ${A.q}`;
      if (st) {
        // A step of the demonstration: the question small, the board line big.
        fitText(g, asked, { x: body.x, y: body.y, w: body.w, h: 90 }, { max: 44, min: 28, color: '#6d28d9', align: 'left', valign: 'top' });
        fitText(g, st.board || st.say || '', { x: body.x, y: body.y + 110, w: body.w, h: body.h - 110 }, { max: 150, min: 44, weight: 800 });
      } else {
        const y = fitText(g, asked, { x: body.x, y: body.y, w: body.w, h: 170 }, { max: 58, min: 34, color: '#6d28d9', align: 'left', valign: 'top' });
        fitText(g, A.a || `${teacherName()} is thinking…`, { x: body.x, y: y + 10, w: body.w, h: BH - y - 70 }, { max: 72, min: 32, weight: 600, align: 'left', valign: 'top', color: A.a ? '#0f1e35' : '#64748b' });
      }
    } else if (T.step < 0 && atGuess()) {
      // The guess before the lesson: the hook small, the question big.
      const p = predictInfo();
      const y = fitText(g, L.hook || '', { x: body.x, y: body.y, w: body.w, h: 150 }, { max: 54, min: 30, weight: 600, color: '#475569', valign: 'top' });
      fitText(g, p.q, { x: body.x, y: Math.max(body.y + 170, y + 20), w: body.w, h: BH - Math.max(body.y + 170, y + 20) - 80 }, { max: 96, min: 40, weight: 800, color: '#7c3aed' });
    } else if (T.step < 0) {
      const sub = [T.topic && T.topic.grade ? `Grade ${T.topic.grade}` : '', T.topic && T.topic.strand].filter(Boolean).join(' · ');
      if (sub) fitText(g, sub, { x: body.x, y: body.y, w: body.w, h: 80 }, { max: 46, min: 30, weight: 600, color: '#64748b' });
      fitText(g, L.hook || '', { x: body.x, y: body.y + 100, w: body.w, h: body.h - 100 }, { max: 96, min: 40, weight: 700 });
    } else if (T.step < nBeats()) {
      const b = L.beats[T.step] || {};
      fitText(g, b.board || b.say || '', body, { max: 150, min: 44, weight: 800 });
    } else if (hasCheck()) {
      drawCheck(g, body);
    }

    if (scene3d && scene3d.stepModel) { try { scene3d.stepModel(); } catch (_) {} }
    const p = page();
    strokes.forEach((s) => { if (s.beat === p) drawStroke(g, s); });
    if (pending) drawStroke(g, pending);
    if (boardTex) boardTex.needsUpdate = true;
  }

  // ---- captions, controls, toasts ---------------------------------------------------
  function setCap(html) { $('#cap').innerHTML = html; }
  function capForStep() {
    if (T.loading) return setCap(T.slow ? 'Still getting the lesson ready. Advanced topics can take a little longer…' : 'Let me get the lesson ready…');
    if (T.error) return setCap(`${esc(T.error)}${T.retryId ? ' <button type="button" class="th-retry" data-retry>Try again</button>' : ''}`);
    if (!T.lesson) return setCap(`Pick a topic and ${esc(teacherName())} will explain it on the big board.`);
    const t = textFor(T.step) || (T.step < 0 ? `Let's learn ${T.topic ? T.topic.title : 'this topic'}.` : '…');
    const hint = (s) => ` <span class="th-q" style="display:inline;margin:0">${s}</span>`;
    let extra = '';
    if (atGuess()) extra = hint(isStudent() ? 'Tap your guess.' : "Tap your guess. It's fine to be wrong!");
    else if (T.step < 0 && !T.playing && !isStudent()) extra = hint('Press ▶ to start.');
    else if (T.replay) extra = hint('Listen again, then try the question once more.');
    else if (atCheck() && !T.reveal) {
      const ck = checkInfo();
      if (isStudent()) extra = hint(T.pick != null ? `You picked ${LETTERS[T.pick]}. Your teacher will show the answer.` : ck.choices.length ? 'Tap your answer.' : 'Think it over.');
      else extra = hint(ck.choices.length ? 'Tap your answer, or Show answer.' : 'Think it over, then Show answer.');
    } else if (atEnd() && !T.playing) extra = hint(isStudent() ? "That's the lesson!" : "That's the lesson! Start over or pick a new topic.");
    setCap(esc(t) + extra);
  }

  let toastTimer = null;
  // ---- raised hands and claps ----
  const myHandUp = () => Boolean(live && isStudent() && (live.raised || []).includes(live.seat));
  // A clap: the stage celebrates, a cheer pops up, and you hear it.
  const CHEERS = ['Great explanation!', 'Bravo!', 'Nicely done!', 'That was awesome!'];
  let cheerTimer = null; let cheerN = 0;
  function cheerFor(seat, n, mine) {
    const power = Math.max(1, Number(n) || 1);
    if (scene3d) { try { scene3d.celebrate(seat, power); } catch (e) { console.warn('[theater] celebrate', e); } }
    clapSound(power);
    const el = $('#cheer');
    if (!el) return;
    const who = seat === -1 ? 'Your teacher claps' : '';
    const line = power >= 3 ? '👏 The whole class is clapping!' : `👏 ${who || CHEERS[cheerN++ % CHEERS.length]}`;
    el.textContent = line; el.hidden = false;
    el.classList.remove('is-on'); void el.offsetWidth; el.classList.add('is-on');
    clearTimeout(cheerTimer); cheerTimer = setTimeout(() => { el.hidden = true; el.classList.remove('is-on'); }, 2600);
    void mine;
  }
  let actx = null;
  function wakeAudio() {
    try { const AC = window.AudioContext || window.webkitAudioContext; if (!actx && AC) actx = new AC(); if (actx && actx.state === 'suspended') actx.resume(); } catch (_) {}
  }
  // A tyre screech when a car brakes hard on the stage: noise through a narrow filter
  // that slides down in pitch as the car slows.
  function showSound(name) {
    if (name !== 'brake' && name !== 'skid') return;
    if (!actx || actx.state !== 'running' || (Owl.isMuted && Owl.isMuted())) return;
    try {
      const dur = name === 'brake' ? 1.1 : 0.7;
      const len = Math.floor(actx.sampleRate * dur);
      const buf = actx.createBuffer(1, len, actx.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;
      const src = actx.createBufferSource(); src.buffer = buf;
      const now = actx.currentTime;
      const gain = actx.createGain();
      gain.gain.setValueAtTime(0.0001, now); gain.gain.exponentialRampToValueAtTime(0.22, now + 0.05);
      gain.gain.setValueAtTime(0.22, now + dur * 0.6); gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      [[3400, 2100], [1700, 1150]].forEach(([a, b], i) => {
        const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 14;
        f.frequency.setValueAtTime(a, now); f.frequency.exponentialRampToValueAtTime(b, now + dur);
        const g2 = actx.createGain(); g2.gain.value = i ? 0.6 : 1;
        src.connect(f); f.connect(g2); g2.connect(gain);
      });
      gain.connect(actx.destination);
      src.start(now); src.stop(now + dur);
    } catch (_) {}
  }
  // Claps made from short bursts of noise: a few for one clap, a round of applause for many.
  function clapSound(power) {
    if (!actx || (Owl.isMuted && Owl.isMuted())) return;
    try {
      const len = Math.floor(actx.sampleRate * 0.09);
      const buf = actx.createBuffer(1, len, actx.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const n = power >= 3 ? 46 : power >= 2 ? 22 : 7;
      const span = power >= 3 ? 2.4 : power >= 2 ? 1.6 : 1.0;
      const t0 = actx.currentTime + 0.02;
      for (let i = 0; i < n; i += 1) {
        const src = actx.createBufferSource(); src.buffer = buf;
        const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 1600; f.Q.value = 0.8;
        const g = actx.createGain(); g.gain.value = 0.22 * (0.6 + Math.random() * 0.5) * (power >= 3 ? 0.7 : 1);
        src.connect(f); f.connect(g); g.connect(actx.destination);
        const at = power === 1 ? t0 + i * 0.16 + Math.random() * 0.02 : t0 + Math.random() * span;
        src.start(at);
      }
    } catch (_) {}
  }

  // Sound can only start after a tap; the first tap anywhere readies it for claps.
  document.addEventListener('pointerdown', wakeAudio, { once: true, capture: true });

  function toast(msg, ms) {
    const el = $('#toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms || 3500);
  }

  function paintControls() {
    const student = isStudent();
    const has = Boolean(T.lesson);
    ['#prevBtn', '#playBtn', '#nextBtn'].forEach((s) => { $(s).hidden = student; });
    $('#followNote').hidden = !student;
    $('#prevBtn').disabled = !has || (T.step <= -1 && !T.answer);
    $('#nextBtn').disabled = !has || (atEnd() && !T.answer);
    $('#playBtn').disabled = !has;
    $('#playBtn').textContent = T.playing ? '⏸' : '▶';
    $('#playBtn').setAttribute('aria-label', T.playing ? 'Pause' : 'Play');
    $('#revealBtn').hidden = student || !atCheck() || T.reveal;
    paintChoices();
    const end = atEnd() && !T.playing;
    $('#endRow').hidden = !end;
    $('#againBtn').hidden = student;
    $('#newTopicBtn').hidden = Boolean(live);
    $('#endNote').textContent = student ? "That's the lesson! Your teacher may start another." : "That's the lesson!";
    $('#whyBtn').hidden = !hasCheck() || isHost();
    $('#labEndBtn').hidden = !labsForTopic().length;
    $('#labsBtn').hidden = !window.BoardsyLabs;
    $('#askBtn').disabled = !T.topic;
    $('#askBtn').textContent = T.answer && T.answer.done && !T.answer.failed ? '🎤 Ask more' : '🎤 Ask';
    $('#askBtn').classList.toggle('is-followup', Boolean(T.answer && T.answer.done && !T.answer.failed));
    $('#askAthena').textContent = `Ask ${teacherName()}`;
    const toAI = $('#askToAI'); if (toAI) toAI.textContent = `${teacherName()} (AI)`;
    const a = avInfo();
    $('#avatarBtn').hidden = !AV;
    $('#avatarBtn').innerHTML = `<span aria-hidden="true">${a.emoji}</span><span class="th-wide"> Teacher</span>`;
    $('#avatarBtn').setAttribute('aria-label', `Teacher: ${a.name}. Change the teacher`);
    $('.th-cap-owl').textContent = a.emoji;
    const fo = $('#flatOwl'); if (fo) fo.textContent = a.emoji;
    $('#askTeacher').hidden = !student;
    $('#drawBtn').setAttribute('aria-pressed', String(drawMode));
    $('#clearBtn').hidden = !drawMode;
    const muted = Owl.isMuted();
    $('#muteBtn').textContent = muted ? '🔇' : '🔊';
    $('#muteBtn').setAttribute('aria-pressed', String(muted));
    $('#muteBtn').setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
    $('#reactRow').hidden = !T.topic;
    $('#emojiRow').hidden = !student;
    // Everyone but the teacher of a live class can raise a hand. On your own, the
    // stage teacher answers it; in a live class, the whole room sees it go up.
    $('#handBtn').hidden = isHost();
    const up = myHandUp();
    $('#handBtn').setAttribute('aria-pressed', String(up));
    $('#handBtn').setAttribute('aria-label', up ? 'Put your hand down' : 'Raise your hand');
    $('#handBtn').title = up ? 'Put your hand down' : 'Raise your hand';
    $('#topicsBtn').disabled = Boolean(live);
    $('#topicsBtn').title = live ? 'End the live class to change topic' : '';
    if (live && sideIsOpen()) setSide(false, true);
    paintSide();
    $('#liveBtn').hidden = student;
    $('#liveBtn').textContent = isHost() ? 'Class code' : canHost() ? 'Live class' : 'Join a class';
    const pill = $('#livePill');
    pill.hidden = !live || !live.code;
    if (live && live.code) pill.textContent = isHost() ? `LIVE · ${live.code} · ${live.count || 0}` : `LIVE · ${live.count || 0} here`;
    $('#roomBtn').textContent = room === 'theater' ? 'Classroom' : 'Theater';
    $('#tTitle').textContent = T.topic ? T.topic.title : '3D theater';
    $('#tMeta').textContent = T.topic ? [T.topic.grade ? `Grade ${T.topic.grade}` : '', T.topic.strand].filter(Boolean).join(' · ') : 'Athena explains on a big stage';
    if (T.topic) document.title = `${T.topic.title} | Boardsy 3D theater`;
  }

  // The answer buttons under the caption, while the quick check waits.
  let choiceKey = '';
  function paintChoices() {
    const row = $('#choiceRow');
    if (atGuess()) {
      const p = predictInfo();
      row.hidden = false;
      row.setAttribute('aria-label', 'Pick your guess');
      const key = JSON.stringify(['guess', p.choices]);
      if (key === choiceKey) return;
      choiceKey = key;
      row.innerHTML = p.choices.map((c, i) => `<button type="button" class="th-choice th-guess" data-guess="${i}"><b>${LETTERS[i]}</b><span>${esc(c)}</span></button>`).join('');
      return;
    }
    row.setAttribute('aria-label', 'Pick an answer');
    const ck = atCheck() && !T.reveal ? checkInfo() : null;
    const show = Boolean(ck && ck.choices.length);
    row.hidden = !show;
    if (!show) { if (choiceKey) row.innerHTML = ''; choiceKey = ''; return; }
    const key = JSON.stringify([ck.choices, T.pick]);
    if (key === choiceKey) return;
    choiceKey = key;
    row.innerHTML = ck.choices.map((c, i) => `<button type="button" class="th-choice${T.pick === i ? ' is-picked' : ''}" data-pick="${i}" aria-pressed="${T.pick === i}"><b>${LETTERS[i]}</b><span>${esc(c)}</span></button>`).join('');
  }

  // ---- talking ------------------------------------------------------------------------
  function hush() {
    speakSeq += 1;
    talking = false;
    try { Owl.stop(); } catch (_) {}
  }

  function say(text, after) {
    hush();
    const seq = speakSeq;
    if (!text) { if (after) after(seq); return; }
    talking = true;
    Promise.resolve(Owl.speak(text)).catch(() => {}).then(() => {
      if (seq !== speakSeq) return;
      talking = false;
      if (after) after(seq);
    });
  }

  function speakStep() {
    say(textFor(T.step), (seq) => {
      if (!T.playing || isStudent()) return;
      // After hearing the step again, back to the question for a second try.
      if (T.replay && T.step < nBeats()) { setTimeout(() => { if (seq === speakSeq && T.replay) { T.replay = false; go(nBeats()); } }, 600); return; }
      // At the guess and the quick check the teacher waits for an answer; at the end, the lesson stops.
      if (atGuess() || T.step >= lastStep() || T.step === nBeats()) {
        T.playing = false; paintControls(); capForStep(); share();
        return;
      }
      setTimeout(() => { if (seq === speakSeq && T.playing) go(T.step + 1); }, 700);
    });
  }

  function go(step, replay) {
    if (!T.lesson) return;
    T.replay = Boolean(replay);
    T.step = Math.max(-1, Math.min(lastStep(), step));
    if (T.step < 0) T.tries = 0;
    T.answer = null;
    T.reveal = false;
    T.pick = null;
    // Reaching the end of a lesson earns coins (signed in only).
    if (T.step === lastStep() && T.topic && window.BoardsyRewards) window.BoardsyRewards.earn('theater', T.topic.id);
    drawBoard(); capForStep(); paintControls();
    if (T.playing) speakStep(); else hush();
    share();
  }

  // Next: at the quick check it shows the answer, so the lesson never sits stuck.
  function next() {
    if (!T.lesson) return;
    if (T.answer) {
      const A = T.answer;
      if (A.a && !A.done && A.step + 1 < ansSteps().length) { playAnswer(A.step + 1); return; }
      T.answer = null; go(T.step); return;
    }
    if (atCheck() && !T.reveal) { reveal(); return; }
    if (!atEnd()) go(T.step + 1);
  }

  function pickChoice(i) {
    const ck = checkInfo();
    if (!ck || T.reveal || !atCheck() || !(i >= 0 && i < ck.choices.length)) return;
    T.pick = i;
    if (isStudent()) {
      // In a live class the teacher shows the answer for everyone.
      drawBoard(); capForStep(); paintControls();
      return;
    }
    // A wrong first answer: hear the step that explains it again, then try once more.
    if (ck.answer >= 0 && i !== ck.answer && !T.tries && ck.step >= 0) {
      T.tries = 1;
      T.playing = true;
      toast(`Not quite. Let's look at step ${ck.step + 1} again.`);
      go(ck.step, true);
      return;
    }
    reveal();
  }

  function pickGuess(i) {
    const p = predictInfo();
    if (!atGuess() || !p || !(i >= 0 && i < p.choices.length)) return;
    T.guess = i;
    toast(`Your guess: ${p.choices[i]}. Let's find out!`);
    if (isStudent()) { drawBoard(); capForStep(); paintControls(); return; }
    T.playing = true;
    go(0);
  }

  function restart() {
    if (!T.lesson) return;
    T.guess = null;
    T.playing = true;
    go(-1);
  }

  function play() {
    if (!T.lesson) return;
    if (T.answer) { T.answer = null; drawBoard(); }
    if (T.step >= lastStep() && (!hasCheck() || T.reveal)) { T.playing = true; go(-1); return; }
    T.playing = true;
    paintControls(); capForStep();
    speakStep();
    share();
  }

  function pause() {
    T.playing = false;
    hush();
    paintControls(); capForStep();
    share();
  }

  function reveal() {
    if (!hasCheck() || T.answer) return;
    if (T.step !== nBeats()) T.step = nBeats();
    T.reveal = true; T.playing = false;
    drawBoard(); capForStep(); paintControls();
    say(revealText(), () => { capForStep(); paintControls(); });
    share();
  }

  // ---- loading a lesson --------------------------------------------------------------
  // ms, when given, is how long to wait before giving up (the error has slow: true).
  async function postJson(url, body, ms) {
    const ctl = ms && window.AbortController ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), ms) : 0;
    try {
      const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Try again.'), { data: d });
      return d;
    } catch (e) {
      if (ctl && ctl.signal.aborted) throw Object.assign(new Error(SLOW_LESSON), { slow: true });
      throw e;
    } finally { clearTimeout(timer); }
  }

  // A lesson never keeps a student waiting forever: after a while the caption says
  // it's still coming, and past LESSON_WAIT_MS it stops with a Try again button.
  const LESSON_WAIT_MS = 60000;
  const STILL_LOADING_MS = 12000;
  const SLOW_LESSON = 'This lesson is taking too long to get ready.';
  let loadSeq = 0;
  async function loadTopic(id) {
    hush();
    const seq = ++loadSeq;
    Object.assign(T, { topic: null, lesson: null, step: -1, playing: false, reveal: false, answer: null, loading: true, slow: false, error: '', retryId: '', guess: null, tries: 0, replay: false });
    closeLab();
    strokes = isStudent() ? strokes : [];
    drawBoard(); capForStep(); paintControls();
    const still = setTimeout(() => { if (seq === loadSeq && T.loading) { T.slow = true; capForStep(); } }, STILL_LOADING_MS);
    let d = null; let err = null;
    try {
      d = await postJson('/api/tutor/explain', { topicId: id, style: 'normal' }, LESSON_WAIT_MS);
      if (!d.lesson || !Array.isArray(d.lesson.beats)) throw new Error("Athena couldn't explain this topic right now.");
    } catch (e) { err = e; }
    clearTimeout(still);
    // Another topic was picked while this one loaded: that one wins.
    if (seq !== loadSeq) return false;
    if (err) {
      T.lesson = null;
      if (err.data && err.data.topic) T.topic = err.data.topic;
      T.error = err.message || "Athena couldn't load this topic. Try again in a minute.";
      T.retryId = id;
    } else {
      T.topic = d.topic; T.lesson = d.lesson;
    }
    T.loading = false; T.slow = false;
    if (scene3d) { try { scene3d.stepModel(); } catch (e) { console.warn('[theater] model', e); } }
    drawBoard(); capForStep(); paintControls();
    return !T.error;
  }
  function retryTopic() { if (T.retryId && !T.loading) loadTopic(T.retryId); }

  // ---- say it in your words -------------------------------------------------------------
  // After the quick check the student writes why the answer is right, and the
  // stage teacher says what they got and what to add.
  function whyAsk() {
    const ck = checkInfo();
    if (!ck) return null;
    const right = ck.answer >= 0 ? ck.choices[ck.answer] : ck.reveal;
    return { q: ck.q, right, prompt: ck.answer >= 0 ? `Why is "${right}" the answer?` : `${ck.q} Explain it in your own words.` };
  }
  function openWhy() {
    const w = whyAsk();
    if (!w || !T.topic) return;
    $('#whyQ').textContent = w.prompt;
    $('#whyOut').hidden = true; $('#whyOut').className = 'th-why-out';
    $('#whySend').disabled = false;
    openSheet('#whySheet');
    setTimeout(() => { try { $('#whyText').focus(); } catch (_) {} }, 50);
  }
  async function sendWhy() {
    const w = whyAsk();
    const text = $('#whyText').value.trim();
    if (!w || !T.topic) return;
    const out = $('#whyOut');
    if (text.length < 3) { out.hidden = false; out.textContent = 'Write a sentence first.'; return; }
    $('#whySend').disabled = true;
    out.hidden = false; out.className = 'th-why-out'; out.textContent = `${teacherName()} is reading…`;
    try {
      const d = await postJson('/api/tutor/why', { topicId: T.topic.id, q: w.q, right: w.right, text }, 30000);
      out.className = `th-why-out ${d.good ? 'is-good' : 'is-fix'}`;
      out.textContent = `${d.good ? '✅' : '💡'} ${d.feedback}`;
      say(d.feedback);
    } catch (e) {
      out.textContent = e.slow ? 'That took too long. Try again.' : (e.message || 'Something went wrong. Try again.');
    } finally { $('#whySend').disabled = false; }
  }

  // ---- hands-on labs -----------------------------------------------------------------------
  // Guess → Test → Explain. Sliders change a 3D rig on the stage, the numbers and a
  // graph update, the student records a few points, then says why it works. Labs
  // are each student's own: they are not shared in a live class.
  const LABS = window.BoardsyLabs || null;
  let LAB = null;   // { lab, vals, stage: 'guess' | 'test' | 'explain', guess, points }
  const labsForTopic = () => (LABS && T.topic ? LABS.forTopic(T.topic) : []);
  function openLabs() {
    if (!LABS) return;
    const fit = labsForTopic().map((l) => l.id);
    const list = LABS.LABS.slice().sort((a, b) => (fit.includes(b.id) ? 1 : 0) - (fit.includes(a.id) ? 1 : 0));
    $('#labList').innerHTML = list.map((l) => `<button type="button" class="th-lab-pick" data-lab="${l.id}"><span class="th-lab-icon" aria-hidden="true">${l.icon}</span><span><b>${esc(l.title)}</b><small>${esc(l.short)}</small>${fit.includes(l.id) ? '<em>Fits this topic</em>' : ''}</span></button>`).join('');
    openSheet('#labSheet');
  }
  function openLab(id) {
    const lab = LABS && LABS.byId(id);
    if (!lab) return;
    if (T.playing) pause();
    hush();
    LAB = { lab, vals: LABS.values(lab, {}), stage: 'guess', guess: null, points: [], fb: null };
    $('#labTitle').textContent = lab.title;
    $('#labPanel').hidden = false;
    $('#app').classList.add('is-lab');
    if (scene3d) { try { scene3d.showLab(id, () => (LAB ? LAB.vals : null)); scene3d.setView('seat', true); } catch (e) { console.warn('[theater] lab', e); } }
    paintLab();
    say(lab.predict.q);
  }
  function closeLab() {
    if (!LAB) return;
    LAB = null;
    hush();
    $('#labPanel').hidden = true;
    $('#app').classList.remove('is-lab');
    if (scene3d) { try { scene3d.hideLab(); scene3d.setView('seat'); } catch (e) { console.warn('[theater] lab', e); } }
    capForStep(); paintControls();
  }
  const labOut = () => LABS.compute(LAB.lab, LAB.vals);
  const unitOf = (u) => (u ? ` ${u}` : '');
  function paintLab() {
    if (!LAB) return;
    const { lab, stage } = LAB;
    $$('#labPanel [data-s]').forEach((li) => li.classList.toggle('is-now', li.dataset.s === stage));
    const body = $('#labBody');
    if (stage === 'guess') {
      body.innerHTML = `<p class="th-lab-q">${esc(lab.predict.q)}</p><div class="th-lab-choices">${lab.predict.choices.map((c, i) => `<button type="button" class="th-choice" data-lguess="${i}"><b>${LETTERS[i]}</b><span>${esc(c)}</span></button>`).join('')}</div><p class="th-lab-tip">Take a guess, then test it.</p>`;
      return;
    }
    if (stage === 'test') {
      const o = labOut();
      body.innerHTML = `<p class="th-lab-tip">${esc(lab.tip)}</p>
        ${lab.vars.map((d) => `<label class="th-lab-var"><span class="th-lab-row"><span>${esc(d.label)}</span><b data-show="${d.k}">${LABS.fmt(LAB.vals[d.k], 1)}${unitOf(d.unit)}</b></span><input type="range" data-var="${d.k}" min="${d.min}" max="${d.max}" step="${d.step}" value="${LAB.vals[d.k]}" aria-label="${esc(d.label)}" /></label>`).join('')}
        <div class="th-lab-out"><span>${esc(lab.out.label)}</span><b id="labOut">${LABS.fmt(o[lab.out.k], lab.out.d)}${unitOf(lab.out.unit)}</b></div>
        ${lab.extra ? `<div class="th-lab-out is-extra"><span>${esc(lab.extra.label)}</span><b id="labExtra">${LABS.fmt(o[lab.extra.k], lab.extra.d)}${unitOf(lab.extra.unit)}</b></div>` : ''}
        <canvas class="th-lab-graph" id="labGraph" width="640" height="300" aria-label="Graph of your results"></canvas>
        <div class="th-lab-btns"><button type="button" class="th-btn th-lab-rec" data-lact="record">📍 Record this point</button><button type="button" class="th-btn th-reveal" data-lact="done"${LAB.points.length < 3 ? ' disabled' : ''}>I'm done testing</button></div>
        <p class="th-lab-count" id="labCount">${LAB.points.length < 3 ? `Record at least 3 points (${LAB.points.length} so far).` : `${LAB.points.length} points recorded.`}</p>
        ${labTable()}`;
      drawLabGraph(false);
      return;
    }
    // Explain: how the guess went, the pattern, then the student's own reason.
    const right = LAB.guess === lab.predict.answer;
    const said = LAB.guess != null ? lab.predict.choices[LAB.guess] : '';
    body.innerHTML = `<p class="th-lab-result ${right ? 'is-good' : 'is-fix'}">${said ? `${right ? '✅ ' : ''}<span>You guessed</span> "${esc(said)}". ` : ''}${esc(lab.found)}</p>
      <canvas class="th-lab-graph" id="labGraph" width="640" height="300" aria-label="Graph of your results and the full pattern"></canvas>
      <form id="labWhyForm" class="th-lab-why"><label for="labWhy"><b>${esc(lab.why)}</b></label><textarea id="labWhy" rows="3" maxlength="400" placeholder="Explain it in your own words"></textarea>
      <button type="submit" class="th-btn th-play" id="labWhySend">Check my reason</button></form>
      <p class="th-why-out" id="labWhyOut" hidden></p>
      <div class="th-lab-btns"><button type="button" class="th-btn" data-lact="again">↺ Test more</button><button type="button" class="th-btn" data-lact="other">🔬 Another lab</button><button type="button" class="th-btn" data-lact="close">Close</button></div>`;
    drawLabGraph(true);
    $('#labWhyForm').addEventListener('submit', (e) => { e.preventDefault(); sendLabWhy(); });
  }
  function labTable() {
    if (!LAB.points.length) return '';
    const { lab } = LAB;
    const cols = lab.vars.map((d) => `${d.label}${d.unit ? ` (${d.unit})` : ''}`).concat(`${lab.out.label}${lab.out.unit ? ` (${lab.out.unit})` : ''}`);
    return `<table class="th-lab-table"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${LAB.points.map((p) => `<tr>${lab.vars.map((d) => `<td>${LABS.fmt(p.vals[d.k], 1)}</td>`).join('')}<td>${LABS.fmt(p.y, lab.out.d)}</td></tr>`).join('')}</tbody></table>`;
  }
  function labInput(e) {
    const r = e.target.closest('[data-var]');
    if (!r || !LAB) return;
    LAB.vals = LABS.values(LAB.lab, Object.assign({}, LAB.vals, { [r.dataset.var]: Number(r.value) }));
    const d = LAB.lab.vars.find((x) => x.k === r.dataset.var);
    const show = $(`[data-show="${r.dataset.var}"]`);
    if (show) show.textContent = `${LABS.fmt(LAB.vals[d.k], 1)}${unitOf(d.unit)}`;
    const o = labOut();
    $('#labOut').textContent = `${LABS.fmt(o[LAB.lab.out.k], LAB.lab.out.d)}${unitOf(LAB.lab.out.unit)}`;
    if (LAB.lab.extra && $('#labExtra')) $('#labExtra').textContent = `${LABS.fmt(o[LAB.lab.extra.k], LAB.lab.extra.d)}${unitOf(LAB.lab.extra.unit)}`;
    drawLabGraph(false);
  }
  function labClick(e) {
    if (!LAB) return;
    const g = e.target.closest('[data-lguess]');
    if (g) {
      LAB.guess = Number(g.dataset.lguess); LAB.stage = 'test'; paintLab();
      say(`${tx(LAB.lab.predict.choices[LAB.guess])}? ${tx("Let's test it.")} ${tx(LAB.lab.tip)}`);
      return;
    }
    const b = e.target.closest('[data-lact]');
    if (!b) return;
    const act = b.dataset.lact;
    if (act === 'record') {
      const y = labOut()[LAB.lab.out.k];
      const key = JSON.stringify(LAB.vals);
      if (!LAB.points.some((p) => p.key === key)) LAB.points.push({ key, x: LAB.vals[LAB.lab.x], y, vals: Object.assign({}, LAB.vals) });
      if (LAB.points.length > 12) LAB.points.shift();
      paintLab();
    } else if (act === 'done') {
      if (LAB.points.length < 3) return;
      LAB.stage = 'explain'; paintLab();
      say(`${tx(LAB.lab.found)} ${tx(LAB.lab.why)}`);
    } else if (act === 'again') { LAB.stage = 'test'; paintLab(); }
    else if (act === 'other') { closeLab(); openLabs(); }
    else if (act === 'close') closeLab();
  }
  async function sendLabWhy() {
    if (!LAB) return;
    const text = $('#labWhy').value.trim();
    const out = $('#labWhyOut');
    out.hidden = false; out.className = 'th-why-out';
    if (text.length < 3) { out.textContent = 'Write a sentence first.'; return; }
    $('#labWhySend').disabled = true;
    out.textContent = `${teacherName()} is reading…`;
    const lab = LAB.lab;
    try {
      const d = await postJson('/api/tutor/why', { labId: lab.id, q: lab.why, right: lab.found, text }, 30000);
      if (!LAB || LAB.lab !== lab) return;
      out.className = `th-why-out ${d.good ? 'is-good' : 'is-fix'}`;
      out.textContent = `${d.good ? '✅' : '💡'} ${d.feedback}`;
      say(d.feedback);
    } catch (e) {
      out.textContent = e.slow ? 'That took too long. Try again.' : (e.message || 'Something went wrong. Try again.');
    } finally { const sb = $('#labWhySend'); if (sb) sb.disabled = false; }
  }
  // The graph: your recorded points, a hollow dot where the sliders are now, and,
  // once you have explained, the full pattern as a dashed line.
  function drawLabGraph(full) {
    const cv = $('#labGraph');
    if (!cv || !LAB || !cv.getContext) return;
    const g = cv.getContext('2d');
    if (!g) return;
    const { lab } = LAB;
    const xd = lab.vars.find((d) => d.k === lab.x);
    const curve = [];
    for (let i = 0; i <= 60; i += 1) {
      const x = xd.min + ((xd.max - xd.min) * i) / 60;
      curve.push([x, LABS.compute(lab, Object.assign({}, LAB.vals, { [lab.x]: x }))[lab.out.k]]);
    }
    const now = [LAB.vals[lab.x], labOut()[lab.out.k]];
    let yMax = Math.max(now[1], ...LAB.points.map((p) => p.y), full ? Math.max(...curve.map((c) => c[1])) : 0);
    if (lab.id === 'titration') yMax = 14;
    yMax = yMax > 0 ? yMax * 1.12 : 1;
    const W = cv.width; const H = cv.height; const L = 64; const B = 44; const R = 16; const Tp = 14;
    const px = (x) => L + ((x - xd.min) / (xd.max - xd.min)) * (W - L - R);
    const py = (y) => H - B - (Math.max(0, y) / yMax) * (H - B - Tp);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#e2e8f0'; g.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) { const y = Tp + ((H - B - Tp) * i) / 4; g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); }
    g.strokeStyle = '#334155'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(L, Tp); g.lineTo(L, H - B); g.lineTo(W - R, H - B); g.stroke();
    g.fillStyle = '#475569'; g.font = '600 20px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillText(`${xd.label}${xd.unit ? ` (${xd.unit})` : ''}`, (L + W - R) / 2, H - B + 14);
    g.fillText(String(xd.min), L, H - B + 14 - 0); g.fillText(String(xd.max), W - R - 10, H - B + 14);
    g.save(); g.translate(18, (Tp + H - B) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle';
    g.fillText(`${lab.out.label}${lab.out.unit ? ` (${lab.out.unit})` : ''}`, 0, 0); g.restore();
    g.textAlign = 'right'; g.textBaseline = 'middle'; g.font = '600 16px Inter, system-ui, sans-serif';
    g.fillText(LABS.fmt(yMax / 1.12, 1), L - 6, py(yMax / 1.12)); g.fillText('0', L - 6, H - B);
    if (full) {
      g.strokeStyle = '#7c3aed'; g.lineWidth = 3; g.setLineDash([10, 8]);
      g.beginPath(); curve.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y)))); g.stroke(); g.setLineDash([]);
    }
    const pts = LAB.points.slice().sort((a, b) => a.x - b.x);
    if (pts.length > 1) { g.strokeStyle = '#2563eb'; g.lineWidth = 2; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(px(p.x), py(p.y)) : g.moveTo(px(p.x), py(p.y)))); g.stroke(); }
    g.fillStyle = '#2563eb';
    pts.forEach((p) => { g.beginPath(); g.arc(px(p.x), py(p.y), 8, 0, Math.PI * 2); g.fill(); });
    if (!full) { g.strokeStyle = '#f97316'; g.lineWidth = 3; g.beginPath(); g.arc(px(now[0]), py(now[1]), 10, 0, Math.PI * 2); g.stroke(); }
  }

  // ---- asking ------------------------------------------------------------------------
  // A student asks out loud (or types). The stage teacher answers, then shows it:
  // a few steps on the whiteboard, each with the 3D model when one fits. Questions
  // can go beyond today's topic, as long as they are about school learning.
  // In a live class the host's answers play for the whole class.
  const ansSteps = () => (T.answer && Array.isArray(T.answer.steps) ? T.answer.steps : []);
  function playAnswer(from) {
    const A = T.answer; if (!A || !A.a) return;
    const seq0 = speakSeq + 1;
    const run = (i) => {
      if (T.answer !== A) return;
      A.step = i;
      drawBoard(); paintControls(); capForAnswer();
      const n = ansSteps().length;
      const line = i < 0 ? A.a : (ansSteps()[i] && ansSteps()[i].say) || '';
      say(line, (seq) => {
        if (T.answer !== A || seq < seq0) return;
        if (i + 1 < n) setTimeout(() => { if (T.answer === A && seq === speakSeq) run(i + 1); }, 500);
        else answerDone(A);
      });
    };
    run(from == null ? -1 : from);
  }
  function capForAnswer() {
    const A = T.answer; if (!A) return;
    const n = ansSteps().length;
    const line = !A.a ? 'Let me think…' : A.step < 0 ? esc(A.a) : esc((ansSteps()[A.step] || {}).say || '');
    const who = A.from ? `${esc(A.from)} asked` : 'You asked';
    const where = A.a && n && A.step >= 0 ? ` <span class="th-q" style="display:inline;margin:0">(${A.step + 1} of ${n})</span>` : '';
    setCap(`<span class="th-q">${who}: ${esc(A.q)}</span>${line}${where}`);
  }
  function answerDone(A) {
    if (T.answer !== A) return;
    A.done = true;
    paintControls();
    const back = isStudent() ? '' : ' Press ▶ to go back to the lesson.';
    setCap(`<span class="th-q">${A.from ? `${esc(A.from)} asked` : 'You asked'}: ${esc(A.q)}</span>Ask me another question about it, or anything else in ${esc(subjectWord())}.${back}`);
    // Keep the conversation going: listen for the next question.
    if (A.mine && talk.keep && talk.voice && !isHost()) setTimeout(() => { if (T.answer === A && !talk.open) openTalk(true); }, 700);
  }
  function subjectWord() {
    const t = T.topic || {};
    const S = window.BoardsySubjects;
    return (S && t.subject ? S.label(t.subject) : 'this subject').toLowerCase();
  }
  async function askAthena(q, from) {
    if (!T.topic) return;
    const wasPlaying = T.playing;
    T.playing = false; hush();
    const A = { q, a: null, steps: [], step: -1, mine: !from, from: from || '' };
    T.answer = A;
    drawBoard(); paintControls(); capForAnswer();
    if (wasPlaying) share();
    try {
      const beat = T.step >= 0 && T.step < nBeats() ? T.lesson.beats[T.step].say : '';
      const d = await postJson('/api/tutor/ask', { topicId: T.topic.id, question: q, beat, demo: true });
      if (T.answer !== A) return;
      A.a = d.answer || ''; A.about = d.about || ''; A.steps = Array.isArray(d.steps) ? d.steps : [];
      // The whole class sees and hears the answer.
      if (isHost()) send({ type: 'answer', q, a: A.a, about: A.about, steps: A.steps, from: A.from });
      playAnswer(-1);
    } catch (e) {
      if (T.answer !== A) return;
      A.a = e.message; A.done = true; A.failed = true;
      drawBoard(); capForAnswer(); paintControls();
    }
  }
  // An answer the host's teacher gave, played on a student's device.
  function showSharedAnswer(m) {
    if (!T.topic) return;
    T.playing = false; hush();
    T.answer = { q: String(m.q || ''), a: String(m.a || ''), about: String(m.about || ''), steps: Array.isArray(m.steps) ? m.steps.slice(0, 5) : [], step: -1, from: m.from ? String(m.from) : 'A classmate', shared: true };
    playAnswer(-1);
  }
  // The real teacher's own words to a student (or the class), spoken by the stage teacher.
  function showReply(m) {
    const text = String(m.text || '').slice(0, 400);
    if (!text) return;
    toast(`Your teacher: ${text}`, 8000);
    setCap(`<span class="th-q">Your teacher says</span>${esc(text)}`);
    say(text, () => { if (talk.keep && talk.voice) setTimeout(() => { if (!talk.open) openTalk(true); }, 600); });
  }

  // ---- 3D -------------------------------------------------------------------------------
  function hasGL() {
    try {
      const c = document.createElement('canvas');
      const gl = window.THREE && window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'));
      // Give the test context back: phones allow only a few at a time.
      if (gl) { try { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (_) {} }
      return Boolean(gl);
    } catch (_) { return false; }
  }

  let scene3d = null;

  function build3D() {
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const canvas = $('#scene');
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'low-power' }); }
    catch (e) { renderer = new THREE.WebGLRenderer({ canvas }); }   // try once more with the plainest settings
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a0f33);
    scene.fog = new THREE.Fog(0x1a0f33, 34, 80);
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 200);
    const mat = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const box = (w, h, d, c, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? mat(c) : c); m.position.set(x, y, z); (parent || scene).add(m); return m; };

    scene.add(new THREE.HemisphereLight(0xfff7ed, 0x2a1638, 0.62));
    const sun = new THREE.DirectionalLight(0xffffff, 0.35); sun.position.set(-4, 12, 10); scene.add(sun);
    const spot = new THREE.SpotLight(0xfff1d6, 1.15, 60, 0.62, 0.55, 1);
    spot.position.set(0, 16, 8); spot.target.position.set(0, 3.5, -5);
    scene.add(spot, spot.target);
    // A cool light from behind the stage outlines the people against the dark room.
    const rim = new THREE.DirectionalLight(0xbfd7ff, 0.45); rim.position.set(4, 9, -14); scene.add(rim);
    // A warm light from the seats lights the faces of the people on stage.
    const key = new THREE.DirectionalLight(0xfff0dc, 0.9); key.position.set(2, 6, 14); scene.add(key);
    // Soft shadows under the people and the model, on computers only (phones stay fast).
    const shadows = !touch && !!renderer.shadowMap;
    if (shadows) {
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.camera.near = 6; spot.shadow.camera.far = 40; spot.shadow.bias = -0.0006;
    }

    // ---- the theater ----
    const theater = new THREE.Group(); scene.add(theater);
    // A canvas texture, drawn in code (our own, nothing to download).
    const paintTex = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g2 = c.getContext('2d'); if (g2) paint(g2, w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    // A classic theater carpet: deep red with a small gold diamond pattern.
    const carpetTex = paintTex(128, 128, (c, w, h) => {
      c.fillStyle = '#5a1a2c'; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 2);
      c.strokeStyle = 'rgba(231,184,92,0.55)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(w / 2, 10); c.lineTo(w - 10, h / 2); c.lineTo(w / 2, h - 10); c.lineTo(10, h / 2); c.closePath(); c.stroke();
      c.fillStyle = 'rgba(231,184,92,0.7)'; c.beginPath(); c.arc(w / 2, h / 2, 6, 0, Math.PI * 2); c.fill();
      [[0, 0], [w, 0], [0, h], [w, h]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill(); });
    });
    carpetTex.repeat.set(24, 24);
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ map: carpetTex }));
    carpet.rotation.x = -Math.PI / 2; theater.add(carpet);
    box(20, 1.2, 7.4, 0x2e1a4f, 0, 0.6, -4.6, theater);                  // stage
    box(20.2, 0.12, 0.3, 0xf59e0b, 0, 1.2, -0.95, theater);              // stage edge
    box(44, 18, 0.5, 0x22124a, 0, 9, -8.6, theater);                     // back wall
    // Side walls: warm wood below, soft fabric panels with gold trim above.
    const wallTex = paintTex(512, 256, (c, w, h) => {
      const g2 = c.createLinearGradient(0, 0, 0, h);
      g2.addColorStop(0, '#3b1f5c'); g2.addColorStop(1, '#4a2470');
      c.fillStyle = g2; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i += 1) {                                   // fabric panels
        const x = i * 128 + 14; const pw = 100; const y = 18; const ph = h * 0.66 - 30;
        const pg = c.createLinearGradient(x, 0, x + pw, 0);
        pg.addColorStop(0, '#6b3a8f'); pg.addColorStop(0.5, '#7d48a3'); pg.addColorStop(1, '#6b3a8f');
        c.fillStyle = pg; c.fillRect(x, y, pw, ph);
        c.fillStyle = 'rgba(255,255,255,0.05)'; for (let yy = y; yy < y + ph; yy += 6) c.fillRect(x, yy, pw, 2);
        c.strokeStyle = '#d9a441'; c.lineWidth = 3; c.strokeRect(x, y, pw, ph);
      }
      const wy = h * 0.66;                                               // wood wainscot
      c.fillStyle = '#6b3a24'; c.fillRect(0, wy, w, h - wy);
      for (let x = 0; x < w; x += 32) { c.fillStyle = (x / 32) % 2 ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,180,0.06)'; c.fillRect(x, wy, 32, h - wy); }
      c.fillStyle = '#d9a441'; c.fillRect(0, wy - 4, w, 6);              // gold rail
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, h - 10, w, 10);
    });
    wallTex.repeat.set(2.2, 1);
    const wallMat = new THREE.MeshLambertMaterial({ map: wallTex });
    const haloTex = paintTex(64, 64, (c) => { const r = c.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,214,150,0.9)'); r.addColorStop(1, 'rgba(255,214,150,0)'); c.fillStyle = r; c.fillRect(0, 0, 64, 64); });
    const haloMat = new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    // The back wall behind the last row, with a glowing exit sign over the aisle.
    box(30, 18, 0.5, wallMat, 0, 9, 19.5, theater);
    const exitTex = paintTex(128, 48, (c, w, h) => { c.fillStyle = '#065f46'; c.fillRect(0, 0, w, h); c.fillStyle = '#6ee7b7'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EXIT', w / 2, h / 2 + 1); });
    exitTex.wrapS = exitTex.wrapT = THREE.ClampToEdgeWrapping;
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.52), new THREE.MeshBasicMaterial({ map: exitTex }));
    exitSign.rotation.y = Math.PI; exitSign.position.set(0, 8.2, 19.2); theater.add(exitSign);
    [-1, 1].forEach((s) => {
      box(0.5, 18, 34, wallMat, 15 * s, 9, 8, theater);                  // side walls
      box(1.4, 12, 1, 0x4c1d95, 10.6 * s, 6, -1, theater);               // proscenium
      // Glowing wall lamps along each side.
      for (let z = 2.5; z <= 17; z += 4.8) {
        box(0.12, 0.7, 0.5, 0xd9a441, 14.68 * s, 5.4, z, theater);
        const glowLamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
        glowLamp.scale.set(0.5, 1.2, 1); glowLamp.position.set(14.55 * s, 5.85, z); theater.add(glowLamp);
        const halo = new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), haloMat);
        halo.rotation.y = -s * Math.PI / 2; halo.position.set(14.72 * s, 5.9, z); theater.add(halo);
      }
    });
    // A little warm light over the seats, so the room isn't lost in the dark.
    const houseLight = new THREE.PointLight(0xffc98a, 0.55, 30, 1.6); houseLight.position.set(0, 9, 12); scene.add(houseLight);
    box(22.6, 1.6, 1, 0x4c1d95, 0, 12.4, -1, theater);
    // Curtains: a stripe texture gives them folds.
    const cc = document.createElement('canvas'); cc.width = 256; cc.height = 4;
    const cg = cc.getContext('2d');
    const grad = cg.createLinearGradient(0, 0, 32, 0);
    grad.addColorStop(0, '#2e1065'); grad.addColorStop(0.5, '#7c3aed'); grad.addColorStop(1, '#2e1065');
    cg.fillStyle = grad;
    for (let x = 0; x < 256; x += 32) { cg.save(); cg.translate(x, 0); cg.fillRect(0, 0, 32, 4); cg.restore(); }
    const ctex = new THREE.CanvasTexture(cc); ctex.wrapS = THREE.RepeatWrapping;
    const curtainMat = (rep) => { const t = ctex.clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping; t.repeat.set(rep, 1); return new THREE.MeshLambertMaterial({ map: t }); };
    [-1, 1].forEach((s) => box(2.6, 11.4, 0.3, curtainMat(1.2), 8.7 * s, 6.3, -1.4, theater));
    box(19, 1.8, 0.3, curtainMat(8), 0, 11, -1.5, theater);
    // ---- the show: a starry backdrop, stage lights, a wooden stage floor, marquee bulbs ----
    const DECOR = window.BoardsyDecor || null;
    const decorTicks = [];
    if (DECOR) {
      const sky = new THREE.Mesh(new THREE.PlaneGeometry(30, 15), new THREE.MeshBasicMaterial({ map: DECOR.starBackdrop(THREE) }));
      sky.position.set(0, 8.6, -8.33); theater.add(sky);
      const stars = DECOR.sparkles(THREE, 70, { x0: -14, x1: 14, y0: 2.5, y1: 16, z0: -8.2, z1: -7.8, size: 0.32 }, 0xffffff);
      theater.add(stars); decorTicks.push(stars.userData.tick);
      // Warm planks on the stage, with a soft shine.
      const planks = DECOR.canvasTex(THREE, 256, 256, (c, w, h) => {
        for (let y = 0; y < 8; y += 1) {
          const v = (y * 37) % 5;
          c.fillStyle = `rgb(${150 + v * 6},${96 + v * 4},${52 + v * 3})`; c.fillRect(0, y * 32, w, 32);
          c.fillStyle = 'rgba(60,30,10,0.35)'; c.fillRect(0, y * 32, w, 2);
          c.fillRect(((y * 97) % 200) + 20, y * 32, 2, 32);
          c.strokeStyle = 'rgba(255,230,190,0.12)'; c.beginPath(); c.moveTo(0, y * 32 + 12 + v); c.bezierCurveTo(80, y * 32 + 4, 160, y * 32 + 24, w, y * 32 + 10); c.stroke();
        }
      });
      planks.wrapS = planks.wrapT = THREE.RepeatWrapping; planks.repeat.set(1, 6); planks.rotation = Math.PI / 2;
      const deck = new THREE.Mesh(new THREE.PlaneGeometry(20, 7.4), new THREE.MeshPhongMaterial({ map: planks, specular: 0x553311, shininess: 40 }));
      deck.rotation.x = -Math.PI / 2; deck.position.set(0, 1.206, -4.6); theater.add(deck);
      // Steps down from the middle of the stage.
      box(7, 0.8, 0.45, 0x3b2266, 0, 0.4, -0.68, theater); box(7, 0.4, 0.45, 0x4c2a80, 0, 0.2, -0.22, theater);
      // A row of stage lights on a bar, each throwing a soft beam.
      box(15, 0.12, 0.12, 0x1f1b2e, 0, 9.0, -3.0, theater);
      const beamCols = [0xfff1c1, 0xf5d0fe, 0xbae6fd, 0xfff1c1];
      [-6, -2, 2, 6].forEach((x, i) => {
        const can = box(0.5, 0.55, 0.5, 0x1f1b2e, x, 8.7, -3.0, theater); can.rotation.x = 0.35;
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.2, 18), new THREE.MeshBasicMaterial({ color: 0xfffbeb }));
        lens.rotation.x = -Math.PI / 2 + 0.35; lens.position.set(x, 8.42, -2.9); theater.add(lens);
        const beam = new THREE.Mesh(new THREE.ConeGeometry(1.7, 7.4, 28, 1, true), new THREE.MeshBasicMaterial({ color: beamCols[i], transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.set(x, 4.85, -3.6); beam.rotation.x = 0.12; theater.add(beam);
        decorTicks.push((t) => { beam.material.opacity = 0.06 + Math.sin(t * 0.7 + i) * 0.02; });
        const pool = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32), new THREE.MeshBasicMaterial({ color: beamCols[i], transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false }));
        pool.rotation.x = -Math.PI / 2; pool.position.set(x, 1.215, -4.4); theater.add(pool);
      });
      // Marquee bulbs round the stage opening, chasing slowly, and lights along the stage edge.
      const spots = [];
      [-1, 1].forEach((sd) => { for (let y = 0.6; y < 11.6; y += 0.62) spots.push([sd * 10.6, y, -0.46]); });
      for (let x = -10.6; x <= 10.6; x += 0.7) spots.push([x, 11.75, -0.46]);
      for (let x = -9.6; x <= 9.6; x += 0.8) spots.push([x, 0.95, -0.86]);
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), spots.length);
      const m4b = new THREE.Matrix4(); const cb = new THREE.Color();
      spots.forEach((q, i) => { m4b.makeTranslation(q[0], q[1], q[2]); bulbs.setMatrixAt(i, m4b); bulbs.setColorAt(i, cb.setHex(0xffd98a)); });
      theater.add(bulbs);
      decorTicks.push((t) => {
        if (!bulbs.instanceColor) return;
        for (let i = 0; i < spots.length; i += 1) {
          const on = (Math.floor(t * 3) + i) % 4 === 0;
          const edge = spots[i][2] < -0.8;
          if (edge) cb.setHSL((t * 0.05 + i * 0.07) % 1, 0.8, 0.65); else cb.setHex(on ? 0xfff7d6 : 0xd9a441);
          bulbs.setColorAt(i, cb);
        }
        bulbs.instanceColor.needsUpdate = true;
      });
      // Big plants in purple pots at the front corners of the stage.
      [-1, 1].forEach((sd, i) => {
        const pl = DECOR.plant(THREE, i ? 0 : 3); pl.scale.setScalar(1.45); pl.position.set(sd * 7.6, 1.2, -1.15);
        pl.children[0].material.color.setHex(0x6d28d9); pl.children[1].material.color.setHex(0x8b5cf6);
        theater.add(pl);
      });
      const dust = DECOR.sparkles(THREE, 60, { x0: -9, x1: 9, y0: 2, y1: 9, z0: -6, z1: -1.5, size: 0.14 });
      theater.add(dust); decorTicks.push(dust.userData.tick);
    } else {
      // Light beams from above, for the feel of a show.
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff1c1, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      [[-5.6, -3.4], [0, -5.4], [5.8, -3.4]].forEach(([x, z]) => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(2.1, 11, 24, 1, true), beamMat);
        cone.position.set(x, 6.7, z); theater.add(cone);
      });
    }

    // Rows of seats, rising toward the back, with an aisle down the middle.
    const ROW_Z = (r) => 3 + r * 1.7;
    const ROW_Y = (r) => r * 0.42;
    const SEATS = [];
    const ROWS = 8;
    for (let r = 0; r < ROWS; r += 1) {
      const h = ROW_Y(r) + 0.01;
      box(28, h, 1.7, 0x3a1424, 0, h / 2, ROW_Z(r), theater);
      // A soft step light along the front of each row.
      if (r) box(27.6, 0.05, 0.05, new THREE.MeshBasicMaterial({ color: 0xffb35c }), 0, h - 0.04, ROW_Z(r) - 0.86, theater);
      for (let c = 0; c < 16; c += 1) {
        const x = (c < 8 ? -1 : 1) * (1.6 + (c % 8) * 1.45);
        SEATS.push({ x, y: ROW_Y(r), z: ROW_Z(r), r });
      }
    }
    // Fill from the front and the middle first.
    SEATS.sort((a, b) => a.r - b.r || Math.abs(a.x) - Math.abs(b.x) || a.x - b.x);
    // Red velvet, with a soft sheen and stitched channels on the back.
    const velvet = paintTex(64, 128, (c, w, h) => {
      const g2 = c.createLinearGradient(0, 0, w, 0);
      g2.addColorStop(0, '#8f1d33'); g2.addColorStop(0.5, '#c8304a'); g2.addColorStop(1, '#8f1d33');
      c.fillStyle = g2; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(60,0,10,0.35)'; [w / 3, (2 * w) / 3].forEach((x) => c.fillRect(x - 1, 8, 2, h - 16));
      const top = c.createLinearGradient(0, 0, 0, h); top.addColorStop(0, 'rgba(255,255,255,0.12)'); top.addColorStop(1, 'rgba(0,0,0,0.15)');
      c.fillStyle = top; c.fillRect(0, 0, w, h);
    });
    const velvetMat = new THREE.MeshLambertMaterial({ map: velvet });
    const cushionMat = mat(0xb02a42);
    const seatCount = SEATS.length;
    const chairParts = [
      // [geometry, material, x, y, z, rotX]
      [new THREE.BoxGeometry(1.12, 0.2, 0.9), cushionMat, 0, 0.55, -0.02, 0],                     // seat cushion
      [new THREE.CylinderGeometry(0.1, 0.1, 1.12, 12), cushionMat, 0, 0.55, -0.47, 0, true],       // rounded front edge
      [new THREE.BoxGeometry(1.12, 0.95, 0.22), velvetMat, 0, 1.08, 0.46, 0.12],                  // backrest
      [new THREE.CylinderGeometry(0.11, 0.11, 1.12, 12), velvetMat, 0, 1.56, 0.52, 0, true],       // rounded top of the back
      [new THREE.BoxGeometry(1.16, 0.06, 0.06), mat(0xd9a441), 0, 1.68, 0.52, 0],                  // gold trim on top
      [new THREE.BoxGeometry(0.14, 0.12, 0.95), mat(0x2b1a14), -0.64, 0.8, 0.0, 0],                // armrest
      [new THREE.BoxGeometry(0.1, 0.42, 0.7), mat(0x3d2418), -0.64, 0.55, 0.05, 0],                // arm side
      [new THREE.BoxGeometry(0.9, 0.36, 0.7), mat(0x241214), 0, 0.27, 0.05, 0],                    // base
    ];
    const m4 = new THREE.Matrix4(); const rot = new THREE.Matrix4(); const off = new THREE.Matrix4();
    chairParts.forEach(([geo, material, x, y, z, rx, sideways]) => {
      if (sideways) geo.rotateZ(Math.PI / 2);
      const im = new THREE.InstancedMesh(geo, material, seatCount);
      SEATS.forEach((st, i) => {
        m4.makeTranslation(st.x + x, st.y + y, st.z + z);
        if (rx) { rot.makeRotationX(rx); m4.multiply(rot); }
        im.setMatrixAt(i, m4);
      });
      theater.add(im);
    });
    // Each seat has an arm on its left, so the seat at the right end of each block gets one more.
    const endArms = SEATS.filter((st) => Math.abs(st.x + 1.6) < 0.01 || Math.abs(st.x - (1.6 + 7 * 1.45)) < 0.01);
    const endArm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.12, 0.95), mat(0x2b1a14), endArms.length);
    endArms.forEach((st, i) => { off.makeTranslation(st.x + 0.64, st.y + 0.8, st.z); endArm.setMatrixAt(i, off); });
    theater.add(endArm);

    // ---- the classroom ----
    const classroom = new THREE.Group(); classroom.visible = false; scene.add(classroom);
    const wood = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), mat(0xd8b98a));
    wood.rotation.x = -Math.PI / 2; classroom.add(wood);
    box(30, 9, 0.4, 0xeef2f8, 0, 4.5, -8.6, classroom);
    [-1, 1].forEach((s) => box(0.4, 9, 26, 0xdde6f2, 12 * s, 4.5, 3.5, classroom));
    box(0.1, 3, 6, new THREE.MeshBasicMaterial({ color: 0xbfe3ff }), -11.75, 4.4, 2, classroom);   // a window
    box(30, 0.5, 26, 0xf8fafc, 0, 9, 3.5, classroom);                                              // ceiling
    const DESKS = [];
    for (let r = 0; r < 4; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        const x = (c - 2.5) * 2.6; const z = 1.6 + r * 2.4;
        box(1.7, 0.1, 1.0, 0xc08a4b, x, 1.05, z - 0.5, classroom);
        box(0.12, 1.0, 0.12, 0x475569, x, 0.5, z - 0.5, classroom);
        box(0.8, 0.12, 0.8, 0x2563eb, x, 0.62, z + 0.45, classroom);
        box(0.8, 0.8, 0.1, 0x2563eb, x, 1.0, z + 0.85, classroom);
        DESKS.push({ x, y: 0.05, z: z + 0.45, r });
      }
    }
    DESKS.sort((a, b) => a.r - b.r || Math.abs(a.x) - Math.abs(b.x));
    box(13, 0.3, 5.6, 0xa16207, 0, 0.15, -5.7, classroom);                 // the teacher's platform
    if (DECOR) [-1, 1].forEach((sd, i) => { const pl = DECOR.plant(THREE, i + 1); pl.scale.setScalar(1.6); pl.position.set(sd * 10.8, 0, -7.6); classroom.add(pl); });

    // The floors, stage and platform catch the shadows.
    if (shadows) [theater, classroom].forEach((g) => g.children.forEach((m) => { if (m.isMesh && !m.isInstancedMesh) m.receiveShadow = true; }));

    // ---- the stage: board, Athena, the topic model. Shared by both rooms. ----
    const anchor = new THREE.Group(); scene.add(anchor);
    boardTex = new THREE.CanvasTexture(board);
    boardTex.anisotropy = renderer.capabilities.getMaxAnisotropy ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    const BOARD_W = 10; const BOARD_H = 5;
    const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, BOARD_H), new THREE.MeshBasicMaterial({ map: boardTex }));
    boardMesh.position.set(0, 4.6, -6.6);
    box(BOARD_W + 0.5, BOARD_H + 0.5, 0.2, 0x6b3f1d, 0, 4.6, -6.75, anchor);              // board frame
    box(BOARD_W * 0.7, 0.14, 0.4, 0x6b3f1d, 0, 4.6 - BOARD_H / 2 - 0.3, -6.5, anchor);           // pen tray
    anchor.add(boardMesh);

    // The teacher stands on the stage (its top is at 1.2), left of the board.
    const TEACHER_HOME = new THREE.Vector3(-5.8, 1.2, -3.8);
    // While a scene plays on center stage, the teacher steps to the front to present it.
    const TEACHER_SHOW = new THREE.Vector3(-3.4, 1.2, -1.55);
    const TEACHER_LAB = new THREE.Vector3(-4.5, 1.2, -2.3);   // a step further aside, so the lab's panel and rig both have room
    const teacherGoal = TEACHER_HOME.clone();
    // While she explains at the side of the board, a teacher who can walk paces between
    // her spot and a second one a little nearer the class, now and then.
    const TEACHER_PACE = new THREE.Vector3(-4.4, 1.2, -2.9);
    let paceAt = 0; let pacing = false; let front = false;
    const boardAim = new THREE.Vector3(); const walkTo = new THREE.Vector3();
    let teacher = null;
    function makeTeacher(id) {
      if (AV) return AV.build(THREE, mat, id, makeOwl);
      const o = makeOwl(THREE, mat); const g = new THREE.Group(); o.position.y = 1.4 / 3.2; g.add(o);
      return { group: g, scale: 3.2, update() {} };
    }
    function setAvatar(id) {
      let next;
      try { next = makeTeacher(id); } catch (e) { console.error('[theater] teacher', e); return; }
      if (teacher) anchor.remove(teacher.group);
      teacher = next;
      teacher.group.scale.setScalar(teacher.scale || 1);
      teacher.group.position.copy(teacherGoal);
      anchor.add(teacher.group);
    }
    setAvatar(curAv().avatar);

    let pedestal;
    if (DECOR) {
      pedestal = DECOR.pedestal(THREE, 0.95); pedestal.scale.setScalar(1.2); pedestal.position.set(6.0, 1.2, -3.2);
      decorTicks.push(pedestal.userData.tick);
    } else {
      pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 1.3, 28), mat(0xe2e8f0));
      pedestal.position.set(6.0, 1.85, -3.2); pedestal.receiveShadow = shadows;
    }
    anchor.add(pedestal);
    // The stage dresses for the subject: a telescope and planets in bubbles for space
    // and forces, a microscope and leaves for living things, bubbling flasks for
    // chemistry, a pile of books and maths symbols for maths.
    const themes = {}; let themeNow = '';
    const themeTicks = [];
    function setTheme(name) {
      if (!DECOR || name === themeNow) return;
      if (themes[themeNow]) themes[themeNow].visible = false;
      themeNow = name;
      if (!themes[name]) {
        const g = new THREE.Group();
        const prop = name === 'space' ? DECOR.telescope(THREE) : name === 'life' ? DECOR.microscope(THREE) : name === 'lab' ? DECOR.labSet(THREE) : DECOR.bookStack(THREE);
        prop.scale.multiplyScalar(1.35); prop.position.set(-8.0, 1.2, -3.0); prop.rotation.y = name === 'space' ? -0.5 : 0.5;
        g.add(prop);
        const ticks = [];
        if (prop.userData.tick) ticks.push(prop.userData.tick);
        const kinds = DECOR.THEMES[name].kinds;
        [[-8.6, 8.2, -4.6, 0.6], [8.9, 7.6, -4.4, 0.55], [-3.6, 8.3, -6.0, 0.45], [3.4, 8.5, -6.0, 0.5], [-9.4, 5.6, -5.4, 0.45], [9.6, 5.4, -5.6, 0.5]].forEach(([x, y, z, r], i) => {
          const b = DECOR.bubble(THREE, kinds[i % kinds.length], r); b.position.set(x, y, z); g.add(b); ticks.push(b.userData.tick);
        });
        g.userData.ticks = ticks;
        themes[name] = g; anchor.add(g);
      }
      themes[name].visible = true;
      themeTicks.length = 0; themes[name].userData.ticks.forEach((f) => themeTicks.push(f));
    }
    const propHolder = new THREE.Group(); propHolder.position.set(6.0, 3.5, -3.2); anchor.add(propHolder);
    let prop = null;

    let propKey = '';
    function showProp(build, key) {
      // The model is a nice extra: if one can't be built, the lesson goes on without it.
      try {
        if (prop) { propHolder.remove(prop.group); prop = null; }
        prop = build();
        prop.base = prop.group.scale.x; prop.grow = 0;
        // Its size, so that on center stage it can be made big and stood on the floor.
        prop.box = measureProp(prop);
        prop.group.scale.setScalar(prop.base * 0.3);
        propHolder.add(prop.group);
        propKey = key;
      } catch (e) { prop = null; propKey = ''; console.warn('[theater] model', e); }
    }
    // The model follows the lesson: each step brings the model for what it says.
    // Nothing here may stop the lesson: a stage piece that fails to build is skipped.
    let labOn = false;
    // ---- science on center stage ----
    // A science step's model, or an open lab's rig, leaves the pedestal for the middle
    // of the stage and grows to fill it, while the teacher steps forward to present it.
    const SCIENCE = new Set(['atom', 'molecule', 'cell', 'photosynthesis', 'watercycle', 'space', 'gravity', 'rocket', 'circular', 'forces', 'circuit', 'wave', 'matter', 'chain', 'population', 'punnett', 'dna', 'magnet', 'earthlayers', 'energy', 'plant', 'organ']);
    const PROP_HOME = propHolder.position.clone();
    const propGoal = { pos: PROP_HOME.clone(), scale: 1 };
    let bigProp = false;
    const centerSpot = new THREE.Group();
    {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.16, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2;
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.5, 2.62, 64), new THREE.MeshBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      centerSpot.add(disc, ring); centerSpot.position.set(0, 1.215, -3.9); centerSpot.scale.set(1, 1, 0.62); centerSpot.visible = false;
      anchor.add(centerSpot);
    }
    // The size of a model's solid parts, in its own space (word labels left out).
    const mInv = new THREE.Matrix4(); const mRel = new THREE.Matrix4(); const bAll = new THREE.Box3(); const bOne = new THREE.Box3();
    function measureProp(p) {
      try {
        p.group.updateMatrixWorld(true);
        mInv.copy(p.group.matrixWorld).invert();
        bAll.makeEmpty();
        p.group.traverse((o) => {
          if (o.isSprite || !o.geometry || !o.visible) return;
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          if (!o.geometry.boundingBox) return;
          mRel.multiplyMatrices(mInv, o.matrixWorld);
          bOne.copy(o.geometry.boundingBox).applyMatrix4(mRel); bAll.union(bOne);
        });
        if (bAll.isEmpty() || !Number.isFinite(bAll.min.y)) return null;
        const k = p.base || 1;
        return { minY: bAll.min.y * k, h: (bAll.max.y - bAll.min.y) * k, w: Math.max(bAll.max.x - bAll.min.x, bAll.max.z - bAll.min.z) * k, cx: ((bAll.min.x + bAll.max.x) / 2) * k };
      } catch (_) { return null; }
    }
    let measuredAt = 0;
    function placeProp() {
      if (!bigProp || !prop) { propGoal.pos.copy(PROP_HOME); propGoal.scale = 1; return; }
      // A model still loading its parts gets a usual size until they arrive.
      const b = prop.box || { minY: -0.9, h: 1.8, w: 1.2, cx: 0 };
      const k = labOn ? Math.max(1.4, Math.min(3.4, 2.8 / Math.max(0.3, b.h), 5.6 / Math.max(0.3, b.w)))
        : Math.max(1.2, Math.min(4.5, 3.4 / Math.max(0.3, b.h), 5.6 / Math.max(0.3, b.w)));
      const x = labOn ? -1.3 : 0.5;
      propGoal.scale = k;
      propGoal.pos.set(x - b.cx * k, 1.35 - b.minY * k, -3.9);
    }
    // ---- scenes acted out on center stage (stage-shows.js) ----
    const SH = window.BoardsyShows || null;
    let show = null; let showKey = ''; let showRise = 1;
    const showAim = new THREE.Vector3();
    function disposeShow(o) {
      o.group.traverse((m) => {
        if (m.geometry) m.geometry.dispose();
        const ms = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
        ms.forEach((x) => { if (x.map) x.map.dispose(); x.dispose(); });
      });
    }
    function stepShow() {
      const want = labOn ? null : showNow();
      const key = want ? `${want.id}|${JSON.stringify(want.opts)}` : '';
      if (key === showKey) return;
      showKey = key;
      if (show) { anchor.remove(show.group); try { disposeShow(show); } catch (_) {} show = null; }
      if (want) {
        try {
          show = SH.build(THREE, want.id, Object.assign({ on: showSound }, want.opts));
          if (show) { anchor.add(show.group); showRise = 0; show.group.position.y = -2.2; }
        } catch (e) { show = null; console.warn('[theater] scene', e); }
      }
      // The scene takes the place of the small model on the pedestal.
      propHolder.visible = !show;
      stageMode();
    }
    // Who stands where: a scene or a big model brings the teacher forward.
    function stageMode() {
      const spec = labOn ? null : modelNow();
      bigProp = !show && (labOn || Boolean(spec && SCIENCE.has(spec.type)));
      placeProp();
      centerSpot.visible = bigProp;
      front = Boolean(show || bigProp);
      const was = teacherGoal.x;
      pacing = false; paceAt = 0;
      teacherGoal.copy(front ? (labOn ? TEACHER_LAB : TEACHER_SHOW) : TEACHER_HOME);
      if (show) showAim.set(show.center[0] - TEACHER_SHOW.x, show.center[1] - TEACHER_SHOW.y - 1.4, show.center[2] - TEACHER_SHOW.z);
      else if (bigProp) showAim.set(propGoal.pos.x - teacherGoal.x, 2.6 - teacherGoal.y - 1.4, -3.9 - teacherGoal.z);
      // (The camera isn't set up yet on the very first call.)
      try { if (view === 'seat' && (was !== teacherGoal.x || front)) setView('seat'); } catch (_) {}
    }
    function stepModel() {
      try { stepShow(); } catch (e) { console.warn('[theater] scene', e); }
      if (labOn) { stageMode(); return; }
      const spec = modelNow();
      if (spec && DECOR) { try { setTheme(DECOR.themeOf(spec.type)); } catch (e) { console.warn('[theater] stage', e); } }
      if (!spec || spec.key === propKey) { stageMode(); return; }
      if (spec.type === 'organ' && prop && prop.organ === spec.organ && prop.setFocus) { prop.setFocus(spec.focus); propKey = spec.key; stageMode(); return; }
      showProp(() => buildModel(THREE, mat, spec), spec.key);
      stageMode();
    }
    const setProp = stepModel;
    stepModel();
    // A hands-on lab takes the pedestal while it is open; the lesson's model comes back after.
    function showLab(id, getVals) {
      const Labs = window.BoardsyLabs;
      if (!Labs) return;
      labOn = true;
      showProp(() => {
        const r = Labs.rig(THREE, id);
        if (!r) throw new Error(`no rig for ${id}`);
        // Stand it on the pedestal, whatever its shape.
        const box = new THREE.Box3().setFromObject(r.group);
        const root = new THREE.Group(); r.group.position.y = -0.9 - (Number.isFinite(box.min.y) ? box.min.y : -1); root.add(r.group);
        return { group: root, sway: false, update(t, dt) { const v = getVals(); if (v) r.update(v, Math.min(0.05, dt)); } };
      }, `lab:${id}`);
      stageMode();
    }
    function hideLab() { labOn = false; propKey = ''; stepModel(); }

    // Classmates: in a live class these are the students who joined; on your own,
    // a few to keep you company.
    // Seats for those few: off to the sides or further back, never right in front of you.
    const SOLO = SEATS.map((s, i) => ({ s, i })).filter(({ s }) => s.r >= 3 || Math.abs(s.x) > 4).filter((_, k) => k % 5 === 1).map(({ i }) => i).slice(0, 12);
    const KID_COLORS = [0x2563eb, 0xf59e0b, 0x16a34a, 0xdb2777, 0x7c3aed, 0x0d9488, 0xea580c, 0x0284c7];
    const SKIN = [0xf1c9a5, 0xd9a066, 0x8d5524, 0xe0ac69, 0xc68642, 0xffdbac];
    const kids = new THREE.Group(); scene.add(kids);
    function makeKid(i) {
      if (AV && AV.buildKid) {
        try {
          // Lifelike children for the nearest few; the rest stay light drawn ones.
          const lifelike = AV.buildKidLive && kids.children.length < (touch ? 6 : 12);
          // In a live class each student shows in the look they picked.
          const look = live && live.looks ? live.looks[i] : '';
          // Classmates look the age of the class on stage.
          const grade = (T.topic && T.topic.grade) || Number(profile.grade) || null;
          const kd = lifelike ? AV.buildKidLive(THREE, i, look, grade) : AV.buildKid(THREE, i);
          kd.rotation.y = Math.PI; const k = new THREE.Group(); k.add(kd); k.userData.inner = kd; return k;
        } catch (e) { console.error('[theater] kid', e); }
      }
      const k = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.8, 12), mat(KID_COLORS[i % KID_COLORS.length]));
      body.position.y = 0.4;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), mat(SKIN[(i * 7) % SKIN.length]));
      head.position.y = 1.02;
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat([0x1f2937, 0x78350f, 0xfbbf24, 0x111827][i % 4]));
      hair.position.y = 1.06;
      k.add(body, head, hair);
      return k;
    }
    function spot3(i) {
      if (room === 'classroom') { const d = DESKS[i % DESKS.length]; return new THREE.Vector3(d.x, d.y + 0.55, d.z); }
      const s = SEATS[i % SEATS.length]; return new THREE.Vector3(s.x, s.y + 0.62, s.z);
    }
    // Rebuilt only when who sits where (or how they look) changes; nicknames and
    // raised hands are painted on top without loading the people again.
    let kidsKey = '';
    function paintKids() {
      const list = live ? (live.seats || []).filter((s) => !(isStudent() && s === live.seat)) : SOLO;
      const key = `${room}|${list.slice(0, 80).join(',')}|${live ? JSON.stringify(live.looks || {}) : 'solo'}`;
      if (key !== kidsKey) {
        kidsKey = key;
        while (kids.children.length) kids.remove(kids.children[0]);
        list.slice(0, 80).forEach((seat) => {
          const k = makeKid(seat); k.position.copy(spot3(seat)); k.userData.phase = seat * 1.7;
          k.userData.seat = seat; k.userData.act = { hand: 0, clap: 0 }; k.userData.clapUntil = 0;
          kids.add(k);
        });
      }
      paintTags();
    }

    // ---- name tags and raised hands, seen by everyone in the room ----
    const tagY = () => (((T.topic && T.topic.grade) || Number(profile.grade) || 7) >= 9 ? 1.95 : 1.78);
    function textSprite(text, opts) {
      const o = opts || {};
      const c = document.createElement('canvas'); const g = c.getContext('2d');
      const font = `600 ${o.px || 34}px Inter, system-ui, sans-serif`;
      g.font = font;
      const w = Math.min(512, Math.ceil(g.measureText(text).width) + 36); const h = (o.px || 34) + 24;
      c.width = w; c.height = h;
      g.font = font;
      g.fillStyle = o.bg || 'rgba(17, 24, 39, 0.78)';
      const r = h / 2; g.beginPath(); g.moveTo(r, 0); g.lineTo(w - r, 0); g.arc(w - r, r, r, -Math.PI / 2, Math.PI / 2); g.lineTo(r, h); g.arc(r, r, r, Math.PI / 2, Math.PI * 1.5); g.fill();
      g.fillStyle = o.color || '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2);
      const tex = new THREE.CanvasTexture(c); tex.minFilter = THREE.LinearFilter;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      const hgt = o.height || 0.3; sp.scale.set(hgt * (w / h), hgt, 1);
      sp.userData.base = [sp.scale.x, sp.scale.y];
      return sp;
    }
    let handTex = null;
    function handBadge() {
      if (!handTex) {
        const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d');
        g.fillStyle = '#facc15'; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
        g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke();
        g.font = '74px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✋', 64, 70);
        handTex = new THREE.CanvasTexture(c);
      }
      // Drawn over everything, so a raised hand is never hidden behind a head.
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: handTex, transparent: true, depthWrite: false, depthTest: false }));
      sp.renderOrder = 8; sp.scale.setScalar(0.5); sp.visible = false; return sp;
    }
    // A raised arm for the light drawn classmates (the lifelike ones lift their own).
    function drawnArm() {
      const g = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.55, 8), mat(0x2563eb)); arm.position.y = 0.27;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(0xf1c9a5)); hand.position.y = 0.6;
      g.add(arm, hand); g.position.set(-0.24, 0.92, 0); g.scale.setScalar(0.001); g.visible = false;
      return g;
    }
    function paintTags() {
      const nicks = (live && live.nicks) || {};
      const raised = new Set((live && live.raised) || []);
      kids.children.forEach((k) => {
        const seat = k.userData.seat;
        const nick = live ? String(nicks[seat] || '') : '';
        if (k.userData.nick !== nick) {
          if (k.userData.tag) { k.remove(k.userData.tag); k.userData.tag.material.map.dispose(); k.userData.tag.material.dispose(); k.userData.tag = null; }
          k.userData.nick = nick;
          if (nick) { const tag = textSprite(nick, { height: touch ? 0.34 : 0.28 }); tag.position.y = tagY(); k.add(tag); k.userData.tag = tag; }
        }
        if (!k.userData.badge) { k.userData.badge = handBadge(); k.userData.badge.position.y = tagY() + 0.48; k.add(k.userData.badge); }
        k.userData.raised = raised.has(seat);
      });
    }

    // ---- claps: confetti from the stage, colored lights, and the class joins in ----
    const CONF_N = touch ? 500 : 1000;
    const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.12), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONF_N);
    confetti.frustumCulled = false; confetti.renderOrder = 5;
    const CONF_COLORS = [0xf43f5e, 0xf59e0b, 0xfacc15, 0x22c55e, 0x06b6d4, 0x3b82f6, 0xa855f7, 0xec4899, 0xffffff].map((h) => new THREE.Color(h));
    const parts = [];
    const m4c = new THREE.Matrix4(); const qc = new THREE.Quaternion(); const ec = new THREE.Euler(); const zero = new THREE.Vector3(0, 0, 0); const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < CONF_N; i += 1) {
      parts.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), life: 0, ph: Math.random() * 6 });
      m4c.makeScale(0, 0, 0); confetti.setMatrixAt(i, m4c);
      confetti.setColorAt(i, CONF_COLORS[i % CONF_COLORS.length]);
    }
    if (confetti.instanceColor) confetti.instanceColor.needsUpdate = true;
    scene.add(confetti);
    let confNext = 0;
    function spawn(n, at, vel, spread) {
      for (let j = 0; j < n; j += 1) {
        const q = parts[confNext]; confNext = (confNext + 1) % CONF_N;
        q.p.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread * 0.4, (Math.random() - 0.5) * spread));
        q.v.set(vel.x + (Math.random() - 0.5) * 2.4, vel.y * (0.7 + Math.random() * 0.5), vel.z + (Math.random() - 0.5) * 2);
        q.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        q.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 8);
        q.life = 3.6 + Math.random() * 1.8;
      }
    }
    // A firework of confetti: pieces fly out in every direction from one point.
    function burst(n, at, speed) {
      const d = new THREE.Vector3();
      for (let j = 0; j < n; j += 1) {
        d.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.6 + Math.random() * 0.5));
        spawn(1, at, d, 0.2);
        const q = parts[(confNext + CONF_N - 1) % CONF_N]; q.v.copy(d); q.v.y += 1.5;
      }
    }
    // Light beams that sweep the stage while the class cheers.
    const beams = [0xec4899, 0x22d3ee, 0xfacc15, 0xa855f7].map((col, i) => {
      const geo = new THREE.ConeGeometry(1.1, 9, 24, 1, true); geo.translate(0, -4.5, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      const pivot = new THREE.Group(); pivot.add(m); pivot.userData.i = i; pivot.visible = false; scene.add(pivot); return pivot;
    });
    let cheer = { until: 0, start: 0, power: 0 };
    function stageFront() {
      const bc = boardCenter(); const sc = anchor.scale.x;
      return { bc, sc, floor: bc.y - BOARD_H * 0.62 * sc - 1.0 * sc };
    }
    function celebrate(seat, n) {
      const now = performance.now() / 1000;
      const power = Math.min(3, Math.max(1, n || 1));
      const { bc, sc, floor } = stageFront();
      const side = BOARD_W * 0.42 * sc; const front = bc.z + 1.7 * sc;
      // Two confetti cannons at the front corners of the stage, aimed up and in.
      // Sized so one round never runs out of confetti (each new round reuses the oldest pieces).
      const per = Math.round(CONF_N * (power >= 3 ? 0.16 : power >= 2 ? 0.2 : 0.26));
      spawn(per, new THREE.Vector3(bc.x - side, floor + 0.3, front), new THREE.Vector3(3 * sc, 13, 2.2), 0.4);
      spawn(per, new THREE.Vector3(bc.x + side, floor + 0.3, front), new THREE.Vector3(-3 * sc, 13, 2.2), 0.4);
      // Fireworks of confetti burst high over the board.
      const top = bc.y + BOARD_H * 0.7 * sc;
      burst(Math.round(per * 0.6), new THREE.Vector3(bc.x - side * 0.45, top, bc.z + 1.5 * sc), 6.5);
      if (power >= 2) burst(Math.round(per * 0.6), new THREE.Vector3(bc.x + side * 0.45, top + 0.6, bc.z + 1.5 * sc), 7);
      // A big round: confetti flies out over the seats, all the way to the back rows.
      if (power >= 3) {
        spawn(per, new THREE.Vector3(bc.x - side * 0.3, floor + 0.4, front + 1.8), new THREE.Vector3(-1, 10, 9), 0.6);
        spawn(per, new THREE.Vector3(bc.x + side * 0.3, floor + 0.4, front + 1.8), new THREE.Vector3(1, 10, 9), 0.6);
      }
      // The lights sweep, longer and brighter for a bigger round.
      cheer = { until: now + 2.6 + power * 0.9, start: now, power, bc, sc };
      beams.forEach((b, i) => { b.position.set(bc.x + (i - 1.5) * side * 0.55, bc.y + BOARD_H * 1.1 * sc + 2, bc.z + 1.5 * sc); b.visible = true; });
      // The one who clapped claps; in a big round (or on your own) the whole class joins in.
      const all = !live || power >= 3;
      kids.children.forEach((k) => {
        if (all || k.userData.seat === seat) k.userData.clapUntil = now + (k.userData.seat === seat ? 2.4 : 1.4 + Math.random() * 1.4) + (all && k.userData.seat !== seat ? Math.random() * 0.4 : 0);
      });
      if (seat != null && seat >= 0) floatEmoji('👏', seat);
    }
    function tickCelebration(t, dt) {
      const now = performance.now() / 1000;
      let alive = 0;
      for (let i = 0; i < CONF_N; i += 1) {
        const q = parts[i];
        if (q.life <= 0) continue;
        q.life -= dt; alive += 1;
        if (q.life <= 0) { m4c.makeScale(0, 0, 0); confetti.setMatrixAt(i, m4c); continue; }
        q.v.y -= 7 * dt;
        // Paper floats: air slows it, it falls slowly and drifts side to side.
        q.v.multiplyScalar(1 - Math.min(0.9, 1.1 * dt));
        if (q.v.y < -1.4) q.v.y = -1.4;
        q.p.addScaledVector(q.v, dt); q.p.x += Math.sin(t * 3 + q.ph) * 0.35 * dt;
        q.r.addScaledVector(q.w, dt);
        const s = Math.min(1, q.life / 0.6);
        m4c.compose(q.p, qc.setFromEuler(ec.set(q.r.x, q.r.y, q.r.z)), one.set(s, s, s)); confetti.setMatrixAt(i, m4c);
      }
      if (alive) confetti.instanceMatrix.needsUpdate = true;
      else if (confetti.userData.alive) confetti.instanceMatrix.needsUpdate = true;
      confetti.userData.alive = alive;
      const on = now < cheer.until;
      const fade = on ? Math.min(1, (now - cheer.start) / 0.3, (cheer.until - now) / 0.8) : 0;
      beams.forEach((b, i) => {
        if (!b.visible) return;
        if (!on && fade <= 0) { b.visible = false; return; }
        b.rotation.z = Math.sin(t * (1.3 + i * 0.25) + i * 1.7) * 0.55;
        b.rotation.x = 0.25 + Math.cos(t * (1.1 + i * 0.2) + i) * 0.25;
        b.children[0].material.opacity = 0.13 * fade * (0.8 + cheer.power * 0.2);
      });
      // Students: hands go up and down smoothly, clapping when someone claps.
      kids.children.forEach((k) => {
        const a = k.userData.act; if (!a) return;
        a.hand += ((k.userData.raised ? 1 : 0) - a.hand) * Math.min(1, dt * 5);
        a.clap += ((now < k.userData.clapUntil ? 1 : 0) - a.clap) * Math.min(1, dt * 8);
        // Name tags stay a readable size: smaller up close (so they never cover the stage),
        // a bit bigger far away. A raised hand grows with distance so the back rows see it too.
        const dist = camera.position.distanceTo(k.position);
        const tag = k.userData.tag;
        if (tag) {
          const f = Math.min(1.5, Math.max(0.32, dist / 7));
          tag.scale.set(tag.userData.base[0] * f, tag.userData.base[1] * f, 1);
          tag.material.opacity = dist < 1.8 ? 0 : Math.min(0.95, (dist - 1.8) / 1.2);
          tag.visible = tag.material.opacity > 0.02;
        }
        const b = k.userData.badge;
        if (b) {
          b.visible = a.hand > 0.05; b.material.opacity = a.hand;
          b.scale.setScalar(0.42 * Math.min(2.2, Math.max(0.55, dist / 6)) * (0.6 + 0.4 * a.hand));
          b.position.y = tagY() + 0.48 + Math.sin(t * 3 + k.userData.phase) * 0.05;
        }
        if (!k.userData.inner || !k.userData.inner.userData.tick) {
          if (!k.userData.arm && a.hand > 0.01) { k.userData.arm = drawnArm(); k.add(k.userData.arm); }
          if (k.userData.arm) { k.userData.arm.visible = a.hand > 0.02; k.userData.arm.scale.setScalar(Math.max(0.001, a.hand)); }
        } else if (k.userData.arm) { k.userData.arm.visible = false; }
      });
    }

    // Reactions float up from a seat.
    const floaters = [];
    function floatEmoji(emoji, seat) {
      try { floatEmoji1(emoji, seat); } catch (_) {}
    }
    function floatEmoji1(emoji, seat) {
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      const g = c.getContext('2d'); g.font = '96px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, 64, 70);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      const p = seat == null ? new THREE.Vector3((Math.random() - 0.5) * 12, 2, 6 + Math.random() * 6) : spot3(seat);
      sp.position.copy(p).add(new THREE.Vector3(0, 1.3, 0)); sp.scale.setScalar(0.9);
      scene.add(sp); floaters.push({ sp, t0: performance.now() });
    }

    // ---- rooms and views ----
    function applyRoom() {
      theater.visible = room === 'theater';
      classroom.visible = room === 'classroom';
      if (room === 'theater') { anchor.position.set(0, 0, 0); anchor.scale.setScalar(1); scene.background.set(0x1a0f33); scene.fog.color.set(0x1a0f33); spot.intensity = 1.15; }
      else { anchor.position.set(0, -0.56, -1.75); anchor.scale.setScalar(0.72); scene.background.set(0xdbe7f5); scene.fog.color.set(0xdbe7f5); spot.intensity = 0.35; }
      paintKids();
      setView(view, true);
    }

    let view = 'seat';
    const cam = { pos: new THREE.Vector3(0, 3, 10), look: new THREE.Vector3(0, 3.5, -6), toPos: new THREE.Vector3(), toLook: new THREE.Vector3() };
    let yaw = 0; let pitch = 0;
    // Zoom: in the room views the camera moves part of the way toward what it looks at;
    // in the Model view it circles the 3D model at a distance you pinch or scroll.
    let zoom = 0; let zoomNow = 0;
    const orbit = { yaw: 0, pitch: 0.15, dist: 4, distNow: 4 };
    const modelCenter = () => {
      const v = new THREE.Vector3();
      // On center stage the model is big: look at its middle, not its feet.
      if (bigProp && prop) { const b = prop.box || { minY: -0.9, h: 1.8, cx: 0 }; const k = propGoal.scale; return anchor.localToWorld(v.set(propGoal.pos.x + b.cx * k, propGoal.pos.y + (b.minY + b.h / 2) * k, propGoal.pos.z)); }
      propHolder.getWorldPosition(v); return v;
    };
    function zoomBy(f) {
      if (view === 'model') { orbit.dist = Math.min(9, Math.max(0.9, orbit.dist / f)); return; }
      zoom = Math.min(0.9, Math.max(-0.7, 1 - (1 - zoom) / f));
    }
    function boardCenter() { const v = new THREE.Vector3(); boardMesh.getWorldPosition(v); return v; }
    function setView(v, jump) {
      if (view !== v) { zoom = 0; if (v === 'model') orbit.fresh = true; }
      view = v; yaw = 0; pitch = 0;
      $$('.th-views [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
      const bc = boardCenter();
      if (v === 'model') {
        const c = modelCenter();
        if (jump || orbit.fresh !== false) { orbit.yaw = 0; orbit.pitch = 0.15; orbit.dist = 3.6 * anchor.scale.x * (camera.aspect < 1 ? 1.35 : 1) * (bigProp ? Math.max(1, propGoal.scale * 0.9) : 1); orbit.distNow = orbit.dist; orbit.fresh = false; }
        cam.toLook.copy(c);
        cam.toPos.set(c.x + Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist, c.y + Math.sin(orbit.pitch) * orbit.dist, c.z + Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist);
      } else if (v === 'board') {
        const sc = anchor.scale.x;
        const fovV = (camera.fov * Math.PI) / 180;
        const needH = Math.max(BOARD_H * sc * 1.12, (BOARD_W * sc * 1.08) / Math.max(0.3, camera.aspect));
        const dist = needH / 2 / Math.tan(fovV / 2);
        cam.toPos.set(bc.x, bc.y, bc.z + dist); cam.toLook.copy(bc);
      } else if (v === 'stage') {
        if (room === 'theater') { cam.toPos.set(2.5, 3.8, 1.4); cam.toLook.set(-2.5, 3.3, -3.8); }
        else { cam.toPos.set(6.5, 2.9, 3.2); cam.toLook.set(-0.5, 2.0, -6); }
      } else if (v === 'seat' && (show || bigProp) && !(live && isStudent())) {
        // A scene on center stage: the teacher close at the front, the scene behind, the board above.
        // With a lab open, the view leans left so the lab's panel doesn't cover the rig.
        const tall = camera.aspect < 1;
        const dx = labOn && !tall ? -1.1 : 0;
        cam.toPos.copy(anchor.localToWorld(tall ? new THREE.Vector3(-1.9, 4.9, 5.9) : new THREE.Vector3(-0.7 + dx, 4.6, 2.7)));
        cam.toLook.copy(anchor.localToWorld(tall ? new THREE.Vector3(-1.5, 2.45, -3.9) : new THREE.Vector3(-0.3 + dx, 1.85, -3.8)));
      } else if (room === 'theater') {
        const s = live && isStudent() && live.seat != null ? SEATS[live.seat % SEATS.length] : { x: 0, y: ROW_Y(2), z: ROW_Z(2) };
        cam.toPos.set(s.x, s.y + 1.75, s.z); cam.toLook.set(0, 4.1, -6.5);
      } else {
        const d = live && isStudent() && live.seat != null ? DESKS[live.seat % DESKS.length] : { x: 0, y: 0, z: 9 };
        cam.toPos.set(d.x, 1.75, d.z); cam.toLook.set(0, 2.5, -8);
      }
      if (jump) { cam.pos.copy(cam.toPos); cam.look.copy(cam.toLook); }
    }

    function resize() {
      // The stage fills its box, which is narrower while the topics panel is docked.
      const box = canvas.parentElement;
      const w = (box && box.clientWidth) || window.innerWidth; const h = (box && box.clientHeight) || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = w < h ? 72 : 58;
      camera.updateProjectionMatrix();
      setView(view, false);
    }
    window.addEventListener('resize', resize);
    if (window.ResizeObserver && canvas.parentElement) new ResizeObserver(() => resize()).observe(canvas.parentElement);
    resize();
    applyRoom();
    setView('seat', true);

    // ---- pointer: drag to look around, or draw on the board ----
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    function boardHit(e) {
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(boardMesh)[0];
      return hit && hit.uv ? [Math.min(1, Math.max(0, hit.uv.x)), Math.min(1, Math.max(0, 1 - hit.uv.y))] : null;
    }
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.focus();
      if (drawMode) {
        const p = boardHit(e);
        if (p) { pending = { beat: page(), color: PEN, pts: [p] }; canvas.setPointerCapture(e.pointerId); return; }
      }
      drag = { x: e.clientX, y: e.clientY, yaw, pitch, oy: orbit.yaw, op: orbit.pitch };
      canvas.classList.add('is-grabbing');
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (pending) {
        const p = boardHit(e);
        if (p) { const last = pending.pts[pending.pts.length - 1]; if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.002) { pending.pts.push(p); drawBoard(); } }
        return;
      }
      if (!drag) return;
      if (zoomer && zoomer.pinching) { drag.x = e.clientX; drag.y = e.clientY; drag.yaw = yaw; drag.pitch = pitch; drag.oy = orbit.yaw; drag.op = orbit.pitch; return; }
      if (view === 'model') {
        // Turn the model around: drag sideways to circle it, up and down to look from above or below.
        orbit.yaw = drag.oy - (e.clientX - drag.x) * 0.008;
        orbit.pitch = Math.max(-1.2, Math.min(1.35, drag.op + (e.clientY - drag.y) * 0.006));
        return;
      }
      yaw = Math.max(-1.1, Math.min(1.1, drag.yaw - (e.clientX - drag.x) * 0.004));
      pitch = Math.max(-0.5, Math.min(0.6, drag.pitch + (e.clientY - drag.y) * 0.003));
    });
    const up = () => {
      if (pending) { finishStroke(); }
      drag = null; canvas.classList.remove('is-grabbing');
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    const zoomer = window.BoardsyZoom ? window.BoardsyZoom.attach(canvas, zoomBy, { onPinchStart() { if (pending) { pending = null; drawBoard(); } } }) : null;
    if (zoomer) zoomer.buttons($('#zoomIn'), $('#zoomOut'));

    // ---- every frame ----
    const clock = new THREE.Clock();
    const lips = { open: 0, wide: 0, round: 0 };
    const dir = new THREE.Vector3();
    const target = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);
    let frameErrors = 0;
    function frame() {
      if (dead) return;
      requestAnimationFrame(frame);
      if (document.hidden) return;
      try { draw(); frameErrors = 0; }
      catch (e) {
        // A device that can't keep drawing gets the flat board instead.
        frameErrors += 1;
        if (frameErrors >= 3) { dead = true; onFail(e); }
      }
    }
    let dead = false;
    let onFail = () => {};
    function draw() {
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      // Camera glides to the chosen view, then the drag turns it.
      const k = 1 - Math.pow(0.002, dt);
      if (view === 'model') {
        // Follow the orbit: where you dragged it, at the distance you zoomed to.
        orbit.distNow += (orbit.dist - orbit.distNow) * k;
        const c = modelCenter(); const d = orbit.distNow;
        cam.toLook.copy(c);
        cam.toPos.set(c.x + Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * d, c.y + Math.sin(orbit.pitch) * d, c.z + Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * d);
      }
      cam.pos.lerp(cam.toPos, k); cam.look.lerp(cam.toLook, k);
      zoomNow += (zoom - zoomNow) * k;
      camera.position.copy(cam.pos).lerp(cam.look, view === 'model' ? 0 : zoomNow);
      dir.copy(cam.look).sub(camera.position);
      const len = dir.length();
      dir.normalize().applyAxisAngle(yAxis, yaw);
      const side = new THREE.Vector3().crossVectors(dir, yAxis).normalize();
      dir.applyAxisAngle(side, pitch);
      target.copy(camera.position).addScaledVector(dir, len);
      camera.lookAt(target);

      // The teacher: lips move with the voice, and they turn to point at the board with the stick.
      if (teacher) {
        // Lip shapes from the words being said (open, wide for "ee", round for "oo").
        const vis = talking && Owl.viseme ? Owl.viseme(t) : null;
        if (vis) { lips.open += (vis.open - lips.open) * Math.min(1, dt * 22); lips.wide += (vis.wide - lips.wide) * Math.min(1, dt * 18); lips.round += (vis.round - lips.round) * Math.min(1, dt * 18); }
        else { lips.open *= 0.8; lips.wide *= 0.9; lips.round *= 0.9; }
        const mouth = talking ? (vis ? lips.open : (Owl.mouth ? Owl.mouth(t) : Math.abs(Math.sin(t * 16)))) : 0;
        const tp = teacher.group.position;
        // A teacher who walks (the lifelike one) paces while explaining at the board.
        if (teacher.walks && !front) {
          if (talking) paceAt += dt;
          if (paceAt > 9) { paceAt = 0; pacing = !pacing; teacherGoal.copy(pacing ? TEACHER_PACE : TEACHER_HOME); }
        }
        // Walking to the front for a scene, and back: at a walking pace, slowing at the end.
        let walk = 0; let heading = 0;
        walkTo.copy(teacherGoal).sub(tp);
        const far = walkTo.length();
        if (far > 0.01) {
          if (teacher.walks) {
            const step = Math.min(far, dt * 2.3 * Math.min(1, 0.35 + far / 0.8));
            tp.addScaledVector(walkTo, step / far);
            walk = Math.min(1, far / 0.25); heading = Math.atan2(walkTo.x, walkTo.z);
          } else tp.lerp(teacherGoal, Math.min(1, dt * 2.2));
        } else tp.copy(teacherGoal);
        // Pointing: at the scene when one plays, else at the board from wherever she stands.
        boardAim.set(-tp.x * 0.57, 1.05, -6.6 - tp.z);
        teacher.update(t, dt, talking, mouth, { shape: vis ? lips : null, aim: show || bigProp ? showAim : boardAim, walk, heading });
      }
      if (show) {
        if (showRise < 1) { showRise = Math.min(1, showRise + dt * 1.6); const e = 1 - Math.pow(1 - showRise, 3); show.group.position.y = -2.2 * (1 - e); }
        try { show.update(t, dt); } catch (e) { console.warn('[theater] scene', e); anchor.remove(show.group); show = null; propHolder.visible = true; }
      }

      // A model that loads its parts later (like the heart) is measured again as they come.
      if (bigProp && prop && t - measuredAt > 1) {
        measuredAt = t;
        const nb = measureProp(prop);
        if (nb && (!prop.box || Math.abs(nb.h - prop.box.h) > 0.05 || Math.abs(nb.w - prop.box.w) > 0.05)) { prop.box = nb; placeProp(); }
      }
      // The model glides between the pedestal and center stage.
      if (propHolder.position.distanceToSquared(propGoal.pos) > 1e-5 || Math.abs(propHolder.scale.x - propGoal.scale) > 1e-3) {
        const f = Math.min(1, dt * 3);
        propHolder.position.lerp(propGoal.pos, f);
        propHolder.scale.setScalar(propHolder.scale.x + (propGoal.scale - propHolder.scale.x) * f);
      }
      if (prop) {
        // Grows in when it changes. Flat models sway gently and keep facing the class,
        // so nothing reads backwards; the rest move themselves (slowly).
        if (prop.grow < 1) { prop.grow = Math.min(1, prop.grow + dt * 2.2); const e = 1 - Math.pow(1 - prop.grow, 3); prop.group.scale.setScalar(prop.base * (0.3 + 0.7 * e)); }
        if (prop.sway) prop.group.rotation.y = -0.3 + Math.sin(t * 0.3) * 0.28;
        if (prop.update) prop.update(t, dt);
      }
      tickCelebration(t, dt);
      kids.children.forEach((kd) => {
        const tick = kd.userData.inner && kd.userData.inner.userData.tick;
        const act = kd.userData.act;
        if (tick) tick(t + kd.userData.phase, dt, 0, act);
        else {
          kd.rotation.z = Math.sin(t * 1.3 + kd.userData.phase) * 0.03;
          if (kd.userData.inner) kd.userData.inner.position.y = act && act.clap > 0.05 ? Math.abs(Math.sin(t * 11 + kd.userData.phase)) * 0.05 * act.clap : 0;
        }
      });
      for (let i = floaters.length - 1; i >= 0; i -= 1) {
        const f = floaters[i]; const age = (performance.now() - f.t0) / 1000;
        f.sp.position.y += dt * 1.2; f.sp.material.opacity = Math.max(0, 1 - age / 2.6);
        if (age > 2.6) { scene.remove(f.sp); floaters.splice(i, 1); }
      }
      if (DECOR) { decorTicks.forEach((f) => f(t, dt)); themeTicks.forEach((f) => f(t, dt)); }
      renderer.render(scene, camera);
    }
    draw();   // one frame now, so a device that can't draw falls back straight away
    requestAnimationFrame(frame);

    return { resize, get show() { return show ? show.id : ''; }, get bigProp() { return bigProp; }, get propInfo() { return { box: prop && prop.box, base: prop && prop.base, goal: propGoal.scale }; }, get propAt() { return propHolder.position.clone(); }, get teacherAt() { return teacher ? teacher.group.position.clone() : null; }, setProp, stepModel, setView, showLab, hideLab, applyRoom, paintKids, paintTags, celebrate, floatEmoji, setAvatar, get propKey() { return propKey; }, get view() { return view; }, onFail(fn) { onFail = fn; }, stop() { dead = true; }, get kids() { return kids; }, get confettiAlive() { return confetti.userData.alive || 0; }, get beamsOn() { return beams.filter((b) => b.visible).length; } };
  }

  // Athena in 3D: the same owl as the 3D school, with a beak that moves.
  function makeOwl(THREE, mat) {
    const owl = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 22, 18), mat(0x8b5a2b));
    body.scale.set(1, 1.15, 0.95);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), mat(0xf3dfc1));
    belly.position.set(0, -0.06, 0.15); belly.scale.set(1, 1.1, 0.6);
    owl.add(body, belly);
    [-1, 1].forEach((s) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), mat(0xffffff));
      eye.position.set(0.11 * s, 0.14, 0.25);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat(0x111827));
      pupil.position.set(0.11 * s, 0.14, 0.33);
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), mat(0x6b4423));
      wing.position.set(0.3 * s, -0.02, 0); wing.scale.set(0.45, 1, 0.9);
      wing.name = s < 0 ? 'wingL' : 'wingR';
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 8), mat(0x6b4423));
      tuft.position.set(0.2 * s, 0.36, 0.02); tuft.rotation.z = -0.5 * s;
      owl.add(eye, pupil, wing, tuft);
    });
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 8), mat(0xf59e0b));
    beak.position.set(0, 0.04, 0.32); beak.rotation.x = Math.PI / 2 + 0.3; beak.name = 'beak';
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), mat(0x1e3a8a));
    cap.position.set(0, 0.42, 0); cap.rotation.y = Math.PI / 4;
    const capBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.1, 14), mat(0x1e3a8a));
    capBase.position.set(0, 0.36, 0);
    const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), mat(0xf59e0b));
    tassel.position.set(0.2, 0.36, 0.0);
    owl.add(beak, cap, capBase, tassel);
    return owl;
  }

  // ---- the 3D model beside the board ------------------------------------------------
  // theater-models.js picks a model for what the lesson is saying right now (the
  // step's own words, the model the lesson asked for, or the topic) and builds it.
  const TMod = window.TheaterModels || null;
  const mathOf = TMod ? TMod.mathOf : () => null;
  // A scene for center stage when this step (or the topic) is one of the shows.
  function showNow() {
    const SHW = window.BoardsyShows;
    if (!SHW || !T.lesson) return null;
    if (T.step < 0 || T.step >= nBeats()) return null;
    const spec = modelNow();
    const b = (T.lesson.beats || [])[T.step] || {};
    // Lessons in Spanish or French keep the English topic name for picking models.
    const words = [b.sayEn || b.say, b.boardEn || b.board].filter(Boolean).join(' ');
    const topicWords = T.topic ? [T.topic.titleEn || T.topic.title].join(' ') : '';
    let id = SHW.pick(spec, words);
    let from = words;
    if (!id && topicWords) { id = SHW.pickTopic(topicWords); from = `${topicWords} ${words}`; }
    return id ? { id, opts: SHW.optionsFor(id, from, spec) } : null;
  }
  function modelNow() {
    if (!TMod) return null;
    if (!T.lesson && !T.topic) return { key: 'welcome', type: 'welcome' };
    return TMod.specFor({ lesson: T.lesson, step: T.step, topic: T.topic, answer: T.answer });
  }
  function buildModel(THREE, mat, spec) {
    const root = new THREE.Group();
    if (spec.type === 'welcome') {
      const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 0), mat(0x7c3aed));
      gem.add(new THREE.LineSegments(new THREE.EdgesGeometry(gem.geometry), new THREE.LineBasicMaterial({ color: 0xffffff })));
      root.add(gem);
      return { group: root, sway: false, update(t, dt) { gem.rotation.y += dt * 0.15; } };
    }
    const m = TMod.build(THREE, mat, spec);
    m.group.position.y += 0.4; // lifted clear of the pedestal
    root.add(m.group);
    return { group: root, sway: m.sway, update: m.update, organ: m.organ, setFocus: m.setFocus };
  }

  // ---- drawing on the board ------------------------------------------------------------
  function finishStroke() {
    const s = pending; pending = null;
    if (!s || s.pts.length < 2) { drawBoard(); return; }
    strokes.push(s);
    if (strokes.length > 300) strokes.shift();
    drawBoard();
    if (isHost() && s.beat >= -1) send({ type: 'stroke', beat: s.beat, color: s.color, pts: s.pts.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]) });
  }

  function clearBoard() {
    const p = page();
    strokes = strokes.filter((s) => s.beat !== p);
    drawBoard();
    if (isHost() && p >= -1) send({ type: 'clear', beat: p });
  }

  // The flat view draws straight on the board canvas.
  function wireFlatPen() {
    const el = board;
    const at = (e) => { const r = el.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
    el.addEventListener('pointerdown', (e) => { if (!drawMode) return; pending = { beat: page(), color: PEN, pts: [at(e)] }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (pending) { pending.pts.push(at(e)); drawBoard(); } });
    const up = () => { if (pending) finishStroke(); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  // ---- live classes -------------------------------------------------------------------
  const wsUrl = (q) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/theater?${new URLSearchParams(q).toString()}`;
  function send(obj) { try { if (live && live.ws && live.ws.readyState === 1) live.ws.send(JSON.stringify(obj)); } catch (_) {} }
  function share() { if (isHost()) send({ type: 'state', beat: T.step, playing: T.playing, reveal: T.reveal, room, avatar: mine.avatar, accent: mine.accent }); }
  function paintLive() {
    paintControls();
    if (scene3d) scene3d.paintKids();
    const run = isHost() && Boolean(live.code);
    $('#liveStart').hidden = run; $('#liveRun').hidden = !run;
    $('#liveTopic').textContent = T.topic ? T.topic.title : 'this topic';
    $('#liveGo').disabled = !T.topic || isHost();
    $('#liveGo').textContent = isHost() ? 'Starting…' : 'Start the live class';
    if (!run) return;
    const link = `${location.origin}/theater?join=${live.code}`;
    $('#liveCode').textContent = live.code;
    $('#liveLinkText').textContent = `${location.host}/theater?join=${live.code}`;
    $('#liveTry').href = `/theater?join=${live.code}`;
    const qr = `/qr?d=${encodeURIComponent(link)}`;
    if ($('#liveQr').getAttribute('src') !== qr) $('#liveQr').src = qr;
    $('#liveCount').textContent = String(live.count || 0);
    // The real name for the teacher, the nickname the class sees, and a raised hand.
    $('#liveRoster').innerHTML = (live.roster || []).map((s) => `<li>${s.raised ? '<span class="th-up" aria-label="Hand raised">✋</span> ' : ''}${esc(s.name)}${s.nick ? ` <span class="th-nick" data-no-i18n>“${esc(s.nick)}”</span>` : ''}${s.raised ? ` <button type="button" class="th-lower" data-lower="${esc(s.id)}">Lower</button>` : ''} <button type="button" data-kick="${esc(s.id)}" aria-label="Remove ${esc(s.name)}">✕</button></li>`).join('')
      || '<li class="th-small" style="background:none">Nobody yet. Share the code or the QR.</li>';
    $('#lowerAll').hidden = !(live.roster || []).some((s) => s.raised);
    $('#handsHead').hidden = !(live.hands && live.hands.length);
    $('#liveHands').innerHTML = (live.hands || []).slice(-8).reverse().map((h, i) => `<li><b>${esc(h.name)}</b>${esc(h.text || 'raised a hand')}${h.text ? ` <br><button type="button" data-askhand="${(live.hands.length - 1) - i}">${esc(teacherName())} answers on the board</button> <button type="button" data-replyhand="${(live.hands.length - 1) - i}">🎤 Answer myself</button>` : ''}</li>`).join('');
  }

  // ---- who may teach live: a signed-in teacher account ----
  let me;   // undefined = not asked yet, null = signed out
  const isKid = (u) => /@kids\.boardsy\.invalid$/.test(String((u && u.email) || ''));
  async function whoAmI() {
    if (me !== undefined) return me;
    try { const r = await fetch('/api/me', { credentials: 'same-origin' }); const d = await r.json(); me = (d && d.user) || null; } catch (_) { me = null; }
    return me;
  }
  const teachState = { mode: 'new' };
  function teachMode(mode) {
    teachState.mode = mode === 'old' ? 'old' : 'new';
    const isNew = teachState.mode === 'new';
    document.querySelectorAll('#teachSheet [data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === teachState.mode)));
    $('#teachNameRow').hidden = !isNew;
    $('#tPass').setAttribute('autocomplete', isNew ? 'new-password' : 'current-password');
    $('#teachPassNote').hidden = !isNew;
    $('#teachGo').textContent = isNew ? 'Create my account and start' : 'Sign in and start';
    $('#teachError').hidden = true;
  }
  function openTeach(mode) {
    closeSheet('#liveSheet');
    teachMode(mode || teachState.mode);
    openSheet('#teachSheet');
    setTimeout(() => (teachState.mode === 'new' ? $('#tFirst') : $('#tEmail')).focus(), 60);
  }
  async function goLive() {
    if (!canHost()) { closeSheet('#liveSheet'); openJoin(''); return; }
    const u = await whoAmI();
    if (!u) { openTeach(); return; }
    if (isKid(u)) { closeSheet('#liveSheet'); toast('Live classes are started by teachers. Join one with a class code.', 6000); openJoin(''); return; }
    startHost(null);
  }

  let retry = 0;
  function startHost(resume) {
    if (!T.topic && !resume) return;
    if (!canHost()) { openJoin(''); return; }
    const q = resume ? { host: '1', code: resume.code, token: resume.token } : { host: '1', t: T.topic.id, room };
    let ws;
    try { ws = new WebSocket(wsUrl(q)); } catch (_) { toast("Live classes need a connection to Boardsy's server."); return; }
    live = Object.assign(live || {}, { role: 'host', ws, count: 0, seats: [], roster: [], hands: (live && live.hands) || [] });
    let synced = false;
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.type === 'sync') {
        const first = !synced && !resume;
        synced = true; retry = 0;
        live.code = m.code; live.token = m.token; live.count = m.count; live.seats = m.seats || []; live.looks = m.looks || {}; live.nicks = m.nicks || {}; live.raised = m.raised || [];
        try { sessionStorage.setItem(HOST_KEY, JSON.stringify({ code: m.code, token: m.token, t: m.topic && m.topic.id })); } catch (_) {}
        // The teacher has no seat, so tell them where the student tools show up.
        if (first) toast(`You're live. Students who join with ${m.code} pick a nickname and get ✋ Hand and 👏 Clap.`, 7000);
        if (resume) {
          // Back after a reload or a dropped connection: the room remembers the step and the pen marks.
          const pick = () => {
            strokes = m.strokes || [];
            if (m.state) { T.step = Math.max(-1, Math.min(lastStep(), Number(m.state.beat))); T.reveal = Boolean(m.state.reveal); T.playing = false; }
            if (m.state && m.state.room && m.state.room !== room) { room = m.state.room; if (scene3d) scene3d.applyRoom(); }
            drawBoard(); capForStep(); share(); paintLive();
          };
          if (m.topic && (!T.topic || T.topic.id !== m.topic.id)) loadTopic(m.topic.id).then(pick); else pick();
        } else {
          strokes.forEach((s) => send({ type: 'stroke', beat: s.beat, color: s.color, pts: s.pts }));
          share();
        }
        paintLive();
      } else if (m.type === 'presence') {
        live.count = m.count; live.seats = m.seats || []; live.looks = m.looks || {}; live.nicks = m.nicks || {}; live.raised = m.raised || []; live.roster = m.roster || []; paintLive();
      } else if (m.type === 'hands') {
        live.raised = m.raised || []; if (scene3d) scene3d.paintTags();
      } else if (m.type === 'clap') {
        cheerFor(m.seat, m.n);
      } else if (m.type === 'hand') {
        live.hands.push({ id: m.id, name: m.name, nick: m.nick, text: m.text });
        toast(m.text ? `✋ ${m.name}: ${m.text}` : `✋ ${m.name} raised a hand`, 6000);
        // A question for the teacher is read out on the teacher's device when the stage is quiet.
        if (m.text && !T.playing && !talk.open && !T.answer) say(`${m.name} asks: ${m.text}`);
        paintLive();
      } else if (m.type === 'react') {
        if (scene3d) scene3d.floatEmoji(m.emoji, m.seat);
      }
    };
    ws.onclose = (ev) => {
      if (!live || live.ws !== ws) return;
      if (live.ending) return;
      if (ev.code === 4004 || ev.code === 4009 || ev.code === 4013 || (!synced && !resume)) {
        const why = ev.reason || "The live class couldn't start.";
        live = null; try { sessionStorage.removeItem(HOST_KEY); } catch (_) {}
        if (ev.code === 4010) { me = null; paintLive(); openTeach(); return; }
        if (ev.code === 4011) { toast('Live classes are started by teachers. Join one with a class code.', 6000); paintLive(); openJoin(''); return; }
        if (ev.code !== 4009) toast(why, 5000); else toast('This class is now open in another tab.', 5000);
        paintLive(); return;
      }
      if (retry < 6) {
        retry += 1;
        toast('Reconnecting the live class…', 2500);
        setTimeout(() => { if (live && live.ws === ws) startHost({ code: live.code, token: live.token }); }, 1500 * retry);
      } else { toast('The live class lost its connection. Start it again.', 6000); live = null; paintLive(); }
    };
    paintLive();
  }

  function endLive() {
    if (!isHost()) return;
    live.ending = true;
    send({ type: 'end' });
    try { live.ws.close(); } catch (_) {}
    try { sessionStorage.removeItem(HOST_KEY); } catch (_) {}
    live = null;
    paintLive();
    toast('The class has ended for everyone.');
  }

  let joinAttempt = null;
  function joinClass(code, name, nick) {
    let ws;
    const BPl = window.BoardsyPeople; const look = BPl && BPl.mine ? BPl.mine() : '';
    const q = { code, name, nick: nick || '' }; if (look) q.look = look;
    try { ws = new WebSocket(wsUrl(q)); } catch (_) { showJoinError("Couldn't reach the class."); return; }
    joinAttempt = { code, name, nick };
    let synced = false;
    ws.onmessage = async (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.type === 'sync') {
        synced = true;
        live = { role: 'student', ws, code: m.code, count: m.count, seats: m.seats || [], looks: m.looks || {}, nicks: m.nicks || {}, raised: m.raised || [], seat: m.seat, nick: m.nick };
        try { localStorage.setItem(NAME_KEY, name); if (nick) localStorage.setItem(NICK_KEY, nick); } catch (_) {}
        const js = $('#joinSheet'); if (js.open) js.close();
        if (m.state && m.state.room && m.state.room !== room) { room = m.state.room; if (scene3d) scene3d.applyRoom(); }
        if (scene3d) scene3d.setView(scene3d.view, true);
        paintLive();
        if (!T.topic || T.topic.id !== m.topic.id) await loadTopic(m.topic.id);
        strokes = m.strokes || [];
        follow((live && live.lastState) || m.state || {}, true);
        toast(m.nick ? `You're in. Classmates see you as ${m.nick}.` : `You're in. Your seat is ready, ${name}.`, 4500);
      } else if (m.type === 'state') { if (live) live.lastState = m; follow(m); }
      else if (m.type === 'stroke') { strokes.push({ beat: m.beat, color: m.color, pts: m.pts }); drawBoard(); }
      else if (m.type === 'clear') { strokes = strokes.filter((s) => s.beat !== m.beat); drawBoard(); }
      else if (m.type === 'presence') { if (live) { live.count = m.count; live.seats = m.seats || []; live.looks = m.looks || {}; live.nicks = m.nicks || {}; live.raised = m.raised || []; paintLive(); if (m.host === false) setCap('Your teacher stepped away. Stay in your seat.'); } }
      else if (m.type === 'hands') { if (live) { live.raised = m.raised || []; if (scene3d) scene3d.paintTags(); paintControls(); } }
      else if (m.type === 'lowered') { toast('Your teacher lowered your hand.'); }
      else if (m.type === 'clap') { cheerFor(m.seat, m.n); }
      else if (m.type === 'react') { if (scene3d) scene3d.floatEmoji(m.emoji, m.seat); }
      else if (m.type === 'hand:sent') toast('Sent to your teacher.');
      else if (m.type === 'answer') showSharedAnswer(m);
      else if (m.type === 'reply') showReply(m);
      else if (m.type === 'ended' || m.type === 'kicked') {
        live = null; T.playing = false; hush();
        if (classAv) { classAv = null; applyAvatar(); }
        paintLive();
        setCap(m.type === 'kicked' ? 'Your teacher removed you from the class.' : 'Your teacher ended the class. You can keep exploring this topic on your own.');
      }
    };
    ws.onclose = (ev) => {
      if (!synced) { showJoinError(ev.reason || "Couldn't join. Check the code and try again."); return; }
      if (live && live.ws === ws) {
        live = null; paintLive();
        if (ev.code === 4000 || ev.code === 4008) return;
        toast('Lost the connection to the class. Rejoining…', 3000);
        setTimeout(() => { if (!live && joinAttempt) joinClass(joinAttempt.code, joinAttempt.name, joinAttempt.nick); }, 2000);
      }
    };
  }

  function showJoinError(msg) {
    const js = $('#joinSheet');
    if (!js.open) { if (js.showModal) js.showModal(); else js.setAttribute('open', ''); }
    $('#joinError').textContent = msg; $('#joinError').hidden = false;
  }

  // A student follows what the host does.
  function follow(st, first) {
    if (!T.lesson) return;
    const beat = Math.max(-1, Math.min(lastStep(), Number(st.beat)));
    const moved = beat !== T.step || Boolean(st.reveal) !== T.reveal;
    const started = Boolean(st.playing) && !T.playing;
    if (st.room && st.room !== room) { room = st.room; if (scene3d) scene3d.applyRoom(); }
    // Everyone sees and hears the teacher's own pick of stage teacher and accent.
    if (st.avatar && AV) {
      const want = { avatar: AV.get(st.avatar).id, accent: /^[a-z]{2,5}$/.test(String(st.accent || '')) ? st.accent : '' };
      if (!classAv || classAv.avatar !== want.avatar || classAv.accent !== want.accent) { classAv = want; applyAvatar(); }
    }
    if (beat !== T.step) T.pick = null;
    T.step = beat; T.reveal = Boolean(st.reveal); T.playing = Boolean(st.playing);
    if (moved || first || (started && T.answer)) { T.answer = null; drawBoard(); capForStep(); }
    paintControls();
    if (T.reveal && moved) say(revealText());
    else if (T.playing && (moved || started)) say(textFor(T.step));
    else if (!T.playing && moved) hush();
  }

  // ---- talking to the teacher -------------------------------------------------------------
  // The microphone turns speech into text in the browser (voice-in.js); the text is
  // asked like a typed question. With "Keep talking" on, the teacher listens again
  // after each answer, so it feels like a conversation.
  const Voice = window.BoardsyVoice || { supported: false, listen: () => ({ stop() {} }) };
  const TALK_KEY = 'boardsy.keepTalking';
  const talk = { open: false, mic: null, voice: false, to: 'athena', reply: null, keep: (() => { try { return localStorage.getItem(TALK_KEY) !== '0'; } catch (_) { return true; } })() };
  function setAskTo(to) {
    talk.to = to === 'teacher' && isStudent() ? 'teacher' : 'athena';
    document.querySelectorAll('#askTo [data-to]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.to === talk.to)));
    $('#askAthena').hidden = talk.to !== 'athena';
    $('#askTeacher').hidden = talk.to !== 'teacher';
  }
  // reply: { id, name } when the host answers one student out loud.
  function openTalk(listenNow, reply) {
    if (!T.topic) return;
    talk.reply = reply || null;
    $('#askInput').value = '';
    $('#askTo').hidden = !isStudent() || Boolean(talk.reply);
    setAskTo(isStudent() ? talk.to : 'athena');
    $('#keepTalking').checked = talk.keep;
    $('#keepTalking').parentElement.hidden = Boolean(talk.reply);
    $('#askTitle').textContent = talk.reply ? `Answer ${talk.reply.name}` : `Talk to ${isStudent() ? 'your teacher' : teacherName()}`;
    $('#askNote').textContent = talk.reply ? 'Say your answer. It goes to them as text, and the stage teacher reads it out.' : `Ask anything about ${subjectWord()}, even if it isn't today's topic.`;
    if (talk.reply) { $('#askAthena').hidden = true; $('#askTeacher').hidden = false; $('#askTeacher').textContent = `Send to ${talk.reply.name}`; }
    else $('#askTeacher').textContent = 'Send to my teacher';
    $('#micBtn').disabled = !Voice.supported;
    $('#micState').textContent = Voice.supported ? 'Tap the microphone and ask out loud.' : "This browser can't listen. Type your question.";
    openSheet('#askSheet'); talk.open = true;
    if (listenNow && Voice.supported) startListening(true);
    else setTimeout(() => $('#askInput').focus(), 50);
  }
  function startListening(auto) {
    if (talk.mic || !Voice.supported) return;
    hush();   // the teacher stops talking while you speak
    $('#micBtn').setAttribute('aria-pressed', 'true'); $('#micBtn').setAttribute('aria-label', 'Stop listening');
    $('#micState').textContent = 'Listening…';
    talk.mic = Voice.listen({
      onText: (t) => { $('#askInput').value = t; $('#micState').textContent = t ? `“${t}”` : 'Listening…'; },
      onError: (msg) => { $('#micState').textContent = auto && /hear/i.test(msg) ? 'Tap the microphone and ask out loud.' : msg; },
      onEnd: (t) => {
        talk.mic = null;
        $('#micBtn').setAttribute('aria-pressed', 'false'); $('#micBtn').setAttribute('aria-label', 'Talk');
        if (t && talk.open) { talk.voice = true; submitQuestion(t, talk.reply ? 'teacher' : talk.to); }
      }
    });
  }
  function stopListening() { if (talk.mic) talk.mic.stop(); }
  function submitQuestion(q, to) {
    if (!q) return;
    const reply = talk.reply;
    talk.open = false;
    closeSheet('#askSheet');
    if (reply) { send({ type: 'reply', to: reply.id, text: q }); toast(`Sent to ${reply.name}.`); return; }
    if (to === 'teacher' && isStudent()) { send({ type: 'hand', text: q }); setCap(`<span class="th-q">You asked your teacher</span>${esc(q)}`); return; }
    askAthena(q);
  }

  // ---- sheets ---------------------------------------------------------------------------
  function openSheet(id) { const d = $(id); if (d.open) return; if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  function closeSheet(id) { const d = $(id); if (d.open) d.close(); }

  let pickGrade = Number(profile.grade) || null;
  // Grades 10 to 12 have physics, chemistry, biology and AP courses in place of science.
  const SUBJ = window.BoardsySubjects;
  let pickSubject = profile.subject || 'math';
  // Opening the sheet starts from the topic on stage; changing the grade or
  // subject inside the sheet then keeps what was tapped.
  function openTopicsFresh() {
    if (T.topic && T.topic.grade) pickGrade = Number(T.topic.grade);
    if (T.topic && T.topic.subject) pickSubject = T.topic.subject;
    return openTopics();
  }
  async function openTopics() {
    if (live) return;
    pickGrade = pickGrade || 7;
    pickSubject = SUBJ.normalize(pickSubject, pickGrade);
    $('#gradeSel').innerHTML = [5, 6, 7, 8, 9, 10, 11, 12].map((g) => `<option value="${g}"${g === pickGrade ? ' selected' : ''}>${g}</option>`).join('');
    $('#topicSheet .th-seg').innerHTML = SUBJ.forGrade(pickGrade).map((x) =>
      `<button type="button" role="tab" data-subject="${x}" aria-selected="${x === pickSubject}">${esc(SUBJ.label(x))}</button>`).join('');
    openSheet('#topicSheet');
    const box = $('#topicList');
    box.innerHTML = '<p class="th-small">Loading topics…</p>';
    try {
      const r = await fetch(`/api/learning/topics?grade=${pickGrade}&subject=${pickSubject}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('topics');
      const d = await r.json();
      const strands = d.strands || [];
      box.innerHTML = strands.length ? strands.map((s) => `<h4>${esc(s.strand)}</h4>${s.topics.map((t) => `<button type="button" data-topic="${esc(t.id)}">${esc(t.title)}</button>`).join('')}`).join('')
        : `<p class="th-small">No ${esc(SUBJ.describe(pickSubject))} topics for grade ${pickGrade} yet.</p>`;
    } catch (_) { box.innerHTML = '<p class="th-small">Topics didn\'t load. Check your connection and try again.</p>'; }
  }

  // ---- the topics panel down the left ----------------------------------------------------
  // Grade, subject and topics stay one tap away, and the topic on stage lists its
  // steps: tap one to jump there, and the ones already seen get a tick.
  const SIDE_KEY = 'boardsy.side.v1';
  const sideTopics = new Map();
  let sideKey = '';
  const sideSeen = { id: '', steps: new Set() };
  const sideWide = () => window.innerWidth >= 900;
  const sideIsOpen = () => document.body.classList.contains('side-on');
  function setSide(on, quiet) {
    const open = Boolean(on) && !live;
    document.body.classList.toggle('side-on', open);
    $('#topicsBtn').setAttribute('aria-expanded', String(open));
    $('#sideShade').hidden = !open || sideWide();
    if (!quiet && sideWide()) { try { localStorage.setItem(SIDE_KEY, open ? '1' : '0'); } catch (_) {} }
    if (open) paintSide();
    if (scene3d && scene3d.resize) setTimeout(() => { try { scene3d.resize(); } catch (_) {} }, 0);
  }
  function sideStart() {
    let saved = null;
    try { saved = localStorage.getItem(SIDE_KEY); } catch (_) {}
    return sideWide() && saved !== '0';
  }
  function sideTopicList(g, sub) {
    const k = `${g}|${sub}`;
    if (!sideTopics.has(k)) {
      sideTopics.set(k, fetch(`/api/learning/topics?grade=${g}&subject=${sub}`, { credentials: 'same-origin' })
        .then((r) => { if (!r.ok) throw new Error('topics'); return r.json(); })
        .then((d) => d.strands || [])
        .catch((e) => { sideTopics.delete(k); throw e; }));
    }
    return sideTopics.get(k);
  }
  function sideSteps() {
    if (!T.lesson) return [];
    const list = (T.lesson.beats || []).map((b, i) => ({ i, text: (b && b.board) || `Step ${i + 1}` }));
    if (hasCheck()) list.push({ i: nBeats(), text: 'Quick check' });
    return list;
  }
  function markSide() {
    const id = T.topic ? T.topic.id : '';
    if (sideSeen.id !== id) { sideSeen.id = id; sideSeen.steps = new Set(); }
    if (T.lesson && T.step >= 0) sideSeen.steps.add(T.step);
    const locked = isStudent();
    $$('#sideNow [data-step]').forEach((b) => {
      const i = Number(b.dataset.step);
      const here = !T.answer && i === T.step;
      if (here) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.classList.toggle('is-done', !here && sideSeen.steps.has(i));
      b.disabled = locked;
    });
  }
  async function paintSide() {
    if (!$('#side')) return;
    if (!sideIsOpen()) { markSide(); return; }
    pickGrade = pickGrade || Number(T.topic && T.topic.grade) || Number(profile.grade) || 7;
    pickSubject = SUBJ.normalize(pickSubject, pickGrade);
    const id = T.topic ? T.topic.id : '';
    const key = `${pickGrade}|${pickSubject}|${id}|${nBeats()}|${hasCheck()}`;
    if (key !== sideKey) {
      sideKey = key;
      $('#sideGrade').innerHTML = [5, 6, 7, 8, 9, 10, 11, 12].map((g) => `<option value="${g}"${g === pickGrade ? ' selected' : ''}>${g}</option>`).join('');
      $('#sideSubj').innerHTML = SUBJ.forGrade(pickGrade).map((x) =>
        `<button type="button" role="tab" data-subject="${x}" aria-selected="${x === pickSubject}">${esc(SUBJ.label(x))}</button>`).join('');
      const steps = sideSteps();
      $('#sideNow').hidden = !T.topic;
      $('#sideNow').innerHTML = T.topic ? `<small>On stage</small><b>${esc(T.topic.title)}</b>${steps.length ? `<ol class="th-side-steps">${steps.map((x) =>
        `<li><button type="button" data-step="${x.i}"><span class="th-side-n"><span>${x.i < nBeats() ? x.i + 1 : '?'}</span></span><span>${esc(x.text)}</span></button></li>`).join('')}</ol>` : ''}` : '';
      const box = $('#sideList');
      const want = `${pickGrade}|${pickSubject}`;
      if (box.dataset.for !== want) { box.dataset.for = want; box.innerHTML = '<p class="th-small">Loading topics…</p>'; }
      try {
        const strands = await sideTopicList(pickGrade, pickSubject);
        if (`${pickGrade}|${pickSubject}` !== want) return;   // the grade or subject changed while this loaded
        box.innerHTML = strands.length ? strands.map((st) => `<h4>${esc(st.strand)}</h4>${st.topics.map((t) =>
          `<button type="button" data-topic="${esc(t.id)}" aria-current="${t.id === id}">${esc(t.title)}</button>`).join('')}`).join('')
          : `<p class="th-small">No ${esc(SUBJ.describe(pickSubject))} topics for grade ${pickGrade} yet.</p>`;
      } catch (_) {
        if (`${pickGrade}|${pickSubject}` !== want) return;
        box.dataset.for = ''; sideKey = '';
        box.innerHTML = '<p class="th-small">Topics didn\'t load. Check your connection and try again.</p>';
      }
    }
    markSide();
  }
  function toggleSide() {
    if (live) return;
    if (!sideIsOpen() && T.topic) {
      if (T.topic.grade) pickGrade = Number(T.topic.grade);
      if (T.topic.subject) pickSubject = T.topic.subject;
    }
    setSide(!sideIsOpen());
  }
  function openSideFresh() {
    if (live) return;
    if (T.topic && T.topic.grade) pickGrade = Number(T.topic.grade);
    if (T.topic && T.topic.subject) pickSubject = T.topic.subject;
    setSide(true, true);
  }

  // ---- full screen -------------------------------------------------------------------------
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function paintFull() {
    const on = Boolean(fsEl());
    const b = $('#fullBtn');
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    b.title = on ? 'Exit full screen' : 'Full screen';
  }
  function toggleFull() {
    const d = document.documentElement;
    try {
      if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else {
        const p = (d.requestFullscreen || d.webkitRequestFullscreen).call(d);
        if (p && p.catch) p.catch(() => toast("This browser won't go full screen here."));
      }
    } catch (_) { toast("This browser won't go full screen here."); }
  }

  function chooseTopic(id) {
    closeSheet('#topicSheet');
    if (!sideWide() && sideIsOpen()) setSide(false, true);
    const u = new URL(location.href); u.search = ''; u.searchParams.set('t', id);
    history.replaceState({}, '', u.pathname + u.search);
    loadTopic(id);
  }

  // ---- picking the teacher on the stage ------------------------------------------------
  function saveAvatar() { try { localStorage.setItem(AV_KEY, JSON.stringify(mine)); } catch (_) {} }
  function applyAvatar() {
    applyVoice();
    if (scene3d && scene3d.setAvatar) scene3d.setAvatar(curAv().avatar);
    drawBoard(); capForStep(); paintControls();
    if (isHost()) share();
  }
  function hello() {
    const a = avInfo();
    say(a.hello ? `${a.hello} Let's learn something awesome together!` : "Let's learn something awesome together!");
  }
  function paintAvatars() {
    if (!AV) return;
    const locked = isStudent();
    const cur = curAv();
    $('#avatarList').innerHTML = AV.LIST.map((x) => AV.get(x.id)).map((a) => `<button type="button" class="th-av${a.id === cur.avatar ? ' is-on' : ''}" data-avatar="${esc(a.id)}" aria-pressed="${a.id === cur.avatar}"${locked ? ' disabled' : ''}>
      <span class="th-av-face" aria-hidden="true">${a.emoji}</span><b>${esc(a.name)}</b><small>${esc(a.blurb)}</small></button>`).join('');
    const own = AV.get(cur.avatar);
    const have = (lang) => !Owl.hasLang || !Owl.voiceInfo || !Owl.voiceInfo() || Owl.hasLang(lang);
    const ownAccent = AV.ACCENTS.find((x) => x.id === own.accent) || AV.ACCENTS[0];
    $('#accentSel').innerHTML = [`<option value="">${esc(own.name.split(' ')[0] === 'Athena' ? 'Athena' : own.name)}'s own (${esc(ownAccent.name)})</option>`]
      .concat(AV.ACCENTS.map((x) => `<option value="${x.id}"${x.id === cur.accent ? ' selected' : ''}>${esc(x.name)}${have(x.lang) ? '' : ' (not on this device)'}</option>`)).join('');
    $('#accentSel').disabled = locked;
    const role = profile.role;
    $('#avatarNote').textContent = locked ? `Your teacher picked ${own.name} for this class.`
      : role === 'teacher' ? 'This is your default teacher. In your live classes, every student sees and hears this teacher.'
      : 'Pick who teaches on the stage, and how they sound. We keep it on this device.';
    const v = Owl.voiceInfo ? Owl.voiceInfo() : null;
    $('#voiceNote').textContent = Owl.isMuted() ? 'Sound is off. Turn it on with 🔊 to hear the voice.'
      : v ? `Voice on this device: ${v.name}.` : "This browser has no voices, so the teacher's words show as captions.";
  }
  function openAvatars() { paintAvatars(); openSheet('#avatarSheet'); }
  function chooseAvatar(id, speak) {
    if (!AV || isStudent()) return;
    mine.avatar = AV.get(id).id;
    saveAvatar(); applyAvatar(); paintAvatars();
    if (speak) hello();
  }

  // ---- wiring ---------------------------------------------------------------------------
  function wire() {
    $('#playBtn').addEventListener('click', () => (T.playing ? pause() : play()));
    $('#cap').addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) retryTopic(); });
    $('#nextBtn').addEventListener('click', next);
    $('#choiceRow').addEventListener('click', (e) => {
      const g = e.target.closest('[data-guess]'); if (g) { pickGuess(Number(g.dataset.guess)); return; }
      const b = e.target.closest('[data-pick]'); if (b) pickChoice(Number(b.dataset.pick));
    });
    $('#whyBtn').addEventListener('click', openWhy);
    $('#whyForm').addEventListener('submit', (e) => { e.preventDefault(); sendWhy(); });
    $('#labsBtn').addEventListener('click', openLabs);
    $('#labEndBtn').addEventListener('click', () => { const l = labsForTopic(); if (l.length === 1) openLab(l[0].id); else openLabs(); });
    $('#labList').addEventListener('click', (e) => { const b = e.target.closest('[data-lab]'); if (b) { closeSheet('#labSheet'); openLab(b.dataset.lab); } });
    $('#labClose').addEventListener('click', closeLab);
    $('#labBody').addEventListener('click', labClick);
    $('#labBody').addEventListener('input', labInput);
    $('#againBtn').addEventListener('click', restart);
    $('#newTopicBtn').addEventListener('click', openSideFresh);
    $('#avatarBtn').addEventListener('click', openAvatars);
    $('#avatarList').addEventListener('click', (e) => { const b = e.target.closest('[data-avatar]'); if (b) chooseAvatar(b.dataset.avatar, true); });
    $('#accentSel').addEventListener('change', () => { mine.accent = $('#accentSel').value; saveAvatar(); applyAvatar(); hello(); });
    $('#hearBtn').addEventListener('click', hello);
    $('#prevBtn').addEventListener('click', () => {
      if (T.answer) { if (T.answer.a && T.answer.step >= 0) playAnswer(T.answer.step - 1); else { T.answer = null; go(T.step); } }
      else go(T.step - 1);
    });
    $('#revealBtn').addEventListener('click', reveal);
    $('#muteBtn').addEventListener('click', () => { Owl.setMuted(!Owl.isMuted()); paintControls(); });
    $('#drawBtn').addEventListener('click', () => {
      drawMode = !drawMode;
      $('#scene').classList.toggle('is-drawing', drawMode);
      $('#flat').classList.toggle('is-drawing', drawMode);
      if (drawMode && scene3d && scene3d.view !== 'board') scene3d.setView('board');
      if (drawMode) toast(isStudent() ? 'Draw on the board. Your marks stay on your screen.' : isHost() ? 'Draw on the board. Your class sees it too.' : 'Draw on the board with your finger or mouse.');
      paintControls();
    });
    $('#clearBtn').addEventListener('click', clearBoard);
    $('#askBtn').addEventListener('click', () => openTalk(Voice.supported));
    $('#micBtn').addEventListener('click', () => { if (talk.mic) stopListening(); else startListening(false); });
    $('#askTo').addEventListener('click', (e) => { const b = e.target.closest('[data-to]'); if (b) setAskTo(b.dataset.to); });
    $('#keepTalking').addEventListener('change', () => { talk.keep = $('#keepTalking').checked; try { localStorage.setItem(TALK_KEY, talk.keep ? '1' : '0'); } catch (_) {} });
    $('#askSheet').addEventListener('close', () => { talk.open = false; stopListening(); });
    $('#askForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = e.submitter && e.submitter.value;
      const to = v === 'teacher' ? 'teacher' : v === 'athena' ? 'athena' : talk.to;
      submitQuestion($('#askInput').value.trim(), to);
    });
    $('#topicsBtn').addEventListener('click', toggleSide);
    $('#sideClose').addEventListener('click', () => setSide(false));
    $('#sideShade').addEventListener('click', () => setSide(false));
    $('#sideGrade').addEventListener('change', () => { pickGrade = Number($('#sideGrade').value); paintSide(); });
    $('#sideSubj').addEventListener('click', (e) => { const b = e.target.closest('button[data-subject]'); if (!b) return; pickSubject = b.dataset.subject; paintSide(); });
    $('#sideList').addEventListener('click', (e) => { const b = e.target.closest('[data-topic]'); if (b) chooseTopic(b.dataset.topic); });
    $('#sideNow').addEventListener('click', (e) => {
      const b = e.target.closest('[data-step]');
      if (!b || b.disabled || !T.lesson || isStudent()) return;
      T.answer = null;
      go(Number(b.dataset.step));
      if (!sideWide()) setSide(false, true);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sideIsOpen() && !sideWide() && !document.querySelector('dialog[open]')) setSide(false, true); });
    window.addEventListener('resize', () => { $('#sideShade').hidden = !sideIsOpen() || sideWide(); });
    if (document.fullscreenEnabled || document.webkitFullscreenEnabled) {
      $('#fullBtn').hidden = false;
      $('#fullBtn').addEventListener('click', toggleFull);
      document.addEventListener('fullscreenchange', paintFull);
      document.addEventListener('webkitfullscreenchange', paintFull);
    }
    $('#gradeSel').addEventListener('change', () => { pickGrade = Number($('#gradeSel').value); openTopics(); });
    $('#topicSheet .th-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-subject]'); if (!b) return; pickSubject = b.dataset.subject; openTopics(); });
    $('#topicList').addEventListener('click', (e) => { const b = e.target.closest('[data-topic]'); if (b) chooseTopic(b.dataset.topic); });
    $('#liveBtn').addEventListener('click', () => {
      if (!isHost() && !canHost()) { openJoin(''); return; }
      paintLive(); openSheet('#liveSheet');
    });
    $('#liveGo').addEventListener('click', () => goLive());
    document.querySelectorAll('#teachSheet [data-mode]').forEach((b) => b.addEventListener('click', () => teachMode(b.dataset.mode)));
    $('#teachForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const isNew = teachState.mode === 'new';
      const err = (msg) => { $('#teachError').textContent = msg; $('#teachError').hidden = false; };
      $('#teachError').hidden = true;
      const body = { email: $('#tEmail').value.trim(), password: $('#tPass').value };
      if (isNew) { body.firstName = $('#tFirst').value.trim(); body.lastName = $('#tLast').value.trim(); }
      if (isNew && !body.firstName) { err('Type your first name.'); $('#tFirst').focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) { err('Type your school or work email.'); $('#tEmail').focus(); return; }
      if (!body.password) { err('Type a password.'); $('#tPass').focus(); return; }
      const btn = $('#teachGo'); btn.disabled = true;
      try {
        const r = await fetch(isNew ? '/api/auth/register' : '/api/auth/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await r.json().catch(() => ({}));
        if (!r.ok || !data.user) { err(data.error || "That didn't work. Try again."); return; }
        me = data.user;
        closeSheet('#teachSheet');
        if (isKid(me)) { toast('Live classes are started by teachers. Join one with a class code.', 6000); openJoin(''); return; }
        toast(isNew ? `Welcome, ${me.firstName || 'teacher'}. Starting your class…` : 'Signed in. Starting your class…', 3000);
        startHost(null);
      } catch (_) { err("Couldn't reach Boardsy. Check the connection and try again."); }
      finally { btn.disabled = false; }
    });
    $('#liveEnd').addEventListener('click', endLive);
    $('#liveCopy').addEventListener('click', async () => {
      if (!live) return;
      const link = `${location.origin}/theater?join=${live.code}`;
      try { await navigator.clipboard.writeText(link); toast('Link copied.'); } catch (_) { toast(link, 8000); }
    });
    $('#liveRoster').addEventListener('click', (e) => { const b = e.target.closest('[data-kick]'); if (b) send({ type: 'kick', id: b.dataset.kick }); });
    $('#liveHands').addEventListener('click', (e) => {
      const r = e.target.closest('[data-replyhand]');
      if (r && live) { const h = live.hands[Number(r.dataset.replyhand)]; if (h) { send({ type: 'lower', id: h.id }); closeSheet('#liveSheet'); openTalk(Voice.supported, { id: h.id, name: h.name }); } return; }
      const b = e.target.closest('[data-askhand]'); if (!b || !live) return;
      const h = live.hands[Number(b.dataset.askhand)]; if (!h || !h.text) return;
      send({ type: 'lower', id: h.id });
      closeSheet('#liveSheet'); askAthena(h.text, h.name || 'A classmate');
    });
    $('#joinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $('#joinCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const name = $('#joinName').value.trim();
      const NK = window.BoardsyNick;
      const nick = NK ? NK.clean($('#joinNick').value) : $('#joinNick').value.trim().slice(0, 16);
      $('#joinError').hidden = true;
      if (code.length !== 6) { $('#joinError').textContent = 'The class code has 6 letters and numbers.'; $('#joinError').hidden = false; return; }
      if (!name) { $('#joinError').textContent = 'Type your first name.'; $('#joinError').hidden = false; return; }
      if (!nick) { $('#joinError').textContent = 'Pick a nickname for your seat.'; $('#joinError').hidden = false; $('#joinNick').focus(); return; }
      if (NK && !NK.ok(nick)) { $('#joinError').textContent = 'Please pick a friendlier nickname.'; $('#joinError').hidden = false; $('#joinNick').focus(); return; }
      joinClass(code, name, nick);
    });
    $$('#reactRow [data-emoji]').forEach((b) => b.addEventListener('click', () => {
      send({ type: 'react', emoji: b.dataset.emoji });
    }));
    // Clap for a great explanation: everyone in the class sees the stage celebrate.
    let lastClap = 0;
    $('#clapBtn').addEventListener('click', () => {
      const now = Date.now();
      const b = $('#clapBtn'); b.classList.remove('is-pop'); void b.offsetWidth; b.classList.add('is-pop');
      if (now - lastClap < 1200) return;
      lastClap = now;
      wakeAudio();
      if (live && live.ws && live.ws.readyState === 1) send({ type: 'clap' });
      else cheerFor(null, 1, true);
    });
    $('#handBtn').addEventListener('click', () => {
      if (isHost()) return;
      if (!isStudent()) {
        // On your own: the stage teacher sees your hand and listens for the question.
        const b = $('#handBtn'); b.classList.remove('is-pop'); void b.offsetWidth; b.classList.add('is-pop');
        const who = avInfo().name || 'Your teacher';
        setCap(`✋ ${esc(who)} sees your hand. What's your question?`);
        openTalk(Voice.supported);
        $('#askTitle').textContent = `✋ ${who} sees your hand`;
        return;
      }
      const up = !myHandUp();
      send({ type: 'raise', up });
      // Show it straight away; the room confirms it a moment later.
      const r = new Set(live.raised || []); if (up) r.add(live.seat); else r.delete(live.seat);
      live.raised = [...r];
      if (scene3d) scene3d.paintTags();
      paintControls();
      if (up) toast('Your hand is up. Everyone in the class can see it.');
    });
    $('#liveRoster').addEventListener('click', (e) => {
      const b = e.target.closest('[data-lower]'); if (!b || !isHost()) return;
      send({ type: 'lower', id: b.dataset.lower });
    });
    $('#lowerAll').addEventListener('click', () => { if (isHost()) send({ type: 'lower', id: 'all' }); });
    $$('.th-views [data-view]').forEach((b) => b.addEventListener('click', () => { if (scene3d) scene3d.setView(b.dataset.view); }));
    $('#roomBtn').addEventListener('click', () => {
      room = room === 'theater' ? 'classroom' : 'theater';
      if (scene3d) scene3d.applyRoom();
      paintControls(); share();
    });
    $$('[data-close]').forEach((b) => b.addEventListener('click', () => { const d = b.closest('dialog'); if (d) d.close(); }));
    $$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d && d.id !== 'joinSheet') d.close(); }));
    document.addEventListener('keydown', (e) => {
      if (e.target.closest && e.target.closest('input, textarea, select, dialog')) return;
      if (isStudent()) return;
      if (e.key === ' ') { e.preventDefault(); if (T.playing) pause(); else play(); }
      else if (e.key === 'ArrowRight' && T.lesson) next();
      else if (e.key === 'ArrowLeft' && T.lesson && T.step > -1) go(T.step - 1);
    });
    // Leave the way you came, or to the start page.
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.origin === location.origin && ref.pathname !== '/theater') $('#exitLink').href = ref.pathname + ref.search + ref.hash;
    } catch (_) {}
    $('#exitLink').addEventListener('click', () => { hush(); });
  }

  // ---- start ------------------------------------------------------------------------------
  wire();
  function goFlat(why) {
    if (document.body.classList.contains('is-flat')) return;
    if (scene3d) { try { scene3d.stop(); } catch (_) {} }
    scene3d = null;
    document.body.classList.add('is-flat');
    $('#scene').hidden = true;
    $('.th-views').hidden = true;
    $('#flat').hidden = false;
    // Say why in small print, so a screenshot tells us what to fix.
    if (why) { const n = $('#flatWhy'); if (n) { const w = window.BoardsyI18n ? window.BoardsyI18n.tr(String(why)) : String(why); n.textContent = `(${w.slice(0, 140)})`; n.hidden = false; } }
    $('#flatBoard').appendChild(board);
    wireFlatPen();
    // Her owl bobs while she talks.
    setInterval(() => { $('#flatOwl').classList.toggle('is-talking', talking); }, 200);
    drawBoard(); paintControls(); paintLive();
  }
  if (!hasGL()) goFlat('3D graphics are turned off or not available in this browser');
  else {
    try { scene3d = build3D(); scene3d.onFail((e) => { console.error('[theater] 3D stopped', e); goFlat(e && e.message); }); }
    catch (e) { console.error('[theater] 3D failed', e); goFlat(e && e.message); }
  }
  drawBoard(); paintControls();
  // Students pick how they look in their seat when they join.
  if (window.BoardsyPeople && window.BoardsyPeople.picker) window.BoardsyPeople.picker($('#joinLooks'), null, Number(profile.grade) || null);

  const joinCode = (qs.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const savedHost = loadJSON(sessionStorage, HOST_KEY);
  const t = qs.get('t');
  function openJoin(code) {
    $('#joinCode').value = code;
    $('#joinName').value = localStorage.getItem(NAME_KEY) || '';
    $('#joinNick').value = localStorage.getItem(NICK_KEY) || '';
    $('#joinError').hidden = true;
    setCap(code ? 'Type your name to take your seat in the class.' : 'Type the class code from your teacher to take your seat.');
    openSheet('#joinSheet');
    setTimeout(() => (code ? $('#joinName') : $('#joinCode')).focus(), 60);
  }
  if (joinCode || qs.has('join')) {
    openJoin(joinCode);
  } else if (savedHost && savedHost.code && canHost() && (!t || t === savedHost.t)) {
    // Came back to a live class this tab was running.
    startHost({ code: savedHost.code, token: savedHost.token });
  } else if (t) {
    // ?ask= comes from a homework photo: Athena works that question out on the stage.
    const ask = qs.get('ask');
    if (ask && history.replaceState) history.replaceState(history.state, '', location.pathname + location.search.replace(/([?&])ask=[^&]*(&|$)/, (m, a, b) => (b ? a : '')).replace(/[?&]$/, ''));
    loadTopic(t).then((ok) => {
      if (ok && qs.get('live') === '1' && canHost()) { paintLive(); openSheet('#liveSheet'); }
      if (ok && ask) askAthena(ask.slice(0, 500));
    });
  } else {
    setSide(true, true);
  }
  if (!joinCode && !qs.has('join') && t && sideStart()) setSide(true, true);

  // For tests.
  window.__theater = { T, setSide, paintSide, get sideOpen() { return sideIsOpen(); }, pickGuess, openLab, closeLab, get lab() { return LAB; }, cheerFor, myHandUp, go, play, pause, reveal, next, pickChoice, restart, chooseAvatar, checkInfo, textFor, get avatar() { return curAv(); }, mathOf, modelNow, get propKey() { return scene3d ? scene3d.propKey : ''; }, askAthena, loadTopic, retryTopic, get live() { return live; }, get room() { return room; }, get strokes() { return strokes; }, get has3D() { return Boolean(scene3d); }, get scene() { return scene3d; }, follow };
})();
