/* theater-live.js: live classes in the 3D theater (/theater).
 *
 * A teacher (or anyone) starts a live class on one topic and gets a short
 * code. Students open /theater?join=CODE, type a first name and take a seat.
 * The host drives the lesson: which step Athena is on, whether she is
 * playing, and pen marks on the big whiteboard. Every device loads the same
 * lesson from /api/tutor/explain itself and Athena speaks on each device, so
 * the room mostly carries small state messages. Two kinds carry text: the
 * host's spoken reply to a student's question (turned into text on the host's
 * device), and an answer the stage teacher gave on the host's device, which
 * every student then sees on the board. Both are clipped and stripped here.
 *
 * Privacy, as in lesson-live.js: student names go to the host only. Classmates
 * see a head count, filled seats, and the nickname each student chose to show
 * above their seat (public/nickname.js keeps it short and not rude).
 *
 * Raised hands and claps are for the whole room: a raised hand shows on that
 * student's avatar for everyone, and a clap sets off a celebration on the stage.
 *
 * Host -> server:    { type:'state', beat, playing, reveal, room, avatar, accent }
 *                    { type:'stroke', beat, color, pts:[[x,y],...] }  (0..1 board coords)
 *                    { type:'clear', beat }
 *                    { type:'kick', id }   { type:'end' }
 *                    { type:'reply', to, text }   (to: a student id, or 'all')
 *                    { type:'answer', q, a, about, steps:[{say, board, model}], from }
 *                    { type:'lower', id }   (id: a student id, or 'all')
 * Student -> server: { type:'hand', text }   { type:'react', emoji }
 *                    { type:'raise', up }    (a hand up or down, seen by everyone)
 * Anyone -> server:  { type:'clap' }
 * Server -> all:     { type:'sync', role, code, topic, state, strokes, count, seats, seat }
 *                    { type:'state', ... } { type:'stroke', ... } { type:'clear', beat }
 *                    { type:'presence', count, seats, looks, nicks, raised, roster? }
 *                      (roster to host only; looks and nicks: seat -> look id / nickname; raised: seats with a hand up)
 *                    { type:'hands', raised }   { type:'clap', seat, n }   (seat -1: the teacher; n: claps in the last few seconds)
 *                    { type:'react', emoji } { type:'ended' } { type:'kicked' }
 *                    { type:'answer', q, a, about, steps, from }   (from: 'A classmate' or '', never a name)
 * Server -> student: { type:'reply', text }
 * Server -> host:    { type:'hand', id, name, text }
 */
const crypto = require('crypto');
const Nick = require('../public/nickname.js');
const { WebSocketServer } = require('ws');

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 300;
const MAX_STUDENTS = 60;
const MAX_STROKES = 300;
const MAX_POINTS = 400;
const ROOM_TTL_MS = 4 * 60 * 60 * 1000;     // a class lasts at most four hours
const EMPTY_GRACE_MS = 10 * 60 * 1000;      // a room with nobody in it closes after ten minutes
const REACTIONS = ['👍', '👏', '❤️', '😮', '🤔', '🎉'];
const HAND_UP_MS = 5 * 60 * 1000;           // a hand nobody lowered comes down after five minutes
const CLAP_WINDOW_MS = 6000;                // claps this close together make a bigger celebration

function newCode(rooms) {
  for (let tries = 0; tries < 50; tries += 1) {
    let c = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i += 1) c += CODE_CHARS[bytes[i] % CODE_CHARS.length];
    if (!rooms.has(c)) return c;
  }
  return null;
}

function cleanName(s) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

// Free text from the host: no control characters, no markup brackets, clipped.
function cleanText(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// A 3D model spec rides along with an answer step. The client checks it again
// (theater-models.js sanitize); here it only has to be a small plain object.
function cleanModel(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  let json;
  try { json = JSON.stringify(m); } catch (_) { return null; }
  if (!json || json.length > 1500) return null;
  try { return JSON.parse(json.replace(/[<>]/g, ' ')); } catch (_) { return null; }
}

function cleanAnswer(msg) {
  const steps = (Array.isArray(msg.steps) ? msg.steps : []).slice(0, 5).map((st) => {
    const say = cleanText(st && st.say, 320);
    const board = cleanText(st && st.board, 80);
    const model = cleanModel(st && st.model);
    return model ? { say, board, model } : { say, board };
  }).filter((st) => st.say);
  return {
    q: cleanText(msg.q, 300),
    a: cleanText(msg.a, 600),
    about: cleanText(msg.about, 60),
    steps,
    // A classmate's question is never shown with their name: names go to the host only.
    from: msg.from ? 'A classmate' : ''
  };
}

function clampNum(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

function attachTheaterWebSocket(httpServer, deps) {
  void httpServer; // upgrades are routed centrally in server.js
  const { lookupTopic } = deps;
  // Who may start a live class. Without a check (tests), anyone can.
  const hostCheck = typeof deps.canHost === 'function' ? deps.canHost : () => ({ ok: true });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const rooms = new Map(); // code -> room

  const send = (ws, obj) => { try { if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj)); } catch (_) {} };
  const toStudents = (room, obj) => room.students.forEach((c) => send(c.ws, obj));
  const toAll = (room, obj) => { if (room.host) send(room.host.ws, obj); toStudents(room, obj); };
  const seatsOf = (room) => [...room.students.values()].map((c) => c.seat);
  // Each student's look ('kid-1' to 'kid-5', or 'teen-1' to 'teen-6' in high school), by seat,
  // so everyone sees them as they picked.
  const LOOK_RE = /^(kid-[1-5]|teen-[1-6])$/;
  const looksOf = (room) => { const o = {}; room.students.forEach((c) => { if (c.look) o[c.seat] = c.look; }); return o; };
  const nicksOf = (room) => { const o = {}; room.students.forEach((c) => { o[c.seat] = c.nick; }); return o; };
  const raisedOf = (room) => [...room.students.values()].filter((c) => c.raisedAt).map((c) => c.seat);
  const hands = (room) => toAll(room, { type: 'hands', raised: raisedOf(room) });

  function presence(room) {
    const count = room.students.size;
    const seats = seatsOf(room);
    const base = { type: 'presence', count, seats, looks: looksOf(room), nicks: nicksOf(room), raised: raisedOf(room) };
    toStudents(room, Object.assign({ host: Boolean(room.host) }, base));
    if (room.host) {
      send(room.host.ws, Object.assign({ host: true, roster: [...room.students.values()].map((c) => ({ id: c.id, name: c.name, nick: c.nick, seat: c.seat, raised: Boolean(c.raisedAt) })) }, base));
    }
  }

  function closeRoom(room, why) {
    toStudents(room, { type: 'ended', why: why || '' });
    room.students.forEach((c) => { try { c.ws.close(4000, 'Class ended'); } catch (_) {} });
    room.students.clear();
    rooms.delete(room.code);
  }

  // Sweep old and empty rooms.
  const sweep = setInterval(() => {
    const now = Date.now();
    rooms.forEach((room) => {
      const empty = !room.host && room.students.size === 0;
      if (now - room.createdAt > ROOM_TTL_MS) { closeRoom(room, 'time'); return; }
      let lowered = false;
      room.students.forEach((c) => { if (c.raisedAt && now - c.raisedAt > HAND_UP_MS) { c.raisedAt = 0; lowered = true; } });
      if (lowered) hands(room);
      if (empty && now - room.emptySince > EMPTY_GRACE_MS) rooms.delete(room.code);
    });
  }, 60 * 1000);
  if (sweep.unref) sweep.unref();

  function firstFreeSeat(room) {
    const used = new Set(seatsOf(room));
    for (let i = 0; i < MAX_STUDENTS + 10; i += 1) if (!used.has(i)) return i;
    return 0;
  }

  wss.on('connection', async (ws, req) => {
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch (_) { ws.close(4001, 'Bad request'); return; }
    const q = url.searchParams;
    const isHostAsk = q.get('host') === '1';
    let room = null;
    let me = null;

    try {
      if (isHostAsk) {
        const code = String(q.get('code') || '').toUpperCase();
        const token = String(q.get('token') || '');
        if (code && token) {
          // A host coming back after a reload.
          room = rooms.get(code);
          if (!room || !token || room.hostToken.length !== token.length
            || !crypto.timingSafeEqual(Buffer.from(room.hostToken), Buffer.from(token))) {
            ws.close(4004, 'That class has ended'); return;
          }
          if (room.host) { try { room.host.ws.close(4009, 'Opened somewhere else'); } catch (_) {} }
        } else {
          // Only a signed-in teacher account starts a new class.
          const allowed = hostCheck(req) || {};
          if (!allowed.ok) { ws.close(allowed.code || 4010, allowed.why || 'Sign in as a teacher to start a live class'); return; }
          if (rooms.size >= MAX_ROOMS) { ws.close(4013, 'Too many live classes right now'); return; }
          const topic = await lookupTopic(String(q.get('t') || ''));
          if (!topic) { ws.close(4004, 'Topic not found'); return; }
          const newC = newCode(rooms);
          if (!newC) { ws.close(4013, 'Try again'); return; }
          room = {
            code: newC, hostToken: crypto.randomBytes(18).toString('hex'), topic,
            host: null, students: new Map(), nextId: 1,
            state: { beat: -1, playing: false, reveal: false, room: q.get('room') === 'classroom' ? 'classroom' : 'theater', avatar: '', accent: '' },
            strokes: [], createdAt: Date.now(), emptySince: Date.now()
          };
          rooms.set(newC, room);
        }
        me = { ws, isHost: true };
        room.host = me;
        send(ws, { type: 'sync', role: 'host', code: room.code, token: room.hostToken, topic: room.topic, state: room.state, strokes: room.strokes, count: room.students.size, seats: seatsOf(room), looks: looksOf(room), nicks: nicksOf(room), raised: raisedOf(room) });
        presence(room);
      } else {
        const code = String(q.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        room = rooms.get(code);
        if (!room) { ws.close(4004, 'No live class with that code'); return; }
        if (room.students.size >= MAX_STUDENTS) { ws.close(4013, 'This class is full'); return; }
        const name = cleanName(q.get('name'));
        if (!name) { ws.close(4002, 'Type your name first'); return; }
        if (room.removed && room.removed.has(name.toLowerCase())) { ws.close(4008, 'Removed by the teacher'); return; }
        const look = LOOK_RE.test(String(q.get('look') || '')) ? String(q.get('look')) : '';
        const seat = firstFreeSeat(room);
        // The name classmates see: the nickname if it is fine, else "Student 7" (never their real name).
        let nick = Nick.clean(q.get('nick'));
        if (!nick || !Nick.ok(nick)) nick = Nick.fallback(seat);
        me = { ws, isHost: false, id: `s${room.nextId++}`, name, nick, look, seat, lastHand: 0, lastReact: 0, lastRaise: 0, lastClap: 0, raisedAt: 0 };
        room.students.set(me.id, me);
        send(ws, { type: 'sync', role: 'student', code: room.code, topic: room.topic, state: room.state, strokes: room.strokes, count: room.students.size, seats: seatsOf(room), looks: looksOf(room), nicks: nicksOf(room), raised: raisedOf(room), seat: me.seat, nick: me.nick });
        presence(room);
      }
    } catch (e) {
      try { ws.close(1011, 'Server error'); } catch (_) {}
      return;
    }

    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch (_) { return; }
      if (!msg || typeof msg.type !== 'string' || !rooms.has(room.code)) return;

      // A clap, from the teacher or a student: everyone's stage celebrates.
      if (msg.type === 'clap') {
        const now = Date.now();
        if (now - (me.lastClap || 0) < 1200) return;
        me.lastClap = now;
        room.claps = (room.claps || []).filter((t) => now - t < CLAP_WINDOW_MS);
        room.claps.push(now);
        toAll(room, { type: 'clap', seat: me.isHost ? -1 : me.seat, n: room.claps.length });
        return;
      }

      if (me.isHost) {
        if (msg.type === 'state') {
          room.state = {
            beat: Math.round(clampNum(msg.beat, -1, 99)),
            playing: Boolean(msg.playing),
            reveal: Boolean(msg.reveal),
            room: msg.room === 'classroom' ? 'classroom' : 'theater',
            // The teacher's stage character and accent, so every student sees and hears the same teacher.
            avatar: /^[a-z][a-z-]{1,19}$/.test(String(msg.avatar)) ? String(msg.avatar) : '',
            accent: /^[a-z]{2,5}$/.test(String(msg.accent)) ? String(msg.accent) : ''
          };
          toStudents(room, Object.assign({ type: 'state' }, room.state));
        } else if (msg.type === 'stroke') {
          const pts = Array.isArray(msg.pts) ? msg.pts.slice(0, MAX_POINTS)
            .map((p) => [clampNum(p && p[0], 0, 1), clampNum(p && p[1], 0, 1)]) : [];
          if (pts.length < 2) return;
          const color = /^#[0-9a-f]{6}$/i.test(String(msg.color)) ? msg.color : '#e11d48';
          const stroke = { beat: Math.round(clampNum(msg.beat, -1, 99)), color, pts };
          room.strokes.push(stroke);
          if (room.strokes.length > MAX_STROKES) room.strokes.splice(0, room.strokes.length - MAX_STROKES);
          toStudents(room, Object.assign({ type: 'stroke' }, stroke));
        } else if (msg.type === 'clear') {
          const beat = Math.round(clampNum(msg.beat, -1, 99));
          room.strokes = room.strokes.filter((s) => s.beat !== beat);
          toStudents(room, { type: 'clear', beat });
        } else if (msg.type === 'kick') {
          const target = room.students.get(String(msg.id || ''));
          if (target) {
            room.removed = room.removed || new Set();
            room.removed.add(target.name.toLowerCase());
            send(target.ws, { type: 'kicked' });
            try { target.ws.close(4008, 'Removed by the teacher'); } catch (_) {}
            room.students.delete(target.id);
            presence(room);
          }
        } else if (msg.type === 'reply') {
          const now = Date.now();
          if (now - (me.lastSay || 0) < 1000) return;
          me.lastSay = now;
          const text = cleanText(msg.text, 400);
          if (!text) return;
          if (msg.to === 'all') toStudents(room, { type: 'reply', text });
          else { const target = room.students.get(String(msg.to || '')); if (target) send(target.ws, { type: 'reply', text }); }
        } else if (msg.type === 'answer') {
          const now = Date.now();
          if (now - (me.lastSay || 0) < 1000) return;
          me.lastSay = now;
          const ans = cleanAnswer(msg);
          if (!ans.q || !ans.a) return;
          toStudents(room, Object.assign({ type: 'answer' }, ans));
        } else if (msg.type === 'lower') {
          const all = msg.id === 'all';
          room.students.forEach((c) => { if ((all || c.id === String(msg.id || '')) && c.raisedAt) { c.raisedAt = 0; send(c.ws, { type: 'lowered' }); } });
          hands(room);
          presence(room);
        } else if (msg.type === 'end') {
          closeRoom(room, 'host');
          try { ws.close(1000, 'Class ended'); } catch (_) {}
        }
        return;
      }

      // Students
      const now = Date.now();
      if (msg.type === 'hand') {
        if (now - me.lastHand < 5000) return;
        me.lastHand = now;
        const text = String(msg.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
        if (room.host) send(room.host.ws, { type: 'hand', id: me.id, name: me.name, nick: me.nick, text });
        send(ws, { type: 'hand:sent' });
        // A question also puts the hand up, so the class sees who asked.
        if (!me.raisedAt) { me.raisedAt = now; hands(room); presence(room); }
      } else if (msg.type === 'raise') {
        if (now - me.lastRaise < 800) return;
        me.lastRaise = now;
        const up = Boolean(msg.up);
        if (up === Boolean(me.raisedAt)) return;
        me.raisedAt = up ? now : 0;
        // The teacher hears about a new hand (without a question) once in a while.
        if (up && room.host && now - me.lastHand >= 5000) { me.lastHand = now; send(room.host.ws, { type: 'hand', id: me.id, name: me.name, nick: me.nick, text: '' }); }
        hands(room);
        presence(room);
      } else if (msg.type === 'react') {
        if (now - me.lastReact < 1500) return;
        me.lastReact = now;
        const emoji = REACTIONS.includes(msg.emoji) ? msg.emoji : null;
        if (emoji) toAll(room, { type: 'react', emoji, seat: me.seat });
      }
    });

    ws.on('close', () => {
      if (!rooms.has(room.code)) return;
      if (me.isHost) { if (room.host === me) room.host = null; }
      else room.students.delete(me.id);
      if (!room.host && room.students.size === 0) room.emptySince = Date.now();
      presence(room);
    });
  });

  wss.roomCount = () => rooms.size;
  return wss;
}

module.exports = { attachTheaterWebSocket, cleanName, HAND_UP_MS };
