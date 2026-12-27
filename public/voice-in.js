/*
 * voice-in.js: talk to the teacher with the microphone.
 *
 * Uses the browser's own speech recognition (Safari on iPhone and iPad, Chrome,
 * Edge). Nothing is recorded or kept by Boardsy: the browser turns speech into
 * text and only the text is used, as if it had been typed.
 *
 * window.BoardsyVoice:
 *   supported            true when this browser can listen
 *   listen(opts) -> { stop() }
 *     opts.lang          'en' | 'es' | 'fr' (default: the page's language)
 *     opts.onText(text, final)   called as words come in
 *     opts.onEnd(text)   called once, with everything heard ('' if nothing)
 *     opts.onError(msg)  called with a short message for the student
 */
(function () {
  'use strict';
  const W = typeof window !== 'undefined' ? window : {};
  const SR = W.SpeechRecognition || W.webkitSpeechRecognition;
  const LOCALES = { en: 'en-US', es: 'es-ES', fr: 'fr-FR' };
  const pageLang = () => {
    try { return (W.BoardsyI18n && W.BoardsyI18n.lang && W.BoardsyI18n.lang()) || (document.documentElement.lang || 'en').slice(0, 2); } catch (_) { return 'en'; }
  };
  const ERRORS = {
    'not-allowed': 'Allow the microphone for this site to talk to your teacher.',
    'service-not-allowed': 'Allow the microphone for this site to talk to your teacher.',
    'audio-capture': 'No microphone was found.',
    network: "Couldn't hear you just now. Check the internet and try again.",
    'no-speech': "I didn't hear anything. Tap the microphone and try again."
  };

  function listen(opts) {
    const o = opts || {};
    if (!SR) { if (o.onError) o.onError('This browser can’t listen. Type your question instead.'); return { stop() {} }; }
    const r = new SR();
    r.lang = LOCALES[o.lang || pageLang()] || 'en-US';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let finalText = ''; let interim = ''; let done = false; let failed = false;
    r.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interim += t;
      }
      if (o.onText) o.onText(`${finalText}${interim}`.trim(), !interim);
    };
    r.onerror = (e) => {
      if (e.error === 'aborted') return;
      failed = true;
      if (o.onError) o.onError(ERRORS[e.error] || "Couldn't hear you just now. Try again.");
    };
    r.onend = () => {
      if (done) return; done = true;
      const text = `${finalText}${interim}`.trim();
      if (o.onEnd) o.onEnd(failed ? '' : text);
    };
    try { r.start(); } catch (e) {
      done = true;
      if (o.onError) o.onError("Couldn't start the microphone. Try again.");
      if (o.onEnd) o.onEnd('');
    }
    return { stop() { try { r.stop(); } catch (_) {} } };
  }

  const API = { supported: Boolean(SR), listen };
  if (typeof window !== 'undefined') window.BoardsyVoice = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
