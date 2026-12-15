// Le CONTRAT des repositories, vérifié sur les DEUX implémentations : le fichier JSON et
// MongoDB. Les services ne dépendent que de ce contrat : si ces tests passent pour les deux,
// l'API se comporte pareil quelle que soit la base.
//
// 1. Mêmes lectures : après le seed, chaque méthode de lecture renvoie exactement les mêmes
//    objets dans les deux bases (10 cours, 58 chapitres, 353 questions…).
// 2. Même comportement : écritures, ordre, cas limites et accès simultanés.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/container.js';
import { stopTestMongo, testDatabaseUri } from './helpers/mongo.js';

const { seedDir } = loadConfig({});
const opened = [];

async function openJson() {
  const dbFile = path.join(os.tmpdir(), `fhemt-contract-${process.pid}-${opened.length}.json`);
  fs.rmSync(dbFile, { force: true });
  const store = await openDatabase({ mongoUri: '', dbFile, seedDir });
  opened.push(() => fs.rmSync(dbFile, { force: true }));
  return store;
}

async function openMongo() {
  const store = await openDatabase({ mongoUri: await testDatabaseUri('contract'), seedDir });
  opened.push(async () => {
    await store.db.dropDatabase();
    await store.db.close();
  });
  return store;
}

after(async () => {
  for (const close of opened) await close();
  await stopTestMongo();
});

describe('mêmes lectures dans les deux bases après le seed', () => {
  let json;
  let mongo;
  before(async () => {
    json = (await openJson()).repositories;
    mongo = (await openMongo()).repositories;
  });

  // Appelle la même méthode sur les deux bases et compare les résultats.
  const same = async (label, read) => assert.deepEqual(await read(mongo), await read(json), label);

  test('cours, inscriptions, comptes, empreintes', async () => {
    await same('courses.findAll', (r) => r.courses.findAll());
    await same('courses.findByCode', (r) => r.courses.findByCode('com-num'));
    const users = [...(await json.users.findByRole('student')), ...(await json.users.findByRole('teacher'))];
    for (const role of ['student', 'teacher', 'admin']) await same(`users.findByRole ${role}`, (r) => r.users.findByRole(role));
    for (const u of users) {
      await same(`users.findByEmail ${u.email}`, (r) => r.users.findByEmail(u.email.toUpperCase()));
      await same(`enrollments.courseIdsForUser ${u.id}`, (r) => r.enrollments.courseIdsForUser(u.id));
      await same(`credentials ${u.id}`, (r) => r.credentials.findHashByUserId(u.id));
    }
    await same('mastery.levelsForUsers', (r) => r.mastery.levelsForUsers(users.map((u) => u.id)));
  });

  test('chapitres, leçons, questions, examens de chaque cours', async () => {
    for (const course of await json.courses.findAll()) {
      await same(`chapters ${course.id}`, (r) => r.chapters.findByCourse(course.id));
      await same(`enrollments.userIdsForCourse ${course.id}`, (r) => r.enrollments.userIdsForCourse(course.id));
      await same(`exams ${course.id}`, (r) => r.exams.findByCourse(course.id));
      const ids = (await json.chapters.findByCourse(course.id)).map((c) => c.id);
      await same(`lessons.chapterIdsWithLesson ${course.id}`, (r) => r.lessons.chapterIdsWithLesson(ids));
      await same(`questions.countByChapter ${course.id}`, (r) => r.questions.countByChapter(ids));
      for (const id of ids) {
        await same(`chapters.findById ${id}`, (r) => r.chapters.findById(id));
        await same(`lessons ${id}`, (r) => r.lessons.findByChapter(id));
        await same(`questions ${id}`, (r) => r.questions.findByChapter(id));
      }
    }
  });
});

// Le même comportement, vérifié sur chaque implémentation.
for (const [name, open] of [
  ['JSON', openJson],
  ['MongoDB', openMongo],
]) {
  describe(`contrat des repositories : ${name}`, () => {
    let r;
    before(async () => {
      r = (await open()).repositories;
    });

    test('comptes : e-mail sans casse, préférences complétées', async () => {
      const user = await r.users.create({ email: 'Nouveau@Fhemt.tn', name: 'Nouveau', role: 'student' });
      assert.equal(user.email, 'nouveau@fhemt.tn');
      assert.deepEqual(await r.users.findByEmail('NOUVEAU@fhemt.tn'), user);
      await r.users.update(user.id, { preferences: { ui: 'fiche' } });
      const updated = await r.users.update(user.id, { name: 'Renommé', preferences: { reduceMotion: true } });
      assert.equal(updated.name, 'Renommé');
      assert.deepEqual(updated.preferences, { ui: 'fiche', reduceMotion: true });
      assert.equal(await r.users.update('u-inconnu', { name: 'x' }), null);
      await r.credentials.save(user.id, 'empreinte-1');
      await r.credentials.save(user.id, 'empreinte-2');
      assert.equal(await r.credentials.findHashByUserId(user.id), 'empreinte-2');
    });

    test('inscription : une seule, même avec 5 clics simultanés', async () => {
      await Promise.all(Array.from({ length: 5 }, () => r.enrollments.enroll('u-x', 'c-reseaux')));
      assert.equal((await r.enrollments.userIdsForCourse('c-reseaux')).filter((id) => id === 'u-x').length, 1);
      assert.equal(await r.enrollments.isEnrolled('u-x', 'c-reseaux'), true);
      assert.equal(await r.enrollments.isEnrolled('u-x', 'c-comnum'), false);
    });

    test('cours et chapitres : création, ordre, modification', async () => {
      const course = await r.courses.create({ code: 'TST-1', title: 'Test', ownerId: 'u-teacher', published: false });
      assert.deepEqual(await r.courses.findByCode('tst-1'), course);
      assert.equal((await r.courses.update(course.id, { published: true })).published, true);
      const a = await r.chapters.create({ courseId: course.id, title: 'A', prerequisites: [] });
      const b = await r.chapters.create({ courseId: course.id, title: 'B', prerequisites: [a.id] });
      assert.deepEqual((await r.chapters.findByCourse(course.id)).map((c) => c.title), ['A', 'B']);
      assert.equal((await r.chapters.update(b.id, { title: 'B2' })).title, 'B2');
      assert.deepEqual((await r.chapters.findByCourse(course.id)).map((c) => c.title), ['A', 'B2']); // ordre gardé
      assert.equal(await r.chapters.update('k-inconnu', { title: 'x' }), null);
    });

    test('leçons : créer puis remplacer', async () => {
      await r.lessons.save('k-lecon', { intro: 'v1', sections: [] });
      const saved = await r.lessons.save('k-lecon', { intro: 'v2', sections: [{ heading: 'S', body: 'Texte' }] });
      assert.deepEqual(await r.lessons.findByChapter('k-lecon'), saved);
      assert.equal(saved.intro, 'v2');
    });

    test('questions : création, modification, comptage', async () => {
      const q = await r.questions.create({ chapterId: 'k-q', type: 'single-choice', text: 'Q ?', choices: ['a', 'b'], correctIndex: 1 });
      assert.match(q.id, /^q-k-q-/);
      assert.equal((await r.questions.update(q.id, { text: 'Q2 ?' })).text, 'Q2 ?');
      assert.deepEqual(await r.questions.countByChapter(['k-q', 'k-vide']), { 'k-q': 1 });
      assert.equal(await r.questions.update('q-inconnue', { text: 'x' }), null);
    });

    test('maîtrise : 50 mises à jour simultanées sont toutes comptées', async () => {
      await Promise.all(Array.from({ length: 50 }, () => r.mastery.update('u-m', 'k-m', (lvl) => (lvl ?? 0) + 1)));
      assert.deepEqual(await r.mastery.levelsForUser('u-m'), { 'k-m': 50 });
      const { before, after } = await r.mastery.update('u-m', 'k-m', (lvl) => lvl - 10);
      assert.deepEqual({ before, after }, { before: 50, after: 40 });
    });

    test('réponses : les plus récentes d’abord, filtrées et limitées', async () => {
      for (let i = 1; i <= 4; i++) await r.answers.record({ userId: i % 2 ? 'u-a' : 'u-b', chapterId: 'k-r', questionId: `q${i}`, score: 1 });
      assert.deepEqual((await r.answers.findRecent({ chapterIds: ['k-r'] })).map((a) => a.questionId), ['q4', 'q3', 'q2', 'q1']);
      assert.deepEqual((await r.answers.findRecent({ userId: 'u-a', chapterIds: ['k-r'] })).map((a) => a.questionId), ['q3', 'q1']);
      assert.equal((await r.answers.findRecent({ chapterIds: ['k-r'], limit: 2 })).length, 2);
    });

    test('conversations : ajout, seulement les derniers messages, note, suppression', async () => {
      const ctx = { courseId: 'c-comnum', chapterId: 'k-c' };
      await r.conversations.append('u-c', 'k:k-c', ctx, [{ role: 'user', content: '1' }], 3);
      const conv = await r.conversations.append('u-c', 'k:k-c', ctx, ['2', '3', '4'].map((content) => ({ role: 'assistant', content })), 3);
      assert.deepEqual(conv.messages.map((m) => m.content), ['2', '3', '4']);
      const last = conv.messages.at(-1);
      assert.equal(await r.conversations.rate('u-c', 'k:k-c', last.id, 'up'), true);
      assert.equal((await r.conversations.find('u-c', 'k:k-c')).messages.at(-1).rating, 'up');
      assert.equal(await r.conversations.rate('u-c', 'k:k-c', last.id, null), true);
      assert.equal('rating' in (await r.conversations.find('u-c', 'k:k-c')).messages.at(-1), false);
      assert.equal(await r.conversations.rate('u-c', 'k:k-c', 'msg-inconnu', 'up'), false);
      assert.equal((await r.conversations.findByCourse('c-comnum')).length, 1);
      assert.equal(await r.conversations.remove('u-c', 'k:k-c'), true);
      assert.equal(await r.conversations.remove('u-c', 'k:k-c'), false);
    });

    test('copies d’examen et messages de contact', async () => {
      await r.examAttempts.record({ userId: 'u-e', examId: 'x-1', submittedAt: '2026-12-01T10:00:00.000Z', score: 12 });
      await r.examAttempts.record({ userId: 'u-e', examId: 'x-1', submittedAt: '2026-12-02T10:00:00.000Z', score: 15 });
      assert.deepEqual((await r.examAttempts.findByUserAndExam('u-e', 'x-1')).map((a) => a.score), [15, 12]);
      assert.equal((await r.examAttempts.findByExam('x-1')).length, 2);
      const before = (await r.messages.findAll()).length;
      const m = await r.messages.create({ name: 'A', email: 'a@b.tn', subject: 'Autre', message: 'Bonjour à vous' });
      assert.deepEqual((await r.messages.findAll()).at(-1), m);
      assert.equal((await r.messages.findAll()).length, before + 1);
    });
  });
}

describe('MongoDB : démarrage sur une base existante', () => {
  test('le nouveau contenu des seeds est ajouté, celui de l’enseignant est gardé', async () => {
    const uri = await testDatabaseUri('merge');
    const first = await openDatabase({ mongoUri: uri, seedDir });
    assert.equal(first.opened.created, true);
    // Simule une base créée AVANT le cours TN-INDP2, puis modifiée par un enseignant.
    await first.db.model('courses').deleteOne({ id: 'c-tn-indp2' });
    await first.db.model('chapters').deleteMany({ courseId: 'c-tn-indp2' });
    await first.db.model('exams').deleteMany({ courseId: 'c-tn-indp2' });
    await first.db.model('lessons').updateOne({ chapterId: 'nyquist' }, { $set: { intro: 'Leçon réécrite par l’enseignant.' } });
    await first.db.close();

    const again = await openDatabase({ mongoUri: uri, seedDir });
    try {
      assert.equal(again.opened.created, false);
      assert.ok(again.opened.added.courses === 1 && again.opened.added.chapters === 6 && again.opened.added.exams === 1);
      assert.equal((await again.repositories.chapters.findByCourse('c-tn-indp2')).length, 6);
      assert.equal((await again.repositories.lessons.findByChapter('nyquist')).intro, 'Leçon réécrite par l’enseignant.');
      await again.db.reset(); // npm run reset : tout revient aux seeds
      assert.notEqual((await again.repositories.lessons.findByChapter('nyquist')).intro, 'Leçon réécrite par l’enseignant.');
    } finally {
      await again.db.dropDatabase();
      await again.db.close();
    }
  });
});
