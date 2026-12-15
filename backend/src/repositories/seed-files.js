// Les données de démonstration (data/seed/*.json), lues de la même façon par les deux
// implémentations du stockage : le fichier JSON (repositories/json) et MongoDB
// (repositories/mongo).
import { promises as fs } from 'node:fs';
import path from 'node:path';

// Les collections de la base, dans l'ordre où on les présente.
export const COLLECTIONS = [
  'courses',
  'enrollments',
  'chapters',
  'lessons',
  'questions',
  'users',
  'credentials',
  'mastery',
  'messages',
  'answers',
  'conversations',
  'exams',
  'examAttempts',
];

// Collections créées vides, sans fichier seed (données produites par l'utilisation).
export const RUNTIME_ONLY = ['answers', 'conversations', 'examAttempts'];

/** @returns {Promise<Record<string, object[]>>} une liste d'enregistrements par collection */
export async function loadSeedFiles(seedDir) {
  const seed = Object.fromEntries(RUNTIME_ONLY.map((n) => [n, []]));
  for (const name of COLLECTIONS.filter((n) => !RUNTIME_ONLY.includes(n))) {
    seed[name] = JSON.parse(await fs.readFile(path.join(seedDir, `${name}.json`), 'utf8'));
  }
  return seed;
}
