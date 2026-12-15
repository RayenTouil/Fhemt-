// Les cours réels (data/packs/*.json) : chaque pack est complet et juste, et les seeds sont à
// jour. Ce test échoue si une réponse numérique ne correspond pas à son calcul, si un chapitre
// n'a pas sa leçon ou pas d'exercice « niveau examen », si un barème ne fait pas 20 points, ou
// si l'on a oublié `npm run seed:build` après avoir modifié un pack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPack, checkUnique, composeSeed } from '../src/content/packs.js';
import { gradeExam, publicExam } from '../../shared/exam-rules.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const packsDir = path.join(root, 'backend', 'data', 'packs');
const seedDir = path.join(root, 'backend', 'data', 'seed');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const files = fs.existsSync(packsDir) ? fs.readdirSync(packsDir).filter((f) => f.endsWith('.json')).sort() : [];
const packs = files.map((f) => read(path.join(packsDir, f)));
const CONTENT = ['courses', 'chapters', 'lessons', 'questions', 'exams', 'enrollments'];
const seed = Object.fromEntries(CONTENT.map((n) => [n, read(path.join(seedDir, `${n}.json`))]));

for (const [i, pack] of packs.entries()) {
  test(`pack ${files[i]} : complet, valide, réponses recalculées`, () => {
    assert.deepEqual(checkPack(pack, files[i]), []);
  });
}

test('packs : identifiants uniques (entre eux et avec la démo)', () => {
  assert.deepEqual(checkUnique(packs, seed), []);
});

test('seeds : à jour avec les packs (sinon : npm run seed:build)', () => {
  const rebuilt = composeSeed(seed, packs);
  for (const name of CONTENT) assert.deepEqual(rebuilt[name], seed[name], `${name}.json n'est pas à jour`);
});

test('examens des packs : la forme publique ne contient aucune réponse, une copie blanche vaut 0', () => {
  for (const exam of seed.exams) {
    const pub = JSON.stringify(publicExam(exam));
    for (const field of ['"correctIndex"', '"correctIndexes"', '"answer"', '"explanation"', '"hints"']) {
      assert.ok(!pub.includes(field), `${exam.id} : ${field} visible pendant l'examen`);
    }
    const blank = gradeExam(exam, {});
    assert.equal(blank.score, 0);
    assert.equal(blank.total, 20);
  }
});
