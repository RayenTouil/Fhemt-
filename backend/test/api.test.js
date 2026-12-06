// Tests des routes de l'API, avec le testeur intégré à Node.
// Chaque test envoie une vraie requête HTTP à l'application, comme le ferait le site.
//
// L'application est construite avec sa propre base (un fichier temporaire recréé à partir
// des seeds) : data/db.json n'est jamais touché.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createContainer } from '../src/container.js';

const DEMO_PASSWORD = 'fhemt-demo';
const config = {
  ...loadConfig({}),
  dbFile: path.join(os.tmpdir(), `fhemt-test-${process.pid}.json`),
  loginAttempts: 5,
};

let server;
let base;
let container;
const tokens = {}; // e-mail -> jeton, rempli par login()

before(async () => {
  fs.rmSync(config.dbFile, { force: true }); // une base neuve, créée depuis les seeds
  container = await createContainer(config);
  server = createApp(container).listen(0); // port 0 = un port libre choisi par le système
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
  tokens.student = (await login('amira@fhemt.tn')).body.token;
  tokens.teacher = (await login('teacher@fhemt.tn')).body.token;
});

after(() => {
  server.close();
  fs.rmSync(config.dbFile, { force: true });
});

// Envoie une requête et renvoie { status, body }. `as` = 'student', 'teacher' ou un jeton.
async function call(method, url, { as, body, headers: extra } = {}) {
  const headers = { 'content-type': 'application/json', ...extra };
  if (as) headers.authorization = `Bearer ${tokens[as] ?? as}`;
  const res = await fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json(), headers: res.headers };
}

function login(email, password = DEMO_PASSWORD) {
  return call('POST', '/auth/login', { body: { email, password } });
}

const STUDENT = 'student';
const TEACHER = 'teacher';

describe('authentification', () => {
  test('connexion : renvoie l’utilisateur et un jeton, jamais l’empreinte du mot de passe', async () => {
    const { status, body } = await login('Amira@Fhemt.tn');
    assert.equal(status, 200);
    assert.equal(body.user.id, 'u-amira');
    assert.match(body.token, /^[\w-]+\.[\w-]+\.[\w-]+$/);
    assert.equal(JSON.stringify(body).includes('scrypt'), false);
  });

  test('mauvais mot de passe et compte inconnu : le même message (401)', async () => {
    const wrong = await login('youssef@fhemt.tn', 'pas-le-bon');
    const unknown = await login('personne@fhemt.tn');
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error, unknown.body.error); // ne révèle pas quels comptes existent
  });

  test('l’ancien en-tête x-user-id ne donne plus accès à rien (401)', async () => {
    const { status } = await call('GET', '/teacher/heatmap', { headers: { 'x-user-id': 'u-teacher' } });
    assert.equal(status, 401);
  });

  test('un jeton modifié pour se faire passer pour l’enseignant est refusé (401)', async () => {
    const [h, , s] = tokens.student.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'u-teacher', exp: 9e9 })).toString('base64url');
    assert.equal((await call('GET', '/teacher/heatmap', { as: `${h}.${forged}.${s}` })).status, 401);
  });

  test('inscription : toujours étudiant, même si le client demande « admin » (201)', async () => {
    const { status, body } = await call('POST', '/auth/register', {
      body: { email: 'nour@fhemt.tn', name: 'Nour', password: 'mot-de-passe-long', role: 'admin' },
    });
    assert.equal(status, 201);
    assert.equal(body.user.role, 'student');
    assert.equal((await call('GET', '/mastery/me', { as: body.token })).status, 200);
    assert.equal((await login('nour@fhemt.tn', 'mot-de-passe-long')).status, 200);
  });

  test('inscription : adresse déjà utilisée (409) et mot de passe trop court (400)', async () => {
    const taken = await call('POST', '/auth/register', {
      body: { email: 'amira@fhemt.tn', name: 'Autre', password: 'mot-de-passe-long' },
    });
    assert.equal(taken.status, 409);
    const short = await call('POST', '/auth/register', {
      body: { email: 'court@fhemt.tn', name: 'Court', password: '123' },
    });
    assert.equal(short.status, 400);
    assert.ok(short.body.fields.password);
  });

  test('trop de tentatives sur un compte : 429, sans bloquer les autres comptes', async () => {
    let last;
    for (let i = 0; i < config.loginAttempts + 1; i++) last = await login('yasmine@fhemt.tn', 'essai-' + i);
    assert.equal(last.status, 429);
    assert.ok(Number(last.headers.get('retry-after')) > 0);
    assert.equal((await login('yasmine@fhemt.tn')).status, 429); // même le bon mot de passe attend
    assert.equal((await login('teacher@fhemt.tn')).status, 200); // les autres comptes passent
  });
});

describe('quiz et maîtrise', () => {
  test('une bonne réponse augmente la maîtrise (+20)', async () => {
    const before = (await call('GET', '/quiz/sampling', { as: STUDENT })).body.level ?? 0;
    const { status, body } = await call('POST', '/quiz/answer', {
      as: STUDENT,
      body: { questionId: 'q-sampling-1', choiceIndex: (await correctIndex('q-sampling-1')) },
    });
    assert.equal(status, 200);
    assert.equal(body.isCorrect, true);
    assert.equal(body.mastery.after, Math.min(100, before + 20));
  });

  test('choix hors limites (400) et question inconnue (404)', async () => {
    const bad = await call('POST', '/quiz/answer', { as: STUDENT, body: { questionId: 'q-sampling-1', choiceIndex: 9 } });
    assert.equal(bad.status, 400);
    const unknown = await call('POST', '/quiz/answer', { as: STUDENT, body: { questionId: 'q-x', choiceIndex: 0 } });
    assert.equal(unknown.status, 404);
  });

  test('tableau de bord, parcours et carte de chaleur répondent', async () => {
    const dash = await call('GET', '/mastery/me', { as: STUDENT });
    assert.equal(dash.status, 200);
    assert.ok(dash.body.concepts.length > 0);
    const steps = await call('GET', '/path/me', { as: STUDENT });
    assert.ok(Array.isArray(steps.body.steps));
    const heat = await call('GET', '/teacher/heatmap', { as: TEACHER });
    assert.equal(heat.status, 200);
    assert.ok(heat.body.students.some((s) => s.id === 'u-amira'));
  });
});

async function correctIndex(questionId) {
  return (await container.repositories.questions.findById(questionId)).correctIndex;
}

describe('PATCH /api/users/me (mise à jour du profil)', () => {
  test('refuse une personne non connectée (401)', async () => {
    const { status } = await call('PATCH', '/users/me', { body: { name: 'Test' } });
    assert.equal(status, 401);
  });

  test('met à jour le nom et les préférences, jamais le rôle', async () => {
    const { status, body } = await call('PATCH', '/users/me', {
      as: STUDENT,
      body: { name: '  Amira B.  ', role: 'admin', preferences: { uiMode: 'fiche', reduceMotion: true } },
    });
    assert.equal(status, 200);
    assert.equal(body.user.name, 'Amira B.'); // espaces retirés
    assert.equal(body.user.role, 'student'); // le rôle envoyé par le client est ignoré
    assert.deepEqual(body.user.preferences, { uiMode: 'fiche', reduceMotion: true });
  });

  test('refuse un nom trop court, avec le détail par champ (400)', async () => {
    const { status, body } = await call('PATCH', '/users/me', { as: STUDENT, body: { name: 'A' } });
    assert.equal(status, 400);
    assert.equal(body.fields.name, 'Au moins 2 caractères.');
  });

  test('refuse une préférence inconnue (400)', async () => {
    const { status, body } = await call('PATCH', '/users/me', {
      as: STUDENT,
      body: { preferences: { uiMode: 'sombre' } },
    });
    assert.equal(status, 400);
    assert.ok(body.fields.uiMode);
  });
});

describe('POST /api/contact (création d’un message)', () => {
  const valid = {
    name: 'Youssef',
    email: 'Youssef@Fhemt.tn',
    subject: 'Suggestion',
    message: 'Ce serait bien d’avoir plus de questions sur Nyquist.',
  };

  test('enregistre un message valide (201)', async () => {
    const { status, body } = await call('POST', '/contact', { body: valid });
    assert.equal(status, 201);
    const saved = (await container.repositories.messages.findAll()).find((m) => m.id === body.id);
    assert.equal(saved.email, 'youssef@fhemt.tn');
    assert.equal(saved.userId, null); // envoyé sans être connecté
  });

  test('refuse un e-mail invalide et un message vide (400)', async () => {
    const { status, body } = await call('POST', '/contact', {
      body: { ...valid, email: 'pas-un-email', message: '' },
    });
    assert.equal(status, 400);
    assert.match(body.fields.email, /adresse e-mail valide/);
    assert.equal(body.fields.message, 'Ce champ est obligatoire.');
  });

  test('refuse un sujet qui n’est pas dans la liste (400)', async () => {
    const { status, body } = await call('POST', '/contact', { body: { ...valid, subject: 'Pub' } });
    assert.equal(status, 400);
    assert.ok(body.fields.subject);
  });
});

describe('/api/teacher/questions (création et modification de questions)', () => {
  const question = {
    conceptId: 'sampling',
    text: 'Un CAN échantillonne à 8 kHz. Combien d’échantillons par seconde ?',
    choices: ['8', '800', '8000', '80 000'],
    correctIndex: 2,
    explanation: '8 kHz = 8000 échantillons chaque seconde.',
  };

  test('refuse un étudiant (403) et une personne non connectée (401)', async () => {
    assert.equal((await call('GET', '/teacher/questions?conceptId=sampling', { as: STUDENT })).status, 403);
    assert.equal((await call('POST', '/teacher/questions', { body: question })).status, 401);
  });

  test('liste les questions d’un concept avec les réponses (enseignant)', async () => {
    const { status, body } = await call('GET', '/teacher/questions?conceptId=sampling', { as: TEACHER });
    assert.equal(status, 200);
    assert.ok(body.questions.length >= 3);
    assert.ok(body.questions.every((q) => Number.isInteger(q.correctIndex)));
  });

  test('concept inconnu (404)', async () => {
    const { status } = await call('GET', '/teacher/questions?conceptId=astrologie', { as: TEACHER });
    assert.equal(status, 404);
  });

  test('crée une question qui apparaît ensuite dans le quiz des étudiants (sans la réponse)', async () => {
    const created = await call('POST', '/teacher/questions', { as: TEACHER, body: question });
    assert.equal(created.status, 201);
    assert.equal(created.body.question.createdBy, 'u-teacher');

    const quiz = await call('GET', '/quiz/sampling', { as: STUDENT });
    const seen = quiz.body.questions.find((q) => q.id === created.body.question.id);
    assert.ok(seen, 'la nouvelle question est dans le quiz');
    assert.equal(seen.correctIndex, undefined); // jamais la réponse côté étudiant
  });

  test('refuse une question invalide, avec le détail par champ (400)', async () => {
    const { status, body } = await call('POST', '/teacher/questions', {
      as: TEACHER,
      body: { ...question, text: 'Court', choices: ['Oui', ''], correctIndex: 5 },
    });
    assert.equal(status, 400);
    assert.ok(body.fields.text);
    assert.equal(body.fields.choices, 'Un des choix est vide.');
    assert.ok(body.fields.correctIndex);
  });

  test('modifie une question existante (PUT)', async () => {
    const { status, body } = await call('PUT', '/teacher/questions/q-sampling-1', {
      as: TEACHER,
      body: { ...question, text: 'Échantillonner un signal, c’est…', correctIndex: 0 },
    });
    assert.equal(status, 200);
    assert.equal(body.question.text, 'Échantillonner un signal, c’est…');
    assert.equal(body.question.updatedBy, 'u-teacher');
  });

  test('question inconnue (404)', async () => {
    const { status } = await call('PUT', '/teacher/questions/q-nexiste-pas', { as: TEACHER, body: question });
    assert.equal(status, 404);
  });
});

test('une adresse inconnue sous /api renvoie une erreur JSON (404)', async () => {
  const { status, body } = await call('GET', '/nimporte-quoi');
  assert.equal(status, 404);
  assert.match(body.error, /Aucune route/);
});
