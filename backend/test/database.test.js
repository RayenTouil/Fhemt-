// Tests du stockage JSON : migration d'une ancienne base, écritures simultanées, sécurité.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { UserRepository } from '../src/repositories/contracts.js';
import { JsonFileDatabase } from '../src/repositories/json/JsonFileDatabase.js';
import { createJsonRepositories } from '../src/repositories/json/repositories.js';
import { JsonUserRepository } from '../src/modules/users/user.json.js';

const { seedDir } = loadConfig({});
const tmpFile = (name) => path.join(os.tmpdir(), `fhemt-${name}-${process.pid}-${Date.now()}.json`);

async function openDb(file, initial) {
  if (initial) fs.writeFileSync(file, JSON.stringify(initial));
  const db = new JsonFileDatabase({ file, seedDir });
  await db.open();
  return { db, repos: createJsonRepositories(db) };
}

test('une ancienne base est complétée sans perdre ses données', async () => {
  const file = tmpFile('old');
  try {
    const { repos } = await openDb(file, {
      chapters: [],
      questions: [],
      users: [{ id: 'u-old', email: 'old@fhemt.tn', name: 'Ancien', role: 'student' }],
      mastery: [],
      answers: [],
    });
    assert.equal((await repos.users.findById('u-old')).name, 'Ancien'); // données gardées
    assert.deepEqual(await repos.messages.findAll(), []); // nouvelle collection ajoutée
    await repos.messages.create({ name: 'Test', email: 't@t.tn', subject: 'Autre', message: 'Bonjour à tous' });
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).messages.length, 1); // et enregistrée
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('une base d’avant le renommage (concepts, conceptId) passe à chapters sans rien perdre', async () => {
  const file = tmpFile('concepts');
  try {
    const { repos } = await openDb(file, {
      courses: [{ id: 'c-comnum', code: 'COM-NUM', title: 'Communications numériques', ownerId: 'u-teacher', published: true }],
      concepts: [{ id: 'signals', courseId: 'c-comnum', title: 'Titre modifié par l’enseignant', prerequisites: [] }],
      questions: [{ id: 'q-perso', conceptId: 'signals', type: 'single-choice', text: 'Ma question ?', choices: ['a', 'b'], correctIndex: 0 }],
      mastery: [{ userId: 'u-amira', conceptId: 'signals', level: 60 }],
    });
    assert.equal((await repos.chapters.findById('signals')).title, 'Titre modifié par l’enseignant'); // pas écrasé par le seed
    assert.equal((await repos.questions.findById('q-perso')).chapterId, 'signals');
    assert.ok((await repos.questions.findByChapter('signals')).some((q) => q.id === 'q-perso'));
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.concepts, undefined);
    assert.ok(saved.mastery.some((m) => m.chapterId === 'signals' && m.level === 60 && !('conceptId' in m)));
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('un fichier corrompu arrête le démarrage au lieu d’être effacé', async () => {
  const file = tmpFile('corrupt');
  fs.writeFileSync(file, '{ pas du json');
  try {
    await assert.rejects(new JsonFileDatabase({ file, seedDir }).open(), /pas un JSON valide/);
    assert.equal(fs.readFileSync(file, 'utf8'), '{ pas du json'); // intact
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('50 réponses simultanées sont toutes comptées (pas d’écriture perdue)', async () => {
  const file = tmpFile('race');
  try {
    const { repos } = await openDb(file);
    await Promise.all(
      Array.from({ length: 50 }, () => repos.mastery.update('u-x', 'sampling', (cur) => (cur ?? 0) + 1)),
    );
    assert.equal((await repos.mastery.levelsForUser('u-x')).sampling, 50);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).mastery.find((m) => m.userId === 'u-x').level, 50);
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('les repositories renvoient des copies : modifier un objet ne modifie pas la base', async () => {
  const file = tmpFile('copy');
  try {
    const { repos } = await openDb(file);
    const user = await repos.users.findById('u-amira');
    user.role = 'admin';
    assert.equal((await repos.users.findById('u-amira')).role, 'student');
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('un contrat est abstrait ; son implémentation JSON le respecte', () => {
  assert.throws(() => new UserRepository(), /abstraite/);
  assert.ok(new JsonUserRepository(null) instanceof UserRepository);
});
