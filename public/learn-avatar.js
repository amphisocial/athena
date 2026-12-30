/*
 * learn-avatar.js — Athena, the owl who explains things on /learn and /teach.
 *
 * Drawn in SVG and animated with CSS, so it costs nothing to run. Her voice is
 * the browser's own speech synthesis, spoken a sentence at a time with pauses,
 * rising questions and a pitch that moves (speech-text.js), or, when the site has
 * one turned on, a lifelike AI voice made on the server (/api/tts). While she speaks
 * her beak moves; when the browser has no voice, or the student turned sound
 * off, she still "talks" for roughly as long as the line would take to read.
 *
 * Exposes window.AthenaAvatar:
 *   mountAll()                draw the owl into every [data-owl] element
 *   speak(text) -> Promise    say a line (resolves when finished or stopped)
 *   stop()                    stop talking
 *   setMuted(bool), isMuted()
 *   mood(name)                'happy' | 'think' | '' (eyes/brow pose)
 *   setStyle({ lang, prefer, gender, pitch, rate, lilt, pause, neural, mood })
 *                             a voice for a stage character: lilt is how much the pitch
 *                             moves, pause stretches the quiet between sentences, neural
 *                             and mood pick the lifelike voice and its manner
 *   hasLang('en-GB'), voiceInfo()                    what this device's voices can do
 *   mouth(t)                  how open the mouth is now (0..1), for lip movement
 *   viseme()                  the lip shape now, { open, wide, round }, from the words being said
 */
(function () {
  'use strict';

  const OWL_SVG = `
<svg class="owl" viewBox="0 0 120 120" role="img" aria-label="Athena the owl">
  <g class="owl-body">
    <ellipse cx="60" cy="112" rx="30" ry="4" class="owl-shadow"/>
    <path class="owl-wing owl-wing-l" d="M24 62c-8 10-8 28 2 38 4-12 6-24 4-36z"/>
    <path class="owl-wing owl-wing-r" d="M96 62c8 10 8 28-2 38-4-12-6-24-4-36z"/>
    <path class="owl-fill" d="M60 18c-22 0-36 14-36 36v22c0 20 16 32 36 32s36-12 36-32V54c0-22-14-36-36-36z"/>
    <path class="owl-belly" d="M60 58c-13 0-20 9-20 21 0 14 9 22 20 22s20-8 20-22c0-12-7-21-20-21z"/>
    <path class="owl-tuft" d="M30 30l-6-16 16 8zM90 30l6-16-16 8z"/>
    <g class="owl-belly-marks"><path d="M52 76q3 3 6 0M62 76q3 3 6 0M56 86q3 3 6 0"/></g>
    <circle class="owl-eye-ring" cx="44" cy="48" r="15"/>
    <circle class="owl-eye-ring" cx="76" cy="48" r="15"/>
    <g class="owl-eyes">
      <circle class="owl-eye" cx="44" cy="48" r="11"/>
      <circle class="owl-eye" cx="76" cy="48" r="11"/>
      <g class="owl-pupils">
        <circle class="owl-pupil" cx="45" cy="49" r="5.5"/>
        <circle class="owl-pupil" cx="77" cy="49" r="5.5"/>
        <circle class="owl-glint" cx="47" cy="46.5" r="1.8"/>
        <circle class="owl-glint" cx="79" cy="46.5" r="1.8"/>
      </g>
      <rect class="owl-lid" x="31" y="35" width="26" height="0" rx="4"/>
      <rect class="owl-lid" x="63" y="35" width="26" height="0" rx="4"/>
    </g>
    <path class="owl-brow owl-brow-l" d="M33 32q11-6 21 0"/>
    <path class="owl-brow owl-brow-r" d="M66 32q10-6 21 0"/>
    <g class="owl-beak">
      <path class="owl-beak-top" d="M54 60l6-4 6 4-6 7z"/>
      <path class="owl-beak-bottom" d="M56 64l4 3 4-3-4 6z"/>
    </g>
    <g class="owl-cap">
      <path d="M36 22l24-10 24 10-24 9z"/>
      <path class="owl-tassel" d="M80 21v10"/>
    </g>
  </g>
</svg>`;

  let muted = false;
  try { muted = localStorage.getItem('athena.muted') === '1'; } catch (_) {}
  const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
  let voice = null;
  let current = null; // { resolve, timer }

  // A voice style can ask for an accent (lang), a man's or woman's voice, and a pitch
  // and speed. The 3D theater sets one for each stage character.
  let style = null;   // { lang, prefer, gender, pitch, rate }
  const FEMALE = /samantha|karen|moira|tessa|serena|fiona|victoria|allison|ava|susan|zira|aria|jenny|libby|sonia|natasha|veena|catherine|kate|female|hazel|heera|neerja|emily|joanna|salli|kimberly|nicky|martha|ellie|paulina|m[oó]nica|marisol|sabina|helena|dalia|elvira|lucia|ximena|am[eé]lie|audrey|aur[eé]lie|denise|julie|hortense|marie|sylvie|chantal|virginie/i;
  const MALE = /daniel|alex\b|fred|rishi|oliver|arthur|gordon|\btom\b|aaron|\bmale|david|mark|guy|ryan|thomas|\blee\b|ravi|prabhat|james|william|liam|george|rocko|grandpa|reed|eddy|jorge|juan|diego|ra[uú]l|pablo|[aá]lvaro|jos[eé]|henri|\bpaul\b|claude|nicolas|jacques|antoine|gerard|alain/i;
  // Voices in the language the student picked on the first screen (English, Spanish or French).
  const siteLang = () => (window.BoardsyI18n && window.BoardsyI18n.lang()) || 'en';
  const siteSpeech = () => (window.BoardsyI18n && window.BoardsyI18n.speech()) || 'en-US';
  const enVoices = () => (synth ? synth.getVoices().filter((v) => new RegExp('^' + siteLang() + '(-|_|$)', 'i').test(v.lang)) : []);
  const sameLang = (v, lang) => String(v.lang).replace('_', '-').toLowerCase() === String(lang).toLowerCase();

  // Voices that sound like a person rather than a machine, by the names devices give them.
  const GOOD = /natural|neural|premium|enhanced|siri|online|wavenet|studio/i;
  const BAD = /compact|espeak|robot|whisper|bad news|bells|boing|bubbles|cellos|zarvox|trinoids|albert|jester|organ|superstar|wobble|deranged|hysterical|bahh|good news|pipe/i;
  // The best of a list: a natural-sounding voice, then one made on the device (quick to start).
  function best(list) {
    const ok = list.filter((v) => !BAD.test(v.name));
    const pool = ok.length ? ok : list;
    return pool.find((v) => GOOD.test(v.name)) || pool.find((v) => /google/i.test(v.name)) || pool.find((v) => v.localService) || pool[0];
  }
  function pickVoice() {
    if (!synth) return null;
    const vs = enVoices();
    if (!vs.length) return null;
    if (style && style.lang) {
      let pool = vs.filter((v) => sameLang(v, style.lang));
      if (style.prefer) { const p = pool.filter((v) => style.prefer.test(v.name)); if (p.length) pool = p; }
      if (!pool.length) pool = vs.filter((v) => sameLang(v, siteSpeech()));
      if (!pool.length) pool = vs;
      const want = style.gender === 'm' ? MALE : style.gender === 'f' ? FEMALE : null;
      const byGender = want ? pool.filter((v) => want.test(v.name)) : [];
      return best(byGender.length ? byGender : pool);
    }
    const prefer = {
      en: ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Karen', 'Moira', 'Tessa', 'Serena'],
      es: ['Paulina', 'Mónica', 'Monica', 'Google español de Estados Unidos', 'Google español', 'Microsoft Dalia', 'Microsoft Sabina', 'Microsoft Elvira', 'Microsoft Helena'],
      fr: ['Amélie', 'Amelie', 'Audrey', 'Aurélie', 'Google français', 'Microsoft Denise', 'Microsoft Julie', 'Microsoft Hortense']
    }[siteLang()] || [];
    // The device's most natural voices first (Siri, Premium, Enhanced and the newer
    // "Natural" voices sound like a person), then the usual good ones.
    for (const name of prefer) {
      const v = vs.find((x) => x.name.indexOf(name) === 0 && GOOD.test(x.name));
      if (v) return v;
    }
    const lifelike = vs.filter((v) => GOOD.test(v.name) && sameLang(v, siteSpeech()) && !MALE.test(v.name));
    if (lifelike.length) return best(lifelike);
    for (const name of prefer) {
      const v = vs.find((x) => x.name.indexOf(name) === 0);
      if (v) return v;
    }
    return vs.find((v) => sameLang(v, siteSpeech())) || vs[0];
  }
  function setStyle(next) {
    style = next || null;
    voice = pickVoice();
  }
  // Whether this device has a voice for an accent, like en-GB.
  const hasLang = (lang) => enVoices().some((v) => sameLang(v, lang));
  // Whether the chosen voice is a man's or a woman's, as far as its name tells.
  function voiceInfo() {
    if (!voice) voice = pickVoice();
    if (!voice) return null;
    return { name: voice.name, lang: voice.lang, gender: MALE.test(voice.name) ? 'm' : FEMALE.test(voice.name) ? 'f' : '' };
  }
  // How open the mouth is right now (0 to 1), timed to the words when the browser says where it is.
  let lastWord = 0;
  function mouth(t) {
    if (!current || current.gap) return 0;
    const since = (performance.now() - lastWord) / 1000;
    const wobble = 0.55 + 0.45 * Math.sin(t * 17) * Math.sin(t * 5.3);
    if (since < 0.35) return Math.max(0.15, (1 - since / 0.35) * 0.9 + wobble * 0.25);
    return Math.max(0.08, wobble * 0.8);
  }

  // Lip shapes from the words: where the voice is in the line, and the letters there.
  // { open, wide, round } from 0 to 1: "ah" opens wide, "ee" stretches, "oo" rounds,
  // and m, b and p close the lips.
  let say = null;   // { text, t0, at, atT, end, cps, el }
  const SHAPE = (c) => {
    if (/[aáà]/.test(c)) return [0.95, 0.35, 0];
    if (/[eéèê]/.test(c)) return [0.55, 0.85, 0];
    if (/[iíyï]/.test(c)) return [0.38, 1, 0];
    if (/[oóô]/.test(c)) return [0.7, 0, 0.9];
    if (/[uúüwq]/.test(c)) return [0.35, 0, 1];
    if (/[mbp]/.test(c)) return [0, 0.15, 0.1];
    if (/[fv]/.test(c)) return [0.12, 0.45, 0];
    if (/[a-zñç0-9]/.test(c)) return [0.3, 0.4, 0.1];
    return [0.04, 0.2, 0];
  };
  function sayAt(text, el, cps) { say = { text: String(text || '').toLowerCase(), t0: performance.now(), at: null, atT: 0, end: 0, cps: cps || 13, el: el || null }; }
  function viseme() {
    if (!current || current.gap || !say || !say.text) return null;
    const L = say.text.length; const now = performance.now();
    let idx;
    if (say.el && say.el.duration > 0 && isFinite(say.el.duration) && !say.el.paused) idx = (say.el.currentTime / say.el.duration) * L;
    else if (say.at != null) idx = Math.min(say.end, say.at + ((now - say.atT) / 1000) * say.cps);
    else idx = ((now - say.t0) / 1000) * say.cps % (L + 6);
    const i = Math.floor(idx); const f = idx - i;
    const a = SHAPE(say.text[i] || ' '); const b = SHAPE(say.text[i + 1] || ' ');
    const k = f * f * (3 - 2 * f);
    return { open: a[0] + (b[0] - a[0]) * k, wide: a[1] + (b[1] - a[1]) * k, round: a[2] + (b[2] - a[2]) * k };
  }

  function owls() { return Array.prototype.slice.call(document.querySelectorAll('[data-owl]')); }
  function setTalking(on) { owls().forEach((el) => el.classList.toggle('is-talking', !!on)); }
  function mood(name) {
    owls().forEach((el) => {
      el.classList.remove('mood-happy', 'mood-think');
      if (name) el.classList.add(`mood-${name}`);
    });
  }

  function mountAll() {
    owls().forEach((el) => { if (!el.querySelector('svg')) el.innerHTML = OWL_SVG; });
    // Blink every few seconds, a little irregularly so it feels alive.
    if (!mountAll.blinking) {
      mountAll.blinking = true;
      const blink = () => {
        owls().forEach((el) => { el.classList.add('is-blinking'); setTimeout(() => el.classList.remove('is-blinking'), 160); });
        setTimeout(blink, 2600 + Math.random() * 3200);
      };
      setTimeout(blink, 1800);
    }
  }

  // ---- making sound work on phones ----
  // iPhones and iPads (every browser there is Safari underneath) and Chrome
  // only let a page talk after the person has tapped something. So on the
  // first tap or key anywhere we "wake" the voice with a silent line and a
  // silent sound, and if a line was blocked before that, we say it again.
  const ua = navigator.userAgent || '';
  const isApple = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  let unlocked = false;
  let blockedLine = null;   // a line the browser refused to say before a tap
  function silentWavUrl() {
    // 0.1 s of silence as a tiny WAV, made here so there is nothing to download.
    const n = 800; const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
    const w = (o, str) => { for (let i = 0; i < str.length; i += 1) v.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    hideTapHint();
    // A silent sound puts the phone's audio in "playback" mode.
    try { const a = audioEl() || new Audio(); a.setAttribute('playsinline', ''); a.src = silentWavUrl(); const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
    if (synth) {
      try { synth.resume(); } catch (_) {}
      if (!voice) voice = pickVoice();
      if (!synth.speaking && !synth.pending) {
        try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (_) {}
      }
    }
    if (blockedLine && !muted && current && current.retry) { blockedLine = null; current.retry(); }
  }
  ['pointerdown', 'touchend', 'keydown', 'click'].forEach((ev) => document.addEventListener(ev, unlock, { capture: true, passive: true }));

  // A small "tap to hear" button, shown only if the browser blocked her voice.
  let hint = null;
  function showTapHint() {
    if (hint || unlocked || muted || !document.body) return;
    hint = document.createElement('button');
    hint.type = 'button';
    hint.className = 'athena-tap-hint';
    hint.textContent = '🔊 Tap to hear Athena';
    hint.setAttribute('style', 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 70px);transform:translateX(-50%);z-index:9999;border:0;border-radius:999px;padding:10px 16px;font:700 15px/1 Inter,system-ui,sans-serif;background:#7c3aed;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer');
    hint.addEventListener('click', unlock);
    document.body.appendChild(hint);
  }
  function hideTapHint() { if (hint) { hint.remove(); hint = null; } }

  // Desktop Chrome stops a long line after about 15 seconds unless nudged.
  const needsNudge = /Chrome\//.test(ua) && !/Mobile|Android/.test(ua) && !isApple;
  let nudge = null;

  function stop() {
    if (nudge) { clearInterval(nudge); nudge = null; }
    if (synth && (synth.speaking || synth.pending)) { try { synth.cancel(); } catch (_) {} }
    if (player) { try { player.pause(); player.onended = null; player.onerror = null; } catch (_) {} }
    if (current) {
      clearTimeout(current.timer); clearTimeout(current.wait);
      if (current.url) { try { URL.revokeObjectURL(current.url); } catch (_) {} }
      const r = current.resolve; current = null; r();
    }
    setTalking(false);
  }

  // Roughly how long it takes to read a line, so silent mode still paces.
  const readMs = (text) => Math.min(9000, Math.max(1400, String(text).split(/\s+/).length * 260));

  // ---- a lifelike AI voice, when the site has one turned on ----
  // The server says whether it can make speech (GET /api/tts/status). Then English
  // lines are spoken by that voice, a sentence at a time, the next one made while
  // the current one plays. Anything that goes wrong falls back to the browser's voice.
  const SP = () => window.BoardsySpeech;
  let neural = null;          // null: not asked yet; false: off; true: on
  let neuralFails = 0;
  const NV = ['autumn', 'diana', 'hannah', 'austin', 'daniel', 'troy'];
  function askNeural() {
    if (neural !== null || typeof fetch !== 'function' || !/^https?:$/.test(location.protocol)) { if (neural === null) neural = false; return; }
    neural = false;
    fetch('/api/tts/status', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((d) => { neural = Boolean(d && d.on); }).catch(() => {});
  }
  askNeural();
  const neuralFor = () => neural === true && neuralFails < 3 && siteLang() === 'en' && !(style && style.lang && !/^en/i.test(style.lang));
  let player = null;           // one audio element, woken by the first tap, reused for every line
  function audioEl() {
    if (!player && typeof Audio === 'function') { player = new Audio(); player.setAttribute('playsinline', ''); player.preload = 'auto'; }
    return player;
  }
  function fetchClip(text) {
    const v = style && NV.indexOf(style.neural) >= 0 ? style.neural : 'autumn';
    const body = JSON.stringify({ text, voice: v, mood: (style && style.mood) || '' });
    return fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body })
      .then((r) => { if (!r.ok) throw new Error(`tts ${r.status}`); return r.blob(); })
      .then((b) => URL.createObjectURL(b));
  }

  // The style a character speaks with: pitch and pace, how much the voice moves
  // (lilt) and how long they pause between sentences.
  const voiceShape = () => ({
    pitch: style && style.pitch ? style.pitch : 1.08,
    rate: style && style.rate ? style.rate : 1.0,
    lilt: style && style.lilt != null ? style.lilt : 0.08,
    pause: style && style.pause ? style.pause : 1
  });

  function speak(text) {
    stop();
    const line = String((window.BoardsyI18n ? window.BoardsyI18n.tr(text) : text) || '').trim();
    if (!line) return Promise.resolve();
    return new Promise((resolve) => {
      current = { resolve, timer: null, gap: false };
      const me = current;
      setTalking(true);
      const alive = () => current === me;
      const finish = () => {
        if (!alive()) return;
        clearTimeout(me.timer); clearTimeout(me.wait);
        if (me.url) { try { URL.revokeObjectURL(me.url); } catch (_) {} }
        current = null; setTalking(false); resolve();
      };
      if (muted || (!synth && !neuralFor())) {
        // No voice: animate the beak for a reading-length moment.
        sayAt(line, null, line.length / Math.max(1, readMs(line) / 1000));
        me.timer = setTimeout(finish, readMs(line));
        return;
      }
      const lang = siteLang();
      const parts = SP() ? SP().chunks(line, lang) : [{ text: line, kind: 's', pause: 0, words: line.split(/\s+/).length }];
      if (!parts.length) { finish(); return; }
      const shape = voiceShape();
      // Some browsers never say a line has ended; never leave the student waiting.
      const guard = () => { clearTimeout(me.timer); me.timer = setTimeout(finish, readMs(line) * 2 + 4000 + parts.length * 600); };
      guard();
      let i = 0;
      const next = () => {
        if (!alive()) return;
        me.gap = false;
        if (i >= parts.length) { finish(); return; }
        const k = i; i += 1;
        const after = () => {
          if (!alive()) return;
          const pause = Math.round((parts[k].pause || 0) * shape.pause * (me.neural ? 0.6 : 1));
          if (k >= parts.length - 1) { finish(); return; }
          me.gap = true;
          me.wait = setTimeout(next, pause);
        };
        if (me.neural) playNeural(k, after); else sayBrowser(k, after);
      };

      // ---- the browser's own voice, one piece at a time ----
      let started = false;
      const sayBrowser = (k, after) => {
        if (!synth) { me.wait = setTimeout(after, readMs(parts[k].text)); return; }
        const ch = parts[k];
        const u = new SpeechSynthesisUtterance(ch.text);
        if (!voice) voice = pickVoice();
        if (voice) u.voice = voice;
        u.lang = (voice && voice.lang) || siteSpeech();
        // With a man's character but only a woman's voice on the device (or the other way round), the pitch helps.
        const pr = SP() ? SP().prosody(ch, k, parts.length, shape) : { pitch: shape.pitch, rate: shape.rate };
        let pitch = pr.pitch;
        if (style && style.gender && voice) {
          const vg = MALE.test(voice.name) ? 'm' : FEMALE.test(voice.name) ? 'f' : '';
          if (style.gender === 'm' && vg !== 'm') pitch = Math.min(pitch, 0.78);
          if (style.gender === 'f' && vg === 'm') pitch = Math.max(pitch, 1.3);
        }
        u.rate = pr.rate; u.pitch = Math.max(0.1, Math.min(2, pitch));
        u.onboundary = (e) => {
          lastWord = performance.now();
          if (say && e && typeof e.charIndex === 'number') { say.at = e.charIndex; say.atT = lastWord; const sp = say.text.indexOf(' ', e.charIndex); say.end = sp < 0 ? say.text.length : sp + 0.5; }
        };
        let done = false;
        const end = () => { if (done) return; done = true; after(); };
        u.onstart = () => { started = true; lastWord = performance.now(); sayAt(ch.text, null, 13 * (u.rate || 1)); if (blockedLine === line) blockedLine = null; hideTapHint(); };
        u.onend = end;
        u.onerror = (e) => {
          // Blocked until a tap: keep the line, show the hint, still pace the lesson.
          if (e && (e.error === 'not-allowed' || e.error === 'audio-busy') && !unlocked) { blockedLine = line; showTapHint(); }
          if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
          if (!alive()) return;
          if (!started) { clearTimeout(me.timer); me.timer = setTimeout(finish, readMs(line)); return; }
          end();
        };
        const go = () => {
          if (!alive()) return;
          try { synth.speak(u); } catch (_) { finish(); return; }
          if (needsNudge) { if (nudge) clearInterval(nudge); nudge = setInterval(() => { if (!synth.speaking) { clearInterval(nudge); nudge = null; return; } try { synth.pause(); synth.resume(); } catch (_) {} }, 10000); }
        };
        // After the first tap, say the line that was blocked, from where it stopped.
        me.retry = () => { if (!alive() || started) return; guard(); go(); };
        // Speaking straight after cancel() is dropped by Safari and Chrome; wait a moment.
        if (synth.speaking || synth.pending) { try { synth.cancel(); } catch (_) {} setTimeout(go, 80); } else go();
      };

      // ---- the lifelike voice: fetch each piece, play it, fetch the next meanwhile ----
      const clips = []; const clipText = [];
      const clip = (k) => {
        if (!clips[k]) {
          const max = 190;
          const pieces = SP() ? SP().fit(parts[k].text, max) : [parts[k].text.slice(0, max)];
          clipText[k] = pieces;
          clips[k] = Promise.all(pieces.map(fetchClip));
          clips[k].catch(() => {});
        }
        return clips[k];
      };
      const playNeural = (k, after) => {
        const el = audioEl();
        clip(k).then((urls) => {
          if (!alive()) { urls.forEach((u) => URL.revokeObjectURL(u)); return; }
          if (k + 1 < parts.length) clip(k + 1);
          let j = 0;
          const one = () => {
            if (!alive()) return;
            if (j >= urls.length) { after(); return; }
            const url = urls[j]; j += 1;
            me.url = url;
            el.onended = () => { URL.revokeObjectURL(url); me.url = null; one(); };
            el.onerror = () => { URL.revokeObjectURL(url); me.url = null; fail(k, after); };
            el.src = url;
            sayAt((clipText[k] || [])[j - 1] || parts[k].text, el, 14);
            const talkTick = setInterval(() => { if (!alive() || el.paused) { clearInterval(talkTick); return; } lastWord = performance.now(); }, 140);
            const p = el.play();
            if (p && p.catch) p.catch((e) => { clearInterval(talkTick); if (e && e.name === 'NotAllowedError' && !unlocked) { blockedLine = line; showTapHint(); } fail(k, after); });
          };
          one();
        }).catch(() => fail(k, after));
      };
      // A piece the lifelike voice couldn't make: the browser's voice says the rest.
      const fail = (k, after) => {
        if (!alive()) return;
        neuralFails += 1;
        me.neural = false;
        sayBrowser(k, after);
      };

      me.neural = neuralFor();
      // Before any tap, a phone may stay silent without saying why.
      if (!unlocked && !me.neural) { blockedLine = line; setTimeout(() => { if (!started && blockedLine === line && alive()) showTapHint(); }, 1200); }
      next();
    });
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem('athena.muted', muted ? '1' : '0'); } catch (_) {}
    if (muted && synth) { try { synth.cancel(); } catch (_) {} }
    if (muted) { blockedLine = null; hideTapHint(); }
  }

  window.AthenaAvatar = { mountAll, speak, stop, setMuted, isMuted: () => muted, mood, hasVoice: () => !!synth, setStyle, hasLang, voiceInfo, mouth, viseme };
})();
