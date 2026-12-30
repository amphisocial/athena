/*
 * theater-avatars.js — the teachers who can take the stage in the 3D theater,
 * and the classmates in the seats.
 *
 * Three teachers (Ms. Reed, a lifelike model who walks the stage, is the default), Athena the owl, and fun characters of our
 * own: a spy, an acrobat, a gentle giant, a robot professor and two villains.
 * They are original designs, made in code from simple shapes: smooth limbs,
 * faces with eyes that blink and look around, mouths that move with the voice,
 * hands with fingers, hair with volume, and a pointer stick for the big board
 * (the owl flaps instead). Each has a voice style (pitch, speed and an accent the
 * person can change) and lines in English, Spanish and French.
 *
 * Exposes window.TheaterAvatars:
 *   LIST                  [{ id, name, emoji, blurb, kind }]
 *   ACCENTS               [{ id, name, lang }] for the page's language
 *   get(id)               one entry, with lines in the page's language
 *   voiceStyle(id, accent) -> { lang, gender, pitch, rate, lilt, pause, neural, mood, name, id }
 *   build(THREE, mat, id, makeOwl) -> { group, update(t, dt, talking, mouth), scale }
 *   buildKid(THREE, i)    a seated classmate, one light mesh
 *   buildWalker(THREE, i) a standing kid with legL / legR for walking
 */
(function () {
  'use strict';

  const pageLang = () => {
    try { if (window.BoardsyI18n) return window.BoardsyI18n.lang(); } catch (_) {}
    return 'en';
  };

  // Each character's lines: hello, a word for a right and a wrong answer, and
  // a few quips said now and then between steps to keep it playful.
  const LIST = [
    { id: 'teacher-b', name: 'Ms. Reed', emoji: '👩‍🏫', kind: 'teacher', gender: 'f', accent: 'us', pitch: 1.05, rate: 1.0, lilt: 0.08, pause: 1.1, neural: 'hannah', mood: '',
      blurb: { en: 'Warm and lively, in a white blouse and a navy skirt. She walks the stage as she explains.', es: 'Cálida y animada, con blusa blanca y falda azul marino. Recorre el escenario mientras explica.', fr: 'Chaleureuse et vive, en chemisier blanc et jupe bleu marine. Elle arpente la scène en expliquant.' },
      lines: {
        en: { hello: "Hi everyone, I'm Ms. Reed.", right: "That's it, great thinking!", wrong: 'Not quite, try once more.', quips: ['Watch this part closely.', "You've got this."] },
        es: { hello: 'Hola a todos, soy la profesora Reed.', right: '¡Eso es, muy bien pensado!', wrong: 'Casi, inténtalo otra vez.', quips: ['Mira esta parte con atención.', 'Tú puedes.'] },
        fr: { hello: 'Bonjour à tous, je suis Madame Reed.', right: 'C’est ça, bien réfléchi !', wrong: 'Pas tout à fait, essaie encore.', quips: ['Regardez bien ce passage.', 'Tu vas y arriver.'] }
      } },
    { id: 'teacher-f', name: 'Ms. Lane', emoji: '👩‍🏫', kind: 'teacher', gender: 'f', accent: 'us', pitch: 1.06, rate: 1.0, lilt: 0.08, pause: 1.1, neural: 'hannah', mood: '',
      blurb: { en: 'Calm and clear, in a blouse and a knee-length skirt.', es: 'Tranquila y clara, con blusa y falda a la rodilla.', fr: 'Calme et claire, en chemisier et jupe aux genoux.' },
      lines: {
        en: { hello: "Hi, I'm Ms. Lane.", right: 'Yes, well done!', wrong: 'Not quite.', quips: ['Stay with me, this part is neat.', "You're doing great."] },
        es: { hello: 'Hola, soy la profesora Lane.', right: '¡Sí, muy bien!', wrong: 'No del todo.', quips: ['Sígueme, esta parte es genial.', 'Lo estás haciendo muy bien.'] },
        fr: { hello: 'Bonjour, je suis Madame Lane.', right: 'Oui, bravo !', wrong: 'Pas tout à fait.', quips: ['Restez avec moi, ce passage est chouette.', 'Vous vous débrouillez très bien.'] }
      } },
    { id: 'teacher-m', name: 'Mr. Cole', emoji: '👨‍🏫', kind: 'teacher', gender: 'm', accent: 'us', pitch: 0.96, rate: 1.0, lilt: 0.06, pause: 1.1, neural: 'daniel', mood: '',
      blurb: { en: 'Friendly and steady, in a grey suit.', es: 'Amable y paciente, con traje gris.', fr: 'Sympathique et posé, en costume gris.' },
      lines: {
        en: { hello: "Hello, I'm Mr. Cole.", right: 'Exactly right. Nice work!', wrong: 'Close, but not this time.', quips: ["Here's the fun part.", 'Nice and steady.'] },
        es: { hello: 'Hola, soy el profesor Cole.', right: '¡Exacto! Buen trabajo.', wrong: 'Casi, pero esta vez no.', quips: ['Aquí viene lo divertido.', 'Con calma y sin prisa.'] },
        fr: { hello: 'Bonjour, je suis Monsieur Cole.', right: 'Exactement ! Beau travail.', wrong: 'Presque, mais pas cette fois.', quips: ['Voici la partie amusante.', 'Tranquillement, pas à pas.'] }
      } },
    { id: 'owl', name: 'Athena the owl', emoji: '🦉', kind: 'owl', gender: 'f', accent: 'us', pitch: 1.1, rate: 1.02, lilt: 0.1, pause: 1.0, neural: 'autumn', mood: '',
      blurb: { en: 'The wise owl from the rest of Boardsy.', es: 'La sabia lechuza de Boardsy.', fr: 'La chouette savante de Boardsy.' },
      lines: {
        en: { hello: "Hoo! It's Athena.", right: 'Hoo-ray, you got it!', wrong: 'Hmm, not quite.', quips: ['Hoo hoo, look at this!', 'Wise move, keep going.'] },
        es: { hello: '¡Uh uh! Soy Atenea.', right: '¡Bravo, lo lograste!', wrong: 'Mmm, no del todo.', quips: ['¡Uh uh, mira esto!', 'Muy sabio, sigue así.'] },
        fr: { hello: 'Hou hou ! C’est Athéna.', right: 'Hourra, tu as trouvé !', wrong: 'Hum, pas tout à fait.', quips: ['Hou hou, regarde ça !', 'Très sage, continue.'] }
      } },
    { id: 'hero-f', name: 'Agent Vega', emoji: '🕵️‍♀️', kind: 'hero', gender: 'f', accent: 'ie', pitch: 1.04, rate: 1.06, lilt: 0.06, pause: 0.85, neural: 'diana', mood: '',
      blurb: { en: 'A sleek spy with gadgets and a secret mission: your lesson.', es: 'Una espía con artilugios y una misión secreta: tu lección.', fr: 'Une espionne pleine de gadgets, en mission secrète : ta leçon.' },
      lines: {
        en: { hello: 'Agent Vega reporting. Your mission: crack this topic.', right: 'Mission accomplished!', wrong: "Close. Let's check the clues again.", quips: ['Top secret tip coming up.', 'Stay sharp, agent.', 'Decoding the next clue.'] },
        es: { hello: 'Agente Vega al habla. Tu misión: descifrar este tema.', right: '¡Misión cumplida!', wrong: 'Casi. Revisemos las pistas otra vez.', quips: ['Pista ultrasecreta en camino.', 'Atento, agente.', 'Descifrando la siguiente pista.'] },
        fr: { hello: 'Agent Vega au rapport. Ta mission : percer ce sujet.', right: 'Mission accomplie !', wrong: 'Presque. Revoyons les indices.', quips: ['Astuce top secrète en approche.', 'Reste vigilant, agent.', 'Je décode le prochain indice.'] }
      } },
    { id: 'hero-m', name: 'Kai Flip', emoji: '🤸', kind: 'hero', gender: 'm', accent: 'au', pitch: 1.1, rate: 1.1, lilt: 0.12, pause: 0.75, neural: 'austin', mood: 'excited',
      blurb: { en: 'An acrobat hero who flips through every problem.', es: 'Un héroe acróbata que salta por cada problema.', fr: 'Un héros acrobate qui virevolte dans chaque problème.' },
      lines: {
        en: { hello: "Kai Flip, flipping in! Let's bounce through this.", right: 'Woo, perfect landing!', wrong: 'Wobbly landing. Let’s try that flip again.', quips: ['Big jump coming up!', 'Hang on tight!', 'Backflip into the next step!'] },
        es: { hello: '¡Kai Flip llega dando volteretas! Vamos a saltar por esto.', right: '¡Uuu, aterrizaje perfecto!', wrong: 'Aterrizaje torcido. Intentemos esa voltereta otra vez.', quips: ['¡Se viene un gran salto!', '¡Agárrate fuerte!', '¡Voltereta al siguiente paso!'] },
        fr: { hello: 'Kai Flip arrive en salto ! On rebondit là-dessus.', right: 'Youhou, atterrissage parfait !', wrong: 'Atterrissage bancal. On refait ce salto.', quips: ['Grand saut en vue !', 'Accroche-toi !', 'Salto vers l’étape suivante !'] }
      } },
    { id: 'giant', name: 'Big Bo', emoji: '💪', kind: 'hero', gender: 'm', accent: 'scot', pitch: 0.8, rate: 0.92, lilt: 0.07, pause: 1.2, neural: 'troy', mood: 'cheerful',
      blurb: { en: 'A gentle giant, super strong and super kind.', es: 'Un gigante amable, súper fuerte y súper bueno.', fr: 'Un gentil géant, super fort et super doux.' },
      lines: {
        en: { hello: 'Hello, little friend. Big Bo is here to help.', right: 'Ho ho! Strong thinking!', wrong: 'No worries. Even Big Bo trips sometimes.', quips: ['Lifting this idea up for you.', 'Easy does it.', 'Brains are muscles too!'] },
        es: { hello: 'Hola, amiguito. Big Bo viene a ayudarte.', right: '¡Jo jo! ¡Qué mente tan fuerte!', wrong: 'Tranquilo. Hasta Big Bo tropieza a veces.', quips: ['Te levanto esta idea.', 'Con calma.', '¡El cerebro también es un músculo!'] },
        fr: { hello: 'Bonjour, petit ami. Big Bo est là pour t’aider.', right: 'Ho ho ! Quelle force de réflexion !', wrong: 'Pas grave. Même Big Bo trébuche parfois.', quips: ['Je soulève cette idée pour toi.', 'Doucement.', 'Le cerveau est un muscle aussi !'] }
      } },
    { id: 'robot', name: 'Professor Cog', emoji: '🤖', kind: 'robot', gender: 'm', accent: 'us', pitch: 0.82, rate: 0.98, lilt: 0.025, pause: 1.25, neural: 'daniel', mood: 'professionally',
      blurb: { en: 'A robot professor with glowing eyes and a beep for every idea.', es: 'Un profesor robot con ojos brillantes y un pitido para cada idea.', fr: 'Un professeur robot aux yeux lumineux, un bip pour chaque idée.' },
      lines: {
        en: { hello: 'Greetings, human students. Professor Cog, online.', right: 'Correct. Processing... awesome!', wrong: 'Error detected. Recalculating together.', quips: ['Beep boop. Loading the next idea.', 'Data looks good.', 'Running learning dot exe.'] },
        es: { hello: 'Saludos, estudiantes humanos. Profesor Cog, en línea.', right: 'Correcto. Procesando... ¡genial!', wrong: 'Error detectado. Recalculamos juntos.', quips: ['Bip bup. Cargando la siguiente idea.', 'Los datos se ven bien.', 'Ejecutando aprender punto exe.'] },
        fr: { hello: 'Salutations, élèves humains. Professeur Cog, en ligne.', right: 'Correct. Traitement... génial !', wrong: 'Erreur détectée. On recalcule ensemble.', quips: ['Bip boup. Chargement de l’idée suivante.', 'Les données sont bonnes.', 'Exécution de apprendre point exe.'] }
      } },
    { id: 'villain-f', name: 'Madame Minus', emoji: '🦹‍♀️', kind: 'villain', gender: 'f', accent: 'uk', pitch: 0.9, rate: 0.92, lilt: 0.09, pause: 1.35, neural: 'diana', mood: 'dramatically',
      blurb: { en: 'A sly villain who takes away wrong answers.', es: 'Una villana astuta que se lleva las respuestas incorrectas.', fr: 'Une méchante rusée qui retire les mauvaises réponses.' },
      lines: {
        en: { hello: 'Ah, my little students. Madame Minus has a lesson for you.', right: 'Curses! You got it right.', wrong: 'Ha! Not quite, darling.', quips: ['Pay attention, darlings.', 'I shall subtract your confusion.'] },
        es: { hello: 'Ah, mis pequeños alumnos. Madame Minus tiene una lección para ustedes.', right: '¡Rayos! Lo hiciste bien.', wrong: '¡Ja! No del todo, querido.', quips: ['Presten atención, queridos.', 'Restaré su confusión.'] },
        fr: { hello: 'Ah, mes petits élèves. Madame Minus a une leçon pour vous.', right: 'Malédiction ! Tu as trouvé.', wrong: 'Ha ! Pas tout à fait, mon cher.', quips: ['Soyez attentifs, mes chéris.', 'Je vais soustraire votre confusion.'] }
      } },
    { id: 'villain-m', name: 'Emperor Zero', emoji: '👑', kind: 'villain', gender: 'm', accent: 'uk', pitch: 0.74, rate: 0.88, lilt: 0.08, pause: 1.5, neural: 'troy', mood: 'dramatic',
      blurb: { en: 'An armored emperor with a booming voice. Can you outsmart him?', es: 'Un emperador con armadura y voz retumbante. ¿Podrás ganarle?', fr: 'Un empereur en armure à la voix tonnante. Sauras-tu le déjouer ?' },
      lines: {
        en: { hello: 'Kneel before Emperor Zero! Today, you will learn... everything.', right: 'Impossible! You have defeated my puzzle.', wrong: 'Ha! Zero points... for now. Try again.', quips: ['My armor cannot stop your brain.', 'Behold, the next step!', 'Mwahaha, keep up!'] },
        es: { hello: '¡Arrodíllense ante el Emperador Cero! Hoy aprenderán... todo.', right: '¡Imposible! Has vencido mi acertijo.', wrong: '¡Ja! Cero puntos... por ahora. Inténtalo otra vez.', quips: ['Mi armadura no detiene tu cerebro.', '¡Contemplen el siguiente paso!', '¡Muajaja, síganme!'] },
        fr: { hello: 'À genoux devant l’Empereur Zéro ! Aujourd’hui, vous apprendrez... tout.', right: 'Impossible ! Tu as vaincu mon énigme.', wrong: 'Ha ! Zéro point... pour l’instant. Recommence.', quips: ['Mon armure n’arrête pas ton cerveau.', 'Contemplez l’étape suivante !', 'Mouhaha, suivez-moi !'] }
      } }
  ];
  const DEFAULT = 'teacher-b';
  const NAMES_ES = { 'Athena the owl': 'Atenea la lechuza', 'Emperor Zero': 'Emperador Cero', 'Professor Cog': 'Profesor Cog', 'Ms. Lane': 'Profesora Lane', 'Ms. Reed': 'Profesora Reed', 'Mr. Cole': 'Profesor Cole' };
  const NAMES_FR = { 'Athena the owl': 'Athéna la chouette', 'Emperor Zero': 'Empereur Zéro', 'Professor Cog': 'Professeur Cog', 'Ms. Lane': 'Madame Lane', 'Ms. Reed': 'Madame Reed', 'Mr. Cole': 'Monsieur Cole' };

  // Accents for each language the site speaks.
  const ACCENT_SETS = {
    en: [
      { id: 'us', name: 'American', lang: 'en-US' },
      { id: 'uk', name: 'British', lang: 'en-GB' },
      { id: 'au', name: 'Australian', lang: 'en-AU' },
      { id: 'in', name: 'Indian', lang: 'en-IN' },
      { id: 'ie', name: 'Irish', lang: 'en-IE' },
      { id: 'scot', name: 'Scottish', lang: 'en-GB', prefer: /fiona|scot/i },
      { id: 'za', name: 'South African', lang: 'en-ZA' }
    ],
    es: [
      { id: 'mx', name: 'México', lang: 'es-MX' },
      { id: 'es', name: 'España', lang: 'es-ES' },
      { id: 'usa', name: 'Estados Unidos', lang: 'es-US' },
      { id: 'ar', name: 'Argentina', lang: 'es-AR' },
      { id: 'co', name: 'Colombia', lang: 'es-CO' }
    ],
    fr: [
      { id: 'fr', name: 'France', lang: 'fr-FR' },
      { id: 'ca', name: 'Canada', lang: 'fr-CA' },
      { id: 'be', name: 'Belgique', lang: 'fr-BE' },
      { id: 'ch', name: 'Suisse', lang: 'fr-CH' }
    ]
  };
  // Which accent each character uses in Spanish and French.
  const OWN_ACCENT = { es: { 'villain-f': 'es', 'villain-m': 'es', giant: 'ar', 'hero-f': 'co' }, fr: { 'hero-m': 'ca', giant: 'be', 'hero-f': 'ch' } };
  const accentsNow = () => ACCENT_SETS[pageLang()] || ACCENT_SETS.en;

  function get(id) {
    const base = LIST.find((a) => a.id === id) || LIST.find((a) => a.id === DEFAULT);
    const lg = pageLang();
    const lines = base.lines[lg] || base.lines.en;
    const name = lg === 'es' ? (NAMES_ES[base.name] || base.name) : lg === 'fr' ? (NAMES_FR[base.name] || base.name) : base.name;
    const set = accentsNow();
    const accent = lg === 'en' ? base.accent : ((OWN_ACCENT[lg] || {})[base.id] || set[0].id);
    return Object.assign({}, base, lines, { name, blurb: base.blurb[lg] || base.blurb.en, accent });
  }
  const accent = (id) => accentsNow().find((a) => a.id === id) || null;

  function voiceStyle(id, accentId) {
    const a = get(id); const ac = accent(accentId) || accent(a.accent) || accentsNow()[0];
    return { lang: ac.lang, prefer: ac.prefer || null, gender: a.gender, pitch: a.pitch, rate: a.rate, lilt: a.lilt, pause: a.pause, neural: a.neural, mood: a.mood, name: a.name, id: a.id };
  }

  // ---- building the 3D people --------------------------------------------------------
  // Stylized, game-like people: smooth rounded limbs (no boxes), a face with eyes
  // that blink and look around, brows, a nose and a mouth with teeth that opens
  // with the voice, hands with fingers, and hair with volume. All made in code
  // from simple shapes, so nothing is downloaded. Built at life size (about 1.85
  // tall, feet at 0, facing the audience along +z).
  const LOOKS = {
    'teacher-b': { build: 'f', skin: 0xf3d3b8, eyes: 0x5b7a99, top: 0xf4f4f2, legs: 0x1f3a6b, shoes: 0x1b2333, hair: 0xd9b26a, hairStyle: 'long', skirt: true, lips: 0xc2415d },
    'teacher-f': { build: 'f', skin: 0xf3d3b8, eyes: 0x5b7a99, top: 0x6b7fc4, legs: 0x1f2430, shoes: 0x2b1d14, hair: 0x8a4b26, hairStyle: 'long', skirt: true, lips: 0xc2415d },
    'teacher-m': { build: 'm', skin: 0xeac4a2, eyes: 0x4a6a8a, top: 0x4b5563, legs: 0x374151, shoes: 0x111827, shirt: 0xffffff, tie: 0xb91c1c, hair: 0x3b2a1e, hairStyle: 'short', lips: 0xb0675a, suit: true, stubble: true },
    'hero-f': { build: 'f', skin: 0xf0c8a4, eyes: 0x0f766e, top: 0x1e293b, legs: 0x1e293b, shoes: 0x0f172a, boots: true, gloves: 0x0f172a, belt: 0x14b8a6, zip: 0x2dd4bf, gadget: 0x22d3ee, hair: 0x3b2314, hairStyle: 'bun', lips: 0xb83a52 },
    'hero-m': { build: 'm', skin: 0xc68642, eyes: 0x3b2314, top: 0xfacc15, legs: 0x0f766e, shoes: 0xffffff, sleeves: 0x0f766e, belt: 0x0f766e, emblem: '↺', emblemColor: '#facc15', goggles: 0xf97316, hair: 0x231a12, hairStyle: 'swoop', lips: 0x7a4030 },
    giant: { build: 'm', size: 1.14, broad: 1.42, skin: 0xd59a6a, eyes: 0x3b2314, top: 0xea580c, legs: 0x1d4ed8, overalls: 0x1d4ed8, shoes: 0x78350f, boots: true, hair: 0x4a2c17, hairStyle: 'short', beard: 0x4a2c17, lips: 0x8a4a35 },
    robot: { build: 'm', robot: true, skin: 0xb8c2cc, eyes: 0x22d3ee, top: 0x94a3b8, legs: 0x64748b, shoes: 0x334155, boots: true, gloves: 0x64748b, belt: 0x22d3ee, lips: 0x334155, emblem: '⚙', emblemColor: '#22d3ee' },
    'villain-f': { build: 'f', skin: 0xf6dcc0, eyes: 0x6d28d9, top: 0x16131f, legs: 0x16131f, shoes: 0x6d28d9, boots: true, gloves: 0x6d28d9, cape: 0x6d28d9, collar: true, emblem: '−', emblemColor: '#c4b5fd', hair: 0x0f0f14, hairStyle: 'long', streak: 0xa78bfa, tiara: true, lips: 0x7e22ce, sly: true },
    'villain-m': { build: 'm', armor: true, broad: 1.18, skin: 0x475569, top: 0x475569, legs: 0x334155, shoes: 0x1e293b, boots: true, gloves: 0x1e293b, trim: 0xeab308, belt: 0xeab308, cape: 0x7f1d1d, capeLining: 0x1c1917, collar: true, emblem: '0', emblemColor: '#facc15', lips: 0x111827 }
  };

  function emblemTexture(THREE, sym, color, bg) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext && c.getContext('2d');
    if (g) {
      g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
      g.fillStyle = color; g.font = 'bold 92px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(sym, 64, 70);
    }
    return new THREE.CanvasTexture(c);
  }

  // A rounded limb (a capsule that can taper) hanging down from its top at the
  // origin: radius r1 at the top, r2 at the bottom, len long.
  function limbGeo(THREE, r1, r2, len, seg) {
    const P = []; const n = 6;
    for (let i = 0; i <= n; i += 1) { const a = (Math.PI / 2) * (i / n); P.push(new THREE.Vector2(Math.sin(a) * r1 + 0.0001, -r1 + Math.cos(a) * r1)); }
    for (let i = 0; i <= n; i += 1) { const a = (Math.PI / 2) * (i / n); P.push(new THREE.Vector2(Math.cos(a) * r2 + 0.0001, -len + r2 - Math.sin(a) * r2)); }
    return new THREE.LatheGeometry(P.reverse(), seg || 14);
  }
  // A body shape turned on a lathe from [radius, height] pairs (bottom to top).
  function latheGeo(THREE, prof, seg) {
    return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg || 22);
  }

  // A head with a jaw and chin, from one smooth sphere pushed into shape.
  function headGeo(THREE, R, wide, seg) {
    const g = new THREE.SphereGeometry(R, seg || 30, Math.round((seg || 30) * 0.75));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      let x = p.getX(i) / R; let y = p.getY(i) / R; let z = p.getZ(i) / R;
      x *= 0.94 * (wide || 1); y *= 1.04;
      if (y < 0) {
        const d = -y;
        x *= 1 - 0.2 * d * d;                    // narrower toward the chin
        y *= 1 + 0.18 * d;                       // a longer jaw
        if (z > 0) z *= 1 + 0.1 * d;             // the chin a little forward
      }
      if (z < 0) z *= 1.04;                      // a rounder back of the head
      p.setXYZ(i, x * R, y * R, z * R);
    }
    g.computeVertexNormals();
    return g;
  }

  function makeKit(THREE, metal) {
    const cache = {};
    const std = (color, extra) => {
      const key = `${color}:${extra ? JSON.stringify(extra) : ''}`;
      const shiny = metal && metal.indexOf(color) >= 0 ? { metalness: 0.45, roughness: 0.32 } : {};
      if (!cache[key]) cache[key] = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.62, metalness: 0.02 }, shiny, extra || {}));
      return cache[key];
    };
    const flat = (color) => { const key = `b${color}`; if (!cache[key]) cache[key] = new THREE.MeshBasicMaterial({ color }); return cache[key]; };
    const asMat = (c) => (typeof c === 'number' ? std(c) : c);
    const mesh = (geo, material, x, y, z, parent) => { const m = new THREE.Mesh(geo, material); m.position.set(x || 0, y || 0, z || 0); if (parent) parent.add(m); return m; };
    const sphere = (r, color, x, y, z, parent, sx, sy, sz, seg) => {
      const s = seg || 20;
      const m = mesh(new THREE.SphereGeometry(r, s, Math.max(8, Math.round(s * 0.7))), asMat(color), x, y, z, parent);
      m.scale.set(sx || 1, sy || 1, sz || 1); return m;
    };
    const limb = (r1, r2, len, color, parent, seg) => mesh(limbGeo(THREE, r1, r2, len, seg), asMat(color), 0, 0, 0, parent);
    return { std, flat, mesh, sphere, limb };
  }

  // A hand with four fingers and a thumb, hanging down from the wrist.
  function makeHand(THREE, K, color, s) {
    const hand = new THREE.Group();
    K.sphere(0.042, color, 0, -0.045, 0, hand, 0.95, 1.15, 0.55, 14);
    [-1.5, -0.5, 0.5, 1.5].forEach((f, i) => {
      const fg = new THREE.Group(); fg.position.set(f * 0.017, -0.085, 0.002); fg.rotation.x = -0.25; hand.add(fg);
      K.limb(0.0105, 0.009, i === 0 || i === 3 ? 0.05 : 0.06, color, fg, 8);
    });
    const th = new THREE.Group(); th.position.set(0.035 * -s, -0.04, 0.02); th.rotation.set(-0.6, 0, 0.7 * -s); hand.add(th);
    K.limb(0.012, 0.01, 0.05, color, th, 8);
    return hand;
  }

  // Hair, built from a cap and shaped masses, so it has volume.
  function makeHair(THREE, K, head, style, color, R, streak) {
    const hair = new THREE.Group(); head.add(hair);
    if (!style) return hair;
    const hm = K.std(color, { roughness: 0.85 });
    const capGeo = new THREE.SphereGeometry(R * 1.07, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const cap = K.mesh(capGeo, hm, 0, R * 0.06, -R * 0.07, hair); cap.rotation.x = -0.42; cap.scale.set(1.0, 1.04, 1.05);
    const side = (h, z) => [-1, 1].forEach((s) => K.sphere(R * 0.4, hm, s * R * 0.84, R * h, z, hair, 0.5, 1.05, 0.95, 14));
    if (style === 'short' || style === 'swoop') {
      side(0.18, -R * 0.2);
      if (style === 'swoop') { const q = K.sphere(R * 0.58, hm, R * 0.2, R * 0.82, R * 0.42, hair, 1.45, 0.5, 0.78, 16); q.rotation.z = -0.4; }
      else K.sphere(R * 0.52, hm, 0, R * 0.78, R * 0.36, hair, 1.55, 0.42, 0.62, 16);
    } else if (style === 'bob') {
      K.sphere(R * 1.1, hm, 0, -R * 0.02, -R * 0.16, hair, 1.02, 0.98, 0.92, 24);
      [-1, 1].forEach((s) => K.sphere(R * 0.46, hm, s * R * 0.8, -R * 0.38, R * 0.12, hair, 0.55, 1.35, 0.85, 14));
      const fr = K.sphere(R * 0.6, hm, -R * 0.25, R * 0.76, R * 0.45, hair, 1.5, 0.45, 0.6, 16); fr.rotation.z = 0.3;
    } else if (style === 'long') {
      const back = K.limb(R * 0.95, R * 0.75, R * 3.2, hm, hair, 20); back.position.set(0, R * 0.55, -R * 0.42); back.scale.set(1.05, 1, 0.55);
      [-1, 1].forEach((s) => { const l = K.limb(R * 0.32, R * 0.25, R * 2.2, hm, hair, 12); l.position.set(s * R * 0.84, R * 0.3, R * 0.1); });
      const fr = K.sphere(R * 0.62, hm, R * 0.15, R * 0.8, R * 0.45, hair, 1.6, 0.45, 0.6, 16); fr.rotation.z = -0.25;
      if (streak) { const st = K.limb(R * 0.18, R * 0.14, R * 2.3, streak, hair, 10); st.position.set(R * 0.62, R * 0.6, R * 0.38); st.rotation.z = 0.12; }
    } else if (style === 'ponytail') {
      side(0.1, -R * 0.2);
      K.sphere(R * 0.55, hm, R * 0.1, R * 0.8, R * 0.42, hair, 1.6, 0.42, 0.6, 16);
      const tie = new THREE.Group(); tie.position.set(0, R * 0.55, -R * 1.0); tie.rotation.x = 0.55; hair.add(tie);
      K.sphere(R * 0.22, hm, 0, 0, 0, tie);
      const tail = K.limb(R * 0.3, R * 0.12, R * 2.4, hm, tie, 14); tail.rotation.x = 0.35;
      hair.userData.tail = tie;
    } else if (style === 'bun') {
      side(0.12, -R * 0.2);
      const fr = K.sphere(R * 0.55, hm, R * 0.12, R * 0.8, R * 0.42, hair, 1.6, 0.42, 0.6, 16); fr.rotation.z = -0.2;
      K.sphere(R * 0.42, hm, 0, R * 1.02, -R * 0.5, hair, 1, 0.9, 1, 16);
    } else if (style === 'slick') {
      side(0.05, -R * 0.25);
      K.sphere(R * 0.92, hm, 0, R * 0.38, -R * 0.28, hair, 1.1, 0.75, 1.0, 20);
    } else if (style === 'curly') {
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        K.sphere(R * 0.36, hm, Math.cos(a) * R * 0.82, R * 0.5 + Math.sin(i * 1.7) * R * 0.14, Math.sin(a) * R * 0.72 - R * 0.14, hair, 1, 1, 1, 10);
      }
      K.sphere(R * 0.7, hm, 0, R * 0.85, -R * 0.1, hair, 1.25, 0.6, 1.1, 14);
    }
    return hair;
  }

  // A face: eyes that blink and look around, brows, nose, cheeks, ears and a
  // mouth with teeth whose shape changes with the voice.
  function makeFace(THREE, K, head, L, R) {
    const face = { R, lids: [], irises: [], brows: [] };
    const robot = Boolean(L.robot);
    if (!robot) {
      [-1, 1].forEach((s) => K.sphere(R * 0.2, L.skin, s * R * 0.98, -R * 0.08, -R * 0.02, head, 0.45, 1, 0.75, 12));
    } else {
      K.sphere(R * 0.88, L.skin, 0, -R * 0.4, R * 0.08, head, 0.98, 0.72, 0.96, 20);
      [-1, 1].forEach((s) => {
        const ear = K.mesh(new THREE.CylinderGeometry(R * 0.28, R * 0.28, R * 0.18, 16), K.std(0x64748b, { metalness: 0.5, roughness: 0.3 }), s * R * 0.98, 0, 0, head);
        ear.rotation.z = Math.PI / 2;
        K.mesh(new THREE.CylinderGeometry(R * 0.12, R * 0.12, R * 0.22, 12), K.flat(L.eyes), s * R * 1.02, 0, 0, head).rotation.z = Math.PI / 2;
      });
      const ant = K.limb(R * 0.04, R * 0.03, R * 0.6, 0x64748b, head, 8); ant.rotation.x = Math.PI; ant.position.y = R * 0.95;
      face.bulb = K.mesh(new THREE.SphereGeometry(R * 0.13, 12, 10), new THREE.MeshBasicMaterial({ color: 0xf43f5e }), 0, R * 1.6, 0, head);
    }
    [-1, 1].forEach((s) => {
      const eye = new THREE.Group(); eye.position.set(s * R * 0.36, R * 0.05, R * 0.8); head.add(eye);
      K.sphere(R * 0.2, robot ? K.flat(0x0b1220) : 0xfafafa, 0, 0, 0, eye, 1.05, 1, 0.75, 18);
      const look = new THREE.Group(); look.position.z = R * 0.145; eye.add(look);
      if (robot) {
        K.mesh(new THREE.CircleGeometry(R * 0.13, 20), K.flat(L.eyes), 0, 0, 0.002, look);
        K.mesh(new THREE.CircleGeometry(R * 0.06, 16), K.flat(0xecfeff), 0, 0, 0.004, look);
      } else {
        K.mesh(new THREE.CircleGeometry(R * 0.115, 20), K.flat(L.eyes || 0x3b2314), 0, 0, 0.002, look);
        K.mesh(new THREE.CircleGeometry(R * 0.058, 16), K.flat(0x0b0b0f), 0, 0, 0.004, look);
        K.mesh(new THREE.CircleGeometry(R * 0.03, 10), K.flat(0xffffff), R * 0.045, R * 0.045, 0.006, look);
      }
      // Upper lid: a shell that rolls down over the eye to blink.
      const lid = K.mesh(new THREE.SphereGeometry(R * 0.215, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), K.std(L.skin), 0, 0, 0, eye);
      lid.scale.set(1.08, 1.05, 0.82); lid.rotation.x = -0.75;
      if (!robot) {
        const lash = K.mesh(new THREE.TorusGeometry(R * 0.2, R * 0.022, 6, 18, Math.PI), K.std(0x1a1a1a), 0, R * 0.02, R * 0.08, eye);
        lash.scale.set(1.05, 0.55, 1);
        const browColor = L.hair === 0xa1a1aa ? 0x52525b : (L.hair || 0x3b2314);
        const brow = K.limb(R * 0.045, R * 0.03, R * 0.42, browColor, head, 8);
        brow.position.set(s * R * 0.16, R * 0.33, R * 0.9); brow.rotation.z = s * (Math.PI / 2 + (L.sly ? -0.3 : 0.08));
        face.brows.push(brow);
      }
      face.lids.push(lid); face.irises.push(look);
    });
    if (!robot) {
      K.sphere(R * 0.12, L.skin, 0, -R * 0.2, R * 0.98, head, 0.85, 1, 1.05, 14);
      [-1, 1].forEach((s) => K.sphere(R * 0.07, L.skin, s * R * 0.08, -R * 0.27, R * 0.95, head, 1, 0.8, 1, 10));
      if (L.build === 'f' || L.kid) [-1, 1].forEach((s) => K.sphere(R * 0.16, 0xf0a0a0, s * R * 0.52, -R * 0.3, R * 0.78, head, 1, 0.6, 0.3, 12));
    }
    // Mouth: a dark inside, teeth, a tongue and two lips. A robot's mouth glows.
    const mouth = new THREE.Group(); mouth.position.set(0, -R * 0.52, R * 0.86); head.add(mouth);
    const inner = K.sphere(R * 0.2, robot ? K.flat(L.eyes) : 0x4a1418, 0, 0, -R * 0.02, mouth, 1, 0.18, 0.45, 16);
    const teeth = K.sphere(R * 0.16, 0xffffff, 0, R * 0.02, R * 0.01, mouth, 1, 0.22, 0.4, 12);
    const tongue = K.sphere(R * 0.12, robot ? K.flat(L.eyes) : 0xd9636b, 0, -R * 0.04, 0, mouth, 1, 0.3, 0.5, 10);
    const upper = K.limb(R * 0.05, R * 0.05, R * 0.38, L.lips, mouth, 10); upper.rotation.z = Math.PI / 2; upper.position.set(-R * 0.19, R * 0.035, R * 0.03);
    const lower = K.limb(R * 0.058, R * 0.058, R * 0.34, L.lips, mouth, 10); lower.rotation.z = Math.PI / 2; lower.position.set(-R * 0.17, -R * 0.035, R * 0.03);
    if (robot) teeth.visible = false;
    Object.assign(face, { mouth, inner, teeth, tongue, upper, lower, robot });
    if (L.stubble) K.sphere(R * 0.66, K.std(0x3b2a20, { transparent: true, opacity: 0.18 }), 0, -R * 0.6, R * 0.38, head, 1.08, 0.55, 0.7, 16);
    if (L.beard) {
      const bm = K.std(L.beard, { roughness: 0.9 });
      K.sphere(R * 0.7, bm, 0, -R * 0.72, R * 0.42, head, 1.12, 0.75, 0.7, 18);
      [-1, 1].forEach((s) => K.sphere(R * 0.32, bm, s * R * 0.7, -R * 0.4, R * 0.35, head, 0.6, 1.2, 0.8, 12));
      K.limb(R * 0.07, R * 0.06, R * 0.5, bm, mouth).rotation.z = Math.PI / 2;
      mouth.children[mouth.children.length - 1].position.set(-R * 0.25, R * 0.11, R * 0.04);
    }
    return face;
  }

  // Blink, glance and talk: called every frame.
  function animateFace(face, t, talking, mouthOpen, seed, shape) {
    if (face.visor) {
      // A helmet: the visor glows brighter as he speaks.
      const k = talking ? 0.45 + Math.min(1, mouthOpen) * 0.55 : 0.4 + Math.sin(t * 2) * 0.08;
      face.visor.material.color.setRGB(1, 0.55 + k * 0.35, 0.1 + k * 0.2);
      face.visor.scale.y = 1 + (talking ? mouthOpen * 0.5 : 0);
      return;
    }
    const R = face.R;
    const cyc = (t + seed) % 4.2;
    const blink = cyc < 0.14 ? Math.sin((cyc / 0.14) * Math.PI) : 0;
    face.lids.forEach((l) => { l.rotation.x = -0.75 + blink * 1.65; });
    const gx = Math.sin(t * 0.37 + seed) * 0.6; const gy = Math.sin(t * 0.23 + seed * 2) * 0.4;
    face.irises.forEach((ir) => { ir.position.x = gx * R * 0.045; ir.position.y = gy * R * 0.035; });
    const open = talking ? Math.max(0.06, mouthOpen) : 0;
    // A rough mouth shape from the sound: wider for "ee", rounder for "oo".
    // With the words known, the shape comes from them.
    const wide = !talking ? 1 : shape ? 0.78 + shape.wide * 0.35 - shape.round * 0.3 : 1 + Math.sin(t * 7.3 + seed) * 0.18 * open - Math.max(0, Math.sin(t * 4.1)) * 0.22 * open;
    face.mouth.scale.x = wide;
    face.inner.scale.y = 0.18 + open * 1.1;
    face.teeth.visible = !face.robot && open > 0.12;
    face.tongue.position.y = -R * 0.04 - open * R * 0.12;
    face.lower.position.y = -R * 0.035 - open * R * 0.2;
    face.upper.position.y = R * 0.035 + open * R * 0.03;
    face.brows.forEach((b, i) => { b.position.y = R * 0.33 + (talking ? Math.max(0, Math.sin(t * 1.9 + i)) * R * 0.05 : 0); });
    if (face.bulb) face.bulb.material.color.setHex(talking && Math.sin(t * 9) > 0 ? 0x22d3ee : 0xf43f5e);
  }

  // An armored helmet that covers the face, with a glowing visor and a crown.
  function makeHelmet(THREE, K, head, L, R) {
    const metal = K.std(L.top, { metalness: 0.55, roughness: 0.3 });
    const gold = K.std(L.trim, { metalness: 0.7, roughness: 0.28 });
    K.sphere(R * 1.08, metal, 0, R * 0.05, 0, head, 0.98, 1.08, 1.02, 28);
    // Face plate with cheek guards and a chin.
    const plate = K.sphere(R * 0.98, K.std(0x94a3b8, { metalness: 0.6, roughness: 0.25 }), 0, -R * 0.22, R * 0.2, head, 0.92, 1.0, 0.9, 24);
    void plate;
    K.sphere(R * 0.5, gold, 0, -R * 0.98, R * 0.48, head, 1.1, 0.5, 0.7, 14);
    const visor = K.mesh(new THREE.BoxGeometry(R * 1.3, R * 0.14, R * 0.2), new THREE.MeshBasicMaterial({ color: 0xffa31a }), 0, R * 0.08, R * 0.98, head);
    K.mesh(new THREE.BoxGeometry(R * 0.12, R * 0.6, R * 0.2), visor.material, 0, -R * 0.22, R * 1.0, head);
    // Crown
    for (let i = -2; i <= 2; i += 1) {
      const sp = K.mesh(new THREE.ConeGeometry(R * 0.14, i === 0 ? R * 0.7 : R * 0.48, 6), gold, i * R * 0.34, R * 1.08, R * 0.25 - Math.abs(i) * R * 0.12, head);
      sp.rotation.z = -i * 0.16;
    }
    const band = K.mesh(new THREE.TorusGeometry(R * 0.98, R * 0.07, 8, 32), gold, 0, R * 0.72, 0, head); band.rotation.x = Math.PI / 2;
    return { visor, R };
  }

  function buildPerson(THREE, id) {
    const L = LOOKS[id] || LOOKS[DEFAULT];
    const metal = L.robot ? [L.skin, L.top, L.legs, L.gloves, L.shoes] : L.armor ? [L.top, L.legs, L.gloves, L.shoes] : [];
    const K = makeKit(THREE, metal);
    const F = L.build === 'f';
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    const R = 0.15;                          // head size: a little big, the way games draw people
    const hipY = 0.93; const shY = 1.47;
    const W = L.broad || (F ? 0.92 : 1);
    const T = W > 1.3 ? 1.35 : W > 1.1 ? 1.15 : 1;     // thicker limbs for big builds

    // Legs: thigh and shin with a knee, then shoes or boots.
    [-1, 1].forEach((s) => {
      const hip = new THREE.Group(); hip.position.set(s * 0.095 * W, hipY, 0); body.add(hip);
      const legColor = L.skirt ? (L.tights || L.skin) : L.legs;
      K.limb((F ? 0.072 : 0.08) * T, 0.06 * T, 0.45, legColor, hip, 16);
      const knee = new THREE.Group(); knee.position.y = -0.43; hip.add(knee);
      K.limb(0.06 * T, 0.045 * T, 0.44, legColor, knee, 16);
      if (L.boots) { const b = K.limb(0.068 * T, 0.058 * T, 0.26, L.shoes, knee, 16); b.position.y = -0.2; }
      K.sphere(0.07 * T, L.shoes, 0, -0.415, 0.045, knee, 0.85, 0.55, 1.6, 18);
      if (L.shoes === 0xffffff) K.sphere(0.072 * T, 0x0f766e, 0, -0.44, 0.045, knee, 0.88, 0.25, 1.62, 14);
    });
    // Hips, torso and shoulders, shaped on a lathe and flattened front to back.
    if (L.skirt) {
      // A long skirt falls to the middle of the calf; a short one stops above the knee.
      const prof = L.longSkirt ? [[0.27, 0.2], [0.25, 0.4], [0.21, 0.62], [0.165, 0.8], [0.15, 0.95], [0.14, 0.99]] : [[0.23, 0.5], [0.2, 0.62], [0.165, 0.8], [0.15, 0.95], [0.14, 0.99]];
      const sk = K.mesh(latheGeo(THREE, prof), K.std(L.legs), 0, 0, 0, body); sk.scale.z = 0.78;
    }
    else K.sphere(0.158 * W, L.legs, 0, hipY + 0.03, 0, body, 1, 0.55, 0.72, 20);
    const torsoProf = F
      ? [[0.15, 0.9], [0.155, 0.95], [0.13, 1.05], [0.135, 1.16], [0.165, 1.28], [0.17, 1.36], [0.165, 1.44], [0.11, 1.5], [0.05, 1.54]]
      : [[0.16, 0.9], [0.165, 0.95], [0.155, 1.05], [0.165, 1.16], [0.19, 1.28], [0.2, 1.38], [0.19, 1.45], [0.12, 1.51], [0.05, 1.55]];
    const torso = K.mesh(latheGeo(THREE, torsoProf.map(([r, y]) => [r * W, y]), 26), K.std(L.top), 0, 0, 0, body); torso.scale.z = 0.66;
    const front = 0.13 * W;   // the chest's front surface
    K.sphere(0.2 * W, L.top, 0, 1.45, -0.005, body, 1.18, 0.42, 0.62, 22);   // shoulders and upper back
    if (L.suit) {
      // Shirt and lapels in a V, a tie, buttons.
      const v = new THREE.Shape(); v.moveTo(-0.07, 0); v.lineTo(0.07, 0); v.lineTo(0, -0.2); v.lineTo(-0.07, 0);
      K.mesh(new THREE.ShapeGeometry(v), K.std(L.shirt), 0, 1.5, front - 0.002, body);
      [-1, 1].forEach((s) => { const lap = K.mesh(new THREE.BoxGeometry(0.035, 0.24, 0.012), K.std(L.top, { roughness: 0.5 }), s * 0.045, 1.39, front + 0.001, body); lap.rotation.z = s * 0.32; });
      if (L.tie) { K.mesh(new THREE.BoxGeometry(0.03, 0.2, 0.012), K.std(L.tie), 0, 1.38, front + 0.003, body); K.sphere(0.017, L.tie, 0, 1.485, front + 0.003, body, 1, 0.8, 0.5); }
      [0, 1].forEach((i) => K.sphere(0.009, 0x111827, 0, 1.23 - i * 0.08, front - 0.012, body));
    }
    if (L.zip) K.mesh(new THREE.BoxGeometry(0.012, 0.5, 0.01), K.flat(L.zip), 0, 1.25, front - 0.005, body);
    if (L.overalls) {
      // A bib with straps over the shoulders and two gold buttons.
      const bib = K.mesh(new THREE.BoxGeometry(0.24 * W, 0.26, 0.02), K.std(L.overalls), 0, 1.17, front - 0.004, body); void bib;
      [-1, 1].forEach((s) => {
        const st = K.mesh(new THREE.BoxGeometry(0.05, 0.3, 0.02), K.std(L.overalls), s * 0.1 * W, 1.4, front - 0.01, body); st.rotation.z = -s * 0.12;
        K.sphere(0.016, K.std(0xfacc15, { metalness: 0.6, roughness: 0.3 }), s * 0.09 * W, 1.28, front + 0.01, body);
      });
    }
    if (L.belt) {
      const belt = K.mesh(new THREE.TorusGeometry(0.155 * W, 0.018, 8, 28), K.std(L.belt, { roughness: 0.35, metalness: 0.4 }), 0, 0.97, 0, body);
      belt.rotation.x = Math.PI / 2; belt.scale.y = 0.68;
      K.sphere(0.03, L.belt, 0, 0.97, 0.105 * W, body, 1.2, 0.9, 0.5);
    }
    if (L.emblem) {
      const em = new THREE.Mesh(new THREE.CircleGeometry(0.075, 28), new THREE.MeshBasicMaterial({ map: emblemTexture(THREE, L.emblem, L.emblemColor, '#0b1020') }));
      em.position.set(0, 1.33, front + 0.004); body.add(em);
    }
    if (L.robot) {
      // Chest panel lines and a glowing light.
      [1.2, 1.1].forEach((y) => K.mesh(new THREE.BoxGeometry(0.2, 0.008, 0.01), K.std(0x475569), 0, y, front - 0.004, body));
    }
    K.limb(0.05 * T, 0.055 * T, 0.16, L.skin, body, 12).position.y = 1.69;

    // Cape and collar.
    let cape = null;
    if (L.cape) {
      cape = new THREE.Group(); cape.position.set(0, 1.5, -0.1); body.add(cape);
      const geo = new THREE.PlaneGeometry(0.5 * W, 1.25, 8, 12); const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i); const y = pos.getY(i); const v = (0.625 - y) / 1.25; // 0 at the top, 1 at the bottom
        const nx = x * (0.85 + v * 0.9);
        pos.setXYZ(i, nx, y - 0.62, -Math.cos((nx / (0.5 * W)) * Math.PI * 0.9) * 0.06 - v * 0.12 - 0.02);
      }
      geo.computeVertexNormals();
      cape.add(new THREE.Mesh(geo, K.std(L.cape, { side: THREE.DoubleSide, roughness: 0.75 })));
      if (L.capeLining) { const lin = new THREE.Mesh(geo, K.std(L.capeLining, { side: THREE.FrontSide })); lin.position.z = 0.012; cape.add(lin); }
      if (L.collar) {
        [-1, 1].forEach((s) => {
          const c = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.3, 1, 1), K.std(L.cape, { side: THREE.DoubleSide }));
          c.position.set(0.11 * s * W, 0.17, 0.02); c.rotation.set(-0.25, 0.55 * s, 0.22 * s); cape.add(c);
        });
      }
    }

    // Head
    const head = new THREE.Group(); head.position.set(0, 1.8, 0.015); body.add(head);
    let face;
    if (L.armor) {
      const h = makeHelmet(THREE, K, head, L, R);
      face = { visor: h.visor, R };
    } else {
      K.mesh(headGeo(THREE, R, L.broad ? 1.08 : 1), K.std(L.skin), 0, 0, 0, head);
      face = makeFace(THREE, K, head, L, R);
      const hair = makeHair(THREE, K, head, L.hairStyle, L.hair, R, L.streak);
      face.tail = hair.userData.tail || null;
    }
    if (L.glasses) {
      const gm = K.std(0x1f1f24, { roughness: 0.3 });
      [-1, 1].forEach((s) => K.mesh(new THREE.TorusGeometry(R * 0.26, R * 0.03, 8, 24), gm, s * R * 0.36, R * 0.05, R * 1.0, head));
      const br = K.limb(R * 0.025, R * 0.025, R * 0.2, gm, head); br.rotation.z = Math.PI / 2; br.position.set(-R * 0.1, R * 0.08, R * 1.0);
    }
    if (L.goggles) {
      const gb = K.mesh(new THREE.TorusGeometry(R * 1.02, R * 0.06, 8, 32), K.std(0x1f2937), 0, R * 0.62, 0, head); gb.rotation.x = Math.PI / 2 - 0.35;
      [-1, 1].forEach((s) => {
        const lens = K.mesh(new THREE.CylinderGeometry(R * 0.24, R * 0.24, R * 0.16, 18), K.std(L.goggles, { metalness: 0.3, roughness: 0.3 }), s * R * 0.32, R * 0.68, R * 0.84, head);
        lens.rotation.x = Math.PI / 2 - 0.45;
        const glass = K.mesh(new THREE.CircleGeometry(R * 0.17, 18), K.std(0x67e8f9, { metalness: 0.2, roughness: 0.1 }), s * R * 0.32, R * 0.72, R * 0.92, head);
        glass.rotation.x = -0.45;
      });
    }
    if (L.monocle) K.mesh(new THREE.TorusGeometry(R * 0.27, R * 0.035, 8, 24), K.std(0xfacc15, { metalness: 0.6, roughness: 0.3 }), R * 0.36, R * 0.05, R * 0.99, head);
    if (L.goatee) K.sphere(R * 0.26, L.hair, 0, -R * 0.92, R * 0.55, head, 0.8, 1.2, 0.7, 12);
    if (L.tiara) {
      [-2, -1, 0, 1, 2].forEach((i) => {
        const sp = K.mesh(new THREE.ConeGeometry(R * 0.11, i === 0 ? R * 0.6 : R * 0.4, 6), K.std(0xe5e7eb, { metalness: 0.7, roughness: 0.25 }), i * R * 0.28, R * 1.0, R * 0.3, head);
        sp.rotation.z = -i * 0.18; sp.rotation.x = -0.25;
      });
    }

    // Arms: shoulder, elbow, hand. The right hand holds a pointer stick.
    const arm = (s) => {
      const sh = new THREE.Group(); sh.position.set(0.215 * s * W, shY, 0); body.add(sh);
      if (L.armor) K.sphere(0.12 * W, K.std(L.trim, { metalness: 0.7, roughness: 0.28 }), 0, 0.03, 0, sh, 1, 0.6, 1, 18);
      K.sphere(0.061 * T, L.top, 0, -0.01, 0, sh, 1, 0.95, 0.95, 16);
      K.limb(0.062 * T, 0.052 * T, 0.3, L.sleeves || L.top, sh, 16);
      const elbow = new THREE.Group(); elbow.position.y = -0.29; sh.add(elbow);
      K.limb(0.052 * T, 0.042 * T, 0.27, L.overalls ? L.skin : (L.sleeves || L.top), elbow, 16);
      if (L.suit) K.limb(0.043, 0.042, 0.03, L.shirt, elbow, 12).position.y = -0.25;
      if (L.gloves) K.limb(0.05 * T, 0.046 * T, 0.1, L.gloves, elbow, 12).position.y = -0.2;
      if (L.gadget && s < 0) { K.mesh(new THREE.BoxGeometry(0.1, 0.06, 0.07), K.std(0x0f172a), 0, -0.17, 0.01, elbow); K.mesh(new THREE.BoxGeometry(0.06, 0.035, 0.01), K.flat(L.gadget), 0, -0.17, 0.047, elbow); }
      const wrist = new THREE.Group(); wrist.position.y = -0.275; elbow.add(wrist);
      const hand = makeHand(THREE, K, L.gloves || L.skin, s); hand.scale.setScalar(T); wrist.add(hand);
      return { sh, elbow, wrist };
    };
    const armL = arm(-1); const armR = arm(1);
    const stick = new THREE.Group(); stick.position.set(0, -0.07, 0.02); armR.wrist.add(stick);
    K.limb(0.011, 0.008, 0.95, K.std(L.robot ? 0x22d3ee : 0x7c4a1e, { roughness: 0.5 }), stick, 8);
    K.sphere(0.02, L.robot ? K.flat(0x22d3ee) : 0xef4444, 0, -0.95, 0, stick);

    let point = 0;            // 0 = stick down, 1 = pointing at the board
    const seed = (id.length * 1.37) % 3;
    const slow = L.size ? 0.8 : 1;
    function update(t, dt, talking, mouthOpen, extra) {
      animateFace(face, t, talking, mouthOpen, seed, extra && extra.shape);
      // Breathing, a small nod and sway.
      const br = Math.sin(t * 1.6 * slow);
      torso.scale.set(1 + br * 0.008, 1, 0.66 + br * 0.008);
      head.rotation.x = talking ? Math.sin(t * 3.1 * slow) * 0.05 : Math.sin(t * 0.8) * 0.02;
      head.rotation.z = talking ? Math.sin(t * 1.7) * 0.035 : 0;
      body.position.y = br * 0.004;
      // While talking they turn between the class and the board and point with the
      // stick. Turning toward the board (+x) swings the right arm round to face it.
      const toBoard = talking && Math.sin(t * 0.55) > -0.2;
      point += ((toBoard ? 1 : 0) - point) * Math.min(1, dt * 3);
      armR.sh.rotation.z = 0.1 + point * (1.5 + Math.sin(t * 2.3) * 0.08);
      armR.sh.rotation.x = -0.15 * (1 - point);
      armR.elbow.rotation.x = -0.55 * (1 - point);
      stick.rotation.x = -1.15 * (1 - point);
      body.rotation.y = 0.15 + point * 0.4;
      head.rotation.y = point * 0.45 + (toBoard ? 0 : Math.sin(t * 0.4) * 0.15);
      // The other hand talks: it lifts and opens while they explain to the class.
      const g = talking && !toBoard ? Math.abs(Math.sin(t * 2 * slow)) : 0;
      armL.sh.rotation.z = -0.1 - g * 0.25;
      armL.sh.rotation.x = -g * 0.35;
      armL.elbow.rotation.x = -0.25 - g * 1.0;
      armL.wrist.rotation.y = g * 0.6;
      if (cape) cape.rotation.x = 0.06 + Math.sin(t * 2.2) * 0.04 + (talking ? Math.sin(t * 5) * 0.015 : 0);
      if (face.tail) face.tail.rotation.z = Math.sin(t * 2) * 0.1;
    }
    update(0, 0.016, false, 0);
    return { group: root, update, kind: 'person', size: L.size || 1 };
  }

  // ---- classmates ----------------------------------------------------------------------
  // Kids in the same style, each baked into one mesh with vertex colors, so a
  // full class of 80 stays light on phones.
  const KID_SKIN = [0xf3cfb0, 0xd9a066, 0x8d5524, 0xe8b98a, 0xc68642, 0xffdbac, 0x6b4226];
  const KID_HAIR = [0x1f1b16, 0x5b3a1e, 0xd6a250, 0x15110e, 0x8a3b12, 0x2b2b2b];
  const KID_TOPS = [0x2563eb, 0xf59e0b, 0x16a34a, 0xdb2777, 0x7c3aed, 0x0d9488, 0xea580c, 0x0284c7, 0xe11d48, 0x65a30d];
  const KID_STYLES = ['short', 'ponytail', 'curly', 'bob', 'bun', 'swoop', 'long'];
  const VARIANTS = 24;
  const kidCache = {};

  function kidLook(i) {
    return {
      kid: true, build: i % 2 ? 'f' : 'm', skin: KID_SKIN[(i * 3) % KID_SKIN.length], hair: KID_HAIR[(i * 5) % KID_HAIR.length],
      top: KID_TOPS[i % KID_TOPS.length], legs: [0x1e3a8a, 0x334155, 0x0f172a][i % 3], eyes: [0x3b2314, 0x1d4ed8, 0x166534][i % 3],
      lips: 0xb45360, hairStyle: (i % 2 ? ['ponytail', 'bob', 'bun', 'long', 'curly'] : ['short', 'swoop', 'curly', 'short'])[Math.floor(i / 2) % (i % 2 ? 5 : 4)]
    };
  }

  function kidHead(THREE, K, L, parent, y) {
    const R = 0.2;
    const head = new THREE.Group(); head.position.set(0, y, 0); parent.add(head);
    K.mesh(headGeo(THREE, R, 1, 22), K.std(L.skin), 0, 0, 0, head);
    makeFace(THREE, K, head, L, R);
    makeHair(THREE, K, head, L.hairStyle, L.hair, R);
    return head;
  }

  // A seated kid, about 1.2 tall from the seat, facing +z.
  function kidParts(THREE, i) {
    const L = kidLook(i); const K = makeKit(THREE);
    const g = new THREE.Group();
    [-1, 1].forEach((s) => {
      const th = K.limb(0.075, 0.065, 0.36, L.legs, g, 12); th.position.set(s * 0.1, 0.12, 0); th.rotation.x = -Math.PI / 2;
      K.limb(0.06, 0.05, 0.3, L.legs, g, 10).position.set(s * 0.1, 0.12, 0.34);
      K.sphere(0.06, 0x1f2937, s * 0.1, -0.16, 0.38, g, 0.9, 0.6, 1.5, 10);
    });
    const torso = K.mesh(latheGeo(THREE, [[0.17, 0.06], [0.18, 0.18], [0.17, 0.4], [0.19, 0.55], [0.14, 0.63], [0.06, 0.67]], 18), K.std(L.top), 0, 0, 0, g); torso.scale.z = 0.7;
    K.limb(0.05, 0.05, 0.1, L.skin, g, 10).position.y = 0.73;
    [-1, 1].forEach((s) => {
      const sh = new THREE.Group(); sh.position.set(s * 0.2, 0.58, 0); sh.rotation.set(-0.5, 0, s * 0.08); g.add(sh);
      K.sphere(0.065, L.top, 0, 0, 0, sh, 1, 1, 1, 12);
      K.limb(0.055, 0.045, 0.26, L.top, sh, 12);
      const el = new THREE.Group(); el.position.y = -0.25; el.rotation.x = -0.9; sh.add(el);
      K.limb(0.045, 0.04, 0.2, L.skin, el, 10);
      K.sphere(0.045, L.skin, 0, -0.22, 0, el, 0.9, 1.1, 0.7, 10);
    });
    kidHead(THREE, K, L, g, 0.97);
    return g;
  }

  // Bake a group of meshes into one geometry with vertex colors.
  function bake(THREE, group) {
    group.updateMatrixWorld(true);
    const pos = []; const nor = []; const col = []; const c = new THREE.Color();
    group.traverse((m) => {
      if (!m.isMesh || !m.geometry || !m.visible) return;
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      geo.applyMatrix4(m.matrixWorld);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const p = geo.attributes.position; const nn = geo.attributes.normal;
      if (m.material && m.material.color) c.copy(m.material.color); else c.set(0xffffff);
      for (let k = 0; k < p.count; k += 1) { pos.push(p.getX(k), p.getY(k), p.getZ(k)); nor.push(nn.getX(k), nn.getY(k), nn.getZ(k)); col.push(c.r, c.g, c.b); }
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  }

  let kidMat = null;
  function buildKid(THREE, i) {
    const v = ((i % VARIANTS) + VARIANTS) % VARIANTS;
    if (!kidCache[v]) kidCache[v] = bake(THREE, kidParts(THREE, v));
    if (!kidMat) kidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(kidCache[v], kidMat));
    return g;
  }

  // A standing kid with a backpack, about 1.45 tall, legs named legL / legR (they
  // swing from the hip) so it can walk.
  function buildWalker(THREE, i, top) {
    const L = Object.assign(kidLook(i), top ? { top } : {}); const K = makeKit(THREE);
    const g = new THREE.Group();
    [-1, 1].forEach((s) => {
      const hip = new THREE.Group(); hip.position.set(s * 0.09, 0.62, 0); hip.name = s < 0 ? 'legL' : 'legR'; g.add(hip);
      K.limb(0.07, 0.05, 0.6, L.legs, hip, 12);
      K.sphere(0.06, 0xffffff, 0, -0.6, 0.04, hip, 0.9, 0.55, 1.5, 12);
    });
    const torso = K.mesh(latheGeo(THREE, [[0.15, 0.58], [0.16, 0.66], [0.15, 0.85], [0.17, 1.0], [0.12, 1.07], [0.05, 1.1]], 18), K.std(L.top), 0, 0, 0, g); torso.scale.z = 0.72;
    K.limb(0.045, 0.045, 0.09, L.skin, g, 10).position.y = 1.15;
    [-1, 1].forEach((s) => {
      const sh = new THREE.Group(); sh.position.set(s * 0.18, 1.02, 0); sh.rotation.z = s * 0.1; g.add(sh);
      K.limb(0.05, 0.04, 0.42, L.top, sh, 12);
      K.sphere(0.042, L.skin, 0, -0.45, 0, sh, 0.9, 1.1, 0.7, 10);
    });
    K.mesh(new THREE.BoxGeometry(0.26, 0.32, 0.12), K.std(0x334155), 0, 0.86, -0.15, g);
    kidHead(THREE, K, L, g, 1.36);
    return g;
  }

  function build(THREE, mat, id, makeOwl) {
    const a = get(id);
    if (a.kind === 'owl' && makeOwl) {
      const owl = makeOwl(THREE, mat);
      const root = new THREE.Group(); owl.position.y = 1.4 / 3.2; root.add(owl);
      let turn = 0.3;
      return {
        group: root, kind: 'owl', scale: 3.2,
        update(t, dt, talking, mouthOpen) {
          owl.position.y = 0.44 + Math.sin(t * 2) * 0.016 + (talking ? Math.abs(Math.sin(t * 9)) * 0.025 : 0);
          const flap = talking ? Math.sin(t * 12) * 0.5 : Math.sin(t * 1.5) * 0.06;
          const wl = owl.getObjectByName('wingL'); const wr = owl.getObjectByName('wingR');
          if (wl) wl.rotation.z = 0.2 + flap;
          if (wr) wr.rotation.z = -0.2 - flap;
          const want = talking ? (Math.sin(t * 0.7) > 0.35 ? 0.85 : 0.25) : 0.3;
          turn += (want - turn) * Math.min(1, dt * 3); owl.rotation.y = turn;
          owl.rotation.z = talking ? Math.sin(t * 3) * 0.06 : 0;
          const beak = owl.getObjectByName('beak');
          if (beak) beak.scale.y = talking ? 1 + mouthOpen * 0.8 : 1;
        }
      };
    }
    const p = buildPerson(THREE, a.id);
    p.scale = 1.9 * p.size;
    // A lifelike model (people3d.js) takes over once it has loaded; until then, or if it
    // can't load, the drawn person stays.
    const BP = typeof window !== 'undefined' ? window.BoardsyPeople : null;
    if (BP && BP.ready() && BP.has(a.id)) {
      const root = new THREE.Group(); root.add(p.group);
      let live = null;
      BP.person(THREE, a.id).then((q) => { live = q; root.remove(p.group); root.add(q.group); })
        .catch((e) => { if (typeof console !== 'undefined') console.warn('[avatar] lifelike model', e && e.message); });
      return { group: root, kind: 'person', size: p.size, scale: p.scale, get lifelike() { return Boolean(live); }, get walks() { return Boolean(live && live.walks); },
        update(t, dt, talking, mouth, extra) { (live || p).update(t, dt, talking, mouth, extra); } };
    }
    return p;
  }

  // A seated classmate that becomes a lifelike child once the model has loaded.
  // Returns a group; group.userData.tick(t, dt) moves it.
  // look: a look's id ('kid-3') to dress this one as, or nothing for the i-th.
  // grade: the class's grade, so classmates look that age (teenagers from grade 9).
  function buildKidLive(THREE, i, look, grade) {
    const g = new THREE.Group(); const drawn = buildKid(THREE, i); g.add(drawn);
    const BP = typeof window !== 'undefined' ? window.BoardsyPeople : null;
    if (BP && BP.ready()) {
      const h = BP.heightFor && grade ? BP.heightFor(grade) : 1.45;
      const id = look && BP.ageLook ? BP.ageLook(look, grade) : look;
      BP.kid(THREE, id || i, 'sit', { height: 1.95 * (h / 1.45), hip: 0.12, grade }).then((q) => { g.remove(drawn); g.add(q.group); g.userData.tick = q.update; })
        .catch(() => {});
    }
    return g;
  }
  // A walking helper for the 3D world: the drawn walker until the lifelike child loads.
  // group.userData.walk(t, dt, speed) swings the legs either way.
  function buildWalkerLive(THREE, i, top, look, grade) {
    const g = new THREE.Group(); const drawn = buildWalker(THREE, i, top); g.add(drawn);
    g.userData.walk = (t, dt, speed) => { const sw = Math.sin(t * 9) * 0.4 * speed; const ll = drawn.getObjectByName('legL'); const lr = drawn.getObjectByName('legR'); if (ll) ll.rotation.x = sw; if (lr) lr.rotation.x = -sw; };
    const BP = typeof window !== 'undefined' ? window.BoardsyPeople : null;
    if (BP && BP.ready()) {
      const id = look && BP.ageLook ? BP.ageLook(look, grade) : look;
      BP.kid(THREE, id || i, 'walk', { height: BP.heightFor && grade ? BP.heightFor(grade) : 1.45, grade }).then((q) => { g.remove(drawn); g.add(q.group); g.userData.walk = (t, dt, speed) => q.update(t, dt, speed); })
        .catch(() => {});
    }
    return g;
  }

  const API = {
    LIST, DEFAULT, get, voiceStyle, build, buildKid, buildWalker, buildKidLive, buildWalkerLive, LOOKS,
    get ACCENTS() { return accentsNow(); },
    accentName: (id) => (accent(id) || accentsNow()[0]).name
  };
  if (typeof window !== 'undefined') window.TheaterAvatars = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
