/*
 * nickname.js: the name a student shows above their seat in a live 3D class.
 *
 * Classmates see it, so it is short, plain text, and not rude. The same check
 * runs in the browser (to say "pick another one") and on the server (which
 * swaps a rude one for "Student 7"). The teacher can still remove anyone.
 *
 *   BoardsyNick.clean(s)   -> the nickname tidied up, at most 16 characters ('' if none)
 *   BoardsyNick.ok(s)      -> false when it reads as rude
 *   BoardsyNick.fallback(seat) -> 'Student 7'
 */
(function () {
  'use strict';
  const MAX = 16;
  // Word roots that make a nickname rude, after undoing look-alike letters (sh1t, a$$).
  // Kept short on purpose: the teacher sees every real name and can remove a student.
  const ROOTS = ['fuck', 'fuk', 'shit', 'bitch', 'bastard', 'cunt', 'dick', 'cock', 'pussy', 'penis', 'vagina', 'boob', 'tits', 'sex', 'porn', 'nude', 'naked', 'slut', 'whore', 'hoe', 'rape', 'nazi', 'hitler', 'kkk', 'nigg', 'nigga', 'fag', 'retard', 'kill', 'die', 'suicide', 'weed', 'cocaine', 'puta', 'mierda', 'pendejo', 'cabron', 'verga', 'chingar', 'merde', 'putain', 'salope', 'connard', 'encule', 'pute', 'asshole', 'arse', 'butt', 'damn', 'crap', 'piss', 'wank', 'twat', 'stupid', 'idiot', 'dumb', 'loser', 'ugly', 'fat'];
  // Short roots only count as a whole word, so Dieter, Cassidy and Hoeun stay fine.
  const WHOLE = new Set(['die', 'hoe', 'sex', 'fat', 'kkk', 'butt', 'arse', 'dumb', 'kill', 'tits', 'pute', 'fuk', 'dick', 'cock', 'damn', 'crap', 'piss', 'boob', 'nude', 'ugly', 'fag', 'weed', 'puta']);
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'l', '+': 't' };

  function clean(s) {
    return String(s == null ? '' : s)
      .normalize('NFC')
      .replace(/[\u0000-\u001f\u007f<>{}[\]\\`"]/g, '')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, '')   // hidden and direction-flipping characters
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX)
      .trim();
  }
  function flat(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[0-9@$!|+]/g, (c) => LEET[c] || c);
  }
  function ok(s) {
    const t = flat(clean(s));
    if (!t || !/[a-z0-9\u00c0-\uffff]/i.test(t)) return false;
    const joined = t.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
    const words = t.split(/[^a-z]+/).filter(Boolean).map((w) => w.replace(/(.)\1+/g, '$1'));
    return !ROOTS.some((r) => {
      const root = r.replace(/(.)\1+/g, '$1');
      if (WHOLE.has(r)) return words.includes(root);
      return joined.includes(root);
    });
  }
  const fallback = (seat) => `Student ${Number(seat) + 1}`;
  const API = { clean, ok, fallback, MAX };
  if (typeof window !== 'undefined') window.BoardsyNick = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
