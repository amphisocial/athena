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

  function pickVoice() {
    if (!synth) return null;
    const vs = synth.getVoices().filter((v) => /^en(-|_|$)/i.test(v.lang));
    if (!vs.length) return null;
    const prefer = ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Karen', 'Moira', 'Tessa', 'Serena'];
    for (const name of prefer) {
      const v = vs.find((x) => x.name.indexOf(name) === 0);
      if (v) return v;
    }
    return vs.find((v) => /en-US/i.test(v.lang)) || vs[0];
  }
  if (synth) {
    voice = pickVoice();
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', () => { voice = pickVoice(); });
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

  function stop() {
    if (synth) { try { synth.cancel(); } catch (_) {} }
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
    const line = String(text || '').trim();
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
      if (voice) u.voice = voice;
      u.rate = 1.0; u.pitch = 1.1;
      u.onend = finish; u.onerror = finish;
      // Some browsers never fire onend; never leave the student waiting.
      current.timer = setTimeout(finish, readMs(line) * 2 + 4000);
      try { synth.speak(u); } catch (_) { finish(); }
    });
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem('athena.muted', muted ? '1' : '0'); } catch (_) {}
    if (muted && synth) { try { synth.cancel(); } catch (_) {} }
  }

  window.AthenaAvatar = { mountAll, speak, stop, setMuted, isMuted: () => muted, mood, hasVoice: () => !!synth };
})();
