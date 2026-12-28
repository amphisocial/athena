// Live classes in the 3D theater (server/theater-live.js), over real WebSockets:
// a host starts a class, students join with the code, and the host's steps,
// pen marks and room reach them. Names reach the host only.
const http = require('http');
const WebSocket = require('ws');
const { attachTheaterWebSocket, cleanName } = require('../server/theater-live');

let pass = 0; let fail = 0;
const ok = (name, cond) => { if (cond) pass++; else fail++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); };
const TOPICS = { 'm7-a': { id: 'm7-a', title: 'Unit rates with fractions', grade: 7, subject: 'math', strand: 'Ratios' } };

const server = http.createServer();
// Stand-in for the account check in server.js: who=teacher may host, who=kid is a student account.
const canHost = (req) => {
  const c = String(req.headers.cookie || '');
  if (/who=teacher/.test(c)) return { ok: true };
  if (/who=kid/.test(c)) return { ok: false, code: 4011, why: 'Live classes are started by teachers' };
  return { ok: false, code: 4010, why: 'Sign in as a teacher to start a live class' };
};
const wss = attachTheaterWebSocket(server, { lookupTopic: async (id) => TOPICS[id] || null, canHost });
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://x').pathname !== '/ws/theater') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

function client(query, who) {
  return new Promise((resolve) => {
    const headers = { cookie: `who=${who === undefined ? 'teacher' : who}` };
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws/theater?${new URLSearchParams(query)}`, { headers });
    const c = { ws, msgs: [], closed: null };
    ws.on('message', (d) => c.msgs.push(JSON.parse(String(d))));
    ws.on('close', (code, reason) => { c.closed = { code, reason: String(reason) }; });
    ws.on('open', () => resolve(c));
    ws.on('error', () => {});
    c.send = (m) => ws.send(JSON.stringify(m));
    c.last = (type) => c.msgs.filter((m) => m.type === type).pop();
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

server.listen(0, async () => {
  try {
    const anon = await client({ host: '1', t: 'm7-a' }, '');
    await wait(100);
    ok('starting a class needs a signed-in teacher', anon.closed && anon.closed.code === 4010 && !anon.last('sync'));
    const kid = await client({ host: '1', t: 'm7-a' }, 'kid');
    await wait(100);
    ok("a student's account can't start a class", kid.closed && kid.closed.code === 4011 && !kid.last('sync'));

    const bad = await client({ host: '1', t: 'nope' });
    await wait(100);
    ok('a class needs a real topic', bad.closed && bad.closed.code === 4004);

    const host = await client({ host: '1', t: 'm7-a', room: 'theater' });
    await wait(100);
    const hs = host.last('sync');
    ok('the host gets a 6-character code and a private token', hs && /^[A-Z2-9]{6}$/.test(hs.code) && hs.token && hs.token.length >= 32 && hs.topic.id === 'm7-a');

    const noName = await client({ code: hs.code, name: '' });
    await wait(100);
    ok('joining needs a name', noName.closed && noName.closed.code === 4002);
    const wrong = await client({ code: 'ZZZZZZ', name: 'Maya' });
    await wait(100);
    ok('a wrong code is turned away', wrong.closed && wrong.closed.code === 4004);

    host.send({ type: 'state', beat: 1, playing: true, room: 'classroom' });
    host.send({ type: 'stroke', beat: 1, color: '#e11d48', pts: [[0.1, 0.1], [0.5, 2]] });
    await wait(100);
    const maya = await client({ code: hs.code.toLowerCase(), name: '  Maya <b>  ' });
    await wait(100);
    const ms = maya.last('sync');
    ok('a student joins and gets the step, the room and the pen marks so far', ms && ms.role === 'student' && ms.state.beat === 1 && ms.state.playing === true && ms.state.room === 'classroom' && ms.strokes.length === 1);
    ok('pen points are kept on the board', ms.strokes[0].pts[1][1] === 1);
    ok('students get a seat but no token', typeof ms.seat === 'number' && !ms.token);
    const leo = await client({ code: hs.code, name: 'Leo', look: 'kid-5' });
    await wait(100);
    const odd = await client({ code: hs.code, name: 'Odd', look: '<x>' });
    await wait(100);
    const lp = maya.last('presence');
    ok('everyone sees each student in the look they picked', lp.looks && lp.looks[leo.last('sync').seat] === 'kid-5' && host.last('presence').looks[leo.last('sync').seat] === 'kid-5');
    ok('an odd look is dropped', !Object.values(lp.looks).includes('<x>') && Object.keys(lp.looks).length === 1);
    odd.ws.close();
    await wait(100);
    const hp = host.last('presence');
    ok('the host sees names', hp.count === 2 && hp.roster.map((r) => r.name).sort().join() === 'Leo,Maya b');
    const mp = maya.last('presence');
    ok('students see a count and seats, never names', mp.count === 2 && !mp.roster && !JSON.stringify(maya.msgs).includes('Leo'));

    host.send({ type: 'state', beat: 2, playing: false, reveal: true, room: 'theater', avatar: 'hero-f', accent: 'au' });
    host.send({ type: 'stroke', beat: 2, color: 'red; x', pts: [[0.2, 0.2], [0.3, 0.3]] });
    await wait(100);
    ok("the host's step reaches every student", leo.last('state').beat === 2 && leo.last('state').reveal === true && maya.last('state').room === 'theater');
    ok("the teacher's avatar and accent reach every student", leo.last('state').avatar === 'hero-f' && maya.last('state').accent === 'au');
    host.send({ type: 'state', beat: 2, avatar: '<img src=x>', accent: 'javascript' });
    await wait(80);
    ok('an odd avatar or accent is dropped', leo.last('state').avatar === '' && leo.last('state').accent === '');
    host.send({ type: 'state', beat: 2, playing: false, reveal: true, room: 'theater', avatar: 'hero-f', accent: 'au' });
    await wait(60);
    ok('pen marks reach students, with a safe color', leo.last('stroke').color === '#e11d48');
    host.send({ type: 'clear', beat: 2 });
    await wait(80);
    ok('clearing the board reaches students', leo.last('clear').beat === 2);

    maya.send({ type: 'state', beat: 5, playing: true });
    await wait(80);
    ok('students cannot drive the lesson', leo.last('state').beat === 2);

    maya.send({ type: 'hand', text: 'Why flip it?' });
    maya.send({ type: 'hand', text: 'again' });
    await wait(100);
    const hands = host.msgs.filter((m) => m.type === 'hand');
    ok('a raised hand reaches the host only, once per few seconds', hands.length === 1 && hands[0].text === 'Why flip it?' && hands[0].name === 'Maya b' && !leo.msgs.some((m) => m.type === 'hand'));
    leo.send({ type: 'react', emoji: '👏' });
    leo.send({ type: 'react', emoji: '<script>' });
    await wait(100);
    ok('reactions reach everyone, only from the set list', maya.msgs.filter((m) => m.type === 'react').length === 1 && host.last('react').emoji === '👏');

    // Talking back: the teacher's spoken reply goes to the student who asked, as clean text.
    host.send({ type: 'reply', to: hands[0].id, text: 'Because a is negative\u0000 <b>so</b> it opens down.' });
    await wait(100);
    ok("the teacher's reply reaches only the student who asked, cleaned", maya.last('reply') && maya.last('reply').text === 'Because a is negative b so /b it opens down.' && !leo.msgs.some((m) => m.type === 'reply'));
    await wait(1050);
    host.send({ type: 'reply', to: 'all', text: 'x'.repeat(900) });
    await wait(100);
    ok('a reply to the whole class reaches everyone, clipped', leo.last('reply') && leo.last('reply').text.length === 400);
    await wait(1050);
    host.send({ type: 'answer', q: 'How does the heart pump?', a: 'It is a pump with four rooms.', about: 'The heart', from: 'Maya b',
      steps: [{ say: 'Blood comes into the right atrium.', board: 'Right atrium', model: { type: 'organ', organ: 'heart' } }, { say: '', board: 'empty' }, { say: 'Big model.', model: { type: 'x', junk: 'y'.repeat(3000) } }] });
    await wait(100);
    const an = leo.last('answer');
    ok("the stage teacher's answer plays for every student, with its steps and models", an && an.q === 'How does the heart pump?' && an.steps.length === 2 && an.steps[0].model.organ === 'heart' && !an.steps[1].model);
    ok("a classmate's question is shown without their name", an && an.from === 'A classmate' && !JSON.stringify(leo.msgs).includes('Maya'));
    leo.send({ type: 'answer', q: 'fake', a: 'fake' });
    leo.send({ type: 'reply', to: 'all', text: 'fake' });
    await wait(100);
    ok('students cannot send answers or replies', !maya.msgs.some((m) => (m.type === 'answer' || m.type === 'reply') && /fake/.test(JSON.stringify(m))));

    // Nicknames, raised hands and claps: the whole room sees them.
    const zoe = await client({ code: hs.code, name: 'Zoe Park', nick: '  Space <Cowboy>  ' });
    await wait(100);
    const rude = await client({ code: hs.code, name: 'Rudy', nick: 'sh1thead' });
    await wait(100);
    const zs = zoe.last('sync'); const rs = rude.last('sync');
    const np = maya.last('presence');
    ok('a nickname shows to classmates above that seat, cleaned', np.nicks && np.nicks[zs.seat] === 'Space Cowboy' && zs.nick === 'Space Cowboy');
    ok('a rude nickname becomes "Student N", and a missing one too', np.nicks[rs.seat] === `Student ${rs.seat + 1}` && /^Student \d+$/.test(np.nicks[leo.last('sync').seat]));
    ok('classmates still never see real names', !JSON.stringify(maya.msgs).includes('Zoe') && !JSON.stringify(maya.msgs).includes('Rudy'));
    ok('the host sees each real name with its nickname', host.last('presence').roster.some((r) => r.name === 'Zoe Park' && r.nick === 'Space Cowboy'));
    ok("Maya's question put her hand up for everyone to see", leo.last('hands') && leo.last('hands').raised.includes(ms.seat));
    zoe.send({ type: 'raise', up: true });
    await wait(100);
    ok('a raised hand shows to every student and the teacher', leo.last('hands').raised.includes(zs.seat) && host.last('presence').roster.find((r) => r.name === 'Zoe Park').raised === true);
    ok('the teacher hears about a new raised hand', host.msgs.some((m) => m.type === 'hand' && m.name === 'Zoe Park' && m.text === ''));
    await wait(850);
    zoe.send({ type: 'raise', up: false });
    await wait(100);
    ok('a student can put the hand down again', !leo.last('hands').raised.includes(zs.seat));
    host.send({ type: 'lower', id: hands[0].id });
    await wait(100);
    ok('the teacher can lower a hand once it is answered', !leo.last('hands').raised.includes(ms.seat) && maya.msgs.some((m) => m.type === 'lowered'));
    await wait(850);
    zoe.send({ type: 'raise', up: true });
    await wait(100);
    host.send({ type: 'lower', id: 'all' });
    await wait(100);
    ok('the teacher can lower every hand', leo.last('hands').raised.length === 0);
    zoe.send({ type: 'clap' });
    zoe.send({ type: 'clap' });
    await wait(60);
    host.send({ type: 'clap' });
    await wait(100);
    const claps = leo.msgs.filter((m) => m.type === 'clap');
    ok('a clap reaches everyone with the seat it came from, once a second at most', claps.length === 2 && claps[0].seat === zs.seat && claps[1].seat === -1);
    ok('claps close together build up a bigger celebration', claps[1].n === 2);
    zoe.ws.close(); rude.ws.close();
    await wait(100);

    // The host reloads: the token brings them back to the same room.
    host.ws.close();
    await wait(100);
    const back = await client({ host: '1', code: hs.code, token: hs.token });
    await wait(100);
    ok('the host can come back with the token', back.last('sync') && back.last('sync').code === hs.code && back.last('sync').state.beat === 2);
    const thief = await client({ host: '1', code: hs.code, token: 'x'.repeat(hs.token.length) });
    await wait(100);
    ok('a wrong token cannot take over the class', thief.closed && thief.closed.code === 4004);

    const roster = back.last('presence').roster;
    back.send({ type: 'kick', id: roster.find((r) => r.name === 'Leo').id });
    await wait(100);
    ok('the host can remove a student', leo.closed && leo.closed.code === 4008);
    const leo2 = await client({ code: hs.code, name: 'leo' });
    await wait(100);
    ok('a removed student cannot rejoin with the same name', leo2.closed && leo2.closed.code === 4008);

    back.send({ type: 'end' });
    await wait(150);
    ok('ending the class tells students and closes the room', maya.msgs.some((m) => m.type === 'ended') && maya.closed && wss.roomCount() === 0);
    const N = require('../public/nickname.js');
    ok('ordinary nicknames pass', ['Maya', 'Dieter', 'Cassidy', 'Hoeun', 'Space Cowboy', 'Lil Kai 🚀', 'xX_Gamer_Xx', 'Bassist'].every(N.ok));
    ok('rude ones do not, even spelled with numbers or spaces', !['Sh1tlord', 'f u c k', 'die', 'Puta', 'B!tch'].some(N.ok));
    ok('nicknames are short and plain', N.clean('a\u202eb<c>' + 'x'.repeat(40)).length === 16 && !/[<>\u202e]/.test(N.clean('a\u202eb<c>')));
    ok('names are cleaned', cleanName('  a\u0000b <c>  ') === 'ab c' && cleanName('x'.repeat(90)).length === 40);
  } catch (e) {
    console.error(e); fail++;
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
