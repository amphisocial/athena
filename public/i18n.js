/*
 * i18n.js — Boardsy in English, Spanish or French.
 *
 * The language is picked on the first screen of /start and kept on this device
 * (localStorage 'boardsy.lang'). This file:
 *   - translates the words on the page as they appear (text, placeholders,
 *     button titles, page titles, and pop-up questions), from the table below;
 *   - tells the server which language to write lessons and practice in, by
 *     adding a header to every request to /api/;
 *   - adds a Home button (start over from the very first question) and a
 *     language picker next to the Boardsy logo on the student pages.
 *
 * window.BoardsyI18n = { lang(), set(lang), chosen(), tr(text), LANGS, apply(root), restart() }
 */
(function () {
  'use strict';

  const KEY = 'boardsy.lang';
  const LANGS = [
    { id: 'en', name: 'English', flag: '🇺🇸', speech: 'en-US' },
    { id: 'es', name: 'Español', flag: '🇪🇸', speech: 'es-MX' },
    { id: 'fr', name: 'Français', flag: '🇫🇷', speech: 'fr-FR' }
  ];
  const ok = (l) => LANGS.some((x) => x.id === l);

  let current = 'en';
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (ok(q)) localStorage.setItem(KEY, q);
    const s = localStorage.getItem(KEY);
    if (ok(s)) current = s;
  } catch (_) {}

  // [English, Spanish, French]
  const WORDS = [
    // ---- first screens --------------------------------------------------------
    ['Hi! Who\'s here today?', '¡Hola! ¿Quién está hoy?', 'Salut ! Qui est là aujourd’hui ?'],
    ['I\'m a student', 'Soy estudiante', 'Je suis élève'],
    ['I\'m a parent', 'Soy madre o padre', 'Je suis parent'],
    ['I\'m a teacher', 'Soy docente', 'Je suis enseignant'],
    ['Learn a topic, practice, take a test', 'Aprende un tema, practica, haz una prueba', 'Apprends un sujet, entraîne-toi, fais un test'],
    ['Flashcards and practice for my child', 'Tarjetas y práctica para mi hijo o hija', 'Cartes et exercices pour mon enfant'],
    ['Make class material, tests and handouts', 'Crea material de clase, pruebas y fichas', 'Crée du matériel de classe, des tests et des fiches'],
    ['Skip, show me the full site', 'Saltar, muéstrame el sitio completo', 'Passer, montre-moi le site complet'],
    ['How do you want to explore?', '¿Cómo quieres explorar?', 'Comment veux-tu explorer ?'],
    ['Game mode', 'Modo juego', 'Mode jeu'],
    ['Walk through a 3D school with the arrow keys. Follow Athena to your grade and subject.', 'Camina por una escuela en 3D con las flechas. Sigue a Atenea hasta tu grado y materia.', 'Promène-toi dans une école en 3D avec les flèches. Suis Athéna jusqu’à ta classe et ta matière.'],
    ['Simple view', 'Vista sencilla', 'Vue simple'],
    ['Pick your grade, subject and topic from lists', 'Elige tu grado, materia y tema de una lista', 'Choisis ta classe, ta matière et ton sujet dans des listes'],
    ['What grade are you in?', '¿En qué grado estás?', 'En quelle classe es-tu ?'],
    ['Which grade is your child in?', '¿En qué grado está tu hijo o hija?', 'En quelle classe est ton enfant ?'],
    ['Which grades do you teach?', '¿Qué grados enseñas?', 'Quelles classes enseignes-tu ?'],
    ['Pick one or more.', 'Elige uno o más.', 'Choisis-en une ou plusieurs.'],
    ['Pick one, or more if you have more than one child.', 'Elige uno, o más si tienes más de un hijo.', 'Choisis-en une, ou plusieurs si tu as plusieurs enfants.'],
    ['High school', 'Preparatoria', 'Lycée'],
    ['Middle school', 'Secundaria', 'Collège'],
    ['Grade', 'Grado', 'Classe'],
    ['Pick a subject', 'Elige una materia', 'Choisis une matière'],
    ['Math', 'Matemáticas', 'Maths'],
    ['Science', 'Ciencias', 'Sciences'],
    ['Physics', 'Física', 'Physique'],
    ['Chemistry', 'Química', 'Chimie'],
    ['Biology', 'Biología', 'Biologie'],
    ['AP courses', 'Cursos AP', 'Cours AP'],
    ['The owl explains one AP unit at a time', 'La lechuza explica una unidad AP a la vez', 'La chouette explique une unité AP à la fois'],
    ['Math, physics, chemistry, biology or an AP course? Walk through a door.', '¿Matemáticas, física, química, biología o un curso AP? Cruza una puerta.', 'Maths, physique, chimie, biologie ou un cours AP ? Passe une porte.'],
    ['Next', 'Siguiente', 'Suivant'],
    ['Back', 'Atrás', 'Retour'],
    ['Change', 'Cambiar', 'Changer'],
    ['Student', 'Estudiante', 'Élève'],
    ['Parent', 'Madre o padre', 'Parent'],
    ['Teacher', 'Docente', 'Enseignant'],
    ['Me', 'Yo', 'Moi'],
    ['Home', 'Inicio', 'Accueil'],
    ['Start over', 'Empezar de nuevo', 'Recommencer'],
    ['Full site', 'Sitio completo', 'Site complet'],
    ['Boardsy home', 'Inicio de Boardsy', 'Accueil de Boardsy'],
    ['Boardsy | Pick your grade and subject', 'Boardsy | Elige tu grado y materia', 'Boardsy | Choisis ta classe et ta matière'],
    ['Topics', 'Temas', 'Sujets'],
    ['Topic', 'Tema', 'Sujet'],
    ['All topics', 'Todos los temas', 'Tous les sujets'],
    ['All', 'Todos', 'Tous'],
    ['Loading topics…', 'Cargando temas…', 'Chargement des sujets…'],
    ['Loading…', 'Cargando…', 'Chargement…'],
    ['Topics didn\'t load. Check your connection and try again.', 'Los temas no cargaron. Revisa tu conexión e inténtalo otra vez.', 'Les sujets ne se sont pas chargés. Vérifie ta connexion et réessaie.'],
    ['Topics didn\'t load.', 'Los temas no cargaron.', 'Les sujets ne se sont pas chargés.'],
    ['Learn today\'s idea with Athena', 'Aprende la idea de hoy con Atenea', 'Apprends l’idée du jour avec Athéna'],
    ['🎮 Game mode', '🎮 Modo juego', '🎮 Mode jeu'],
    ['Walk the 3D school to your topics', 'Camina por la escuela 3D hasta tus temas', 'Parcours l’école 3D jusqu’à tes sujets'],
    ['Timed test', 'Prueba con tiempo', 'Test chronométré'],
    ['Pick topics you\'ve covered', 'Elige los temas que ya viste', 'Choisis les sujets que tu as vus'],
    ['Quiz me', 'Ponme a prueba', 'Interroge-moi'],
    ['Mixed questions, no clock', 'Preguntas variadas, sin reloj', 'Questions variées, sans chrono'],
    ['Practice from this year\'s topics', 'Practica con los temas de este año', 'Entraîne-toi sur les sujets de l’année'],
    ['Pick topics, get easy, medium and hard questions', 'Elige temas y recibe preguntas fáciles, medias y difíciles', 'Choisis des sujets et reçois des questions faciles, moyennes et difficiles'],
    ['Word problems', 'Problemas con palabras', 'Problèmes'],
    ['Real-life problems with steps', 'Problemas de la vida real, paso a paso', 'Problèmes de la vie réelle, étape par étape'],
    ['Printable test', 'Prueba para imprimir', 'Test à imprimer'],
    ['Print it or save as PDF', 'Imprímela o guárdala como PDF', 'Imprime-le ou enregistre-le en PDF'],
    ['Make a test from several topics', 'Haz una prueba con varios temas', 'Crée un test sur plusieurs sujets'],
    ['Print, save as PDF, or save to your library to share', 'Imprime, guarda como PDF o en tu biblioteca para compartir', 'Imprime, enregistre en PDF ou dans ta bibliothèque pour partager'],
    ['My library', 'Mi biblioteca', 'Ma bibliothèque'],
    ['Saved sets, slides, links', 'Conjuntos, diapositivas y enlaces guardados', 'Séries, diapositives et liens enregistrés'],
    ['Teach a lesson', 'Dar una lección', 'Donner une leçon'],
    ['The owl on your board', 'La lechuza en tu pizarra', 'La chouette sur ton tableau'],
    ['Learn it with Athena', 'Apréndelo con Atenea', 'Apprends-le avec Athéna'],
    ['Have Athena explain it', 'Que Atenea lo explique', 'Laisse Athéna l’expliquer'],
    ['A short lesson with a picture you can play with', 'Una lección corta con una imagen para jugar', 'Une courte leçon avec une image à manipuler'],
    ['Flashcards', 'Tarjetas', 'Cartes mémoire'],
    ['Flip, print, or turn into slides', 'Voltéalas, imprímelas o conviértelas en diapositivas', 'Retourne-les, imprime-les ou fais-en des diapositives'],
    ['Flip through the key ideas', 'Repasa las ideas clave', 'Parcours les idées clés'],
    ['Practice questions', 'Preguntas de práctica', 'Questions d’entraînement'],
    ['Test or handout', 'Prueba o ficha', 'Test ou fiche'],
    ['Easy to hard, print it or save as PDF', 'De fácil a difícil, imprímela o guárdala como PDF', 'Du facile au difficile, imprime-le ou enregistre-le en PDF'],
    ['Teach it live in 3D', 'Enséñalo en vivo en 3D', 'Enseigne-le en direct en 3D'],
    ['Watch it in 3D', 'Míralo en 3D', 'Regarde-le en 3D'],
    ['Athena explains on a big stage, your class joins with a code', 'Atenea explica en un gran escenario y tu clase entra con un código', 'Athéna explique sur une grande scène, ta classe rejoint avec un code'],
    ['Sit in the theater while Athena explains on a big stage', 'Siéntate en el teatro mientras Atenea explica en un gran escenario', 'Installe-toi au théâtre pendant qu’Athéna explique sur une grande scène'],
    ['Level', 'Nivel', 'Niveau'],
    ['Easy', 'Fácil', 'Facile'],
    ['Medium', 'Medio', 'Moyen'],
    ['Hard', 'Difícil', 'Difficile'],
    ['Hard, SAT-style', 'Difícil, estilo SAT', 'Difficile, style SAT'],
    ['Hard (SAT style)', 'Difícil (estilo SAT)', 'Difficile (style SAT)'],
    ['Mixed', 'Mezcla', 'Mélangé'],
    ['· Easy to hard', '· De fácil a difícil', '· Du facile au difficile'],
    ['Test', 'Prueba', 'Test'],
    ['Practice', 'Práctica', 'Entraînement'],
    ['Which topics have you covered?', '¿Qué temas ya viste?', 'Quels sujets as-tu vus ?'],
    ['Which topics should it cover?', '¿Qué temas debe incluir?', 'Quels sujets doit-il couvrir ?'],
    ['Start the test', 'Empezar la prueba', 'Commencer le test'],
    ['Make the test', 'Crear la prueba', 'Créer le test'],
    ['Start', 'Empezar', 'Commencer'],
    ['Pick at least one topic', 'Elige al menos un tema', 'Choisis au moins un sujet'],
    ['Questions', 'Preguntas', 'Questions'],
    ['Minutes', 'Minutos', 'Minutes'],
    ['Find your grade', 'Busca tu grado', 'Trouve ta classe'],
    ['Pick a topic', 'Elige un tema', 'Choisis un sujet'],
    ['Pick a unit', 'Elige una unidad', 'Choisis une unité'],
    // ---- learn with Athena ------------------------------------------------------
    ['Learn with Athena | Boardsy', 'Aprende con Atenea | Boardsy', 'Apprends avec Athéna | Boardsy'],
    ['Hi! Ready for today\'s idea?', '¡Hola! ¿Listo para la idea de hoy?', 'Salut ! Prêt pour l’idée du jour ?'],
    ['Today\'s idea', 'La idea de hoy', 'L’idée du jour'],
    ['Let\'s start', 'Empecemos', 'C’est parti'],
    ['Keep going', 'Sigue', 'Continue'],
    ['Next idea', 'Siguiente idea', 'Idée suivante'],
    ['Next step', 'Siguiente paso', 'Étape suivante'],
    ['Days in a row', 'Días seguidos', 'Jours d’affilée'],
    ['I\'m lost', 'Estoy perdido', 'Je suis perdu'],
    ['I got it', 'Lo entendí', 'J’ai compris'],
    ['Explain it', 'Explícalo', 'Explique-le'],
    ['Explain it again', 'Explícalo otra vez', 'Explique-le encore'],
    ['Ask', 'Preguntar', 'Demander'],
    ['✋ Ask', '✋ Preguntar', '✋ Demander'],
    ['Ask Athena', 'Pregúntale a Atenea', 'Demande à Athéna'],
    ['Ask a question', 'Haz una pregunta', 'Pose une question'],
    ['Ask Athena a question about this topic', 'Hazle a Atenea una pregunta sobre este tema', 'Pose une question à Athéna sur ce sujet'],
    ['Ask Athena about this…', 'Pregúntale a Atenea sobre esto…', 'Demande à Athéna à ce sujet…'],
    ['What would you like to know?', '¿Qué te gustaría saber?', 'Qu’aimerais-tu savoir ?'],
    ['Your question', 'Tu pregunta', 'Ta question'],
    ['Athena is thinking…', 'Atenea está pensando…', 'Athéna réfléchit…'],
    ['Let me get the lesson ready…', 'Déjame preparar la lección…', 'Je prépare la leçon…'],
    ['Getting the lesson ready…', 'Preparando la lección…', 'Préparation de la leçon…'],
    ['Still getting the lesson ready. Advanced topics can take a little longer…', 'Sigo preparando la lección. Los temas avanzados pueden tardar un poco más…', 'Je prépare encore la leçon. Les sujets avancés peuvent prendre un peu plus de temps…'],
    ['This lesson is taking too long to get ready.', 'Esta lección está tardando demasiado en prepararse.', 'Cette leçon met trop de temps à se préparer.'],
    ['Let me think about the best way to explain this…', 'Déjame pensar la mejor forma de explicarlo…', 'Laisse-moi trouver la meilleure façon d’expliquer…'],
    ['No problem. Let\'s try it a simpler way…', 'Tranquilo. Probemos de una forma más sencilla…', 'Pas de souci. Essayons plus simplement…'],
    ['Athena couldn\'t explain this topic right now.', 'Atenea no pudo explicar este tema ahora.', 'Athéna n’a pas pu expliquer ce sujet pour le moment.'],
    ['Athena couldn\'t load this topic. Try again in a minute.', 'Atenea no pudo cargar este tema. Inténtalo en un minuto.', 'Athéna n’a pas pu charger ce sujet. Réessaie dans une minute.'],
    ['I couldn\'t load this one. Try again in a minute.', 'No pude cargar este. Inténtalo en un minuto.', 'Je n’ai pas pu charger celui-ci. Réessaie dans une minute.'],
    ['Quick check', 'Pregunta rápida', 'Petite vérification'],
    ['Check', 'Comprobar', 'Vérifier'],
    ['Pick an answer', 'Elige una respuesta', 'Choisis une réponse'],
    ['Finish', 'Terminar', 'Terminer'],
    ['Finish anyway', 'Terminar de todos modos', 'Terminer quand même'],
    ['That\'s today\'s idea done.', 'Terminaste la idea de hoy.', 'L’idée du jour est terminée.'],
    ['Great job! Come back tomorrow and we will keep going.', '¡Buen trabajo! Vuelve mañana y seguimos.', 'Bravo ! Reviens demain et on continuera.'],
    ['Want more help with this?', '¿Quieres más ayuda con esto?', 'Tu veux plus d’aide ?'],
    ['Where to look', 'Dónde mirar', 'Où regarder'],
    ['Amazing work!', '¡Trabajo increíble!', 'Super travail !'],
    ['Nice work!', '¡Buen trabajo!', 'Beau travail !'],
    ['Yes, you got it!', '¡Sí, lo lograste!', 'Oui, tu as trouvé !'],
    ['Not quite.', 'No del todo.', 'Pas tout à fait.'],
    ['You finished every topic here!', '¡Terminaste todos los temas aquí!', 'Tu as fini tous les sujets ici !'],
    ['Keep exploring', 'Sigue explorando', 'Continue d’explorer'],
    ['Your turn', 'Tu turno', 'À toi'],
    ['Talk it over: how did you work it out?', 'Coméntalo: ¿cómo lo resolviste?', 'Parles-en : comment as-tu trouvé ?'],
    ['Think it over.', 'Piénsalo.', 'Réfléchis.'],
    ['Think it over, then Show answer.', 'Piénsalo y luego toca Mostrar respuesta.', 'Réfléchis, puis touche Voir la réponse.'],
    ['🔊 Hear it', '🔊 Escúchalo', '🔊 Écoute'],
    ['🔊 Tap to hear Athena', '🔊 Toca para oír a Atenea', '🔊 Touche pour entendre Athéna'],
    ['tap to hear', 'toca para oír', 'touche pour écouter'],
    ['Turn voice off', 'Apagar la voz', 'Couper la voix'],
    ['Turn voice on', 'Encender la voz', 'Activer la voix'],
    ['Sound off', 'Sonido apagado', 'Son coupé'],
    ['Sound on', 'Sonido encendido', 'Son activé'],
    ['this topic', 'este tema', 'ce sujet'],
    ['and I\'ll walk you through it.', 'y te lo explico paso a paso.', 'et je t’explique pas à pas.'],
    ['What should Athena explain?', '¿Qué debe explicar Atenea?', 'Qu’est-ce qu’Athéna doit expliquer ?'],
    ['Back to topics', 'Volver a los temas', 'Retour aux sujets'],
    ['↺ Start over', '↺ Empezar de nuevo', '↺ Recommencer'],
    ['📚 New topic', '📚 Nuevo tema', '📚 Nouveau sujet'],
    // ---- practice ---------------------------------------------------------------
    ['Boardsy | Practice', 'Boardsy | Práctica', 'Boardsy | Entraînement'],
    ['Athena is writing your practice…', 'Atenea está escribiendo tu práctica…', 'Athéna prépare ton entraînement…'],
    ['Athena is writing a new set…', 'Atenea está escribiendo un nuevo conjunto…', 'Athéna prépare une nouvelle série…'],
    ['Athena couldn\'t make that just now. Try again.', 'Atenea no pudo hacerlo ahora. Inténtalo otra vez.', 'Athéna n’a pas pu le faire pour le moment. Réessaie.'],
    ['Question', 'Pregunta', 'Question'],
    ['Answer', 'Respuesta', 'Réponse'],
    ['Show answer', 'Mostrar respuesta', 'Voir la réponse'],
    ['Tap your answer.', 'Toca tu respuesta.', 'Touche ta réponse.'],
    ['Tap your answer, or Show answer.', 'Toca tu respuesta o Mostrar respuesta.', 'Touche ta réponse, ou Voir la réponse.'],
    ['Flip the card', 'Voltear la tarjeta', 'Retourner la carte'],
    ['Tap the card to flip it.', 'Toca la tarjeta para voltearla.', 'Touche la carte pour la retourner.'],
    ['Tap', 'Toca', 'Touche'],
    ['Not yet', 'Todavía no', 'Pas encore'],
    ['Right!', '¡Correcto!', 'Juste !'],
    ['Right', 'Correcto', 'Juste'],
    ['See my score', 'Ver mi puntuación', 'Voir mon score'],
    ['Good try. The answers below show how each one works.', 'Buen intento. Las respuestas de abajo muestran cómo se resuelve cada una.', 'Bel essai. Les réponses ci-dessous montrent comment faire chacune.'],
    ['Nice work! Look over the ones you missed.', '¡Buen trabajo! Revisa las que fallaste.', 'Beau travail ! Revois celles que tu as manquées.'],
    ['This one is worth another look. Read the answers below, then try a new set.', 'Vale la pena repasar. Lee las respuestas y luego prueba un nuevo conjunto.', 'Ça vaut la peine de revoir. Lis les réponses, puis essaie une nouvelle série.'],
    ['New set', 'Nuevo conjunto', 'Nouvelle série'],
    ['New questions', 'Nuevas preguntas', 'Nouvelles questions'],
    ['New cards', 'Nuevas tarjetas', 'Nouvelles cartes'],
    ['Print / PDF', 'Imprimir / PDF', 'Imprimer / PDF'],
    ['Print the answer key on the last page', 'Imprimir las respuestas en la última página', 'Imprimer le corrigé en dernière page'],
    ['Save to my library', 'Guardar en mi biblioteca', 'Enregistrer dans ma bibliothèque'],
    ['Saved to your library.', 'Guardado en tu biblioteca.', 'Enregistré dans ta bibliothèque.'],
    ['Open in my library', 'Abrir en mi biblioteca', 'Ouvrir dans ma bibliothèque'],
    ['Sign in to save and share', 'Inicia sesión para guardar y compartir', 'Connecte-toi pour enregistrer et partager'],
    ['save, email or make slides', 'guardar, enviar por correo o hacer diapositivas', 'enregistrer, envoyer par e-mail ou faire des diapositives'],
    ['Make slides', 'Hacer diapositivas', 'Faire des diapositives'],
    ['Making your slides…', 'Haciendo tus diapositivas…', 'Création de tes diapositives…'],
    ['Slides', 'Diapositivas', 'Diapositives'],
    ['Quiz', 'Cuestionario', 'Quiz'],
    ['Done', 'Listo', 'Terminé'],
    ['Close', 'Cerrar', 'Fermer'],
    ['Clear', 'Borrar', 'Effacer'],
    ['Try again', 'Inténtalo otra vez', 'Réessaie'],
    ['Email the link', 'Enviar el enlace por correo', 'Envoyer le lien par e-mail'],
    ['Email addresses', 'Correos electrónicos', 'Adresses e-mail'],
    ['Emails, separated by commas', 'Correos, separados por comas', 'E-mails, séparés par des virgules'],
    ['Send the link', 'Enviar el enlace', 'Envoyer le lien'],
    ['Copy the link', 'Copiar el enlace', 'Copier le lien'],
    ['Link copied.', 'Enlace copiado.', 'Lien copié.'],
    ['Send to my teacher', 'Enviar a mi docente', 'Envoyer à mon enseignant'],
    ['Sent to your teacher.', 'Enviado a tu docente.', 'Envoyé à ton enseignant.'],
    ['Pick a topic first.', 'Primero elige un tema.', 'Choisis d’abord un sujet.'],
    ['Something went wrong.', 'Algo salió mal.', 'Un problème est survenu.'],
    ['Something went wrong. Try again.', 'Algo salió mal. Inténtalo otra vez.', 'Un problème est survenu. Réessaie.'],
    ['That did not work. Try again.', 'Eso no funcionó. Inténtalo otra vez.', 'Ça n’a pas marché. Réessaie.'],
    ['Export unavailable.', 'No se puede exportar.', 'Export indisponible.'],
    ['Name', 'Nombre', 'Nom'],
    ['Date', 'Fecha', 'Date'],
    ['Answer key', 'Respuestas', 'Corrigé'],
    ['Show your work:', 'Muestra tu trabajo:', 'Montre ton travail :'],
    ['left blank', 'en blanco', 'laissée vide'],
    ['Cut along the dashed lines and fold: question on the left, answer on the right.', 'Recorta por las líneas punteadas y dobla: pregunta a la izquierda, respuesta a la derecha.', 'Découpe le long des pointillés et plie : question à gauche, réponse à droite.'],
    // ---- talking to the teacher (microphone) ------------------------------------
    ['Talk to your teacher', 'Habla con tu docente', 'Parle à ton enseignant'],
    ['Who to ask', 'A quién preguntar', 'À qui demander'],
    ['My teacher', 'Mi docente', 'Mon enseignant'],
    ['Talk', 'Hablar', 'Parler'],
    ['Stop listening', 'Dejar de escuchar', 'Arrêter d’écouter'],
    ['Listening…', 'Escuchando…', 'J’écoute…'],
    ['Tap the microphone and ask out loud.', 'Toca el micrófono y pregunta en voz alta.', 'Touche le micro et pose ta question à voix haute.'],
    ['Or type your question', 'O escribe tu pregunta', 'Ou écris ta question'],
    ['Keep talking: listen again after each answer', 'Seguir hablando: escuchar otra vez después de cada respuesta', 'Continuer à parler : écouter de nouveau après chaque réponse'],
    ['Ask anything about this subject, even if it isn\'t today\'s topic.', 'Pregunta lo que quieras de esta materia, aunque no sea el tema de hoy.', 'Pose n’importe quelle question sur cette matière, même hors du sujet du jour.'],
    ['This browser can\'t listen. Type your question.', 'Este navegador no puede escuchar. Escribe tu pregunta.', 'Ce navigateur ne peut pas écouter. Écris ta question.'],
    ['This browser can’t listen. Type your question instead.', 'Este navegador no puede escuchar. Mejor escribe tu pregunta.', 'Ce navigateur ne peut pas écouter. Écris plutôt ta question.'],
    ['Allow the microphone for this site to talk to your teacher.', 'Permite el micrófono en este sitio para hablar con tu docente.', 'Autorise le micro pour ce site pour parler à ton enseignant.'],
    ['No microphone was found.', 'No se encontró ningún micrófono.', 'Aucun micro trouvé.'],
    ['Couldn\'t hear you just now. Check the internet and try again.', 'No te pude oír. Revisa la conexión a internet e inténtalo otra vez.', 'Je ne t’ai pas entendu. Vérifie la connexion Internet et réessaie.'],
    ['Couldn\'t hear you just now. Try again.', 'No te pude oír. Inténtalo otra vez.', 'Je ne t’ai pas entendu. Réessaie.'],
    ['I didn\'t hear anything. Tap the microphone and try again.', 'No oí nada. Toca el micrófono e inténtalo otra vez.', 'Je n’ai rien entendu. Touche le micro et réessaie.'],
    ['Couldn\'t start the microphone. Try again.', 'No se pudo encender el micrófono. Inténtalo otra vez.', 'Impossible d’allumer le micro. Réessaie.'],
    ['Ask out loud', 'Preguntar en voz alta', 'Demander à voix haute'],
    ['Ask more', 'Preguntar más', 'Demander encore'],
    ['Let me think…', 'Déjame pensar…', 'Laisse-moi réfléchir…'],
    ['You asked your teacher', 'Le preguntaste a tu docente', 'Tu as demandé à ton enseignant'],
    ['Your teacher says', 'Tu docente dice', 'Ton enseignant dit'],
    ['Answer myself', 'Responder yo', 'Répondre moi-même'],
    ['Say your answer. It goes to them as text, and the stage teacher reads it out.', 'Di tu respuesta. Le llega como texto y el docente del escenario la lee en voz alta.', 'Dis ta réponse. Elle lui arrive en texte et l’enseignant sur scène la lit à voix haute.'],
    // ---- picking your look --------------------------------------------------------
    ['My look', 'Mi estilo', 'Mon style'],
    ['Pick your look', 'Elige tu estilo', 'Choisis ton style'],
    ['Pink top and jeans', 'Blusa rosa y jeans', 'Haut rose et jean'],
    ['Blue sweatshirt and jeans', 'Sudadera azul y jeans', 'Sweat bleu et jean'],
    ['White top and plaid skirt', 'Blusa blanca y falda de cuadros', 'Haut blanc et jupe écossaise'],
    ['T-shirt and shorts', 'Camiseta y shorts', 'T-shirt et short'],
    ['Teal top and denim skirt', 'Blusa verde azulado y falda de mezclilla', 'Haut bleu-vert et jupe en jean'],
    ['You\'ll see yourself walking the halls. Your classmates see this look in a live class.', 'Te verás caminando por los pasillos. Tus compañeros verán este estilo en una clase en vivo.', 'Tu te verras marcher dans les couloirs. Tes camarades verront ce style en classe en direct.'],
    // ---- 3D theater -------------------------------------------------------------
    ['Boardsy | 3D theater', 'Boardsy | Teatro 3D', 'Boardsy | Théâtre 3D'],
    ['Boardsy theater', 'Teatro Boardsy', 'Théâtre Boardsy'],
    ['3D theater', 'Teatro 3D', 'Théâtre 3D'],
    ['3D theater: watch Athena explain on a big stage', 'Teatro 3D: mira a Atenea explicar en un gran escenario', 'Théâtre 3D : regarde Athéna expliquer sur une grande scène'],
    ['3D mode: watch Athena explain in a theater', 'Modo 3D: mira a Atenea explicar en un teatro', 'Mode 3D : regarde Athéna expliquer dans un théâtre'],
    ['3D mode', 'Modo 3D', 'Mode 3D'],
    ['A theater where a teacher explains on a big stage', 'Un teatro donde una docente explica en un gran escenario', 'Un théâtre où un enseignant explique sur une grande scène'],
    ['Athena explains on a big stage', 'Atenea explica en un gran escenario', 'Athéna explique sur une grande scène'],
    ['Pick a topic and Athena will explain it on the big board.', 'Elige un tema y Atenea lo explicará en la gran pizarra.', 'Choisis un sujet et Athéna l’expliquera sur le grand tableau.'],
    ['Leave the 3D theater', 'Salir del teatro 3D', 'Quitter le théâtre 3D'],
    ['Theater', 'Teatro', 'Théâtre'],
    ['Classroom', 'Salón de clases', 'Salle de classe'],
    ['Stage', 'Escenario', 'Scène'],
    ['Board', 'Pizarra', 'Tableau'],
    ['Whiteboard', 'Pizarra', 'Tableau blanc'],
    ['Seat', 'Asiento', 'Siège'],
    ['Model', 'Modelo', 'Modèle'],
    ['Zoom in', 'Acercar', 'Zoom avant'],
    ['Zoom out', 'Alejar', 'Zoom arrière'],
    ['Pinch or scroll to zoom, drag to turn', 'Pellizca o usa la rueda para acercar, arrastra para girar', 'Pincez ou faites défiler pour zoomer, faites glisser pour tourner'],
    ['Play', 'Reproducir', 'Lecture'],
    ['Pause', 'Pausa', 'Pause'],
    ['Back one step', 'Un paso atrás', 'Une étape en arrière'],
    ['Press ▶ to start.', 'Presiona ▶ para empezar.', 'Appuie sur ▶ pour commencer.'],
    ['That\'s the lesson!', '¡Esa es la lección!', 'C’est la fin de la leçon !'],
    ['That\'s the lesson! Start over or pick a new topic.', '¡Esa es la lección! Empieza de nuevo o elige otro tema.', 'C’est la fin de la leçon ! Recommence ou choisis un autre sujet.'],
    ['That\'s the lesson! Your teacher may start another.', '¡Esa es la lección! Tu docente puede empezar otra.', 'C’est la fin de la leçon ! Ton enseignant peut en lancer une autre.'],
    ['Let\'s learn something awesome together!', '¡Aprendamos algo increíble juntos!', 'Apprenons quelque chose de génial ensemble !'],
    ['✏️ Draw', '✏️ Dibujar', '✏️ Dessiner'],
    ['Draw on the board with your finger or mouse.', 'Dibuja en la pizarra con el dedo o el ratón.', 'Dessine sur le tableau avec ton doigt ou la souris.'],
    ['Draw on the board. Your class sees it too.', 'Dibuja en la pizarra. Tu clase también lo ve.', 'Dessine sur le tableau. Ta classe le voit aussi.'],
    ['Draw on the board. Your marks stay on your screen.', 'Dibuja en la pizarra. Tus trazos se quedan en tu pantalla.', 'Dessine sur le tableau. Tes traits restent sur ton écran.'],
    ['Send a reaction', 'Enviar una reacción', 'Envoyer une réaction'],
    ['Pick your teacher', 'Elige a tu docente', 'Choisis ton enseignant'],
    ['Change the teacher', 'Cambiar de docente', 'Changer d’enseignant'],
    ['Accent', 'Acento', 'Accent'],
    ['Pick who teaches on the stage, and how they sound. We keep it on this device.', 'Elige quién enseña en el escenario y cómo suena. Lo guardamos en este dispositivo.', 'Choisis qui enseigne sur scène et sa voix. On le garde sur cet appareil.'],
    ['Pick who teaches on the stage, and how they sound.', 'Elige quién enseña en el escenario y cómo suena.', 'Choisis qui enseigne sur scène et sa voix.'],
    ['This is your default teacher. In your live classes, every student sees and hears this teacher.', 'Este es tu docente predeterminado. En tus clases en vivo, todos lo ven y lo oyen.', 'C’est ton enseignant par défaut. Dans tes classes en direct, tous les élèves le voient et l’entendent.'],
    ['Sound is off. Turn it on with 🔊 to hear the voice.', 'El sonido está apagado. Enciéndelo con 🔊 para oír la voz.', 'Le son est coupé. Active-le avec 🔊 pour entendre la voix.'],
    ['This browser has no voices, so the teacher\'s words show as captions.', 'Este navegador no tiene voces, así que las palabras se muestran como subtítulos.', 'Ce navigateur n’a pas de voix, donc les paroles s’affichent en sous-titres.'],
    ['This device can\'t draw the 3D theater, so here is the teacher\'s board on its own.', 'Este dispositivo no puede mostrar el teatro 3D, así que aquí está solo la pizarra.', 'Cet appareil ne peut pas afficher le théâtre 3D, alors voici le tableau seul.'],
    ['3D graphics are turned off or not available in this browser', 'Los gráficos 3D están apagados o no están disponibles en este navegador', 'Les graphismes 3D sont désactivés ou indisponibles dans ce navigateur'],
    ['Hide topic bar', 'Ocultar la barra de temas', 'Masquer la barre des sujets'],
    ['Live class', 'Clase en vivo', 'Classe en direct'],
    ['Start the live class', 'Empezar la clase en vivo', 'Lancer la classe en direct'],
    ['Start a live class on', 'Empezar una clase en vivo sobre', 'Lancer une classe en direct sur'],
    ['. Your students open a link or scan a code and take a seat in the same theater. You lead: when you play, pause or move a step, Athena does it on every screen, and your pen marks show on their board too.', '. Tus estudiantes abren un enlace o escanean un código y se sientan en el mismo teatro. Tú diriges: cuando reproduces, pausas o cambias de paso, Atenea lo hace en todas las pantallas, y tus trazos también aparecen en su pizarra.', '. Tes élèves ouvrent un lien ou scannent un code et s’installent dans le même théâtre. Tu mènes : quand tu lances, mets en pause ou changes d’étape, Athéna le fait sur tous les écrans, et tes traits apparaissent aussi sur leur tableau.'],
    ['Class code', 'Código de la clase', 'Code de la classe'],
    ['QR code to join the class', 'Código QR para entrar a la clase', 'QR code pour rejoindre la classe'],
    ['in the class', 'en la clase', 'dans la classe'],
    ['Nobody yet. Share the code or the QR.', 'Nadie todavía. Comparte el código o el QR.', 'Personne pour l’instant. Partage le code ou le QR.'],
    ['End the class for everyone', 'Terminar la clase para todos', 'Terminer la classe pour tous'],
    ['End the live class to change topic', 'Termina la clase en vivo para cambiar de tema', 'Termine la classe en direct pour changer de sujet'],
    ['Join the live class', 'Entrar a la clase en vivo', 'Rejoindre la classe en direct'],
    ['Type your name to take your seat in the class.', 'Escribe tu nombre para tomar tu asiento en la clase.', 'Tape ton prénom pour prendre ta place dans la classe.'],
    ['Your first name', 'Tu nombre', 'Ton prénom'],
    ['Type your first name.', 'Escribe tu nombre.', 'Tape ton prénom.'],
    ['Only your teacher sees your name.', 'Solo tu docente ve tu nombre.', 'Seul ton enseignant voit ton prénom.'],
    ['Take my seat', 'Tomar mi asiento', 'Prendre ma place'],
    ['Only your teacher sees your first name.', 'Solo tu docente ve tu nombre.', 'Seul ton enseignant voit ton prénom.'],
    ['Your nickname', 'Tu apodo', 'Ton surnom'],
    ['Like Rocket Kai', 'Como Kai Cohete', 'Comme Kai Fusée'],
    ['Your nickname floats above your seat so classmates know who\'s who.', 'Tu apodo flota sobre tu asiento para que tus compañeros sepan quién es quién.', 'Ton surnom flotte au-dessus de ta place pour que la classe sache qui est qui.'],
    ['Pick a nickname for your seat.', 'Elige un apodo para tu asiento.', 'Choisis un surnom pour ta place.'],
    ['Please pick a friendlier nickname.', 'Elige un apodo más amable, por favor.', 'Choisis un surnom plus sympa, s’il te plaît.'],
    ['Clap for the explanation', 'Aplaude la explicación', 'Applaudis l’explication'],
    ['Raise your hand', 'Levanta la mano', 'Lève la main'],
    ['Put your hand down', 'Baja la mano', 'Baisse la main'],
    ['Clap, raise your hand or react', 'Aplaude, levanta la mano o reacciona', 'Applaudis, lève la main ou réagis'],
    ['Your hand is up. Everyone in the class can see it.', 'Tienes la mano levantada. Toda la clase la ve.', 'Ta main est levée. Toute la classe la voit.'],
    ['Your teacher lowered your hand.', 'Tu docente bajó tu mano.', 'Ton enseignant a baissé ta main.'],
    ['Lower all hands', 'Bajar todas las manos', 'Baisser toutes les mains'],
    ['Hand', 'Mano', 'Main'],
    ['Join a class', 'Unirse a una clase', 'Rejoindre une classe'],
    ["Sign in to teach live", "Inicia sesión para enseñar en vivo", "Connecte-toi pour enseigner en direct"],
    ["Live classes are for teachers. Make a free teacher account with your name and email, or sign in if you have one.", "Las clases en vivo son para profesores. Crea una cuenta gratis de profesor con tu nombre y correo, o inicia sesión si ya tienes una.", "Les cours en direct sont pour les enseignants. Crée un compte enseignant gratuit avec ton nom et ton e-mail, ou connecte-toi si tu en as un."],
    ["New teacher", "Profesor nuevo", "Nouvel enseignant"],
    ["I have an account", "Ya tengo cuenta", "J'ai un compte"],
    ["First name", "Nombre", "Prénom"],
    ["Last name", "Apellido", "Nom"],
    ["Email", "Correo", "E-mail"],
    ["Password", "Contraseña", "Mot de passe"],
    ["At least 8 characters, with a number.", "Al menos 8 caracteres, con un número.", "Au moins 8 caractères, avec un chiffre."],
    ["Create my account and start", "Crear mi cuenta y empezar", "Créer mon compte et commencer"],
    ["Sign in and start", "Iniciar sesión y empezar", "Me connecter et commencer"],
    ["Students don't need an account. They join with your class code.", "Los alumnos no necesitan cuenta. Se unen con tu código de clase.", "Les élèves n'ont pas besoin de compte. Ils rejoignent avec ton code de classe."],
    ["You'll need a free teacher account (your name and email) to start. Students don't need one.", "Necesitas una cuenta gratis de profesor (tu nombre y correo) para empezar. Los alumnos no la necesitan.", "Il te faut un compte enseignant gratuit (ton nom et ton e-mail) pour commencer. Les élèves n'en ont pas besoin."],
    ["Live classes are started by teachers. Join one with a class code.", "Las clases en vivo las inician los profesores. Únete a una con un código de clase.", "Les cours en direct sont lancés par les enseignants. Rejoins-en un avec un code de classe."],
    ["Type your school or work email.", "Escribe tu correo de la escuela o del trabajo.", "Tape ton e-mail de l'école ou du travail."],
    ["Type a password.", "Escribe una contraseña.", "Tape un mot de passe."],
    ["Signed in. Starting your class…", "Sesión iniciada. Empezando tu clase…", "Connecté. Ton cours commence…"],
    ['Type the class code from your teacher to take your seat.', 'Escribe el código de clase de tu profesor para tomar tu asiento.', 'Tape le code de classe de ton professeur pour prendre ta place.'],
    ['Try it as a student', 'Pruébalo como alumno', 'Essayer en tant qu’élève'],
    ['Students get ✋ Hand and 👏 Clap buttons and a nickname over their seat. To see what they see, join from another tab or phone.', 'Los alumnos tienen los botones ✋ Mano y 👏 Aplaudir y un apodo sobre su asiento. Para ver lo que ven, únete desde otra pestaña o teléfono.', 'Les élèves ont les boutons ✋ Main et 👏 Bravo et un surnom au-dessus de leur siège. Pour voir ce qu’ils voient, rejoins depuis un autre onglet ou téléphone.'],
    ['Students type a first name and a nickname to join. Only you see the first names; the class sees the nicknames above each seat.', 'Los alumnos escriben su nombre y un apodo para unirse. Solo tú ves los nombres; la clase ve los apodos sobre cada asiento.', 'Les élèves tapent un prénom et un surnom pour rejoindre. Toi seul vois les prénoms ; la classe voit les surnoms au-dessus de chaque siège.'],
    ['Clap', 'Aplaudir', 'Bravo'],
    ['Lower', 'Bajar', 'Baisser'],
    ['Hand raised', 'Mano levantada', 'Main levée'],
    ['👏 Great explanation!', '👏 ¡Gran explicación!', '👏 Super explication !'],
    ['👏 Bravo!', '👏 ¡Bravo!', '👏 Bravo !'],
    ['👏 Nicely done!', '👏 ¡Muy bien hecho!', '👏 Bien joué !'],
    ['👏 That was awesome!', '👏 ¡Eso estuvo genial!', '👏 C’était génial !'],
    ['👏 Your teacher claps', '👏 Tu docente aplaude', '👏 Ton enseignant applaudit'],
    ['👏 The whole class is clapping!', '👏 ¡Toda la clase aplaude!', '👏 Toute la classe applaudit !'],
    ['Your teacher is leading', 'Tu docente está dirigiendo', 'Ton enseignant mène la classe'],
    ['Your teacher stepped away. Stay in your seat.', 'Tu docente salió un momento. Quédate en tu asiento.', 'Ton enseignant s’est absenté. Reste à ta place.'],
    ['Your teacher ended the class. You can keep exploring this topic on your own.', 'Tu docente terminó la clase. Puedes seguir explorando este tema por tu cuenta.', 'Ton enseignant a terminé la classe. Tu peux continuer à explorer ce sujet seul.'],
    ['Your teacher removed you from the class.', 'Tu docente te sacó de la clase.', 'Ton enseignant t’a retiré de la classe.'],
    ['The class has ended for everyone.', 'La clase terminó para todos.', 'La classe est terminée pour tous.'],
    ['The class code has 6 letters and numbers.', 'El código de la clase tiene 6 letras y números.', 'Le code de la classe a 6 lettres et chiffres.'],
    ['Couldn\'t join. Check the code and try again.', 'No se pudo entrar. Revisa el código e inténtalo otra vez.', 'Impossible de rejoindre. Vérifie le code et réessaie.'],
    ['Couldn\'t reach the class.', 'No se pudo conectar con la clase.', 'Impossible de joindre la classe.'],
    ['Reconnecting the live class…', 'Reconectando la clase en vivo…', 'Reconnexion à la classe en direct…'],
    ['Lost the connection to the class. Rejoining…', 'Se perdió la conexión con la clase. Volviendo a entrar…', 'Connexion à la classe perdue. Reconnexion…'],
    ['The live class couldn\'t start.', 'La clase en vivo no pudo empezar.', 'La classe en direct n’a pas pu démarrer.'],
    ['The live class lost its connection. Start it again.', 'La clase en vivo perdió la conexión. Empiézala otra vez.', 'La classe en direct a perdu la connexion. Relance-la.'],
    ['Live classes need a connection to Boardsy\'s server.', 'Las clases en vivo necesitan conexión con el servidor de Boardsy.', 'Les classes en direct ont besoin d’une connexion au serveur de Boardsy.'],
    ['This class is now open in another tab.', 'Esta clase ahora está abierta en otra pestaña.', 'Cette classe est maintenant ouverte dans un autre onglet.'],
    ['Teacher', 'Docente', 'Enseignant'],
    // ---- 3D school (game mode) ------------------------------------------------------
    ['Boardsy | Game mode', 'Boardsy | Modo juego', 'Boardsy | Mode jeu'],
    ['Boardsy School', 'Escuela Boardsy', 'École Boardsy'],
    ['A 3D school hallway. Use the arrow keys to walk, or pick a door from the list.', 'Un pasillo escolar en 3D. Usa las flechas para caminar o elige una puerta de la lista.', 'Un couloir d’école en 3D. Utilise les flèches pour marcher ou choisis une porte dans la liste.'],
    ['Arrow keys to walk · Click a door to go there', 'Flechas para caminar · Haz clic en una puerta para ir', 'Flèches pour marcher · Clique sur une porte pour y aller'],
    ['Use the arrows to walk, or tap a door to go there', 'Usa las flechas para caminar o toca una puerta para ir', 'Utilise les flèches pour marcher ou touche une porte pour y aller'],
    ['Hi! I\'m Athena. Follow me to your grade\'s door.', '¡Hola! Soy Atenea. Sígueme hasta la puerta de tu grado.', 'Salut ! Je suis Athéna. Suis-moi jusqu’à la porte de ta classe.'],
    ['Hi! I\'m Athena. Walk to your grade\'s door, or follow me.', '¡Hola! Soy Atenea. Camina hasta la puerta de tu grado o sígueme.', 'Salut ! Je suis Athéna. Va à la porte de ta classe, ou suis-moi.'],
    ['Math or Science? Walk through a door.', '¿Matemáticas o Ciencias? Cruza una puerta.', 'Maths ou Sciences ? Passe une porte.'],
    ['Every door here is a unit from your class. Follow me to the first one, or pick any door.', 'Cada puerta aquí es una unidad de tu clase. Sígueme a la primera o elige cualquier puerta.', 'Chaque porte ici est une unité de ta classe. Suis-moi jusqu’à la première, ou choisis une porte.'],
    ['Each door is a topic. Walk into one to learn it or practice it.', 'Cada puerta es un tema. Entra en una para aprenderlo o practicarlo.', 'Chaque porte est un sujet. Entre dans une pour l’apprendre ou t’entraîner.'],
    ['Follow Athena', 'Sigue a Atenea', 'Suis Athéna'],
    ['Doors', 'Puertas', 'Portes'],
    ['Doors here', 'Puertas aquí', 'Portes ici'],
    ['Where you are', 'Dónde estás', 'Où tu es'],
    ['Main hall', 'Pasillo principal', 'Couloir principal'],
    ['Go back', 'Volver', 'Revenir'],
    ['Enter', 'Entrar', 'Entrer'],
    ['Enter Boardsy', 'Entrar a Boardsy', 'Entrer dans Boardsy'],
    ['Game mode needs a newer browser', 'El modo juego necesita un navegador más nuevo', 'Le mode jeu a besoin d’un navigateur plus récent'],
    ['This device can\'t draw the 3D school. The simple view has all the same topics and practice.', 'Este dispositivo no puede mostrar la escuela 3D. La vista sencilla tiene los mismos temas y prácticas.', 'Cet appareil ne peut pas afficher l’école 3D. La vue simple a les mêmes sujets et exercices.'],
    ['Go to the simple view', 'Ir a la vista sencilla', 'Aller à la vue simple'],
    ['Switch to the simple view', 'Cambiar a la vista sencilla', 'Passer à la vue simple'],
    ['Subject', 'Materia', 'Matière'],
    ['Or open', 'O abre', 'Ou ouvre'],
    // ---- languages ----------------------------------------------------------------------
    ['Athena', 'Atenea', 'Athéna'],
    ['Athena the owl', 'Atenea la lechuza', 'Athéna la chouette'],
    ['Study a lesson | Boardsy', 'Estudia una lección | Boardsy', 'Étudie une leçon | Boardsy'],
    ['Pick your language', 'Elige tu idioma', 'Choisis ta langue'],
    ['Language', 'Idioma', 'Langue'],
    ['Start over from the first question', 'Empezar de nuevo desde la primera pregunta', 'Recommencer depuis la première question'],
    ['Heart', 'Corazón', 'Cœur'],
    ['Lungs', 'Pulmones', 'Poumons'],
    ['Brain', 'Cerebro', 'Cerveau'],
    ['Kidney', 'Riñón', 'Rein'],
    ['Liver', 'Hígado', 'Foie'],
    ['Eye', 'Ojo', 'Œil'],
    ['Intestine', 'Intestino', 'Intestin'],
    ['heart', 'corazón', 'cœur'],
    ['lungs', 'pulmones', 'poumons'],
    ['brain', 'cerebro', 'cerveau'],
    ['kidney', 'riñón', 'rein'],
    ['liver', 'hígado', 'foie'],
    ['eye', 'ojo', 'œil'],
    ['intestine', 'intestino', 'intestin'],
    ['Right atrium', 'Aurícula derecha', 'Oreillette droite'],
    ['Left atrium', 'Aurícula izquierda', 'Oreillette gauche'],
    ['Right ventricle', 'Ventrículo derecho', 'Ventricule droit'],
    ['Left ventricle', 'Ventrículo izquierdo', 'Ventricule gauche'],
    ['Septum', 'Tabique', 'Septum'],
    ['Valves', 'Válvulas', 'Valves'],
    ['Aorta', 'Aorta', 'Aorte'],
    ['Pulmonary artery', 'Arteria pulmonar', 'Artère pulmonaire'],
    ['Pulmonary veins', 'Venas pulmonares', 'Veines pulmonaires'],
    ['Vena cava', 'Vena cava', 'Veine cave'],
    ['Coronary arteries', 'Arterias coronarias', 'Artères coronaires'],
    ['Cardiac veins', 'Venas cardíacas', 'Veines cardiaques'],
    ['Trachea', 'Tráquea', 'Trachée'],
    ['Bronchi', 'Bronquios', 'Bronches'],
    ['Left lung', 'Pulmón izquierdo', 'Poumon gauche'],
    ['Right lung', 'Pulmón derecho', 'Poumon droit'],
    ['Frontal lobe', 'Lóbulo frontal', 'Lobe frontal'],
    ['Parietal lobe', 'Lóbulo parietal', 'Lobe pariétal'],
    ['Temporal lobe', 'Lóbulo temporal', 'Lobe temporal'],
    ['Occipital lobe', 'Lóbulo occipital', 'Lobe occipital'],
    ['Cerebellum', 'Cerebelo', 'Cervelet'],
    ['Brainstem', 'Tronco encefálico', 'Tronc cérébral'],
    ['Renal pelvis', 'Pelvis renal', 'Bassinet du rein'],
    ['Renal pyramids', 'Pirámides renales', 'Pyramides rénales'],
    ['Cortex', 'Corteza', 'Cortex'],
    ['Capsule', 'Cápsula', 'Capsule'],
    ['Right lobe', 'Lóbulo derecho', 'Lobe droit'],
    ['Left lobe', 'Lóbulo izquierdo', 'Lobe gauche'],
    ['Ligaments', 'Ligamentos', 'Ligaments'],
    ['Cornea', 'Córnea', 'Cornée'],
    ['Iris', 'Iris', 'Iris'],
    ['Pupil', 'Pupila', 'Pupille'],
    ['Lens', 'Cristalino', 'Cristallin'],
    ['Retina', 'Retina', 'Rétine'],
    ['Optic nerve', 'Nervio óptico', 'Nerf optique'],
    ['Sclera', 'Esclerótica', 'Sclère'],
    ['Vitreous humor', 'Humor vítreo', 'Humeur vitrée'],
    ['Ciliary body', 'Cuerpo ciliar', 'Corps ciliaire'],
    ['Choroid', 'Coroides', 'Choroïde'],
    ['Duodenum', 'Duodeno', 'Duodénum'],
    ['Jejunum', 'Yeyuno', 'Jéjunum'],
    ['Ileum', 'Íleon', 'Iléon'],
    ['Loading the 3D model…', 'Cargando el modelo 3D…', 'Chargement du modèle 3D…'],
    // 3D model captions and picture cards
    ["🌐 Language", "🌐 Idioma", "🌐 Langue"],
    ["CO₂ + water + light → glucose + O₂", "CO₂ + agua + luz → glucosa + O₂", "CO₂ + eau + lumière → glucose + O₂"],
    ["CO₂ in", "entra CO₂", "CO₂ entre"],
    ["O₂ out", "sale O₂", "O₂ sort"],
    ["water in", "entra agua", "l’eau entre"],
    ["sunlight", "luz solar", "lumière du soleil"],
    ["glucose", "glucosa", "glucose"],
    ["water", "agua", "eau"],
    ["carbon dioxide", "dióxido de carbono", "dioxyde de carbone"],
    ["oxygen gas", "oxígeno", "dioxygène"],
    ["hydrogen gas", "hidrógeno", "dihydrogène"],
    ["nitrogen gas", "nitrógeno", "diazote"],
    ["methane", "metano", "méthane"],
    ["ammonia", "amoníaco", "ammoniac"],
    ["table salt", "sal de mesa", "sel de table"],
    ["hydrogen chloride", "cloruro de hidrógeno", "chlorure d’hydrogène"],
    ["ozone", "ozono", "ozone"],
    ["Atom", "Átomo", "Atome"],
    ["Hydrogen", "Hidrógeno", "Hydrogène"],
    ["Helium", "Helio", "Hélium"],
    ["Lithium", "Litio", "Lithium"],
    ["Beryllium", "Berilio", "Béryllium"],
    ["Boron", "Boro", "Bore"],
    ["Carbon", "Carbono", "Carbone"],
    ["Nitrogen", "Nitrógeno", "Azote"],
    ["Oxygen", "Oxígeno", "Oxygène"],
    ["Fluorine", "Flúor", "Fluor"],
    ["Neon", "Neón", "Néon"],
    ["Sodium", "Sodio", "Sodium"],
    ["Magnesium", "Magnesio", "Magnésium"],
    ["Aluminum", "Aluminio", "Aluminium"],
    ["Silicon", "Silicio", "Silicium"],
    ["Phosphorus", "Fósforo", "Phosphore"],
    ["Sulfur", "Azufre", "Soufre"],
    ["Chlorine", "Cloro", "Chlore"],
    ["Argon", "Argón", "Argon"],
    ["Potassium", "Potasio", "Potassium"],
    ["Calcium", "Calcio", "Calcium"],
    ["Gas: far apart, moving fast", "Gas: muy separadas, se mueven rápido", "Gaz : très écartées, elles bougent vite"],
    ["Liquid: close, but they slide past", "Líquido: juntas, pero se deslizan", "Liquide : proches, mais elles glissent"],
    ["Solid: packed tight, they only jiggle", "Sólido: muy apretadas, solo vibran", "Solide : serrées, elles ne font que vibrer"],
    ["Plant cell", "Célula vegetal", "Cellule végétale"],
    ["Animal cell", "Célula animal", "Cellule animale"],
    ["nucleus", "núcleo", "noyau"],
    ["mitochondria", "mitocondria", "mitochondrie"],
    ["chloroplast", "cloroplasto", "chloroplaste"],
    ["cell wall", "pared celular", "paroi cellulaire"],
    ["membrane", "membrana", "membrane"],
    ["vacuole", "vacuola", "vacuole"],
    ["ribosome", "ribosoma", "ribosome"],
    ["cytoplasm", "citoplasma", "cytoplasme"],
    ["DNA: a twisted ladder of base pairs", "ADN: una escalera torcida de pares de bases", "ADN : une échelle torsadée de paires de bases"],
    ["breeders pick the trait they want", "los criadores eligen el rasgo que quieren", "les éleveurs choisissent le caractère voulu"],
    ["the trait that helps survival spreads", "el rasgo que ayuda a sobrevivir se extiende", "le caractère qui aide à survivre se répand"],
    ["green beetles hide on leaves", "los escarabajos verdes se esconden en las hojas", "les scarabées verts se cachent sur les feuilles"],
    ["Earth's layers", "Capas de la Tierra", "Couches de la Terre"],
    ["crust", "corteza", "croûte"],
    ["mantle", "manto", "manteau"],
    ["outer core", "núcleo externo", "noyau externe"],
    ["inner core", "núcleo interno", "noyau interne"],
    ["The solar system", "El sistema solar", "Le système solaire"],
    ["Mercury", "Mercurio", "Mercure"],
    ["Venus", "Venus", "Vénus"],
    ["Earth", "Tierra", "Terre"],
    ["Mars", "Marte", "Mars"],
    ["Jupiter", "Júpiter", "Jupiter"],
    ["Saturn", "Saturno", "Saturne"],
    ["Uranus", "Urano", "Uranus"],
    ["Neptune", "Neptuno", "Neptune"],
    ["Earth is tilted 23.5°: seasons", "La Tierra está inclinada 23,5°: estaciones", "La Terre est inclinée de 23,5° : les saisons"],
    ["eclipse: Sun, Earth and Moon line up", "eclipse: el Sol, la Tierra y la Luna se alinean", "éclipse : le Soleil, la Terre et la Lune s’alignent"],
    ["moon phases", "fases de la Luna", "phases de la Lune"],
    ["new moon", "luna nueva", "nouvelle lune"],
    ["full moon", "luna llena", "pleine lune"],
    ["first quarter", "cuarto creciente", "premier quartier"],
    ["third quarter", "cuarto menguante", "dernier quartier"],
    ["waxing crescent", "luna creciente", "premier croissant"],
    ["waning crescent", "luna menguante", "dernier croissant"],
    ["waxing gibbous", "gibosa creciente", "gibbeuse croissante"],
    ["waning gibbous", "gibosa menguante", "gibbeuse décroissante"],
    ["The water cycle", "El ciclo del agua", "Le cycle de l’eau"],
    ["evaporation", "evaporación", "évaporation"],
    ["condensation", "condensación", "condensation"],
    ["precipitation", "precipitación", "précipitations"],
    ["collection", "acumulación", "ruissellement"],
    ["balanced forces: no change in motion", "fuerzas equilibradas: el movimiento no cambia", "forces équilibrées : le mouvement ne change pas"],
    ["energy changes form, the total stays the same", "la energía cambia de forma, el total no cambia", "l’énergie change de forme, le total reste le même"],
    ["high = more potential, low = more kinetic", "arriba = más potencial, abajo = más cinética", "en haut = plus potentielle, en bas = plus cinétique"],
    ["energy flows along the arrows", "la energía fluye por las flechas", "l’énergie suit les flèches"],
    ["KE", "EC", "Ec"],
    ["PE", "EP", "Ep"],
    ["amplitude", "amplitud", "amplitude"],
    ["wavelength", "longitud de onda", "longueur d’onde"],
    ["crest", "cresta", "crête"],
    ["trough", "valle", "creux"],
    ["compression", "compresión", "compression"],
    ["rarefaction", "rarefacción", "raréfaction"],
    ["frequency: waves per second", "frecuencia: ondas por segundo", "fréquence : ondes par seconde"],
    ["sound: a longitudinal wave", "sonido: una onda longitudinal", "son : une onde longitudinale"],
    ["field lines run from N to S", "las líneas de campo van de N a S", "les lignes de champ vont de N à S"],
    ["series circuit · switch closed", "circuito en serie · interruptor cerrado", "circuit en série · interrupteur fermé"],
    ["series circuit · switch open", "circuito en serie · interruptor abierto", "circuit en série · interrupteur ouvert"],
    ["parallel circuit · switch closed", "circuito en paralelo · interruptor cerrado", "circuit en dérivation · interrupteur fermé"],
    ["parallel circuit · switch open", "circuito en paralelo · interruptor abierto", "circuit en dérivation · interrupteur ouvert"],
    ["SSS: all 3 sides match", "LLL: los 3 lados son iguales", "CCC : les 3 côtés sont égaux"],
    ["SAS: 2 sides and the angle between", "LAL: 2 lados y el ángulo entre ellos", "CAC : 2 côtés et l’angle entre eux"],
    ["ASA: 2 angles and the side between", "ALA: 2 ángulos y el lado entre ellos", "ACA : 2 angles et le côté entre eux"],
    ["AAS: 2 angles and a side", "AAL: 2 ángulos y un lado", "AAC : 2 angles et un côté"],
    ["HL: hypotenuse and a leg", "HC: hipotenusa y un cateto", "HC : hypoténuse et un côté"],
    ["Congruent: same size, same shape", "Congruentes: mismo tamaño, misma forma", "Isométriques : même taille, même forme"],
    ["Congruent", "Congruentes", "Isométriques"],
    ["corresponding angles match", "los ángulos correspondientes son iguales", "les angles correspondants sont égaux"],
    ["each face: 1/6", "cada cara: 1/6", "chaque face : 1/6"],
    ["heads ½ · tails ½", "cara ½ · cruz ½", "pile ½ · face ½"],
    ["red", "rojo", "rouge"],
    ["blue", "azul", "bleu"],
    ["green", "verde", "vert"],
    ["yellow", "amarillo", "jaune"],
    ["purple", "morado", "violet"],
    ["orange", "naranja", "orange"],
    ["test, learn, improve", "prueba, aprende, mejora", "teste, apprends, améliore"],
    ["sun", "sol", "soleil"],
    ["grass", "pasto", "herbe"],
    ["rabbit", "conejo", "lapin"],
    ["fox", "zorro", "renard"],
    ["plants", "plantas", "plantes"],
    ["plant", "planta", "plante"],
    ["tree", "árbol", "arbre"],
    ["mouse", "ratón", "souris"],
    ["deer", "venado", "cerf"],
    ["insect", "insecto", "insecte"],
    ["frog", "rana", "grenouille"],
    ["snake", "serpiente", "serpent"],
    ["bird", "pájaro", "oiseau"],
    ["hawk", "halcón", "faucon"],
    ["owl", "búho", "chouette"],
    ["fish", "pez", "poisson"],
    ["mushroom", "hongo", "champignon"],
    ["bacteria", "bacterias", "bactéries"],
    ["decomposers", "descomponedores", "décomposeurs"],
    ["heart", "corazón", "cœur"],
    ["lungs", "pulmones", "poumons"],
    ["brain", "cerebro", "cerveau"],
    ["stomach", "estómago", "estomac"],
    ["bones", "huesos", "os"],
    ["muscles", "músculos", "muscles"],
    ["blood", "sangre", "sang"],
    ["define", "definir", "définir"],
    ["design", "diseñar", "concevoir"],
    ["build", "construir", "construire"],
    ["test", "probar", "tester"],
    ["improve", "mejorar", "améliorer"],
    // ---- guess first, say why, and the hands-on labs ----
    ["Labs", "Laboratorios", "Labos"],
    ["Hands-on labs", "Laboratorios prácticos", "Labos pratiques"],
    ["Guess what will happen, test it with the sliders, then explain why.", "Adivina qué pasará, pruébalo con los controles deslizantes y luego explica por qué.", "Devine ce qui va se passer, teste-le avec les curseurs, puis explique pourquoi."],
    ["Fits this topic", "Va con este tema", "Va avec ce sujet"],
    ["Guess", "Adivina", "Devine"],
    ["Explain", "Explica", "Explique"],
    ["Take a guess, then test it.", "Adivina y luego pruébalo.", "Devine, puis teste-le."],
    ["Record this point", "Guardar este punto", "Noter ce point"],
    ["I'm done testing", "Terminé de probar", "J’ai fini de tester"],
    ["You guessed", "Adivinaste", "Tu as deviné"],
    ["Test more", "Probar más", "Tester encore"],
    ["Another lab", "Otro laboratorio", "Un autre labo"],
    ["Check my reason", "Revisar mi explicación", "Vérifier mon explication"],
    ["Explain it in your own words", "Explícalo con tus propias palabras", "Explique-le avec tes propres mots"],
    ["Say it in your words", "Dilo con tus palabras", "Dis-le avec tes mots"],
    ["Say why", "Di por qué", "Dis pourquoi"],
    ["Try the lab", "Prueba el laboratorio", "Essaie le labo"],
    ["Because…", "Porque…", "Parce que…"],
    ["Write a sentence first.", "Primero escribe una oración.", "Écris d’abord une phrase."],
    ["Take a guess", "Adivina", "Devine"],
    ["Tap your guess.", "Toca tu respuesta.", "Touche ta réponse."],
    ["Tap your guess. It's fine to be wrong!", "Toca tu respuesta. ¡No pasa nada si te equivocas!", "Touche ta réponse. Ce n’est pas grave de se tromper !"],
    ["Listen again, then try the question once more.", "Escucha otra vez y luego intenta la pregunta de nuevo.", "Écoute encore, puis réessaie la question."],
    ["Pick your guess", "Elige tu respuesta", "Choisis ta réponse"],
    ["Close the lab", "Cerrar el laboratorio", "Fermer le labo"],
    ["Graph of your results", "Gráfica de tus resultados", "Graphique de tes résultats"],
    ["Graph of your results and the full pattern", "Gráfica de tus resultados y del patrón completo", "Graphique de tes résultats et du modèle complet"],
    ["That took too long. Try again.", "Tardó demasiado. Inténtalo de nuevo.", "C’était trop long. Réessaie."],
    ["At the start you guessed", "Al principio adivinaste", "Au début, tu as deviné"],
    ["You were right!", "¡Acertaste!", "Tu avais raison !"],
    ["Before we start, take a guess.", "Antes de empezar, adivina.", "Avant de commencer, devine."],
    ["Not quite. Let's look at this step again.", "No del todo. Veamos este paso otra vez.", "Pas tout à fait. Revoyons cette étape."],
    ["Now try again.", "Ahora inténtalo otra vez.", "Maintenant, réessaie."],
    ["Quick check.", "Pregunta rápida.", "Petite vérification."],
    ["Let's test it.", "¡Vamos a probarlo!", "Testons-le."],
    ["Push a cart: Newton's second law", "Empuja un carrito: la segunda ley de Newton", "Pousse un chariot : la deuxième loi de Newton"],
    ["Force, mass and acceleration", "Fuerza, masa y aceleración", "Force, masse et accélération"],
    ["Push force", "Fuerza del empujón", "Force de poussée"],
    ["Cart mass", "Masa del carrito", "Masse du chariot"],
    ["Acceleration", "Aceleración", "Accélération"],
    ["Keep the mass the same and record a few different pushes.", "Deja la masa igual y guarda varios empujones distintos.", "Garde la même masse et note plusieurs poussées différentes."],
    ["If you push the cart twice as hard, what happens to how fast it speeds up?", "Si empujas el carrito con el doble de fuerza, ¿qué pasa con lo rápido que acelera?", "Si tu pousses le chariot deux fois plus fort, que devient son accélération ?"],
    ["It speeds up twice as fast", "Acelera el doble", "Il accélère deux fois plus"],
    ["It speeds up the same", "Acelera igual", "Il accélère pareil"],
    ["It speeds up half as fast", "Acelera la mitad", "Il accélère deux fois moins"],
    ["Twice the push gives twice the acceleration: a = F ÷ m. A heavier cart speeds up more slowly with the same push.", "El doble de empujón da el doble de aceleración: a = F ÷ m. Un carrito más pesado acelera más despacio con el mismo empujón.", "Deux fois plus de poussée donne deux fois plus d’accélération : a = F ÷ m. Un chariot plus lourd accélère moins vite avec la même poussée."],
    ["Why does a heavier cart speed up more slowly when you push it just as hard?", "¿Por qué un carrito más pesado acelera más despacio si lo empujas con la misma fuerza?", "Pourquoi un chariot plus lourd accélère-t-il moins vite si tu le pousses aussi fort ?"],
    ["Acid and base titration", "Titulación de ácido y base", "Titrage acide-base"],
    ["Add base, watch the pH jump", "Agrega base y mira cómo salta el pH", "Ajoute de la base, regarde le pH sauter"],
    ["Base added (NaOH)", "Base agregada (NaOH)", "Base ajoutée (NaOH)"],
    ["The flask holds 25 mL of 0.1 M HCl with a few drops of phenolphthalein. Record points before, near and after 25 mL.", "El matraz tiene 25 mL de HCl 0.1 M con unas gotas de fenolftaleína. Guarda puntos antes, cerca y después de 25 mL.", "La fiole contient 25 mL de HCl 0,1 M avec quelques gouttes de phénolphtaléine. Note des points avant, près et après 25 mL."],
    ["As you add base a little at a time, how does the pH change?", "Al agregar base poco a poco, ¿cómo cambia el pH?", "Quand tu ajoutes la base petit à petit, comment change le pH ?"],
    ["It rises slowly and steadily", "Sube despacio y parejo", "Il monte lentement et régulièrement"],
    ["It barely moves, then jumps near the end point", "Casi no se mueve y luego salta cerca del punto final", "Il bouge à peine, puis saute près du point d’équivalence"],
    ["It goes down", "Baja", "Il descend"],
    ["The pH stays low while acid is left, then jumps from about 3 to about 11 right around 25 mL, where the acid is used up. The flask turns pink above pH 8.2.", "El pH se queda bajo mientras queda ácido y luego salta de unos 3 a unos 11 justo alrededor de 25 mL, cuando el ácido se acaba. El matraz se pone rosa por encima de pH 8.2.", "Le pH reste bas tant qu’il reste de l’acide, puis saute d’environ 3 à environ 11 vers 25 mL, quand l’acide est épuisé. La fiole devient rose au-dessus de pH 8,2."],
    ["Why does the pH jump so suddenly near 25 mL of base?", "¿Por qué el pH salta tan de repente cerca de 25 mL de base?", "Pourquoi le pH saute-t-il si brusquement vers 25 mL de base ?"],
    ["Light a bulb: Ohm's law", "Enciende un foco: la ley de Ohm", "Allume une ampoule : la loi d’Ohm"],
    ["Voltage, resistance and current", "Voltaje, resistencia y corriente", "Tension, résistance et courant"],
    ["Battery voltage", "Voltaje de la pila", "Tension de la pile"],
    ["Resistance", "Resistencia", "Résistance"],
    ["Current", "Corriente", "Courant"],
    ["Keep the resistance the same and record a few voltages. Watch the bulb.", "Deja la resistencia igual y guarda varios voltajes. Mira el foco.", "Garde la même résistance et note plusieurs tensions. Regarde l’ampoule."],
    ["If you double the resistance and keep the battery the same, the current…", "Si duplicas la resistencia y dejas la misma pila, la corriente…", "Si tu doubles la résistance avec la même pile, le courant…"],
    ["doubles", "se duplica", "double"],
    ["halves", "se reduce a la mitad", "est divisé par deux"],
    ["stays the same", "se queda igual", "reste le même"],
    ["Current is voltage over resistance, I = V ÷ R. More voltage pushes more current; more resistance lets less through, so the bulb dims.", "La corriente es el voltaje entre la resistencia, I = V ÷ R. Más voltaje empuja más corriente; más resistencia deja pasar menos, así que el foco se apaga un poco.", "Le courant, c’est la tension divisée par la résistance, I = V ÷ R. Plus de tension pousse plus de courant ; plus de résistance en laisse passer moins, donc l’ampoule faiblit."],
    ["Why does the bulb get dimmer when you add more resistance?", "¿Por qué el foco brilla menos cuando agregas más resistencia?", "Pourquoi l’ampoule faiblit-elle quand tu ajoutes de la résistance ?"],
    ["Launch a ball: projectile motion", "Lanza una pelota: movimiento de proyectiles", "Lance une balle : le mouvement des projectiles"],
    ["Angle, speed and how far it flies", "Ángulo, velocidad y qué tan lejos vuela", "Angle, vitesse et distance parcourue"],
    ["Launch angle", "Ángulo de lanzamiento", "Angle de lancement"],
    ["Launch speed", "Velocidad de lanzamiento", "Vitesse de lancement"],
    ["Distance", "Distancia", "Distance"],
    ["Highest point", "Punto más alto", "Point le plus haut"],
    ["Keep the speed the same and try many angles. There is no air in this lab.", "Deja la velocidad igual y prueba muchos ángulos. En este laboratorio no hay aire.", "Garde la même vitesse et essaie plusieurs angles. Il n’y a pas d’air dans ce labo."],
    ["Which launch angle sends the ball the farthest?", "¿Qué ángulo manda la pelota más lejos?", "Quel angle envoie la balle le plus loin ?"],
    ["45° goes farthest. Angles that add up to 90°, like 30° and 60°, land at the same spot; the steeper one just flies higher.", "45° llega más lejos. Los ángulos que suman 90°, como 30° y 60°, caen en el mismo lugar; el más empinado solo vuela más alto.", "45° va le plus loin. Les angles qui font 90° ensemble, comme 30° et 60°, retombent au même endroit ; le plus raide monte juste plus haut."],
    ["Why do 30° and 60° land in the same place?", "¿Por qué 30° y 60° caen en el mismo lugar?", "Pourquoi 30° et 60° retombent-ils au même endroit ?"],
    ["Light and a water plant: photosynthesis", "La luz y una planta acuática: fotosíntesis", "La lumière et une plante aquatique : la photosynthèse"],
    ["Brighter light, more oxygen bubbles", "Más luz, más burbujas de oxígeno", "Plus de lumière, plus de bulles d’oxygène"],
    ["Light brightness", "Brillo de la luz", "Intensité de la lumière"],
    ["Carbon dioxide in the water", "Dióxido de carbono en el agua", "Dioxyde de carbone dans l’eau"],
    ["Oxygen bubbles", "Burbujas de oxígeno", "Bulles d’oxygène"],
    ["per min", "por min", "par min"],
    ["Keep the carbon dioxide the same and record a few light levels.", "Deja el dióxido de carbono igual y guarda varios niveles de luz.", "Garde le même dioxyde de carbone et note plusieurs niveaux de lumière."],
    ["If you keep making the light brighter and brighter, the bubbles…", "Si haces la luz cada vez más brillante, las burbujas…", "Si tu rends la lumière de plus en plus forte, les bulles…"],
    ["keep speeding up forever", "siguen aumentando para siempre", "augmentent sans fin"],
    ["speed up, then level off", "aumentan y luego se estabilizan", "augmentent, puis se stabilisent"],
    ["slow down", "disminuyen", "ralentissent"],
    ["More light means more bubbles at first, then the rate levels off: something else, like the carbon dioxide, runs short. Add more carbon dioxide and the plateau goes up.", "Más luz da más burbujas al principio y luego el ritmo se estabiliza: falta otra cosa, como el dióxido de carbono. Agrega más dióxido de carbono y el límite sube.", "Plus de lumière donne d’abord plus de bulles, puis le rythme se stabilise : autre chose manque, comme le dioxyde de carbone. Ajoute du dioxyde de carbone et le plateau monte."],
    ["Why do the bubbles stop speeding up when the light is already very bright?", "¿Por qué las burbujas dejan de aumentar cuando la luz ya es muy brillante?", "Pourquoi les bulles n’augmentent-elles plus quand la lumière est déjà très forte ?"],
    // ---- the topics panel and full screen ---------------------------------------
    ["Grades and topics", "Grados y temas", "Années et sujets"],
    ["On stage", "En el escenario", "Sur scène"],
    ["Hide topics", "Ocultar temas", "Masquer les sujets"],
    ["Full screen", "Pantalla completa", "Plein écran"],
    ["Exit full screen", "Salir de pantalla completa", "Quitter le plein écran"],
    ["This browser won't go full screen here.", "Este navegador no puede usar pantalla completa aquí.", "Ce navigateur ne peut pas passer en plein écran ici."],
    // ---- shows acted out on the stage ---------------------------------------------
    ["Road", "Carretera", "Route"],
    ["Ice", "Hielo", "Glace"],
    ["friction", "fricción", "frottement"],
    ["moving", "en movimiento", "en mouvement"],
    ["Friction stops it", "La fricción lo detiene", "Le frottement l’arrête"],
    ["Slides far: little friction", "Se desliza lejos: poca fricción", "Glisse loin : peu de frottement"],
    ["Stops fast: lots of friction", "Se detiene rápido: mucha fricción", "S’arrête vite : beaucoup de frottement"],
    ["center", "centro", "centre"],
    ["speed: along the track", "velocidad: a lo largo de la pista", "vitesse : le long de la piste"],
    ["centripetal force: toward the center", "fuerza centrípeta: hacia el centro", "force centripète : vers le centre"],
    ["feels like a push out (centrifugal)", "se siente como un empuje hacia fuera (centrífuga)", "on dirait une poussée vers l’extérieur (centrifuge)"],
    ["No pull to the center: it goes straight", "Sin tirón hacia el centro: sigue recto", "Sans attraction vers le centre : elle va tout droit"],
    ["Sun", "Sol", "Soleil"],
    ["Sizes and distances are not to scale", "Los tamaños y las distancias no están a escala", "Les tailles et les distances ne sont pas à l’échelle"],
  ];

  // Lines with names or numbers in them. Each: [pattern, Spanish, French].
  // $1, $2… are kept; a group written as {1} is translated too.
  const PATTERNS = [
    [/^Not quite\. Let's look at step (\d+) again\.$/, 'No del todo. Veamos otra vez el paso $1.', 'Pas tout à fait. Revoyons l’étape $1.'],
    [/^Your guess: (.+)\. Let's find out!$/, 'Tu respuesta: $1. ¡Vamos a averiguarlo!', 'Ta réponse : $1. Découvrons-le !'],
    [/^Record at least 3 points \((\d+) so far\)\.$/, 'Guarda al menos 3 puntos ($1 hasta ahora).', 'Note au moins 3 points ($1 pour l’instant).'],
    [/^(\d+) points recorded\.$/, '$1 puntos guardados.', '$1 points notés.'],
    [/^Why is "(.+)" the answer\?$/, '¿Por qué "$1" es la respuesta?', 'Pourquoi « $1 » est-elle la réponse ?'],
    [/^([\s\S]+) Explain it in your own words\.$/, '$1 Explícalo con tus propias palabras.', '$1 Explique-le avec tes propres mots.'],
    [/^(.+) is reading…$/, '{1} está leyendo…', '{1} lit…'],
    [/^Grade (\d+)$/, 'Grado $1', '$1e année'],
    [/^Grade (\d+) · (.+)$/, 'Grado $1 · {2}', '$1e année · {2}'],
    [/^Grade (\d+) (Math|Science|Physics|Chemistry|Biology|AP courses)$/, 'Grado $1 · {2}', '$1e année · {2}'],
    [/^Grade (\d+) ·\s*$/, 'Grado $1 · ', '$1e année · '],
    [/^No (math|science|physics|chemistry|biology) topics for grade (\d+) yet\.$/, 'Todavía no hay temas de {1} para el grado $2.', 'Pas encore de sujets de {1} pour la $2e année.'],
    [/^(.+) questions with answers explained$/, 'Preguntas de nivel {1}, con respuestas explicadas', 'Questions {1}, avec réponses expliquées'],
    [/^(.+) real-life problems with steps$/, 'Problemas de la vida real de nivel {1}, paso a paso', 'Problèmes de la vie réelle {1}, étape par étape'],
    [/^The owl explains one (math|science|physics|chemistry|biology) topic at a time$/, 'La lechuza explica un tema de {1} a la vez', 'La chouette explique un sujet de {1} à la fois'],
    [/^(Start the test|Make the test|Start) · (\d+) topics?$/, '{1} · $2 tema(s)', '{1} · $2 sujet(s)'],
    [/^(\d+) days in a row!$/, '¡$1 días seguidos!', '$1 jours d’affilée !'],
    [/^Up next: (.+)$/, 'Después: $1', 'Ensuite : $1'],
    [/^Great job! That's (\d+) days in a row\. See you tomorrow!$/, '¡Buen trabajo! Son $1 días seguidos. ¡Hasta mañana!', 'Bravo ! Ça fait $1 jours d’affilée. À demain !'],
    [/^Nice, (.+)! Today's done\. Want another\?$/, '¡Muy bien, $1! Ya terminaste lo de hoy. ¿Otra?', 'Bravo, $1 ! C’est fini pour aujourd’hui. Une autre ?'],
    [/^Nice! Today's done\. Want another\?$/, '¡Muy bien! Ya terminaste lo de hoy. ¿Otra?', 'Bravo ! C’est fini pour aujourd’hui. Une autre ?'],
    [/^Hi (.+)! Ready for today's idea\?$/, '¡Hola, $1! ¿Listo para la idea de hoy?', 'Salut $1 ! Prêt pour l’idée du jour ?'],
    [/^You asked: ([\s\S]+)$/, 'Preguntaste: $1', 'Tu as demandé : $1'],
    [/^That's right! ?([\s\S]*)$/, '¡Correcto! $1', 'Exact ! $1'],
    [/^Not quite\. The answer is "(.+)"\. ?([\s\S]*)$/, 'No del todo. La respuesta es "$1". $2', 'Pas tout à fait. La réponse est « $1 ». $2'],
    [/^Not quite\. The answer is ([A-E])\.$/, 'No del todo. La respuesta es la $1.', 'Pas tout à fait. La réponse est $1.'],
    [/^(\d+) questions? (?:are|is) still blank\. Finish anyway\?$/, 'Hay $1 pregunta(s) en blanco. ¿Terminar de todos modos?', '$1 question(s) sans réponse. Terminer quand même ?'],
    [/^Your answer: (.+)$/, 'Tu respuesta: $1', 'Ta réponse : $1'],
    [/^Time's up! ?(.*)$/, '¡Se acabó el tiempo! $1', 'Temps écoulé ! $1'],
    [/^Step (\d+) of (\d+)$/, 'Paso $1 de $2', 'Étape $1 sur $2'],
    [/^Question (\d+) of (\d+)$/, 'Pregunta $1 de $2', 'Question $1 sur $2'],
    [/^Pick a topic, and (.+) will explain it here\.$/, 'Elige un tema y {1} lo explicará aquí.', 'Choisis un sujet et {1} l’expliquera ici.'],
    [/^Pick a topic and (.+) will explain it on the big board\.$/, 'Elige un tema y {1} lo explicará en la gran pizarra.', 'Choisis un sujet et {1} l’expliquera sur le grand tableau.'],
    [/^Let's learn (.+)\.$/, 'Aprendamos: {1}.', 'Apprenons : {1}.'],
    [/^You picked ([A-E])\. Your teacher will show the answer\.$/, 'Elegiste la $1. Tu docente mostrará la respuesta.', 'Tu as choisi $1. Ton enseignant montrera la réponse.'],
    // talking to the teacher (these come before the general "Ask …" pattern)
    [/^Ask anything about (.+), even if it isn't today's topic\.$/, 'Pregunta lo que quieras de {1}, aunque no sea el tema de hoy.', 'Pose n’importe quelle question de {1}, même hors du sujet du jour.'],
    [/^Ask me another question about it, or anything else in (.+?)\. Press ▶ to go back to the lesson\.$/, 'Hazme otra pregunta sobre esto, o lo que quieras de {1}. Pulsa ▶ para volver a la lección.', 'Pose-moi une autre question là-dessus, ou sur n’importe quoi en {1}. Appuie sur ▶ pour revenir à la leçon.'],
    [/^Ask me another question about it, or anything else in (.+?)\.$/, 'Hazme otra pregunta sobre esto, o lo que quieras de {1}.', 'Pose-moi une autre question là-dessus, ou sur n’importe quoi en {1}.'],
    [/^Talk to (.+)$/, 'Habla con {1}', 'Parle à {1}'],
    [/^(.+) \(AI\)$/, '{1} (IA)', '{1} (IA)'],
    [/^(.+) is thinking…$/, '{1} está pensando…', '{1} réfléchit…'],
    [/^A classmate asked: ([\s\S]+)$/, 'Un compañero preguntó: $1', 'Un camarade a demandé : $1'],
    [/^\((\d+) of (\d+)\)$/, '($1 de $2)', '($1 sur $2)'],
    [/^Answer (\d+) of (\d+)$/, 'Respuesta $1 de $2', 'Réponse $1 sur $2'],
    [/^Your teacher: ([\s\S]+)$/, 'Tu docente: $1', 'Ton enseignant : $1'],
    [/^(.+) answers on the board$/, '{1} responde en la pizarra', '{1} répond au tableau'],
    [/^Send to (.+)$/, 'Enviar a $1', 'Envoyer à $1'],
    [/^Sent to (.+)\.$/, 'Enviado a $1.', 'Envoyé à $1.'],
    [/^Answer (.+)$/, 'Responder a $1', 'Répondre à $1'],
    [/^([^:]{1,40}) asks: ([\s\S]+)$/, '$1 pregunta: $2', '$1 demande : $2'],
    [/^([^:]{1,40}) asked: ([\s\S]+)$/, '$1 preguntó: $2', '$1 a demandé : $2'],
    [/^Ask (.+)$/, 'Pregúntale a {1}', 'Demande à {1}'],
    [/^Teacher: (.+)\. Change the teacher$/, 'Docente: $1. Cambiar de docente', 'Enseignant : $1. Changer d’enseignant'],
    [/^✋ (.+) raised a hand$/, '✋ $1 levantó la mano', '✋ $1 a levé la main'],
    [/^raised a hand$/, 'levantó la mano', 'a levé la main'],
    [/^You're live\. Students who join with (\w+) pick a nickname and get ✋ Hand and 👏 Clap\.$/, 'Estás en vivo. Los alumnos que se unan con $1 eligen un apodo y tienen ✋ Mano y 👏 Aplaudir.', 'Tu es en direct. Les élèves qui rejoignent avec $1 choisissent un surnom et ont ✋ Main et 👏 Bravo.'],
    [/^Welcome, (.+)\. Starting your class…$/, 'Bienvenido, $1. Empezando tu clase…', 'Bienvenue, $1. Ton cours commence…'],
    [/^✋ (.+) sees your hand$/, '✋ $1 ve tu mano', '✋ $1 voit ta main'],
    [/^✋ (.+) sees your hand\. What's your question\?$/, '✋ $1 ve tu mano. ¿Cuál es tu pregunta?', '✋ $1 voit ta main. Quelle est ta question ?'],
    [/^You're in\. Classmates see you as (.+)\.$/, 'Ya entraste. Tus compañeros te ven como $1.', 'C’est bon. La classe te voit comme $1.'],
    [/^You're in\. Your seat is ready, (.+)\.$/, 'Ya entraste. Tu asiento está listo, $1.', 'C’est bon. Ta place est prête, $1.'],
    [/^(.+)'s own \((.+)\)$/, 'El de $1 ($2)', 'Celui de $1 ($2)'],
    [/^(.+) \(not on this device\)$/, '$1 (no está en este dispositivo)', '$1 (pas sur cet appareil)'],
    [/^Your teacher picked (.+) for this class\.$/, 'Tu docente eligió a $1 para esta clase.', 'Ton enseignant a choisi $1 pour cette classe.'],
    [/^Voice on this device: (.+)\.$/, 'Voz en este dispositivo: $1.', 'Voix sur cet appareil : $1.'],
    [/^Hi! I'm Athena\. Follow me to the Grade (\d+) door\.$/, '¡Hola! Soy Atenea. Sígueme a la puerta del grado $1.', 'Salut ! Je suis Athéna. Suis-moi jusqu’à la porte de la $1e année.'],
    [/^Follow me! This way to (.+)\.$/, '¡Sígueme! Por aquí a {1}.', 'Suis-moi ! Par ici vers {1}.'],
    [/^I couldn't open (.+) for grade (\d+) just now\. Try again, or use the simple view\.$/, 'No pude abrir {1} del grado $2 ahora. Inténtalo otra vez o usa la vista sencilla.', 'Je n’ai pas pu ouvrir {1} pour la $2e année. Réessaie ou utilise la vue simple.'],
    [/^The answer is ([A-E]): ([\s\S]+)\.$/, 'La respuesta es la $1: $2.', 'La réponse est $1 : $2.'],
    [/^Quick check\. ([\s\S]+)$/, 'Pregunta rápida. $1', 'Petite vérification. $1'],
    [/^Sent the link to (\d+) of (\d+)\.$/, 'Enviamos el enlace a $1 de $2.', 'Lien envoyé à $1 sur $2.'],
    [/^Remove (.+)$/, 'Quitar a $1', 'Retirer $1'],
    [/^(.+) \| Learn with Athena$/, '$1 | Aprende con Atenea', '$1 | Apprends avec Athéna'],
    [/^← (.+)$/, '← {1}', '← {1}'],
    [/^(?:Hello|Hi)! ?$/, '¡Hola!', 'Salut !'],
    // 3D model captions
    [/^([\d.]+)% = ([\d.]+) out of 100$/, "$1% = $2 de 100", "$1 % = $2 sur 100"],
    [/^(\d+) protons · (\d+) neutrons · (\d+) electrons$/, "$1 protones · $2 neutrones · $3 electrones", "$1 protons · $2 neutrons · $3 électrons"],
    [/^([A-Z][a-z]+) \(([A-Z][a-z]?)\)$/, "{1} ($2)", "{1} ($2)"],
    [/^Plant cell · (.+)$/, "Célula vegetal · {1}", "Cellule végétale · {1}"],
    [/^Animal cell · (.+)$/, "Célula animal · {1}", "Cellule animale · {1}"],
    [/^(\S+) × (\S+): (\d)\/4 show the dominant trait$/, "$1 × $2: $3/4 muestran el rasgo dominante", "$1 × $2 : $3/4 montrent le caractère dominant"],
    [/^for every ([\d.]+), there are ([\d.]+)$/, "por cada $1, hay $2", "pour $1, il y en a $2"],
    [/^gen (\d+)$/, "gen. $1", "gén. $1"],
    [/^keep it balanced → x = (.+)$/, "mantén el equilibrio → x = $1", "garde l’équilibre → x = $1"],
    [/^mean = (.+)$/, "media = $1", "moyenne = $1"],
    [/^slope = (.+)$/, "pendiente = $1", "pente = $1"],
    [/^length (.+)$/, "longitud $1", "longueur $1"],
    [/^net force ([\d.]+) N to the right$/, "fuerza neta de $1 N hacia la derecha", "force nette de $1 N vers la droite"],
    [/^net force ([\d.]+) N to the left$/, "fuerza neta de $1 N hacia la izquierda", "force nette de $1 N vers la gauche"],
    [/^each colour: (.+)$/, "cada color: $1", "chaque couleur : $1"],
    [/^Similar: scale × (.+)$/, "Semejantes: escala × $1", "Semblables : échelle × $1"],
    [/^Practice: (.+)$/, "Práctica: $1", "Exercices : $1"],
    [/^(\S+) · ([a-z][a-z ]+)$/, "$1 · {2}", "$1 · {2}"]
  ];

  const idx = { es: 1, fr: 2 };
  const MAP = { es: new Map(), fr: new Map() };
  WORDS.forEach((w) => { MAP.es.set(w[0], w[1]); MAP.fr.set(w[0], w[2]); });

  function tr(text, lg) {
    const L = lg || current;
    if (L === 'en' || text == null) return text;
    const raw = String(text);
    const lead = raw.match(/^\s*/)[0]; const tail = raw.match(/\s*$/)[0];
    const core = raw.trim().replace(/\s+/g, ' ');
    if (!core) return raw;
    const hit = MAP[L] && MAP[L].get(core);
    if (hit != null) return lead + hit + tail;
    for (const p of PATTERNS) {
      const m = core.match(p[0]);
      if (!m) continue;
      const out = p[idx[L]].replace(/\{(\d)\}/g, (_, n) => { const v = m[Number(n)] || ''; const t = MAP[L].get(v) || MAP[L].get(v.charAt(0).toUpperCase() + v.slice(1)); return t ? (v.charAt(0) === v.charAt(0).toLowerCase() ? t.charAt(0).toLowerCase() + t.slice(1) : t) : v; })
        .replace(/\$(\d)/g, (_, n) => m[Number(n)] || '');
      return lead + out + tail;
    }
    // A label with an icon in front, like "🌐 Language": translate the words, keep the icon.
    const icon = core.match(/^([^\p{L}\p{N}]+)(\p{L}.*)$/u);
    if (icon) { const t = tr(icon[2], L); if (t !== icon[2]) return lead + icon[1] + t + tail; }
    return raw;
  }

  // ---- translating the page -------------------------------------------------------
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE|NOSCRIPT|svg|math)$/i;
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  function skipEl(el) {
    for (let e = el; e && e.nodeType === 1; e = e.parentNode) {
      if (SKIP.test(e.nodeName) || e.isContentEditable || (e.hasAttribute && (e.hasAttribute('data-no-i18n') || (e.classList && e.classList.contains('katex'))))) return true;
    }
    return false;
  }
  function doText(n) {
    if (!n.nodeValue || !/[A-Za-z]/.test(n.nodeValue) || skipEl(n.parentNode)) return;
    const t = tr(n.nodeValue);
    if (t !== n.nodeValue) n.nodeValue = t;
  }
  function doAttrs(el) {
    // A text box's own words stay as typed, but its hint (placeholder) is translated;
    // a picture's name (an svg's aria-label) is translated too.
    if (skipEl(/^(TEXTAREA|svg)$/i.test(el.nodeName) ? el.parentNode : el)) return;
    ATTRS.forEach((a) => { const v = el.getAttribute(a); if (v) { const t = tr(v); if (t !== v) el.setAttribute(a, t); } });
  }
  function apply(root) {
    if (current === 'en' || !root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    const base = root.nodeType === 9 ? root.body : root;
    if (!base) return;
    if (base.nodeType === 1) doAttrs(base);
    const w = document.createTreeWalker(base, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  function watch() {
    if (current === 'en' || !window.MutationObserver) return;
    const mo = new MutationObserver((list) => {
      list.forEach((m) => {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
        else m.addedNodes.forEach((n) => apply(n));
      });
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    // The page title.
    const t = document.querySelector('title');
    if (t) { document.title = tr(document.title); new MutationObserver(() => { const v = tr(document.title); if (v !== document.title) document.title = v; }).observe(t, { childList: true, characterData: true, subtree: true }); }
  }

  // Words drawn on the 3D boards and door signs (canvas): known phrases, steps and grades only.
  function trCanvas(t) {
    if (typeof t !== 'string' || !/[A-Za-z]/.test(t)) return t;
    // Board and sign text: known lines and the patterns (like "Grade 10 · Congruence")
    // are translated; anything else (math, lesson words) is drawn as given.
    return tr(t);
  }
  if (current !== 'en' && window.CanvasRenderingContext2D) {
    const C = window.CanvasRenderingContext2D.prototype;
    ['fillText', 'strokeText', 'measureText'].forEach((fn) => {
      const orig = C[fn];
      if (typeof orig === 'function') C[fn] = function (text, ...rest) { return orig.call(this, trCanvas(text), ...rest); };
    });
  }

  // Pop-up questions in the page's language too.
  if (current !== 'en') {
    const c = window.confirm; const a = window.alert;
    window.confirm = (m) => c.call(window, tr(m));
    window.alert = (m) => a.call(window, tr(m));
  }

  // Every request to Boardsy's own API says which language to write in.
  if (window.fetch) {
    const f = window.fetch;
    window.fetch = function (input, init) {
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const same = url.charAt(0) === '/' || url.indexOf(location.origin) === 0;
        if (same && /\/api\//.test(url)) {
          init = Object.assign({}, init || {});
          const h = new Headers(init.headers || (typeof input !== 'string' && input.headers) || {});
          h.set('X-Boardsy-Lang', current);
          init.headers = h;
        }
      } catch (_) {}
      return f.call(this, input, init);
    };
  }

  // ---- Home and language buttons -------------------------------------------------------
  function restart() {
    // Home starts over from the very first question: language, then who you are, then grade.
    try { localStorage.removeItem(KEY); localStorage.removeItem('boardsy.start.v1'); } catch (_) {}
    location.href = '/start?restart=1';
  }
  function set(l) {
    if (!ok(l)) return;
    try { localStorage.setItem(KEY, l); } catch (_) {}
    current = l;
    if (typeof document !== 'undefined' && document.documentElement) { document.documentElement.lang = l; noBrowserTranslate(); }
  }
  function addButtons() {
    if (document.body.hasAttribute('data-no-home') || document.querySelector('.bx-home')) return;
    // Next to the Boardsy logo, or next to the back arrow on pages without the logo.
    let spots = Array.from(document.querySelectorAll('a[href^="/start?pick=1"]')).filter((a) => !a.closest('[data-no-home]'));
    if (!spots.length) spots = Array.from(document.querySelectorAll('#backLink'));
    if (!spots.length) return;
    const css = document.createElement('style');
    css.textContent = '.bx-home{display:inline-flex;align-items:center;gap:6px;border:0;border-radius:999px;padding:8px 14px;margin-left:8px;font:700 14px/1 Inter,system-ui,sans-serif;background:#f97316;color:#fff;cursor:pointer;box-shadow:0 2px 8px rgba(249,115,22,.35);vertical-align:middle;flex:none;white-space:nowrap}'
      + '.bx-home:hover{background:#ea580c}.bx-lang{margin-left:6px;border:1px solid rgba(124,58,237,.35);border-radius:999px;padding:6px 4px;font:600 13px Inter,system-ui,sans-serif;background:#fff;color:#4c1d95;vertical-align:middle;flex:none;max-width:76px}'
      + '@media (max-width:380px){.bx-home{padding:8px 10px}.bx-home .bx-t{display:none}}@media print{.bx-home,.bx-lang{display:none}}';
    document.head.appendChild(css);
    spots.forEach((spot) => {
      const home = document.createElement('button');
      home.type = 'button'; home.className = 'bx-home';
      home.title = tr('Start over from the first question');
      home.setAttribute('aria-label', tr('Start over from the first question'));
      home.innerHTML = `<span aria-hidden="true">🏠</span><span class="bx-t">${tr('Home')}</span>`;
      home.addEventListener('click', restart);
      const sel = document.createElement('select');
      sel.className = 'bx-lang'; sel.setAttribute('aria-label', tr('Language')); sel.setAttribute('data-no-i18n', '');
      sel.innerHTML = LANGS.map((x) => `<option value="${x.id}"${x.id === current ? ' selected' : ''}>${x.flag} ${x.id.toUpperCase()}</option>`).join('');
      sel.addEventListener('change', () => { set(sel.value); location.reload(); });
      spot.insertAdjacentElement('afterend', home);
      home.insertAdjacentElement('afterend', sel);
    });
  }

  // Once a language is picked here, the page is already in it: ask the browser not to
  // translate it again (Safari and Chrome otherwise turn French back into odd English).
  function noBrowserTranslate() {
    const de = document.documentElement;
    de.setAttribute('translate', 'no'); de.classList.add('notranslate');
    if (document.head && !document.querySelector('meta[name="google"][content="notranslate"]')) {
      const m = document.createElement('meta'); m.name = 'google'; m.content = 'notranslate'; document.head.appendChild(m);
    }
  }
  function start() {
    document.documentElement.lang = current;
    let picked = false; try { picked = ok(localStorage.getItem(KEY)); } catch (_) {}
    if (picked) noBrowserTranslate();
    addButtons();
    apply(document);
    watch();
    document.documentElement.removeAttribute('data-i18n-wait');
  }
  if (current !== 'en') {
    document.documentElement.setAttribute('data-i18n-wait', '');
    const hide = document.createElement('style'); hide.textContent = 'html[data-i18n-wait] body{visibility:hidden}';
    (document.head || document.documentElement).appendChild(hide);
    setTimeout(() => document.documentElement.removeAttribute('data-i18n-wait'), 1500);   // never stay hidden
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.BoardsyI18n = {
    LANGS, tr, apply, set, restart,
    lang: () => current,
    chosen: () => { try { return ok(localStorage.getItem(KEY)); } catch (_) { return false; } },
    speech: () => (LANGS.find((x) => x.id === current) || LANGS[0]).speech,
    _words: WORDS, _patterns: PATTERNS
  };
})();
