// Tests de l'assistant (agent avec outils + mémoire), avec un modèle SIMULÉ : chaque test
// écrit le scénario (« le modèle appelle tel outil, puis répond ») et vérifie ce que fait la
// plateforme : droits, outils permis, boutons proposés, mémoire par chapitre.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createContainer } from '../src/container.js';
import { FakeLlmClient } from '../src/ai/LlmClient.js';
import { AiBusyError } from '../src/domain/errors.js';
import { MAX_STEPS } from '../src/ai/AssistantAgent.js';
import { Interaction } from '../src/ai/interactions/Interaction.js';
import { TutorInteraction } from '../src/ai/interactions/interactions.js';

// Quota relevé : ce fichier envoie plus de 30 messages du même étudiant (le quota lui-même est
// testé dans api.test.js).
const config = { ...loadConfig({}), dbFile: path.join(os.tmpdir(), `fhemt-assistant-${process.pid}.json`), aiRequestsPerHour: 1000 };
let server, base, container;
const tokens = {};
let script = []; // réponses successives du modèle simulé
const fake = new FakeLlmClient(() => script.shift() ?? 'Fin.');

const call = async (method, url, { as, body } = {}) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens[as]}` },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const lastToolsOffered = () => fake.calls.at(-1).options.tools.map((t) => t.name);

before(async () => {
  fs.rmSync(config.dbFile, { force: true });
  container = await createContainer(config, { llm: fake });
  server = createApp(container).listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
  for (const [who, email] of [['student', 'amira@fhemt.tn'], ['teacher', 'teacher@fhemt.tn'], ['leila', 'leila@fhemt.tn']]) {
    const res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'fhemt-demo' }),
    });
    tokens[who] = (await res.json()).token;
  }
});
after(() => {
  server.close();
  fs.rmSync(config.dbFile, { force: true });
});

describe('interactions (prompts organisés)', () => {
  test('une interaction est abstraite ; le tuteur compose rôle, règles communes et leçon', () => {
    assert.throws(() => new Interaction({ id: 'x' }), /abstraite/);
    const messages = new TutorInteraction().buildMessages({
      course: { title: 'Cours' },
      concept: { title: 'Nyquist', summary: 'Résumé.' },
      lesson: null,
      history: [],
      message: 'Bonjour ?',
    });
    assert.match(messages[0].content, /guide-le pas à pas/); // règle GUIDANCE de policy.js
    assert.match(messages[0].content, /CONTENU DU COURS/); // règle GROUNDING
    assert.deepEqual(messages.at(-1), { role: 'user', content: 'Bonjour ?' });
  });
});

describe('agent avec outils', () => {
  test('l’étudiant n’a que les outils étudiants ; l’agent lit sa progression puis propose un bouton', async () => {
    script = [
      { content: '', toolCalls: [{ id: '1', name: 'get_my_progress', arguments: {} }] },
      { content: '', toolCalls: [{ id: '2', name: 'suggest_action', arguments: { kind: 'start_quiz', conceptId: 'nyquist' } }] },
      'Commence par Nyquist : ton niveau y est faible.',
    ];
    const { status, body } = await call('POST', '/assistant/message', {
      as: 'student',
      body: { message: 'Que dois-je réviser ?', place: 'dashboard', courseId: 'c-comnum' },
    });
    assert.equal(status, 200);
    assert.equal(body.reply, 'Commence par Nyquist : ton niveau y est faible.');
    assert.deepEqual(body.toolsUsed, ['get_my_progress', 'suggest_action']);
    assert.deepEqual(body.actions[0].route, ['/quiz', 'nyquist']);
    const offered = lastToolsOffered();
    assert.ok(offered.includes('get_my_progress'));
    assert.ok(!offered.includes('get_class_overview')); // outil enseignant : jamais proposé
    // Le résultat de l'outil a bien été renvoyé au modèle, avec les vraies données.
    const toolResult = fake.calls.at(-2).messages.find((m) => m.role === 'tool');
    assert.match(toolResult.content, /"overall"/);
  });

  test('un outil enseignant demandé par un étudiant n’est jamais exécuté', async () => {
    script = [{ content: '', toolCalls: [{ id: '1', name: 'get_class_overview', arguments: {} }] }, 'Je ne peux pas.'];
    await call('POST', '/assistant/message', { as: 'student', body: { message: 'Montre la classe', courseId: 'c-comnum' } });
    const toolResult = fake.calls.at(-1).messages.find((m) => m.role === 'tool');
    assert.match(toolResult.content, /indisponible/);
  });

  test('l’enseignant lit la classe (anonyme) ; aucun nom ne part vers le modèle', async () => {
    script = [{ content: '', toolCalls: [{ id: '1', name: 'get_class_overview', arguments: {} }] }, 'La classe bloque sur la quantification.'];
    const { body } = await call('POST', '/assistant/message', {
      as: 'teacher',
      body: { message: 'Où ma classe bloque-t-elle ?', place: 'teacher', courseId: 'c-comnum' },
    });
    assert.equal(body.reply, 'La classe bloque sur la quantification.');
    const sent = JSON.stringify(fake.calls.at(-1).messages);
    assert.match(sent, /blocking/); // le résultat anonyme de l’outil a bien été transmis
    for (const name of ['Amira', 'Youssef', 'Yasmine']) assert.ok(!sent.includes(name), name);
  });

  test('un bouton vers une page interdite n’est pas proposé (droits vérifiés)', async () => {
    script = [{ content: '', toolCalls: [{ id: '1', name: 'suggest_action', arguments: { kind: 'start_quiz', conceptId: 'ipv4' } }] }, 'Voilà.'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Quiz réseaux ?', courseId: 'c-comnum' } });
    assert.deepEqual(body.actions, []); // non inscrite au cours RES-PROT
  });

  test(`la boucle s’arrête après ${MAX_STEPS} tours d’outils et force une réponse`, async () => {
    script = Array.from({ length: MAX_STEPS }, (_, i) => ({ content: '', toolCalls: [{ id: String(i), name: 'list_chapters', arguments: {} }] }));
    script.push('Réponse finale.');
    const before = fake.calls.length;
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Boucle ?', courseId: 'c-comnum' } });
    assert.equal(body.reply, 'Réponse finale.');
    assert.equal(fake.calls.length - before, MAX_STEPS + 1);
    assert.deepEqual(fake.calls.at(-1).options.tools, []); // dernier appel sans outils
  });
});

describe('mémoire', () => {
  test('une conversation par chapitre, retrouvée plus tard, effaçable', async () => {
    script = ['Le repliement vient du chevauchement des copies.'];
    await call('POST', '/assistant/message', { as: 'student', body: { message: 'Le repliement ?', place: 'lesson', conceptId: 'nyquist' } });
    script = ['Rappel : on a parlé du chevauchement.'];
    await call('POST', '/assistant/message', { as: 'student', body: { message: 'Et ensuite ?', place: 'lesson', conceptId: 'nyquist' } });
    // L'historique du chapitre est renvoyé au modèle à la 2e question.
    assert.ok(fake.calls.at(-1).messages.some((m) => m.content === 'Le repliement ?'));

    const nyq = await call('GET', '/assistant/conversation?conceptId=nyquist', { as: 'student' });
    assert.equal(nyq.body.messages.length, 4);
    const other = await call('GET', '/assistant/conversation?conceptId=sampling', { as: 'student' });
    assert.equal(other.body.messages.length, 0); // un autre chapitre = un autre fil
    const mine = await call('GET', '/assistant/conversation?conceptId=nyquist', { as: 'teacher' });
    assert.equal(mine.body.messages.length, 0); // chacun ne voit que ses propres fils

    assert.deepEqual((await call('DELETE', '/assistant/conversation?conceptId=nyquist', { as: 'student' })).body, { deleted: true });
    assert.equal((await call('GET', '/assistant/conversation?conceptId=nyquist', { as: 'student' })).body.messages.length, 0);
  });

  test('l’enseignant voit les questions de ses étudiants, sans nom ; une collègue non (403)', async () => {
    script = ['Réponse.'];
    await call('POST', '/assistant/message', { as: 'student', body: { message: 'Pourquoi 2B et pas B ?', conceptId: 'nyquist' } });
    const { status, body } = await call('GET', '/assistant/student-questions?courseId=c-comnum', { as: 'teacher' });
    assert.equal(status, 200);
    assert.equal(body.questions[0].question, 'Pourquoi 2B et pas B ?');
    assert.equal(body.questions[0].chapter, 'Critère de Nyquist et repliement');
    assert.ok(!JSON.stringify(body).includes('u-amira'));
    assert.equal((await call('GET', '/assistant/student-questions?courseId=c-comnum', { as: 'leila' })).status, 403);
  });
});

describe('robustesse (petits modèles)', () => {
  test('un outil annoncé mais pas appelé : une relance, puis l’outil est vraiment appelé', async () => {
    script = [
      "Je vais utiliser l'outil get_learning_path pour te répondre.",
      { content: '', toolCalls: [{ id: '1', name: 'get_learning_path', arguments: {} }] },
      'Commence par le prérequis le plus faible.',
    ];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Par quoi commencer ?', courseId: 'c-comnum' } });
    assert.deepEqual(body.toolsUsed, ['get_learning_path']);
    assert.equal(body.reply, 'Commence par le prérequis le plus faible.');
  });

  test('une promesse d’outil jamais tenue n’est ni montrée ni mémorisée', async () => {
    await call('DELETE', '/assistant/conversation?conceptId=sampling', { as: 'student' });
    script = ["Je vais utiliser l'outil get_my_progress.", "Je vais utiliser l'outil get_my_progress."];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Mon niveau ?', conceptId: 'sampling' } });
    assert.match(body.reply, /Reformule/);
    const conv = await call('GET', '/assistant/conversation?conceptId=sampling', { as: 'student' });
    assert.equal(conv.body.messages.length, 0);
  });
});

describe('contexte d’abord', () => {
  test('sur le tableau de bord, la progression réelle est dans le prompt, même sans appel d’outil', async () => {
    script = ['Révise Nyquist en premier.'];
    const { body } = await call('POST', '/assistant/message', {
      as: 'student',
      body: { message: 'Quoi réviser ?', place: 'dashboard', courseId: 'c-comnum' },
    });
    assert.equal(body.reply, 'Révise Nyquist en premier.');
    const system = fake.calls.at(-1).messages[0].content;
    assert.match(system, /DONNÉES DE LA PLATEFORME/);
    assert.match(system, /\[get_my_progress\]/);
    assert.match(system, /\[get_learning_path\]/);
  });

  test('pas de données lues d’office pour un cours où l’étudiant n’est pas inscrit', async () => {
    script = ['Inscris-toi d’abord.'];
    await call('POST', '/assistant/message', { as: 'student', body: { message: 'Mon niveau ?', place: 'dashboard', courseId: 'c-reseaux' } });
    assert.doesNotMatch(fake.calls.at(-1).messages[0].content, /\[get_my_progress\]/);
  });
});

describe('boutons déduits', () => {
  test('sans suggest_action, le premier chapitre cité devient un bouton (quiz si inscrit)', async () => {
    script = ['Travaille d’abord « Échantillonnage », puis « Critère de Nyquist et repliement ».'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Et maintenant ?', place: 'dashboard', courseId: 'c-comnum' } });
    assert.equal(body.actions.length, 1);
    assert.deepEqual(body.actions[0].route, ['/quiz', 'sampling']);
  });

  test('aucun bouton si la réponse ne cite aucun chapitre', async () => {
    script = ['Courage, continue comme ça.'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Merci', courseId: 'c-comnum' } });
    assert.deepEqual(body.actions, []);
  });
});

test('les noms techniques des outils sont retirés de la réponse', async () => {
  script = [
    { content: '', toolCalls: [{ id: '1', name: 'get_learning_path', arguments: {} }] },
    'Commence par Échantillonnage. Tu peux voir le détail avec get_learning_path.',
  ];
  const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Et après ?', courseId: 'c-comnum' } });
  assert.equal(body.reply, 'Commence par Échantillonnage.');
});

describe('sources (recherche dans le cours)', () => {
  test('sur une leçon : extraits numérotés dans le prompt, sources citées renvoyées au site', async () => {
    script = ['Si fe < 2B, les copies du spectre se chevauchent : c’est le repliement [2].'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Pourquoi 2B ?', place: 'lesson', conceptId: 'nyquist' } });
    const system = fake.calls.at(-1).messages[0].content;
    assert.match(system, /EXTRAITS DU COURS/);
    assert.match(system, /\[1\] Critère de Nyquist et repliement › Introduction/);
    assert.equal(body.reply, 'Si fe < 2B, les copies du spectre se chevauchent : c’est le repliement [1].');
    assert.equal(body.sources.length, 1);
    assert.deepEqual(body.sources[0].route, ['/lessons', 'nyquist']);
    assert.equal(body.sources[0].fragment, 's-1');
    // Les sources sont gardées avec la réponse : elles réapparaissent avec la conversation.
    const conv = await call('GET', '/assistant/conversation?conceptId=nyquist', { as: 'student' });
    assert.deepEqual(conv.body.messages.at(-1).sources, body.sources);
  });

  test('une notion d’un autre chapitre est retrouvée ; une question hors cours n’a aucun extrait', async () => {
    script = ['Réponse.'];
    await call('POST', '/assistant/message', { as: 'student', body: { message: 'Comment calcule-t-on la capacité d’un canal bruité ?', place: 'course', courseId: 'c-comnum' } });
    assert.match(fake.calls.at(-1).messages[0].content, /Capacité du canal \(Shannon\) › La formule de Shannon/);
    script = ['Je suis là pour ce cours.'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Quelle est la capitale de l’Australie ?', place: 'course', courseId: 'c-comnum' } });
    assert.match(fake.calls.at(-1).messages[0].content, /aucun extrait du cours ne correspond/);
    assert.deepEqual(body.sources, []);
  });
});

describe('quiz : l’exercice affiché et le garde-fou', () => {
  const quiz = (extra = {}) => ({ message: 'Donne-moi juste la réponse.', place: 'quiz', conceptId: 'signals', questionId: 'q-signals-4', ...extra });

  test('l’énoncé est envoyé au modèle, jamais la solution ; une réponse qui la donne est réécrite', async () => {
    script = ['f = 1/T = 4000 Hz.', 'Quelle relation lie la fréquence et la période ? Convertis d’abord 0,25 ms en secondes.'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: quiz() });
    const first = fake.calls.at(-2);
    const system = first.messages[0].content;
    assert.match(system, /EXERCICE AFFICHÉ À L'ÉCRAN/);
    assert.match(system, /période de 0,25 ms/);
    assert.match(system, /RÈGLE DU QUIZ/);
    assert.doesNotMatch(system, /Bonne réponse|Corrigé de l'enseignant|4000/);
    assert.equal(first.options.onDelta, undefined); // vérifiée avant d'être montrée : pas de streaming
    assert.equal(body.guard, 'rewritten');
    assert.match(body.reply, /Convertis d’abord/);
    assert.doesNotMatch(body.reply, /4000/);
  });

  test('si la réécriture donne encore la solution, la piste de l’enseignant la remplace', async () => {
    script = ['C’est 4 kHz.', 'Bon, c’est 4000 Hz.'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: quiz() });
    assert.equal(body.guard, 'replaced');
    assert.match(body.reply, /Convertis d'abord la période en secondes/);
    // … et la section de la leçon qui traite l'exercice, en source cliquable.
    assert.match(body.reply, /Relis la partie « .+ » de la leçon « Signaux et spectre » \[1\]/);
    assert.deepEqual(body.sources.map((s) => s.route), [['/lessons', 'signals']]);
  });

  test('après sa réponse, l’étudiant peut avoir le corrigé ; l’enseignant aussi', async () => {
    await call('POST', '/quiz/answer', { as: 'student', body: { questionId: 'q-signals-4', response: { value: 400 } } });
    script = ['f = 1/T = 4000 Hz : tu as oublié de convertir les ms.'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: quiz({ message: 'Pourquoi j’ai faux ?' }) });
    assert.match(fake.calls.at(-1).messages[0].content, /a déjà répondu \(score 0 %\)/);
    assert.match(fake.calls.at(-1).messages[0].content, /Bonne réponse : \{"valeur":4000,"unite":"Hz"\}/);
    assert.equal(body.guard, undefined);
    assert.match(body.reply, /4000 Hz/);

    script = ['La solution est 4000 Hz.'];
    const teacher = await call('POST', '/assistant/message', { as: 'teacher', body: quiz({ message: 'Solution ?' }) });
    assert.equal(teacher.body.reply, 'La solution est 4000 Hz.');
  });

  test('un exercice d’un autre chapitre que celui indiqué : 404', async () => {
    const { status } = await call('POST', '/assistant/message', { as: 'student', body: quiz({ conceptId: 'nyquist' }) });
    assert.equal(status, 404);
  });
});

describe('streaming', () => {
  const stream = async (as, body) => {
    const res = await fetch(`${base}/assistant/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens[as]}` },
      body: JSON.stringify(body),
    });
    if (!res.headers.get('content-type')?.includes('ndjson')) return { status: res.status, body: await res.json() };
    const events = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
    return { status: res.status, events };
  };

  test('statut, texte morceau par morceau, puis la réponse complète', async () => {
    script = [{ content: '', toolCalls: [{ id: '1', name: 'calculate', arguments: { expression: '3100 * log2(1 + 1000)' } }] }, 'C ≈ 30 898 bit/s.'];
    const { status, events } = await stream('student', { message: 'Calcule la capacité pour B = 3,1 kHz et S/N = 1000', place: 'course', courseId: 'c-comnum' });
    assert.equal(status, 200);
    const types = events.map((e) => e.type);
    assert.ok(types.includes('status'));
    assert.ok(events.some((e) => e.type === 'status' && e.text === 'Je calcule…'));
    assert.equal(events.filter((e) => e.type === 'delta').map((e) => e.text).join(''), 'C ≈ 30 898 bit/s.');
    const done = events.at(-1);
    assert.equal(done.type, 'done');
    assert.equal(done.reply, 'C ≈ 30 898 bit/s.');
    assert.deepEqual(done.toolsUsed, ['calculate']);
    // Le résultat exact de la calculatrice est revenu au modèle.
    assert.match(fake.calls.at(-1).messages.find((m) => m.role === 'tool').content, /"result":30898/);
  });

  test('en-têtes du flux : ni compression ni mise en mémoire tampon, même si le navigateur accepte gzip', async () => {
    script = ['Bonjour !'];
    const res = await fetch(`${base}/assistant/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept-encoding': 'gzip, br', authorization: `Bearer ${tokens.student}` },
      body: JSON.stringify({ message: 'Salut', place: 'course', courseId: 'c-comnum' }),
    });
    assert.equal(res.headers.get('cache-control'), 'no-cache, no-transform');
    assert.equal(res.headers.get('x-accel-buffering'), 'no');
    assert.equal(res.headers.get('content-encoding'), null); // aucune compression
    assert.match(await res.text(), /"type":"done"/);
  });

  test('Groq très demandé (429) : un message clair, pas une erreur 500', async () => {
    // Un « thenable » : l'erreur n'est créée qu'au moment de l'appel au modèle.
    script = [{ then: (_ok, fail) => fail(new AiBusyError()) }];
    const { status, events, body } = await stream('student', { message: 'Bonjour', place: 'course', courseId: 'c-comnum' });
    const error = events ? events.at(-1) : { ...body, status };
    assert.equal(error.status, 503);
    assert.equal(error.error, "L'assistant est très demandé, réessaie dans une minute.");
    assert.equal(error.code, 'ai_busy');
  });

  test('une erreur avant le premier événement reste une erreur HTTP (validation, droits)', async () => {
    assert.equal((await stream('student', { message: '' })).status, 400);
    assert.equal((await stream('student', { message: 'Bonjour', courseId: 'inconnu' })).status, 404);
  });
});

describe('notes des réponses (👍 / 👎)', () => {
  test('l’étudiant note une réponse ; l’enseignant voit le nombre de 👎 par chapitre, sans nom', async () => {
    script = ['Une réponse peu claire.'];
    const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Le MIC ?', place: 'lesson', conceptId: 'quantization' } });
    assert.ok(body.id);
    const rate = (rating, messageId = body.id) => call('POST', '/assistant/feedback', { as: 'student', body: { conceptId: 'quantization', messageId, rating } });
    assert.deepEqual((await rate('down')).body, { rating: 'down' });
    assert.equal((await rate('bof')).status, 400);
    assert.equal((await rate('up', 'msg-inconnu')).status, 404);
    // Une collègue ne peut pas noter la conversation d'un autre (elle n'a pas ce fil).
    assert.equal((await call('POST', '/assistant/feedback', { as: 'teacher', body: { conceptId: 'quantization', messageId: body.id, rating: 'up' } })).status, 404);

    const conv = await call('GET', '/assistant/conversation?conceptId=quantization', { as: 'student' });
    assert.equal(conv.body.messages.at(-1).rating, 'down');
    const seen = await call('GET', '/assistant/student-questions?courseId=c-comnum', { as: 'teacher' });
    assert.equal(seen.body.unhelpful['Quantification et MIC'], 1);
  });
});

test('boutons déduits : un chapitre cité en minuscules est reconnu', async () => {
  script = ['Révise d’abord la quantification et MIC, ton niveau y est de 40 %.'];
  const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Quoi réviser ?', place: 'dashboard', courseId: 'c-comnum' } });
  assert.deepEqual(body.actions[0].route, ['/quiz', 'quantization']);
});

test('une relance courte est cherchée avec la question précédente ; une nouvelle question non', async () => {
  await call('DELETE', '/assistant/conversation?courseId=c-comnum', { as: 'student' });
  script = ['La QAM combine amplitude et phase.'];
  await call('POST', '/assistant/message', { as: 'student', body: { message: 'C’est quoi la modulation QAM ?', place: 'course', courseId: 'c-comnum' } });
  script = ['Réponse.'];
  await call('POST', '/assistant/message', { as: 'student', body: { message: 'Et la PSK ?', place: 'course', courseId: 'c-comnum' } });
  assert.match(fake.calls.at(-1).messages[0].content, /Modulations numériques/);
  script = ['Je suis là pour ce cours.'];
  await call('POST', '/assistant/message', { as: 'student', body: { message: 'Qui a écrit Candide ?', place: 'course', courseId: 'c-comnum' } });
  assert.match(fake.calls.at(-1).messages[0].content, /aucun extrait du cours ne correspond/);
});

test('le bouton déduit suit les sources ; sur le quiz du chapitre, il ouvre la leçon', async () => {
  // Sur la leçon Nyquist, une réponse qui reprend la leçon (et dit « échantillonner ») : le
  // bouton est le quiz de Nyquist, pas celui du chapitre « Échantillonnage ».
  script = ['Si on échantillonne trop lentement, les copies du spectre se chevauchent : c’est le repliement.'];
  const lesson = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Et si fe est trop faible ?', place: 'lesson', conceptId: 'nyquist' } });
  assert.equal(lesson.body.sources[0].conceptId, 'nyquist');
  assert.deepEqual(lesson.body.actions.map((a) => a.route), [['/quiz', 'nyquist']]);
  script = ['Si on échantillonne trop lentement, les copies du spectre se chevauchent : c’est le repliement.'];
  const quiz = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Et si fe est trop faible ?', place: 'quiz', conceptId: 'nyquist' } });
  assert.deepEqual(quiz.body.actions.map((a) => a.route), [['/lessons', 'nyquist']]);
});

test('enseignant : le bouton déduit modifie la leçon ; quiz : l’exercice accompagne la question', async () => {
  script = ['Reprenez la quantification et MIC en séance.'];
  const teacher = await call('POST', '/assistant/message', { as: 'teacher', body: { message: 'Que reprendre ?', place: 'teacher', courseId: 'c-comnum' } });
  assert.deepEqual(teacher.body.actions.map((a) => a.route), [['/teacher/lessons', 'quantization']]);
  assert.match(fake.calls.at(-1).messages[0].content, /Tu le vouvoies/);

  script = ['Quelle relation lie fréquence et période ?'];
  await call('POST', '/assistant/message', { as: 'student', body: { message: 'Aide-moi', place: 'quiz', conceptId: 'sampling', questionId: 'q-sampling-4' } });
  const last = fake.calls.at(-1).messages.at(-1);
  assert.equal(last.role, 'user');
  assert.match(last.content, /^\[Exercice affiché à l'écran : « Un CAN prend un échantillon toutes les 125 µs/);
  assert.match(last.content, /Aide-moi$/);
  // La mémoire garde la question telle que l'étudiant l'a écrite.
  const conv = await call('GET', '/assistant/conversation?conceptId=sampling', { as: 'student' });
  assert.equal(conv.body.messages.at(-2).content, 'Aide-moi');
});

test('l’exercice d’un cours où l’on n’est pas inscrit : refusé (l’assistant n’en sait pas plus que l’utilisateur)', async () => {
  const { status } = await call('POST', '/assistant/message', {
    as: 'student',
    body: { message: 'Aide-moi', place: 'quiz', conceptId: 'osi', questionId: 'q-osi-1' },
  });
  assert.equal(status, 403);
});

test('une erreur interne racontée par le modèle est retirée de la réponse', async () => {
  script = [
    { content: '', toolCalls: [{ id: '1', name: 'calculate', arguments: { expression: 'B * log2(1 + S/N)' } }] },
    "Il semble qu'il y ait eu une erreur dans la fonction appelée. Je vais réessayer avec la bonne fonction. On utilise C = B·log2(1 + S/N).",
  ];
  const { body } = await call('POST', '/assistant/message', { as: 'student', body: { message: 'Comment calcule-t-on la capacité ?', place: 'course', courseId: 'c-comnum' } });
  assert.equal(body.reply, 'On utilise C = B·log2(1 + S/N).');
  // La calculatrice a guidé le modèle : une formule avec des lettres n'est pas un calcul.
  assert.match(fake.calls.at(-1).messages.find((m) => m.role === 'tool').content, /pas un calcul numérique/);
});
