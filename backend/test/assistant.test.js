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
import { MAX_STEPS } from '../src/ai/AssistantAgent.js';
import { Interaction } from '../src/ai/interactions/Interaction.js';
import { TutorInteraction } from '../src/ai/interactions/interactions.js';

const config = { ...loadConfig({}), dbFile: path.join(os.tmpdir(), `fhemt-assistant-${process.pid}.json`) };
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
