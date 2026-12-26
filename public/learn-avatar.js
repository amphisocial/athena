/*
 * learn-avatar.js — Athena, the owl who explains things on /learn and /teach.
 *
 * Drawn in SVG and animated with CSS, so it costs nothing to run. Her voice is
 * the browser's own speech synthesis (no service, no key). While she speaks
 * her beak moves; when the browser has no voice, or the student turned sound
 * off, she still "talks" for roughly as long as the line would take to read.
 *
 * Exposes window.AthenaAvatar:
 *   mountAll()                draw the owl into every [data-owl] element
 *   speak(text) -> Promise    say a line (resolves when finished or stopped)
 *   stop()                    stop talking
 *   setMuted(bool), isMuted()
 *   mood(name)                'happy' | 'think' | '' (eyes/brow pose)
 *   setStyle({ lang, prefer, gender, pitch, rate })   a voice for a stage character
 *   hasLang('en-GB'), voiceInfo()                    what this device's voices can do
 *   mouth(t)                  how open the mouth is now (0..1), for lip movement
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
      const local = (list) => list.find((v) => v.localService) || list[0];
      return local(byGender.length ? byGender : pool);
    }
    const prefer = {
      en: ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Karen', 'Moira', 'Tessa', 'Serena'],
      es: ['Paulina', 'Mónica', 'Monica', 'Google español de Estados Unidos', 'Google español', 'Microsoft Dalia', 'Microsoft Sabina', 'Microsoft Elvira', 'Microsoft Helena'],
      fr: ['Amélie', 'Amelie', 'Audrey', 'Aurélie', 'Google français', 'Microsoft Denise', 'Microsoft Julie', 'Microsoft Hortense']
    }[siteLang()] || [];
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
    if (!current) return 0;
    const since = (performance.now() - lastWord) / 1000;
    const wobble = 0.55 + 0.45 * Math.sin(t * 17) * Math.sin(t * 5.3);
    if (since < 0.35) return Math.max(0.15, (1 - since / 0.35) * 0.9 + wobble * 0.25);
    return Math.max(0.08, wobble * 0.8);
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
    try { const a = new Audio(silentWavUrl()); a.setAttribute('playsinline', ''); const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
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
    if (current) {
      clearTimeout(current.timer);
      const r = current.resolve; current = null; r();
    }
    setTalking(false);
  }

  // Roughly how long it takes to read a line, so silent mode still paces.
  const readMs = (text) => Math.min(9000, Math.max(1400, String(text).split(/\s+/).length * 260));

  function speak(text) {
    stop();
    const line = String((window.BoardsyI18n ? window.BoardsyI18n.tr(text) : text) || '').trim();
    if (!line) return Promise.resolve();
    return new Promise((resolve) => {
      current = { resolve, timer: null };
      setTalking(true);
      const finish = () => {
        if (!current || current.resolve !== resolve) return;
        clearTimeout(current.timer);
        current = null; setTalking(false); resolve();
      };
      if (muted || !synth) {
        // No voice: animate the beak for a reading-length moment.
        current.timer = setTimeout(finish, readMs(line));
        return;
      }
      const u = new SpeechSynthesisUtterance(line.replace(/√/g, ' square root of ').replace(/²/g, ' squared').replace(/³/g, ' cubed').replace(/−/g, ' minus '));
      if (!voice) voice = pickVoice();
      if (voice) u.voice = voice;
      u.lang = (voice && voice.lang) || siteSpeech();
      // With a man's character but only a woman's voice on the device (or the other way round), the pitch helps.
      let pitch = style && style.pitch ? style.pitch : 1.1;
      if (style && style.gender && voice) {
        const vg = MALE.test(voice.name) ? 'm' : FEMALE.test(voice.name) ? 'f' : '';
        if (style.gender === 'm' && vg !== 'm') pitch = Math.min(pitch, 0.7);
        if (style.gender === 'f' && vg === 'm') pitch = Math.max(pitch, 1.35);
      }
      u.rate = style && style.rate ? style.rate : 1.0; u.pitch = Math.max(0.1, Math.min(2, pitch));
      u.onboundary = () => { lastWord = performance.now(); };
      let started = false;
      u.onstart = () => { started = true; if (blockedLine === line) blockedLine = null; hideTapHint(); };
      u.onend = finish;
      u.onerror = (e) => {
        // Blocked until a tap: keep the line, show the hint, still pace the lesson.
        if (e && (e.error === 'not-allowed' || e.error === 'audio-busy') && !unlocked) { blockedLine = line; showTapHint(); }
        if (current && current.resolve === resolve) { clearTimeout(current.timer); current.timer = setTimeout(finish, started ? 0 : readMs(line)); }
      };
      // Some browsers never fire onend; never leave the student waiting.
      current.timer = setTimeout(finish, readMs(line) * 2 + 4000);
      // Before any tap, a phone may stay silent without saying why.
      if (!unlocked) { blockedLine = line; setTimeout(() => { if (!started && blockedLine === line && current && current.resolve === resolve) showTapHint(); }, 1200); }
      const go = () => {
        if (!current || current.resolve !== resolve) return;
        try { synth.speak(u); } catch (_) { finish(); return; }
        if (needsNudge) { if (nudge) clearInterval(nudge); nudge = setInterval(() => { if (!synth.speaking) { clearInterval(nudge); nudge = null; return; } try { synth.pause(); synth.resume(); } catch (_) {} }, 10000); }
      };
      // After the first tap, say the line that was blocked, without skipping ahead.
      current.retry = () => {
        if (!current || current.resolve !== resolve || started) return;
        clearTimeout(current.timer);
        current.timer = setTimeout(finish, readMs(line) * 2 + 4000);
        go();   // still inside the tap, which is what phones want
      };
      // Speaking straight after cancel() is dropped by Safari and Chrome; wait a moment.
      if (synth.speaking || synth.pending) { try { synth.cancel(); } catch (_) {} setTimeout(go, 80); } else go();
    });
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem('athena.muted', muted ? '1' : '0'); } catch (_) {}
    if (muted && synth) { try { synth.cancel(); } catch (_) {} }
    if (muted) { blockedLine = null; hideTapHint(); }
  }

  window.AthenaAvatar = { mountAll, speak, stop, setMuted, isMuted: () => muted, mood, hasVoice: () => !!synth, setStyle, hasLang, voiceInfo, mouth };
})();
