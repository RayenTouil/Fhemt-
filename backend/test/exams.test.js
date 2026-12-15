// Les examens blancs, par l'API : l'examen se compose sans jamais voir les réponses, la copie
// est corrigée sur 20 (crédit partiel par partie), enregistrée, et fait évoluer la maîtrise.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createContainer } from '../src/container.js';
import { closeTestDatabase, testDatabase } from './helpers/database.js';
import { JsonFileDatabase } from '../src/repositories/json/JsonFileDatabase.js';
import { gradeExam, mentionOf, timing } from '../../shared/exam-rules.js';

const config = {
  ...loadConfig({}),
  dbFile: path.join(os.tmpdir(), `fhemt-exams-${process.pid}.json`),
  ...(await testDatabase('exams')),
};
let server, base, container;
const tokens = {};
const EXAM = 'x-tn-indp2-1';

const call = async (method, url, { as, body } = {}) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...(as ? { authorization: `Bearer ${tokens[as]}` } : {}) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

before(async () => {
  fs.rmSync(config.dbFile, { force: true });
  container = await createContainer(config);
  server = createApp(container).listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
  for (const [who, email] of [['amira', 'amira@fhemt.tn'], ['teacher', 'teacher@fhemt.tn'], ['leila', 'leila@fhemt.tn']]) {
    tokens[who] = (await call('POST', '/auth/login', { body: { email, password: 'fhemt-demo' } })).body.token;
  }
});
after(async () => {
  server.close();
  await closeTestDatabase(container);
  fs.rmSync(config.dbFile, { force: true });
});

describe('examens blancs (API)', () => {
  test('la liste du cours : durée, barème par partie, aucune copie au départ', async () => {
    const { status, body } = await call('GET', '/exams?courseId=c-tn-indp2', { as: 'amira' });
    assert.equal(status, 200);
    const exam = body.exams.find((x) => x.id === EXAM);
    assert.equal(exam.durationMinutes, 90);
    assert.equal(exam.total, 20);
    assert.deepEqual(exam.sections.map((s) => s.points), [4, 6, 4, 6]);
    assert.equal(exam.attempts, 0);
    assert.equal(exam.best, null);
  });

  test('l’examen à composer ne contient ni réponse, ni corrigé, ni indice', async () => {
    const { status, body } = await call('GET', `/exams/${EXAM}`, { as: 'amira' });
    assert.equal(status, 200);
    const text = JSON.stringify(body.exam);
    for (const field of ['"correctIndex"', '"correctIndexes"', '"answer"', '"explanation"', '"hints"', '"calcul"']) assert.ok(!text.includes(field), field);
    assert.equal(body.exam.sections[1].items[0].question.type, 'numeric');
  });

  test('une copie est corrigée sur 20, par partie et par chapitre ; la maîtrise évolue', async () => {
    const exam = (await call('GET', `/exams/${EXAM}`, { as: 'amira' })).body.exam;
    const items = exam.sections.flatMap((s) => s.items);
    // Les 8 questions de cours justes (vrai/faux), et le seuil optimal de l'exercice 1.
    const truth = { 'x-tn-1-c1': 1, 'x-tn-1-c2': 1, 'x-tn-1-c3': 0, 'x-tn-1-c4': 0, 'x-tn-1-c5': 1, 'x-tn-1-c6': 0, 'x-tn-1-c7': 0, 'x-tn-1-c8': 0 };
    const responses = Object.fromEntries(Object.entries(truth).map(([id, choiceIndex]) => [id, { choiceIndex }]));
    responses['x-tn-1-e1a'] = { value: -0.173 };
    responses['x-tn-1-e2a'] = { value: 5000 }; // faux
    responses['x-ailleurs'] = { value: 1 }; // item d'un autre examen : ignoré
    const startedAt = new Date(Date.now() - 30 * 60000).toISOString();
    const { status, body } = await call('POST', `/exams/${EXAM}/submit`, { as: 'amira', body: { responses, startedAt } });
    assert.equal(status, 200);
    assert.equal(body.total, 20);
    assert.equal(body.score, 5.5); // 8 × 0,5 + 1,5
    assert.equal(body.mention, 'Insuffisant');
    assert.deepEqual(body.sections.map((s) => s.earned), [4, 1.5, 0, 0]);
    assert.equal(body.minutes, 30);
    assert.equal(body.late, false);
    assert.equal(body.items.length, items.length);
    const e2a = body.items.find((i) => i.id === 'x-tn-1-e2a');
    assert.equal(e2a.earned, 0);
    assert.equal(e2a.answer.answer, 6400); // le corrigé arrive après la copie
    assert.match(e2a.explanation, /Rmax/);
    // Maîtrise : une mise à jour par chapitre interrogé.
    assert.ok(body.mastery['tn-chaine']);
    assert.ok(body.mastery['tn-codes'].after > 0);
    const list = (await call('GET', '/exams?courseId=c-tn-indp2', { as: 'amira' })).body.exams.find((x) => x.id === EXAM);
    assert.equal(list.attempts, 1);
    assert.equal(list.best, 5.5);
  });

  test('l’accès suit celui des quiz : inscrit ou enseignant du cours ; sinon 403, examen inconnu 404', async () => {
    assert.equal((await call('GET', `/exams/${EXAM}`, { as: 'teacher' })).status, 200);
    assert.equal((await call('GET', `/exams/${EXAM}`, { as: 'leila' })).status, 403);
    assert.equal((await call('POST', `/exams/${EXAM}/submit`, { as: 'leila', body: { responses: {} } })).status, 403);
    assert.equal((await call('GET', '/exams/x-inconnu', { as: 'amira' })).status, 404);
    assert.equal((await call('GET', `/exams/${EXAM}`)).status, 401);
  });
});

describe('règles des examens (shared/exam-rules.js)', () => {
  const exam = {
    id: 'x',
    courseId: 'c',
    title: 'Test',
    durationMinutes: 60,
    sections: [
      {
        title: 'Exercice',
        items: [
          {
            id: 'mp',
            points: 4,
            chapterId: 'k',
            question: {
              type: 'multi-part',
              text: 'Un exercice en deux parties.',
              explanation: 'Corrigé détaillé.',
              parts: [
                { type: 'numeric', text: 'a) Première valeur.', answer: 10, tolerance: 0.01 },
                { type: 'single-choice', text: 'b) Le bon choix ?', choices: ['A', 'B'], correctIndex: 1 },
              ],
            },
          },
          { id: 'n', points: 16, chapterId: 'k', question: { type: 'numeric', text: 'Une valeur seule.', answer: 2, tolerance: 0.01, explanation: 'Corrigé.' } },
        ],
      },
    ],
  };

  test('exercice en plusieurs étapes : une partie blanche ne fait pas perdre les autres', () => {
    const result = gradeExam(exam, { mp: { parts: [{ value: 10 }, {}] } });
    assert.equal(result.items[0].earned, 2); // a) juste, b) blanche : la moitié des 4 points
    assert.equal(result.items[0].answered, true);
    assert.equal(result.score, 2);
  });

  test('mentions et retard', () => {
    assert.deepEqual([16, 14, 12, 10, 9.75].map(mentionOf), ['Très bien', 'Bien', 'Assez bien', 'Passable', 'Insuffisant']);
    const start = new Date('2026-12-12T08:00:00Z');
    assert.deepEqual(timing(exam, start.toISOString(), new Date('2026-12-12T09:05:00Z')), { minutes: 65, late: true });
    assert.deepEqual(timing(exam, 'pas une date'), { minutes: null, late: false });
  });
});

test('une base existante reçoit le nouveau contenu des seeds, sans perdre le sien', async () => {
  const file = path.join(os.tmpdir(), `fhemt-merge-${process.pid}.json`);
  fs.rmSync(file, { force: true });
  const db = new JsonFileDatabase({ file, seedDir: loadConfig({}).seedDir });
  await db.open();
  // Simule une base créée AVANT les cours réels, puis modifiée par un enseignant.
  await db.transaction((d) => {
    d.courses = d.courses.filter((c) => c.id !== 'c-tn-indp2');
    d.chapters = d.chapters.filter((c) => c.courseId !== 'c-tn-indp2');
    d.exams = [];
    d.lessons.find((l) => l.chapterId === 'nyquist').intro = 'Leçon réécrite par l’enseignant.';
  });
  const reopened = new JsonFileDatabase({ file, seedDir: loadConfig({}).seedDir });
  const { added } = await reopened.open();
  assert.ok(added.courses >= 1 && added.chapters >= 6 && added.exams >= 1);
  assert.ok(reopened.collection('courses').some((c) => c.id === 'c-tn-indp2'));
  assert.equal(reopened.collection('lessons').find((l) => l.chapterId === 'nyquist').intro, 'Leçon réécrite par l’enseignant.');
  fs.rmSync(file, { force: true });
});
