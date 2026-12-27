'use strict';
/**
 * A lifelike AI voice for lessons, made on the server.
 *
 * Off unless TTS_PROVIDER=groq is set in .env (it costs money per character).
 * It uses the GROQ_API_KEY the site already has, and Groq's Orpheus voices.
 * Each sentence is made once and kept on disk, so a lesson that many students
 * watch is only paid for once. A daily character budget caps the spend.
 *
 *   TTS_PROVIDER        groq to turn it on (anything else: off)
 *   TTS_MODEL           default canopylabs/orpheus-v1-english
 *   TTS_CHARS_PER_DAY   default 100000 (about $2.20 a day at most)
 *   TTS_PER_HOUR        sentences one visitor may ask for in an hour, default 400
 *   TTS_CACHE_DIR       default .tts-cache in the app folder
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VOICES = ['autumn', 'diana', 'hannah', 'austin', 'daniel', 'troy'];
// The ways a character may sound; anything else is dropped.
const MOODS = ['cheerful', 'excited', 'dramatic', 'dramatically', 'professionally', 'authoritatively', 'warmly', 'whisper', 'menacing whisper'];
const MAX = 200;

function settings(env = process.env) {
  return {
    on: String(env.TTS_PROVIDER || '').toLowerCase() === 'groq' && Boolean(env.GROQ_API_KEY),
    model: env.TTS_MODEL || 'canopylabs/orpheus-v1-english',
    perDay: Number(env.TTS_CHARS_PER_DAY || 100000),
    perHour: Number(env.TTS_PER_HOUR || 400),
    dir: env.TTS_CACHE_DIR || path.join(__dirname, '..', '.tts-cache')
  };
}

// Plain speakable text only: letters, numbers and ordinary punctuation, at most 200 characters.
function clean(text) {
  return String(text || '')
    .replace(/[\[\]<>{}\\`]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX);
}

function request(body) {
  const text = clean(body && body.text);
  if (!text || !/[a-z0-9]/i.test(text)) return { error: 'Nothing to say.' };
  const voice = VOICES.includes(body && body.voice) ? body.voice : 'autumn';
  const mood = MOODS.includes(body && body.mood) ? body.mood : '';
  // The mood goes first in brackets, which is how Orpheus takes a direction.
  const input = mood ? `[${mood}] ${text}` : text;
  return { text, voice, mood, input };
}

function keyOf(model, r) {
  return crypto.createHash('sha256').update(`${model}\n${r.voice}\n${r.input}`).digest('hex');
}

function createTts(opts = {}) {
  const env = opts.env || process.env;
  const fetchFn = opts.fetch || ((...a) => fetch(...a));
  let used = [];   // [time, chars] for the last 24 hours
  const seen = new Map();

  function budgetLeft(n) {
    const s = settings(env);
    const now = Date.now();
    used = used.filter((u) => now - u[0] < 24 * 60 * 60 * 1000);
    return used.reduce((a, u) => a + u[1], 0) + n <= s.perDay;
  }
  function allowed(ip) {
    const s = settings(env);
    const now = Date.now();
    const hits = (seen.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
    if (hits.length >= s.perHour) { seen.set(ip, hits); return false; }
    hits.push(now); seen.set(ip, hits);
    if (seen.size > 5000) seen.delete(seen.keys().next().value);
    return true;
  }

  async function speech(body, ip = 'unknown') {
    const s = settings(env);
    if (!s.on) return { status: 404, error: 'The lifelike voice is off.' };
    const r = request(body);
    if (r.error) return { status: 400, error: r.error };
    const key = keyOf(s.model, r);
    const file = path.join(s.dir, `${key}.wav`);
    try { const buf = fs.readFileSync(file); return { status: 200, audio: buf, cached: true }; } catch (_) {}
    if (!allowed(ip)) return { status: 429, error: 'Too many lines for now.' };
    if (!budgetLeft(r.input.length)) return { status: 503, error: 'The voice is resting for today.' };
    used.push([Date.now(), r.input.length]);
    const res = await fetchFn('https://api.groq.com/openai/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: s.model, voice: r.voice, input: r.input, response_format: 'wav' })
    });
    if (!res.ok) {
      let why = '';
      try { why = (await res.text()).slice(0, 300); } catch (_) {}
      return { status: 502, error: 'The voice service said no.', detail: `${res.status} ${why}` };
    }
    const audio = Buffer.from(await res.arrayBuffer());
    try { fs.mkdirSync(s.dir, { recursive: true }); fs.writeFileSync(file, audio); } catch (_) {}
    return { status: 200, audio, cached: false };
  }

  return { status: () => ({ on: settings(env).on }), speech };
}

module.exports = { createTts, request, clean, VOICES, MOODS, settings };
