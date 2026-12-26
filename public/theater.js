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
  const T = { topic: null, lesson: null, step: -1, playing: false, reveal: false, pick: null, answer: null, loading: false, error: '' };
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
    return { q: String(c.q).trim(), choices: choices.filter(Boolean).length ? choices : [], answer, why, reveal };
  }
  const hasCheck = () => Boolean(checkInfo());
  // What the teacher says when the answer is shown, with a word for the student's pick.
  function revealText() {
    const ck = checkInfo();
    if (!ck) return '';
    const a = avInfo();
    let pre = '';
    if (T.pick != null && ck.answer >= 0) pre = T.pick === ck.answer ? `${a.right} ` : `${a.wrong} `;
    return pre + ck.reveal;
  }
  const lastStep = () => (hasCheck() ? nBeats() : nBeats() - 1);
  const isStudent = () => Boolean(live && live.role === 'student');
  const isHost = () => Boolean(live && live.role === 'host');
  const page = () => (T.answer ? -2 : T.step);

  function textFor(step) {
    const L = T.lesson;
    if (!L) return '';
    if (step < 0) return [avInfo().hello, L.hook].filter(Boolean).join(' ');
    if (step < nBeats()) return (L.beats[step] && (L.beats[step].say || L.beats[step].board)) || '';
    const ck = checkInfo();
    if (ck) {
      if (T.reveal) return revealText();
      const opts = ck.choices.length ? ` ${ck.choices.map((c, i) => `${LETTERS[i]}: ${c}.`).join(' ')}` : '';
      return `Quick check. ${ck.q}${opts}`;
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
    const title = T.topic ? T.topic.title : 'Boardsy theater';
    let where = '';
    if (T.answer) where = 'Your question';
    else if (T.lesson) where = T.step < 0 ? 'Let\'s start' : T.step < nBeats() ? `Step ${T.step + 1} of ${nBeats()}` : 'Quick check';
    g.textBaseline = 'middle';
    g.font = '700 46px Inter, system-ui, sans-serif';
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
      const y = fitText(g, `You asked: ${T.answer.q}`, { x: body.x, y: body.y, w: body.w, h: 170 }, { max: 58, min: 34, color: '#6d28d9', align: 'left', valign: 'top' });
      fitText(g, T.answer.a || 'Athena is thinking…', { x: body.x, y: y + 10, w: body.w, h: BH - y - 70 }, { max: 72, min: 32, weight: 600, align: 'left', valign: 'top', color: T.answer.a ? '#0f1e35' : '#64748b' });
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

    if (scene3d && scene3d.stepModel) { try { scene3d.stepModel(mathNow()); } catch (_) {} }
    const p = page();
    strokes.forEach((s) => { if (s.beat === p) drawStroke(g, s); });
    if (pending) drawStroke(g, pending);
    if (boardTex) boardTex.needsUpdate = true;
  }

  // ---- captions, controls, toasts ---------------------------------------------------
  function setCap(html) { $('#cap').innerHTML = html; }
  function capForStep() {
    if (T.loading) return setCap('Let me get the lesson ready…');
    if (T.error) return setCap(esc(T.error));
    if (!T.lesson) return setCap(`Pick a topic and ${esc(teacherName())} will explain it on the big board.`);
    const t = textFor(T.step) || (T.step < 0 ? `Let's learn ${T.topic ? T.topic.title : 'this topic'}.` : '…');
    const hint = (s) => ` <span class="th-q" style="display:inline;margin:0">${s}</span>`;
    let extra = '';
    if (T.step < 0 && !T.playing && !isStudent()) extra = hint('Press ▶ to start.');
    else if (atCheck() && !T.reveal) {
      const ck = checkInfo();
      if (isStudent()) extra = hint(T.pick != null ? `You picked ${LETTERS[T.pick]}. Your teacher will show the answer.` : ck.choices.length ? 'Tap your answer.' : 'Think it over.');
      else extra = hint(ck.choices.length ? 'Tap your answer, or Show answer.' : 'Think it over, then Show answer.');
    } else if (atEnd() && !T.playing) extra = hint(isStudent() ? "That's the lesson!" : "That's the lesson! Start over or pick a new topic.");
    setCap(esc(t) + extra);
  }

  let toastTimer = null;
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
    $('#nextBtn').disabled = !has || atEnd();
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
    $('#askBtn').disabled = !T.topic;
    $('#askBtn').textContent = '✋ Ask';
    $('#askAthena').textContent = `Ask ${teacherName()}`;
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
    $('#reactRow').hidden = !student;
    $('#topicsBtn').disabled = Boolean(live);
    $('#topicsBtn').title = live ? 'End the live class to change topic' : '';
    $('#liveBtn').hidden = student;
    $('#liveBtn').textContent = isHost() ? 'Class code' : 'Live class';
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
    const ck = atCheck() && !T.reveal ? checkInfo() : null;
    const show = Boolean(ck && ck.choices.length);
    row.hidden = !show;
    if (!show) { choiceKey = ''; return; }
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
      // At the quick check the teacher waits for an answer; at the end, the lesson stops.
      if (T.step >= lastStep() || T.step === nBeats()) {
        T.playing = false; paintControls(); capForStep(); share();
        return;
      }
      setTimeout(() => { if (seq === speakSeq && T.playing) go(T.step + 1); }, 700);
    });
  }

  function go(step) {
    if (!T.lesson) return;
    T.step = Math.max(-1, Math.min(lastStep(), step));
    T.answer = null;
    T.reveal = false;
    T.pick = null;
    drawBoard(); capForStep(); paintControls();
    if (T.playing) speakStep(); else hush();
    share();
  }

  // Next: at the quick check it shows the answer, so the lesson never sits stuck.
  function next() {
    if (!T.lesson) return;
    if (T.answer) { T.answer = null; go(T.step); return; }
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
    reveal();
  }

  function restart() {
    if (!T.lesson) return;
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
  async function postJson(url, body) {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Try again.'), { data: d });
    return d;
  }

  async function loadTopic(id) {
    hush();
    Object.assign(T, { topic: null, lesson: null, step: -1, playing: false, reveal: false, answer: null, loading: true, error: '' });
    strokes = isStudent() ? strokes : [];
    drawBoard(); capForStep(); paintControls();
    try {
      const d = await postJson('/api/tutor/explain', { topicId: id, style: 'normal' });
      T.topic = d.topic; T.lesson = d.lesson;
      if (!T.lesson || !Array.isArray(T.lesson.beats)) throw new Error("Athena couldn't explain this topic right now.");
    } catch (e) {
      T.lesson = null;
      if (e.data && e.data.topic) T.topic = e.data.topic;
      T.error = e.message || "Athena couldn't load this topic. Try again in a minute.";
    }
    T.loading = false;
    if (T.topic && scene3d) scene3d.setProp(T.topic);
    drawBoard(); capForStep(); paintControls();
    return !T.error;
  }

  // ---- asking ------------------------------------------------------------------------
  async function askAthena(q) {
    if (!T.topic) return;
    const wasPlaying = T.playing;
    T.playing = false; hush();
    T.answer = { q, a: null };
    drawBoard(); paintControls();
    setCap(`<span class="th-q">You asked: ${esc(q)}</span>Let me think…`);
    if (wasPlaying) share();
    try {
      const beat = T.step >= 0 && T.step < nBeats() ? T.lesson.beats[T.step].say : '';
      const d = await postJson('/api/tutor/ask', { topicId: T.topic.id, question: q, beat });
      T.answer.a = d.answer;
      setCap(`<span class="th-q">You asked: ${esc(q)}</span>${esc(d.answer)} <span class="th-q" style="display:inline;margin:0">Press ▶ to go on.</span>`);
      say(d.answer);
    } catch (e) {
      T.answer.a = e.message;
      setCap(`<span class="th-q">You asked: ${esc(q)}</span>${esc(e.message)}`);
    }
    drawBoard(); paintControls();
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
    scene.background = new THREE.Color(0x140c1f);
    scene.fog = new THREE.Fog(0x140c1f, 34, 80);
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 200);
    const mat = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const box = (w, h, d, c, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? mat(c) : c); m.position.set(x, y, z); (parent || scene).add(m); return m; };

    scene.add(new THREE.HemisphereLight(0xfff7ed, 0x2a1638, 0.62));
    const sun = new THREE.DirectionalLight(0xffffff, 0.35); sun.position.set(-4, 12, 10); scene.add(sun);
    const spot = new THREE.SpotLight(0xfff1d6, 1.15, 60, 0.62, 0.55, 1);
    spot.position.set(0, 16, 8); spot.target.position.set(0, 3.5, -5);
    scene.add(spot, spot.target);

    // ---- the theater ----
    const theater = new THREE.Group(); scene.add(theater);
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), mat(0x3a1830));
    carpet.rotation.x = -Math.PI / 2; theater.add(carpet);
    box(20, 1.2, 7.4, 0x7c4a22, 0, 0.6, -4.6, theater);                  // stage
    box(20.2, 0.12, 0.3, 0xf59e0b, 0, 1.2, -0.95, theater);              // stage edge
    box(44, 18, 0.5, 0x2a1638, 0, 9, -8.6, theater);                     // back wall
    [-1, 1].forEach((s) => {
      box(0.5, 18, 34, 0x24122f, 15 * s, 9, 8, theater);                 // side walls
      box(1.4, 12, 1, 0x4c1d95, 10.6 * s, 6, -1, theater);               // proscenium
    });
    box(22.6, 1.6, 1, 0x4c1d95, 0, 12.4, -1, theater);
    // Curtains: a stripe texture gives them folds.
    const cc = document.createElement('canvas'); cc.width = 256; cc.height = 4;
    const cg = cc.getContext('2d');
    const grad = cg.createLinearGradient(0, 0, 32, 0);
    grad.addColorStop(0, '#7f1d1d'); grad.addColorStop(0.5, '#dc2626'); grad.addColorStop(1, '#7f1d1d');
    cg.fillStyle = grad;
    for (let x = 0; x < 256; x += 32) { cg.save(); cg.translate(x, 0); cg.fillRect(0, 0, 32, 4); cg.restore(); }
    const ctex = new THREE.CanvasTexture(cc); ctex.wrapS = THREE.RepeatWrapping;
    const curtainMat = (rep) => { const t = ctex.clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping; t.repeat.set(rep, 1); return new THREE.MeshLambertMaterial({ map: t }); };
    [-1, 1].forEach((s) => box(2.6, 11.4, 0.3, curtainMat(1.2), 8.7 * s, 6.3, -1.4, theater));
    box(19, 1.8, 0.3, curtainMat(8), 0, 11, -1.5, theater);
    // Light beams from above, for the feel of a show.
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff1c1, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    [[-5.6, -3.4], [0, -5.4], [5.8, -3.4]].forEach(([x, z]) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.1, 11, 24, 1, true), beamMat);
      cone.position.set(x, 6.7, z); theater.add(cone);
    });

    // Rows of seats, rising toward the back, with an aisle down the middle.
    const ROW_Z = (r) => 3 + r * 1.7;
    const ROW_Y = (r) => r * 0.42;
    const SEATS = [];
    const ROWS = 8;
    for (let r = 0; r < ROWS; r += 1) {
      const h = ROW_Y(r) + 0.01;
      box(28, h, 1.7, 0x3a1830, 0, h / 2, ROW_Z(r), theater);
      for (let c = 0; c < 16; c += 1) {
        const x = (c < 8 ? -1 : 1) * (1.6 + (c % 8) * 1.45);
        SEATS.push({ x, y: ROW_Y(r), z: ROW_Z(r), r });
      }
    }
    // Fill from the front and the middle first.
    SEATS.sort((a, b) => a.r - b.r || Math.abs(a.x) - Math.abs(b.x) || a.x - b.x);
    const seatBase = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.3, 1.0), mat(0x9f1239), SEATS.length);
    const seatBack = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 1.05, 0.2), mat(0x881337), SEATS.length);
    const m4 = new THREE.Matrix4();
    SEATS.forEach((s, i) => {
      m4.makeTranslation(s.x, s.y + 0.5, s.z); seatBase.setMatrixAt(i, m4);
      m4.makeTranslation(s.x, s.y + 1.0, s.z + 0.5); seatBack.setMatrixAt(i, m4);
    });
    theater.add(seatBase, seatBack);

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
      teacher.group.position.copy(TEACHER_HOME);
      anchor.add(teacher.group);
    }
    setAvatar(curAv().avatar);

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 1.3, 28), mat(0xe2e8f0));
    pedestal.position.set(6.0, 1.85, -3.2); anchor.add(pedestal);
    const propHolder = new THREE.Group(); propHolder.position.set(6.0, 3.5, -3.2); anchor.add(propHolder);
    let prop = null;

    let propKey = '';
    function showProp(build, key) {
      // The model is a nice extra: if one can't be built, the lesson goes on without it.
      try {
        if (prop) { propHolder.remove(prop.group); prop = null; }
        prop = build();
        prop.base = prop.group.scale.x; prop.grow = 0;
        prop.group.scale.setScalar(prop.base * 0.3);
        propHolder.add(prop.group);
        propKey = key;
      } catch (e) { prop = null; propKey = ''; console.warn('[theater] model', e); }
    }
    function setProp(topic) { showProp(() => buildProp(THREE, mat, topic), `topic:${topic ? topic.id || topic.title : ''}`); }
    // Each step can bring its own model: a step that writes a function (like
    // f(x) = 2x + 3) gets that exact graph; otherwise the topic's model stays.
    function stepModel(m) {
      if (m) { if (propKey !== `fn:${m.label}`) showProp(() => buildGraphProp(THREE, mat, m), `fn:${m.label}`); }
      else if (!/^topic:/.test(propKey)) setProp(T.topic);
    }
    setProp(null);

    // Classmates: in a live class these are the students who joined; on your own,
    // a few to keep you company.
    // Seats for those few: off to the sides or further back, never right in front of you.
    const SOLO = SEATS.map((s, i) => ({ s, i })).filter(({ s }) => s.r >= 3 || Math.abs(s.x) > 4).filter((_, k) => k % 5 === 1).map(({ i }) => i).slice(0, 12);
    const KID_COLORS = [0x2563eb, 0xf59e0b, 0x16a34a, 0xdb2777, 0x7c3aed, 0x0d9488, 0xea580c, 0x0284c7];
    const SKIN = [0xf1c9a5, 0xd9a066, 0x8d5524, 0xe0ac69, 0xc68642, 0xffdbac];
    const kids = new THREE.Group(); scene.add(kids);
    function makeKid(i) {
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
    function paintKids() {
      while (kids.children.length) kids.remove(kids.children[0]);
      const list = live ? (live.seats || []).filter((s) => !(isStudent() && s === live.seat)) : SOLO;
      list.slice(0, 80).forEach((seat) => {
        const k = makeKid(seat); k.position.copy(spot3(seat)); k.userData.phase = seat * 1.7; kids.add(k);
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
      if (room === 'theater') { anchor.position.set(0, 0, 0); anchor.scale.setScalar(1); scene.background.set(0x140c1f); scene.fog.color.set(0x140c1f); spot.intensity = 1.15; }
      else { anchor.position.set(0, -0.56, -1.75); anchor.scale.setScalar(0.72); scene.background.set(0xdbe7f5); scene.fog.color.set(0xdbe7f5); spot.intensity = 0.35; }
      paintKids();
      setView(view, true);
    }

    let view = 'seat';
    const cam = { pos: new THREE.Vector3(0, 3, 10), look: new THREE.Vector3(0, 3.5, -6), toPos: new THREE.Vector3(), toLook: new THREE.Vector3() };
    let yaw = 0; let pitch = 0;
    function boardCenter() { const v = new THREE.Vector3(); boardMesh.getWorldPosition(v); return v; }
    function setView(v, jump) {
      view = v; yaw = 0; pitch = 0;
      $$('.th-views [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
      const bc = boardCenter();
      if (v === 'board') {
        const sc = anchor.scale.x;
        const fovV = (camera.fov * Math.PI) / 180;
        const needH = Math.max(BOARD_H * sc * 1.12, (BOARD_W * sc * 1.08) / Math.max(0.3, camera.aspect));
        const dist = needH / 2 / Math.tan(fovV / 2);
        cam.toPos.set(bc.x, bc.y, bc.z + dist); cam.toLook.copy(bc);
      } else if (v === 'stage') {
        if (room === 'theater') { cam.toPos.set(2.5, 3.8, 1.4); cam.toLook.set(-2.5, 3.3, -3.8); }
        else { cam.toPos.set(6.5, 2.9, 3.2); cam.toLook.set(-0.5, 2.0, -6); }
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
      const w = window.innerWidth; const h = window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = w < h ? 72 : 58;
      camera.updateProjectionMatrix();
      setView(view, false);
    }
    window.addEventListener('resize', resize);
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
      drag = { x: e.clientX, y: e.clientY, yaw, pitch };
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
      yaw = Math.max(-1.1, Math.min(1.1, drag.yaw - (e.clientX - drag.x) * 0.004));
      pitch = Math.max(-0.5, Math.min(0.6, drag.pitch + (e.clientY - drag.y) * 0.003));
    });
    const up = () => {
      if (pending) { finishStroke(); }
      drag = null; canvas.classList.remove('is-grabbing');
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    // ---- every frame ----
    const clock = new THREE.Clock();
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
      cam.pos.lerp(cam.toPos, k); cam.look.lerp(cam.toLook, k);
      camera.position.copy(cam.pos);
      dir.copy(cam.look).sub(cam.pos);
      const len = dir.length();
      dir.normalize().applyAxisAngle(yAxis, yaw);
      const side = new THREE.Vector3().crossVectors(dir, yAxis).normalize();
      dir.applyAxisAngle(side, pitch);
      target.copy(cam.pos).addScaledVector(dir, len);
      camera.lookAt(target);

      // The teacher: lips move with the voice, and they turn to point at the board with the stick.
      if (teacher) {
        const mouth = talking ? (Owl.mouth ? Owl.mouth(t) : Math.abs(Math.sin(t * 16))) : 0;
        teacher.update(t, dt, talking, mouth);
      }

      if (prop) {
        // Grows in when it changes. Graphs sway gently and keep facing the class, so a
        // line never looks backwards; other models turn slowly.
        if (prop.grow < 1) { prop.grow = Math.min(1, prop.grow + dt * 2.2); const e = 1 - Math.pow(1 - prop.grow, 3); prop.group.scale.setScalar(prop.base * (0.3 + 0.7 * e)); }
        if (prop.sway) prop.group.rotation.y = -0.3 + Math.sin(t * 0.3) * 0.28;
        else prop.group.rotation.y += dt * 0.15;
        if (prop.update) prop.update(t, dt);
      }
      kids.children.forEach((kd) => { kd.rotation.z = Math.sin(t * 1.3 + kd.userData.phase) * 0.03; });
      for (let i = floaters.length - 1; i >= 0; i -= 1) {
        const f = floaters[i]; const age = (performance.now() - f.t0) / 1000;
        f.sp.position.y += dt * 1.2; f.sp.material.opacity = Math.max(0, 1 - age / 2.6);
        if (age > 2.6) { scene.remove(f.sp); floaters.splice(i, 1); }
      }
      renderer.render(scene, camera);
    }
    draw();   // one frame now, so a device that can't draw falls back straight away
    requestAnimationFrame(frame);

    return { setProp, stepModel, setView, applyRoom, paintKids, floatEmoji, setAvatar, get propKey() { return propKey; }, get view() { return view; }, onFail(fn) { onFail = fn; }, stop() { dead = true; } };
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

  // ---- a 3D model of the topic -------------------------------------------------------
  // Chosen by words in the topic's title and strand. Each one is a few simple
  // shapes; some move.
  function pickProp(topic) {
    if (!topic) return 'welcome';
    const s = `${topic.title || ''} ${topic.strand || ''}`.toLowerCase();
    const has = (re) => re.test(s);
    if (has(/pythag|right triangle|triangle/)) return 'triangle';
    if (has(/quadratic|parabola/)) return 'parabola';
    if (has(/linear|slope|function|graph|coordinate|equation|inequalit|system/)) return 'line';
    if (has(/fraction|ratio|percent|proportion|decimal|rate/)) return 'pie';
    if (has(/probab|chance|dice/)) return 'dice';
    if (has(/statistic|data|mean|median|mode\b|histogram|plot|survey|sampl/)) return 'bars';
    if (has(/integer|negative|number line|absolute|rational|irrational|real number/)) return 'numberline';
    if (has(/volume|surface|area|prism|cylinder|cone|sphere|solid|3-d|3d|shape|geometry|angle|circle|polygon/)) return 'solids';
    if (has(/dna|gene|heredit|inherit|trait|chromosome/)) return 'dna';
    if (has(/cell|organism|tissue|bacteri|microb/)) return 'cell';
    if (has(/atom|element|matter|chemical|molecule|compound|periodic|reaction|substance|mixture/)) return 'atom';
    if (has(/planet|solar|orbit|gravity|moon|star|sun|space|universe|galax/)) return 'solar';
    if (has(/earth|weather|climate|rock|plate|volcano|ocean|water cycle|atmosphere|erosion/)) return 'earth';
    if (has(/magnet|electric|circuit|current|charge/)) return 'magnet';
    if (has(/wave|sound|light|energy|heat|thermal/)) return 'wave';
    if (has(/force|motion|speed|velocity|acceleration|newton|friction|momentum/)) return 'ramp';
    if (has(/plant|photosynth|ecosystem|food (chain|web)|habitat|tree|flower|leaf|living/)) return 'tree';
    if (has(/exponent|power|scientific notation|square root|radical/)) return 'cubes';
    return topic.subject === 'science' ? 'atom' : 'cubes';
  }

  function buildProp(THREE, mat, topic) {
    const kind = pickProp(topic);
    const g = new THREE.Group();
    const add = (geo, color, x, y, z, extra) => { const m = new THREE.Mesh(geo, mat(color, extra)); m.position.set(x || 0, y || 0, z || 0); g.add(m); return m; };
    const edges = (mesh, color) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: color || 0x0f1e35 })); l.position.copy(mesh.position); l.rotation.copy(mesh.rotation); g.add(l); };
    const tube = (pts, color, r) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, r || 0.05, 8, false), color);
    let update = null;

    if (kind === 'welcome') {
      const s = add(new THREE.IcosahedronGeometry(0.8, 0), 0x7c3aed); edges(s, 0xffffff);
    } else if (kind === 'solids') {
      edges(add(new THREE.BoxGeometry(0.8, 0.8, 0.8), 0x60a5fa, -0.55, -0.3, 0.2));
      edges(add(new THREE.CylinderGeometry(0.35, 0.35, 0.9, 24), 0xfbbf24, 0.55, -0.25, 0.25));
      edges(add(new THREE.ConeGeometry(0.4, 0.9, 24), 0xf472b6, 0, -0.25, -0.55));
      add(new THREE.SphereGeometry(0.33, 24, 16), 0x34d399, 0, 0.55, 0);
    } else if (kind === 'cubes') {
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) for (let k = 0; k < 3; k += 1) {
        const c = add(new THREE.BoxGeometry(0.42, 0.42, 0.42), [0x60a5fa, 0x3b82f6, 0x2563eb][(i + j + k) % 3], (i - 1) * 0.46, (j - 1) * 0.46, (k - 1) * 0.46);
        edges(c, 0xffffff);
      }
    } else if (kind === 'triangle') {
      // 3-4-5 triangle with a square on each side.
      const a = 0.9; const b = 1.2;
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(b, 0); sh.lineTo(0, a); sh.lineTo(0, 0);
      const tri = add(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }), 0xfbbf24, -b / 2, -a / 2, 0);
      void tri;
      const sq = (len, color, cx, cy, rot) => { const m = add(new THREE.BoxGeometry(len, len, 0.08), color, cx - b / 2, cy - a / 2, 0.02); m.rotation.z = rot; edges(m, 0xffffff); };
      sq(b, 0x60a5fa, b / 2, -b / 2, 0);
      sq(a, 0xf472b6, -a / 2, a / 2, 0);
      const c = Math.hypot(a, b); const ang = Math.atan2(-a, b);
      const mx = b / 2 + (a / c) * (c / 2); const my = a / 2 + (b / c) * (c / 2);
      sq(c, 0x34d399, mx, my, ang);
      g.scale.setScalar(0.9);
    } else if (kind === 'line' || kind === 'parabola') {
      add(new THREE.BoxGeometry(2.4, 0.03, 0.03), 0x0f1e35);
      add(new THREE.BoxGeometry(0.03, 2.4, 0.03), 0x0f1e35);
      for (let i = -4; i <= 4; i += 1) { if (i) { add(new THREE.BoxGeometry(0.01, 2.4, 0.01), 0x94a3b8, i * 0.27, 0, -0.02); add(new THREE.BoxGeometry(2.4, 0.01, 0.01), 0x94a3b8, 0, i * 0.27, -0.02); } }
      const pts = [];
      for (let x = -1.1; x <= 1.1001; x += 0.1) pts.push(new THREE.Vector3(x, kind === 'parabola' ? x * x * 0.95 - 0.7 : x * 0.75 + 0.15, 0.04));
      tube(pts, kind === 'parabola' ? 0xdb2777 : 0x2563eb, 0.045);
      const dot = add(new THREE.SphereGeometry(0.09, 16, 12), 0xf59e0b, 0, 0, 0.05);
      update = (t) => { const x = Math.sin(t * 0.9) * 1.0; dot.position.set(x, kind === 'parabola' ? x * x * 0.95 - 0.7 : x * 0.75 + 0.15, 0.06); };
    } else if (kind === 'pie') {
      const colors = [0xf59e0b, 0x60a5fa, 0x34d399, 0xf472b6];
      colors.forEach((c, i) => {
        const m = add(new THREE.CylinderGeometry(0.9, 0.9, 0.3, 32, 1, false, (i * Math.PI) / 2, Math.PI / 2), c);
        const mid = (i * Math.PI) / 2 + Math.PI / 4;
        if (i === 0) { m.position.set(Math.sin(mid) * 0.25, 0.15, Math.cos(mid) * 0.25); m.userData.out = true; }
      });
      g.rotation.x = 0.5;
      const first = g.children[0];
      update = (t) => { const o = 0.15 + Math.max(0, Math.sin(t * 1.2)) * 0.25; first.position.set(Math.sin(Math.PI / 4) * o, 0.1 + o * 0.3, Math.cos(Math.PI / 4) * o); };
    } else if (kind === 'numberline') {
      add(new THREE.BoxGeometry(2.6, 0.06, 0.06), 0x0f1e35);
      for (let i = -5; i <= 5; i += 1) add(new THREE.BoxGeometry(0.03, i ? 0.18 : 0.32, 0.03), i < 0 ? 0xdc2626 : 0x2563eb, i * 0.24, 0, 0);
      const hop = add(new THREE.SphereGeometry(0.1, 16, 12), 0xf59e0b, 0, 0.2, 0);
      update = (t) => { const p = ((t * 0.6) % 2) - 1; hop.position.set(p * 1.2, 0.18 + Math.abs(Math.sin(t * 6)) * 0.25, 0); };
    } else if (kind === 'bars') {
      [0.6, 1.1, 0.8, 1.5, 1.0].forEach((h, i) => { const m = add(new THREE.BoxGeometry(0.3, h, 0.3), [0x60a5fa, 0x34d399, 0xf59e0b, 0xf472b6, 0xa78bfa][i], (i - 2) * 0.42, h / 2 - 0.7, 0); m.userData.h = h; });
      add(new THREE.BoxGeometry(2.3, 0.04, 0.5), 0x0f1e35, 0, -0.72, 0);
      const bars = g.children.slice(0, 5);
      update = (t) => bars.forEach((m, i) => { const s = 0.75 + Math.sin(t * 1.4 + i) * 0.25; m.scale.y = s; m.position.y = (m.userData.h * s) / 2 - 0.7; });
    } else if (kind === 'dice') {
      const face = (n) => {
        const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#0f1e35';
        const P = { 1: [[64, 64]], 2: [[34, 34], [94, 94]], 3: [[30, 30], [64, 64], [98, 98]], 4: [[34, 34], [94, 34], [34, 94], [94, 94]], 5: [[30, 30], [98, 30], [64, 64], [30, 98], [98, 98]], 6: [[34, 28], [94, 28], [34, 64], [94, 64], [34, 100], [94, 100]] };
        P[n].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 11, 0, Math.PI * 2); x.fill(); });
        return new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) });
      };
      const mats = [1, 6, 2, 5, 3, 4].map(face);
      const d1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), mats); d1.position.set(-0.45, 0, 0); g.add(d1);
      const d2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), mats); d2.position.set(0.45, 0.1, 0.1); g.add(d2);
      update = (t, dt) => { d1.rotation.x += dt * 1.3; d1.rotation.z += dt * 0.9; d2.rotation.y += dt * 1.1; d2.rotation.x -= dt * 0.7; };
    } else if (kind === 'atom') {
      [[0, 0, 0, 0xef4444], [0.16, 0.08, 0, 0x60a5fa], [-0.1, 0.12, 0.12, 0xef4444], [0.04, -0.14, 0.1, 0x60a5fa], [-0.08, -0.05, -0.15, 0xef4444]]
        .forEach(([x, y, z, c]) => add(new THREE.SphereGeometry(0.15, 16, 12), c, x, y, z));
      const electrons = [];
      [0, Math.PI / 3, -Math.PI / 3].forEach((rot, i) => {
        // Each orbit is a tilted plane; the electron rides its ring.
        const pivot = new THREE.Group(); pivot.rotation.z = rot; g.add(pivot);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.012, 8, 64), mat(0x94a3b8)); ring.rotation.x = Math.PI / 2; pivot.add(ring);
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), mat(0xfacc15)); pivot.add(e);
        electrons.push({ e, speed: 1.6 + i * 0.5 });
      });
      update = (t) => electrons.forEach(({ e, speed }) => { const a = t * speed; e.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95); });
    } else if (kind === 'cell') {
      add(new THREE.SphereGeometry(1.0, 32, 24), 0x86efac, 0, 0, 0, { transparent: true, opacity: 0.35, depthWrite: false });
      add(new THREE.SphereGeometry(0.32, 20, 16), 0x7c3aed, 0.15, 0.1, 0);
      [[-0.5, -0.2, 0.3], [0.4, -0.45, -0.2], [-0.2, 0.5, -0.3], [0.55, 0.35, 0.3]].forEach(([x, y, z], i) => {
        const m = add(THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.08, 0.25, 4, 8) : new THREE.CylinderGeometry(0.08, 0.08, 0.3, 10), [0xf97316, 0xef4444, 0x0ea5e9, 0xf97316][i], x, y, z);
        m.rotation.set(i, i * 0.7, 0);
      });
    } else if (kind === 'solar') {
      add(new THREE.SphereGeometry(0.35, 24, 18), 0xfbbf24, 0, 0, 0, { emissive: 0xf59e0b, emissiveIntensity: 0.8 });
      const planets = [[0.65, 0.08, 0x94a3b8, 2.2], [0.95, 0.12, 0x60a5fa, 1.4], [1.25, 0.1, 0xef4444, 1.0]].map(([r, size, c, sp]) => {
        const ring = add(new THREE.TorusGeometry(r, 0.006, 6, 64), 0x64748b); ring.rotation.x = Math.PI / 2;
        return { p: add(new THREE.SphereGeometry(size, 16, 12), c), r, sp };
      });
      update = (t) => planets.forEach(({ p, r, sp }) => p.position.set(Math.cos(t * sp) * r, 0, Math.sin(t * sp) * r));
    } else if (kind === 'earth') {
      const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
      x.fillStyle = '#2563eb'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#16a34a';
      [[40, 40, 30, 22], [70, 85, 18, 26], [140, 45, 34, 20], [150, 80, 16, 22], [205, 60, 26, 18], [120, 120, 60, 8], [128, 6, 60, 8]].forEach(([a, b, w, h]) => { x.beginPath(); x.ellipse(a, b, w, h, 0.3, 0, Math.PI * 2); x.fill(); });
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.9, 32, 24), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) }));
      g.add(globe);
      const clouds = add(new THREE.SphereGeometry(0.95, 24, 18), 0xffffff, 0, 0, 0, { transparent: true, opacity: 0.25, depthWrite: false });
      update = (t, dt) => { clouds.rotation.y += dt * 0.15; };
      g.rotation.z = 0.4;
    } else if (kind === 'magnet') {
      add(new THREE.BoxGeometry(0.7, 0.3, 0.3), 0xdc2626, -0.35, 0, 0);
      add(new THREE.BoxGeometry(0.7, 0.3, 0.3), 0x2563eb, 0.35, 0, 0);
      [0.35, 0.55, 0.75].forEach((r) => {
        [-1, 1].forEach((s) => { const arc = add(new THREE.TorusGeometry(r + 0.4, 0.012, 6, 48, Math.PI), 0x94a3b8, 0, 0, 0); arc.rotation.z = s > 0 ? 0 : Math.PI; arc.scale.y = 0.75; });
      });
    } else if (kind === 'wave') {
      const pts = []; for (let x = -1.3; x <= 1.3001; x += 0.05) pts.push(new THREE.Vector3(x, Math.sin(x * 4) * 0.35, 0));
      tube(pts, 0x7c3aed, 0.04);
      const rider = add(new THREE.SphereGeometry(0.09, 16, 12), 0xf59e0b);
      update = (t) => { const x = ((t * 0.5) % 2.6) - 1.3; rider.position.set(x, Math.sin(x * 4) * 0.35, 0); };
    } else if (kind === 'ramp') {
      const sh = new THREE.Shape(); sh.moveTo(-1.1, -0.6); sh.lineTo(1.1, -0.6); sh.lineTo(-1.1, 0.5); sh.lineTo(-1.1, -0.6);
      const ramp = add(new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }), 0xc08a4b, 0, 0, -0.3);
      void ramp;
      const ball = add(new THREE.SphereGeometry(0.14, 16, 12), 0xdc2626);
      const slope = 1.1 / 2.2;
      update = (t) => { const p = ((t * 0.35) % 1); const x = -1.0 + p * p * 2.0; ball.position.set(x, 0.5 - (x + 1.1) * slope + 0.14 - 0.05, 0); ball.rotation.z = -x * 6; };
      g.rotation.y = 0.3;
    } else if (kind === 'dna') {
      for (let i = 0; i < 22; i += 1) {
        const y = (i - 11) * 0.09; const a = i * 0.55;
        const p1 = new THREE.Vector3(Math.cos(a) * 0.4, y, Math.sin(a) * 0.4);
        const p2 = new THREE.Vector3(-Math.cos(a) * 0.4, y, -Math.sin(a) * 0.4);
        add(new THREE.SphereGeometry(0.06, 10, 8), 0x2563eb, p1.x, p1.y, p1.z);
        add(new THREE.SphereGeometry(0.06, 10, 8), 0xdb2777, p2.x, p2.y, p2.z);
        const rung = add(new THREE.CylinderGeometry(0.018, 0.018, 0.8, 6), [0xf59e0b, 0x34d399][i % 2], 0, y, 0);
        rung.rotation.set(0, -a, Math.PI / 2);
      }
    } else if (kind === 'tree') {
      add(new THREE.CylinderGeometry(0.1, 0.16, 0.9, 12), 0x78350f, 0, -0.45, 0);
      [[0, 0.25, 0, 0.5], [-0.3, 0.05, 0.1, 0.35], [0.3, 0.1, -0.1, 0.38], [0, 0.55, 0, 0.32]].forEach(([x, y, z, r]) => add(new THREE.IcosahedronGeometry(r, 1), 0x16a34a, x, y, z));
      const sunBall = add(new THREE.SphereGeometry(0.15, 16, 12), 0xfacc15, 0.8, 0.8, 0, { emissive: 0xf59e0b, emissiveIntensity: 0.6 });
      update = (t) => { sunBall.position.y = 0.8 + Math.sin(t) * 0.1; };
    }
    return { group: g, update, kind, sway: kind === 'line' || kind === 'parabola' };
  }

  // ---- the function a step is about -------------------------------------------------------
  // Reads things like "f(x) = 2x + 3", "y = −x² + 4" or "g(x) = 3(x − 1)" in a step's
  // text, with a tiny parser (no eval), so the 3D graph can show that exact function.
  function parseFn(src) {
    const s = String(src).replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/²/g, '^2').replace(/³/g, '^3').replace(/\s+/g, '').toLowerCase();
    let i = 0;
    const fail = () => { throw new Error('not a function'); };
    function primary() {
      const c = s[i];
      if (c === 'x') { i += 1; return (x) => x; }
      if (c === '(') { i += 1; const e = expr(); if (s[i] !== ')') fail(); i += 1; return e; }
      const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) fail();
      i += m[0].length; const v = Number(m[0]); return () => v;
    }
    function power() {
      const b = primary();
      if (s[i] !== '^') return b;
      i += 1; const e = unary(); return (x) => Math.pow(b(x), e(x));
    }
    function unary() {
      if (s[i] === '-') { i += 1; const u = unary(); return (x) => -u(x); }
      if (s[i] === '+') { i += 1; return unary(); }
      return power();
    }
    function term() {
      let a = unary();
      for (;;) {
        const c = s[i];
        if (c === '*' || c === '/') { i += 1; const b = unary(); const p = a; a = c === '*' ? (x) => p(x) * b(x) : (x) => p(x) / b(x); }
        else if (c === 'x' || c === '(') { const b = power(); const p = a; a = (x) => p(x) * b(x); }   // 2x, 3(x+1)
        else return a;
      }
    }
    function expr() {
      let a = term();
      while (s[i] === '+' || s[i] === '-') { const c = s[i]; i += 1; const b = term(); const p = a; a = c === '+' ? (x) => p(x) + b(x) : (x) => p(x) - b(x); }
      return a;
    }
    const f = expr();
    if (i !== s.length) fail();
    return f;
  }
  function mathOf(text) {
    const m = /(\by|\b[fgh]\s*\(\s*x\s*\))\s*=\s*([0-9x+\-−–*×·/÷^²³().\s]+)/i.exec(String(text || ''));
    if (!m) return null;
    const rhs = m[2].replace(/[\s.+\-−–*×·/÷^(]+$/, '').trim();
    if (!/x/i.test(rhs) || rhs.length > 40) return null;
    let fn;
    try { fn = parseFn(rhs); } catch (_) { return null; }
    let finite = 0;
    for (let x = -5; x <= 5; x += 1) if (Number.isFinite(fn(x))) finite += 1;
    if (finite < 8) return null;
    return { fn, label: `${m[1].replace(/\s+/g, '')} = ${rhs.replace(/\s+/g, ' ')}` };
  }
  // The function for where the lesson is now: this step's, or the latest one before it.
  function mathNow() {
    const L = T.lesson;
    if (!L) return null;
    if (T.answer) { const a = mathOf(T.answer.a); if (a) return a; }
    const ck = checkInfo();
    const texts = (st) => (st < 0 ? [L.hook] : st < nBeats() ? [L.beats[st] && L.beats[st].board, L.beats[st] && L.beats[st].say] : [ck && ck.q]);
    for (let st = Math.min(T.step, nBeats()); st >= -1; st -= 1) {
      for (const tx of texts(st)) { const m = mathOf(tx); if (m) return m; }
    }
    return null;
  }

  // A graph of one function: axes, a grid, the curve, where it crosses the y-axis,
  // a dot that runs along it, and the function written above.
  function buildGraphProp(THREE, mat, m) {
    const root = new THREE.Group();
    const g = new THREE.Group(); g.position.y = 0.25; root.add(g);   // lifted clear of the pedestal
    const add = (geo, color, x, y, z) => { const o = new THREE.Mesh(geo, mat(color)); o.position.set(x || 0, y || 0, z || 0); g.add(o); return o; };
    const HALF = 1.1; const XMAX = 5;
    const sx = HALF / XMAX;
    let big = 0;
    for (let x = -3; x <= 3; x += 0.5) { const v = Math.abs(m.fn(x)); if (Number.isFinite(v)) big = Math.max(big, v); }
    const nice = [5, 10, 20, 25, 50, 100];
    const YMAX = nice.find((n) => n >= big * 0.9) || 100;
    const sy = HALF / YMAX;
    const step = YMAX / 5;
    add(new THREE.BoxGeometry(HALF * 2.2, 0.03, 0.03), 0x0f1e35);
    add(new THREE.BoxGeometry(0.03, HALF * 2.2, 0.03), 0x0f1e35);
    for (let k = -XMAX; k <= XMAX; k += 1) if (k) add(new THREE.BoxGeometry(0.01, HALF * 2, 0.01), 0xcbd5e1, k * sx, 0, -0.02);
    for (let k = -5; k <= 5; k += 1) if (k) add(new THREE.BoxGeometry(HALF * 2, 0.01, 0.01), 0xcbd5e1, 0, k * step * sy, -0.02);
    add(new THREE.PlaneGeometry(HALF * 2.1, HALF * 2.1), 0xffffff, 0, 0, -0.04);
    // The curve, in pieces where it leaves the grid.
    const inWin = (y) => Number.isFinite(y) && Math.abs(y) <= YMAX * 1.02;
    let run = [];
    const flush = () => {
      if (run.length > 1) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run), Math.max(8, run.length * 2), 0.04, 8, false), mat(0x2563eb)));
      run = [];
    };
    for (let x = -XMAX; x <= XMAX + 1e-9; x += 0.1) {
      const y = m.fn(x);
      if (inWin(y)) run.push(new THREE.Vector3(x * sx, y * sy, 0.04)); else flush();
    }
    flush();
    const y0 = m.fn(0);
    if (inWin(y0)) add(new THREE.SphereGeometry(0.075, 16, 12), 0x16a34a, 0, y0 * sy, 0.06);
    const dot = add(new THREE.SphereGeometry(0.09, 16, 12), 0xf59e0b, 0, 0, 0.07);
    // The function, written above the graph.
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const cx = c.getContext('2d');
    if (cx) {
      cx.fillStyle = '#ffffff'; if (cx.fillRect) cx.fillRect(0, 0, 512, 128);
      cx.fillStyle = '#1d4ed8'; cx.font = '800 64px Inter, system-ui, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      cx.fillText(m.label.replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/\*/g, '·'), 256, 66);
    }
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
    label.position.set(0, HALF + 0.38, 0); g.add(label);
    const update = (t) => {
      const x = Math.sin(t * 0.5) * XMAX * 0.9;
      const y = m.fn(x);
      dot.visible = inWin(y);
      if (dot.visible) dot.position.set(x * sx, y * sy, 0.07);
    };
    return { group: root, update, kind: 'graph', sway: true };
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
    const qr = `/qr?d=${encodeURIComponent(link)}`;
    if ($('#liveQr').getAttribute('src') !== qr) $('#liveQr').src = qr;
    $('#liveCount').textContent = String(live.count || 0);
    $('#liveRoster').innerHTML = (live.roster || []).map((s) => `<li>${esc(s.name)} <button type="button" data-kick="${esc(s.id)}" aria-label="Remove ${esc(s.name)}">✕</button></li>`).join('')
      || '<li class="th-small" style="background:none">Nobody yet. Share the code or the QR.</li>';
    $('#handsHead').hidden = !(live.hands && live.hands.length);
    $('#liveHands').innerHTML = (live.hands || []).slice(-8).reverse().map((h, i) => `<li><b>${esc(h.name)}</b>${esc(h.text || 'raised a hand')}${h.text ? ` <br><button type="button" data-askhand="${(live.hands.length - 1) - i}">Ask Athena this</button>` : ''}</li>`).join('');
  }

  let retry = 0;
  function startHost(resume) {
    if (!T.topic && !resume) return;
    const q = resume ? { host: '1', code: resume.code, token: resume.token } : { host: '1', t: T.topic.id, room };
    let ws;
    try { ws = new WebSocket(wsUrl(q)); } catch (_) { toast("Live classes need a connection to Boardsy's server."); return; }
    live = Object.assign(live || {}, { role: 'host', ws, count: 0, seats: [], roster: [], hands: (live && live.hands) || [] });
    let synced = false;
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.type === 'sync') {
        synced = true; retry = 0;
        live.code = m.code; live.token = m.token; live.count = m.count; live.seats = m.seats || [];
        try { sessionStorage.setItem(HOST_KEY, JSON.stringify({ code: m.code, token: m.token, t: m.topic && m.topic.id })); } catch (_) {}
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
        live.count = m.count; live.seats = m.seats || []; live.roster = m.roster || []; paintLive();
      } else if (m.type === 'hand') {
        live.hands.push({ id: m.id, name: m.name, text: m.text });
        toast(m.text ? `✋ ${m.name}: ${m.text}` : `✋ ${m.name} raised a hand`, 6000);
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
  function joinClass(code, name) {
    let ws;
    try { ws = new WebSocket(wsUrl({ code, name })); } catch (_) { showJoinError("Couldn't reach the class."); return; }
    joinAttempt = { code, name };
    let synced = false;
    ws.onmessage = async (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.type === 'sync') {
        synced = true;
        live = { role: 'student', ws, code: m.code, count: m.count, seats: m.seats || [], seat: m.seat };
        try { localStorage.setItem(NAME_KEY, name); } catch (_) {}
        const js = $('#joinSheet'); if (js.open) js.close();
        if (m.state && m.state.room && m.state.room !== room) { room = m.state.room; if (scene3d) scene3d.applyRoom(); }
        if (scene3d) scene3d.setView(scene3d.view, true);
        paintLive();
        if (!T.topic || T.topic.id !== m.topic.id) await loadTopic(m.topic.id);
        strokes = m.strokes || [];
        follow((live && live.lastState) || m.state || {}, true);
        toast(`You're in. Your seat is ready, ${name}.`);
      } else if (m.type === 'state') { if (live) live.lastState = m; follow(m); }
      else if (m.type === 'stroke') { strokes.push({ beat: m.beat, color: m.color, pts: m.pts }); drawBoard(); }
      else if (m.type === 'clear') { strokes = strokes.filter((s) => s.beat !== m.beat); drawBoard(); }
      else if (m.type === 'presence') { if (live) { live.count = m.count; live.seats = m.seats || []; paintLive(); if (m.host === false) setCap('Your teacher stepped away. Stay in your seat.'); } }
      else if (m.type === 'react') { if (scene3d) scene3d.floatEmoji(m.emoji, m.seat); }
      else if (m.type === 'hand:sent') toast('Sent to your teacher.');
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
        setTimeout(() => { if (!live && joinAttempt) joinClass(joinAttempt.code, joinAttempt.name); }, 2000);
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
    if (moved || first) { T.answer = null; drawBoard(); capForStep(); }
    paintControls();
    if (T.reveal && moved) say(revealText());
    else if (T.playing && (moved || started)) say(textFor(T.step));
    else if (!T.playing && moved) hush();
  }

  // ---- sheets ---------------------------------------------------------------------------
  function openSheet(id) { const d = $(id); if (d.open) return; if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  function closeSheet(id) { const d = $(id); if (d.open) d.close(); }

  let pickGrade = Number(profile.grade) || null;
  let pickSubject = profile.subject === 'science' ? 'science' : 'math';
  async function openTopics() {
    if (live) return;
    if (T.topic && T.topic.grade) pickGrade = Number(T.topic.grade);
    if (T.topic && T.topic.subject) pickSubject = T.topic.subject === 'science' ? 'science' : 'math';
    pickGrade = pickGrade || 7;
    $('#gradeSel').innerHTML = [5, 6, 7, 8, 9, 10, 11, 12].map((g) => `<option value="${g}"${g === pickGrade ? ' selected' : ''}>${g}</option>`).join('');
    $$('#topicSheet .th-seg button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.subject === pickSubject)));
    openSheet('#topicSheet');
    const box = $('#topicList');
    box.innerHTML = '<p class="th-small">Loading topics…</p>';
    try {
      const r = await fetch(`/api/learning/topics?grade=${pickGrade}&subject=${pickSubject}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('topics');
      const d = await r.json();
      const strands = d.strands || [];
      box.innerHTML = strands.length ? strands.map((s) => `<h4>${esc(s.strand)}</h4>${s.topics.map((t) => `<button type="button" data-topic="${esc(t.id)}">${esc(t.title)}</button>`).join('')}`).join('')
        : `<p class="th-small">No ${esc(pickSubject)} topics for grade ${pickGrade} yet.</p>`;
    } catch (_) { box.innerHTML = '<p class="th-small">Topics didn\'t load. Check your connection and try again.</p>'; }
  }

  function chooseTopic(id) {
    closeSheet('#topicSheet');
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
    $('#avatarList').innerHTML = AV.LIST.map((a) => `<button type="button" class="th-av${a.id === cur.avatar ? ' is-on' : ''}" data-avatar="${esc(a.id)}" aria-pressed="${a.id === cur.avatar}"${locked ? ' disabled' : ''}>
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
    $('#nextBtn').addEventListener('click', next);
    $('#choiceRow').addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) pickChoice(Number(b.dataset.pick)); });
    $('#againBtn').addEventListener('click', restart);
    $('#newTopicBtn').addEventListener('click', openTopics);
    $('#avatarBtn').addEventListener('click', openAvatars);
    $('#avatarList').addEventListener('click', (e) => { const b = e.target.closest('[data-avatar]'); if (b) chooseAvatar(b.dataset.avatar, true); });
    $('#accentSel').addEventListener('change', () => { mine.accent = $('#accentSel').value; saveAvatar(); applyAvatar(); hello(); });
    $('#hearBtn').addEventListener('click', hello);
    $('#prevBtn').addEventListener('click', () => { if (T.answer) { T.answer = null; go(T.step); } else go(T.step - 1); });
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
    $('#askBtn').addEventListener('click', () => { $('#askInput').value = ''; openSheet('#askSheet'); setTimeout(() => $('#askInput').focus(), 50); });
    $('#askForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('#askInput').value.trim();
      if (!q) return;
      closeSheet('#askSheet');
      const to = e.submitter && e.submitter.value;
      if (to === 'teacher') send({ type: 'hand', text: q });
      else askAthena(q);
    });
    $('#topicsBtn').addEventListener('click', openTopics);
    $('#gradeSel').addEventListener('change', () => { pickGrade = Number($('#gradeSel').value); openTopics(); });
    $$('#topicSheet .th-seg button').forEach((b) => b.addEventListener('click', () => { pickSubject = b.dataset.subject; openTopics(); }));
    $('#topicList').addEventListener('click', (e) => { const b = e.target.closest('[data-topic]'); if (b) chooseTopic(b.dataset.topic); });
    $('#liveBtn').addEventListener('click', () => { paintLive(); openSheet('#liveSheet'); });
    $('#liveGo').addEventListener('click', () => startHost(null));
    $('#liveEnd').addEventListener('click', endLive);
    $('#liveCopy').addEventListener('click', async () => {
      if (!live) return;
      const link = `${location.origin}/theater?join=${live.code}`;
      try { await navigator.clipboard.writeText(link); toast('Link copied.'); } catch (_) { toast(link, 8000); }
    });
    $('#liveRoster').addEventListener('click', (e) => { const b = e.target.closest('[data-kick]'); if (b) send({ type: 'kick', id: b.dataset.kick }); });
    $('#liveHands').addEventListener('click', (e) => {
      const b = e.target.closest('[data-askhand]'); if (!b || !live) return;
      const h = live.hands[Number(b.dataset.askhand)]; if (!h || !h.text) return;
      closeSheet('#liveSheet'); askAthena(h.text);
    });
    $('#joinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $('#joinCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const name = $('#joinName').value.trim();
      $('#joinError').hidden = true;
      if (code.length !== 6) { $('#joinError').textContent = 'The class code has 6 letters and numbers.'; $('#joinError').hidden = false; return; }
      if (!name) { $('#joinError').textContent = 'Type your first name.'; $('#joinError').hidden = false; return; }
      joinClass(code, name);
    });
    $$('#reactRow [data-emoji]').forEach((b) => b.addEventListener('click', () => {
      send({ type: 'react', emoji: b.dataset.emoji });
    }));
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
    if (why) { const n = $('#flatWhy'); if (n) { n.textContent = `(${String(why).slice(0, 140)})`; n.hidden = false; } }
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

  const joinCode = (qs.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const savedHost = loadJSON(sessionStorage, HOST_KEY);
  const t = qs.get('t');
  if (joinCode || qs.has('join')) {
    $('#joinCode').value = joinCode;
    $('#joinName').value = localStorage.getItem(NAME_KEY) || '';
    setCap('Type your name to take your seat in the class.');
    openSheet('#joinSheet');
    setTimeout(() => (joinCode ? $('#joinName') : $('#joinCode')).focus(), 60);
  } else if (savedHost && savedHost.code && (!t || t === savedHost.t)) {
    // Came back to a live class this tab was running.
    startHost({ code: savedHost.code, token: savedHost.token });
  } else if (t) {
    loadTopic(t).then((ok) => { if (ok && qs.get('live') === '1') { paintLive(); openSheet('#liveSheet'); } });
  } else {
    openTopics();
  }

  // For tests.
  window.__theater = { T, go, play, pause, reveal, next, pickChoice, restart, chooseAvatar, checkInfo, textFor, get avatar() { return curAv(); }, mathOf, get propKey() { return scene3d ? scene3d.propKey : ''; }, askAthena, loadTopic, pickProp, get live() { return live; }, get room() { return room; }, get strokes() { return strokes; }, get has3D() { return Boolean(scene3d); }, follow };
})();
