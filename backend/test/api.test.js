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
import { FakeLlmClient } from '../src/ai/LlmClient.js';
import { InMemoryEmailSender } from '../src/notifications/EmailSender.js';

const DEMO_PASSWORD = 'fhemt-demo';
const config = {
  ...loadConfig({}),
  dbFile: path.join(os.tmpdir(), `fhemt-test-${process.pid}.json`),
  loginAttempts: 5,
  contactTo: 'equipe@fhemt.me',
};
const email = new InMemoryEmailSender(); // les e-mails « envoyés » par l'API

let server;
let base;
let container;
const tokens = {}; // e-mail -> jeton, rempli par login()
let fakeReply = () => 'Réponse simulée du tuteur.';

before(async () => {
  fs.rmSync(config.dbFile, { force: true }); // une base neuve, créée depuis les seeds
  // L'IA est simulée : aucun appel réseau, aucune clé. `fakeReply` décide de la réponse.
  container = await createContainer(config, { llm: new FakeLlmClient((...args) => fakeReply(...args)), email });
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
    // Un nouveau compte n'est inscrit à rien : il doit s'inscrire avant d'accéder aux quiz.
    assert.equal((await call('GET', '/mastery/me?courseId=c-comnum', { as: body.token })).status, 403);
    assert.equal((await call('POST', '/courses/c-comnum/enroll', { as: body.token })).status, 200);
    assert.equal((await call('GET', '/mastery/me?courseId=c-comnum', { as: body.token })).status, 200);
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
    const dash = await call('GET', '/mastery/me?courseId=c-comnum', { as: STUDENT });
    assert.equal(dash.status, 200);
    assert.ok(dash.body.concepts.length > 0);
    const steps = await call('GET', '/path/me?courseId=c-comnum', { as: STUDENT });
    assert.ok(Array.isArray(steps.body.steps));
    const heat = await call('GET', '/teacher/heatmap?courseId=c-comnum', { as: TEACHER });
    assert.equal(heat.status, 200);
    assert.ok(heat.body.students.some((s) => s.id === 'u-amira'));
  });
});

describe('cours et droits d’accès', () => {
  test('catalogue : les cours publiés, avec l’inscription de l’étudiant', async () => {
    const { status, body } = await call('GET', '/courses', { as: STUDENT });
    assert.equal(status, 200);
    const comnum = body.courses.find((c) => c.id === 'c-comnum');
    assert.equal(comnum.enrolled, true);
    assert.equal(comnum.canEdit, false);
    assert.ok(body.courses.some((c) => c.id === 'c-reseaux' && !c.enrolled));
  });

  test('un étudiant non inscrit voit le cours et ses leçons, mais pas ses quiz (403)', async () => {
    assert.equal((await call('GET', '/courses/c-reseaux', { as: STUDENT })).status, 200);
    assert.equal((await call('GET', '/concepts/ipv4/lesson', { as: STUDENT })).status, 200);
    assert.equal((await call('GET', '/quiz/ipv4', { as: STUDENT })).status, 403);
  });

  test('un enseignant ne modifie pas le cours d’une collègue (403)', async () => {
    const put = await call('PUT', '/concepts/ipv4/lesson', {
      as: TEACHER,
      body: { intro: 'Tentative de modification.', sections: [{ heading: 'X', body: 'Contenu modifié.' }] },
    });
    assert.equal(put.status, 403);
    assert.equal((await call('GET', '/teacher/heatmap?courseId=c-reseaux', { as: TEACHER })).status, 403);
  });

  test('un enseignant crée un cours (brouillon invisible des étudiants), un chapitre et sa leçon', async () => {
    const created = await call('POST', '/courses', {
      as: TEACHER,
      body: { title: 'Théorie de l’information', code: 'th-info', description: 'Entropie, codage de source et codes correcteurs.' },
    });
    assert.equal(created.status, 201);
    const id = created.body.course.id;
    assert.equal(created.body.course.code, 'TH-INFO');
    assert.equal((await call('GET', `/courses/${id}`, { as: STUDENT })).status, 404); // non publié : invisible

    const chapter = await call('POST', `/courses/${id}/concepts`, {
      as: TEACHER,
      body: { title: 'Entropie', short: 'Entropie', summary: 'La quantité moyenne d’information d’une source.' },
    });
    assert.equal(chapter.status, 201);
    const lesson = await call('PUT', `/concepts/${chapter.body.concept.id}/lesson`, {
      as: TEACHER,
      body: {
        intro: 'L’entropie mesure l’incertitude d’une source.',
        sections: [{ heading: 'Définition', body: 'H = −Σ p·log2(p), en bits par symbole.' }],
        formulas: [{ label: 'Entropie', expression: 'H = −Σ p·log2(p)' }],
      },
    });
    assert.equal(lesson.status, 200);
    assert.equal((await call('POST', '/courses', { as: STUDENT, body: {} })).status, 403);
    const dup = await call('POST', '/courses', {
      as: TEACHER,
      body: { title: 'Doublon de code', code: 'TH-INFO', description: 'Le même code qu’un autre cours.' },
    });
    assert.equal(dup.status, 409);
  });

  test('un prérequis qui crée une boucle est refusé (400)', async () => {
    const { status, body } = await call('PUT', '/concepts/signals', {
      as: TEACHER,
      body: { title: 'Signaux et spectre', short: 'Signaux', summary: 'Représentations temporelle et fréquentielle.', prerequisites: ['capacity'] },
    });
    assert.equal(status, 400);
    assert.match(body.fields.prerequisites, /boucle/);
  });
});

describe('types de questions', () => {
  test('le quiz ne révèle aucune réponse, quel que soit le type', async () => {
    const { body } = await call('GET', '/quiz/nyquist', { as: STUDENT });
    const text = JSON.stringify(body.questions);
    for (const secret of ['correctIndex', 'correctIndexes', '"answer"', 'explanation']) assert.ok(!text.includes(secret), secret);
    assert.ok(new Set(body.questions.map((q) => q.type)).size >= 3);
  });

  test('numérique : juste dans la tolérance de 2 %, faux au-delà', async () => {
    const ok = await call('POST', '/quiz/answer', { as: STUDENT, body: { questionId: 'q-nyquist-4', response: { value: 8100 } } });
    assert.equal(ok.body.isCorrect, true);
    const ko = await call('POST', '/quiz/answer', { as: STUDENT, body: { questionId: 'q-nyquist-4', response: { value: 9000 } } });
    assert.equal(ko.body.isCorrect, false);
    assert.equal(ko.body.answer.answer, 8000);
  });

  test('plusieurs réponses : score partiel, et cocher tout ne rapporte rien', async () => {
    const half = await call('POST', '/quiz/answer', { as: STUDENT, body: { questionId: 'q-signals-5', response: { choiceIndexes: [0] } } });
    assert.equal(half.body.score, 0.5);
    const all = await call('POST', '/quiz/answer', { as: STUDENT, body: { questionId: 'q-signals-5', response: { choiceIndexes: [0, 1, 2, 3] } } });
    assert.equal(all.body.score, 0);
  });

  test('remettre dans l’ordre : les étapes arrivent mélangées, l’ordre juste rapporte 1', async () => {
    const quiz = await call('GET', '/quiz/sampling', { as: STUDENT });
    const q = quiz.body.questions.find((x) => x.id === 'q-sampling-5');
    const truth = ['Filtrage anti-repliement', 'Échantillonnage', 'Quantification', 'Codage binaire'];
    assert.notDeepEqual(q.items, truth); // mélangées
    const order = truth.map((t) => q.items.indexOf(t)); // positions affichées, dans le bon ordre
    const res = await call('POST', '/quiz/answer', { as: STUDENT, body: { questionId: q.id, response: { order } } });
    assert.equal(res.body.score, 1);
  });

  test('exercice en plusieurs étapes : moyenne des parties ; réponse mal formée refusée (400)', async () => {
    const res = await call('POST', '/quiz/answer', {
      as: STUDENT,
      body: { questionId: 'q-capacity-6', response: { parts: [{ value: 4 }, { value: 15 }, { value: 3 }] } },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.score, 0.67);
    const bad = await call('POST', '/quiz/answer', { as: STUDENT, body: { questionId: 'q-capacity-6', response: { parts: [] } } });
    assert.equal(bad.status, 400);
  });

  test('un enseignant crée un exercice numérique ; une tolérance absurde est refusée', async () => {
    const base = {
      conceptId: 'capacity',
      type: 'numeric',
      difficulty: 2,
      text: 'B = 2 kHz et S/N = 3. Quelle est la capacité du canal ?',
      answer: 4000,
      unit: 'bit/s',
      explanation: 'C = 2000 × log2(4) = 4000 bit/s.',
    };
    assert.equal((await call('POST', '/teacher/questions', { as: TEACHER, body: base })).status, 201);
    const bad = await call('POST', '/teacher/questions', { as: TEACHER, body: { ...base, tolerance: 3 } });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.fields.tolerance);
    // Le chapitre d'une collègue : refusé.
    assert.equal((await call('POST', '/teacher/questions', { as: TEACHER, body: { ...base, conceptId: 'ipv4' } })).status, 403);
  });
});

describe('fonctions IA (fournisseur simulé)', () => {
  test('statut : activée', async () => {
    // search : recherche dans le cours par les mots (aucun modèle d'embeddings dans les tests)
    assert.deepEqual((await call('GET', '/ai/status', { as: STUDENT })).body, { enabled: true, search: 'lexical' });
  });

  test('tuteur : la leçon du chapitre est envoyée au modèle avec la question', async () => {
    const llm = container.llm;
    const { status, body } = await call('POST', '/ai/tutor', {
      as: STUDENT,
      body: { conceptId: 'nyquist', message: 'Pourquoi faut-il un filtre avant ?' },
    });
    assert.equal(status, 200);
    assert.equal(body.reply, 'Réponse simulée du tuteur.');
    const sent = llm.calls.at(-1).messages;
    assert.match(sent[0].content, /fe ≥ 2B/); // la formule de la leçon
    assert.equal(sent.at(-1).content, 'Pourquoi faut-il un filtre avant ?');
  });

  test('tuteur : réservé aux inscrits (403)', async () => {
    const res = await call('POST', '/ai/tutor', { as: STUDENT, body: { conceptId: 'ipv4', message: 'Bonjour ?' } });
    assert.equal(res.status, 403);
  });

  test('générateur : seuls les brouillons valides sont gardés', async () => {
    fakeReply = () =>
      JSON.stringify({
        questions: [
          { text: 'B = 4 kHz, S/N = 15. Capacité du canal ?', answer: 16000, unit: 'bit/s', explanation: 'C = 4000 × log2(16) = 16 000 bit/s.' },
          { text: 'Trop court', answer: 'pas un nombre' },
        ],
      });
    const { status, body } = await call('POST', '/ai/generate', {
      as: TEACHER,
      body: { conceptId: 'capacity', type: 'numeric', difficulty: 2, count: 2 },
    });
    assert.equal(status, 200);
    assert.equal(body.drafts.length, 1);
    assert.equal(body.rejected, 1);
    assert.equal(body.drafts[0].conceptId, 'capacity');
    assert.equal((await call('POST', '/ai/generate', { as: STUDENT, body: { conceptId: 'capacity' } })).status, 403);
  });

  test('analyse de classe : aucun nom d’étudiant n’est envoyé au fournisseur', async () => {
    fakeReply = () => JSON.stringify({ summary: 'La classe bloque sur Nyquist.', actions: [{ conceptId: 'nyquist', action: 'Reprendre le repliement.' }, { conceptId: 'inconnu', action: 'x' }] });
    const { status, body } = await call('POST', '/ai/insights', { as: TEACHER, body: { courseId: 'c-comnum' } });
    assert.equal(status, 200);
    assert.equal(body.actions.length, 1); // le chapitre inventé est écarté
    const sent = JSON.stringify(container.llm.calls.at(-1).messages);
    for (const name of ['Amira', 'Youssef', 'Yasmine']) assert.ok(!sent.includes(name), name);
  });

  test('bilan personnalisé : priorités limitées aux chapitres du cours', async () => {
    fakeReply = () => JSON.stringify({ summary: 'Bon début.', priorities: [{ conceptId: 'sampling', advice: 'Refais le quiz.' }] });
    const { body } = await call('POST', '/ai/feedback', { as: STUDENT, body: { courseId: 'c-comnum' } });
    assert.equal(body.priorities[0].title, 'Échantillonnage');
  });
});

describe('IA non configurée', () => {
  test('sans clé, les fonctions IA répondent 503 et le reste fonctionne', async () => {
    const file = path.join(os.tmpdir(), `fhemt-noai-${process.pid}.json`);
    const plain = await createContainer({ ...config, dbFile: file, aiProvider: 'none' });
    const srv = createApp(plain).listen(0);
    await once(srv, 'listening');
    const url = `http://127.0.0.1:${srv.address().port}/api`;
    try {
      const { token } = await (await fetch(`${url}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'amira@fhemt.tn', password: DEMO_PASSWORD }),
      })).json();
      const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
      assert.deepEqual(await (await fetch(`${url}/ai/status`, { headers: auth })).json(), { enabled: false, search: 'lexical' });
      const res = await fetch(`${url}/ai/tutor`, { method: 'POST', headers: auth, body: JSON.stringify({ conceptId: 'nyquist', message: 'Bonjour ?' }) });
      assert.equal(res.status, 503);
      assert.equal((await fetch(`${url}/quiz/nyquist`, { headers: auth })).status, 200);
    } finally {
      srv.close();
      fs.rmSync(file, { force: true });
    }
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
    const saved = (await container.repositories.contactMessages.findAll()).find((m) => m.id === body.id);
    assert.equal(saved.email, 'youssef@fhemt.tn');
    assert.equal(saved.userId, null); // envoyé sans être connecté
  });

  test('envoie le message par e-mail à l’équipe, « Répondre à » = la personne', async () => {
    email.sent.length = 0;
    const { body } = await call('POST', '/contact', { body: { ...valid, name: '<b>Ali</b>' } });
    assert.equal(email.sent.length, 1);
    const [sent] = email.sent;
    assert.equal(sent.to, 'equipe@fhemt.me');
    assert.equal(sent.replyTo, 'youssef@fhemt.tn');
    assert.match(sent.subject, /Suggestion/);
    assert.ok(sent.text.includes(valid.message) && sent.text.includes(body.id));
    assert.ok(sent.html.includes('&lt;b&gt;Ali&lt;/b&gt;')); // échappé dans la version HTML
    assert.ok(!sent.html.includes('<b>Ali</b>'));
  });

  test('si l’e-mail échoue, le message reste enregistré et la réponse est la même (201)', async () => {
    const logged = [];
    const original = console.error;
    console.error = (line) => logged.push(line);
    email.fail = true;
    try {
      const { status, body } = await call('POST', '/contact', { body: valid });
      assert.equal(status, 201);
      assert.ok((await container.repositories.contactMessages.findAll()).some((m) => m.id === body.id));
      assert.match(logged.join('\n'), /e-mail non envoyé/);
    } finally {
      email.fail = false;
      console.error = original;
    }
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
    const single = body.questions.filter((q) => q.type === 'single-choice');
    assert.ok(single.length && single.every((q) => Number.isInteger(q.correctIndex))); // avec les réponses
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

describe('GET /api/health (test de santé, avec la base)', () => {
  test('la base répond : 200', async () => {
    const res = await call('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.database, 'ok');
  });

  test('la base ne répond pas : 503 (l’hébergeur voit que le service est malade)', async () => {
    const database = { ...container.database, ping: () => Promise.reject(new Error('panne')) };
    const broken = createApp({ ...container, database }).listen(0);
    await once(broken, 'listening');
    try {
      const res = await fetch(`http://127.0.0.1:${broken.address().port}/api/health`);
      assert.equal(res.status, 503);
      assert.deepEqual({ ...(await res.json()), time: undefined }, { ok: false, service: 'fhemt-backend', database: 'indisponible', time: undefined });
    } finally {
      broken.close();
    }
  });
});

describe('sécurité : en-têtes (helmet) et CORS', () => {
  test('chaque réponse porte les en-têtes de sécurité', async () => {
    const { headers } = await call('GET', '/health');
    assert.match(headers.get('strict-transport-security'), /max-age=31536000; includeSubDomains/);
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('content-security-policy'), "default-src 'none';frame-ancestors 'none'");
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.equal(headers.get('referrer-policy'), 'no-referrer');
    assert.equal(headers.get('x-powered-by'), null);
  });

  test('CORS : seul le site autorisé peut lire les réponses ; jamais « * » en production', async () => {
    const prod = loadConfig({ NODE_ENV: 'production', FHEMT_TOKEN_SECRET: 'x'.repeat(32), APP_URL: 'https://fhemt.me/' });
    assert.deepEqual(prod.corsOrigins, ['https://fhemt.me']);
    const listed = loadConfig({ CORS_ORIGINS: 'https://fhemt.me, https://www.fhemt.me' });
    assert.deepEqual(listed.corsOrigins, ['https://fhemt.me', 'https://www.fhemt.me']);

    const strict = await createContainer({ ...config, corsOrigins: ['https://fhemt.me'] }, { llm: new FakeLlmClient(() => ''), email });
    const app = createApp(strict).listen(0);
    await once(app, 'listening');
    try {
      const url = `http://127.0.0.1:${app.address().port}/api/health`;
      const allowed = await fetch(url, { headers: { origin: 'https://fhemt.me' } });
      assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://fhemt.me');
      const other = await fetch(url, { headers: { origin: 'https://site-pirate.example' } });
      assert.equal(other.headers.get('access-control-allow-origin'), null);
    } finally {
      app.close();
    }
  });
});
