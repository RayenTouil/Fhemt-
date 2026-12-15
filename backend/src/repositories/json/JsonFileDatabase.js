// Le stockage du MVP : un fichier JSON gardé en mémoire et réécrit après chaque modification.
//
// Ce qui le rend sûr :
//  - ÉCRITURES EN FILE : chaque modification passe par transaction(), qui les exécute une à
//    une. Deux requêtes simultanées ne peuvent pas s'écraser.
//  - ÉCRITURE ATOMIQUE : on écrit un fichier temporaire puis on le renomme. Si le serveur
//    s'arrête au milieu, l'ancien fichier reste intact (jamais de JSON à moitié écrit).
//  - JAMAIS D'EFFACEMENT SILENCIEUX : seul un fichier ABSENT est recréé depuis les seeds. Un
//    fichier illisible arrête le démarrage au lieu d'être remplacé (et ses données perdues).
//
// Sa limite, assumée pour le MVP : les données vivent dans UN processus. Pour lancer
// plusieurs instances de l'API, il faut une vraie base partagée (MongoDB) : c'est le rôle
// des contrats de repositories/contracts.js.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { mergeNewSeed } from '../../../../shared/seed-merge.js';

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
// Les « concepts » s'appellent « chapters » depuis le MVP (décision D6) : une base créée avant
// garde les anciennes clés (concepts, conceptId, conceptIds…). On les renomme partout, avant
// toute autre mise à niveau. Renvoie true si quelque chose a changé.
export function renameLegacyKeys(node) {
  let changed = false;
  if (Array.isArray(node)) {
    for (const item of node) changed = renameLegacyKeys(item) || changed;
  } else if (node && typeof node === 'object') {
    for (const key of Object.keys(node)) {
      changed = renameLegacyKeys(node[key]) || changed;
      const renamed = key.replace(/concept/g, 'chapter').replace(/Concept/g, 'Chapter');
      if (renamed !== key && !(renamed in node)) {
        node[renamed] = node[key];
        delete node[key];
        changed = true;
      }
    }
  }
  return changed;
}

// Collections créées vides, sans fichier seed (données produites par l'utilisation).
const RUNTIME_ONLY = ['answers', 'conversations', 'examAttempts'];

export class JsonFileDatabase {
  #file;
  #seedDir;
  #data = null;
  #queue = Promise.resolve();
  #migrate;

  // `migrate(data)` : mise à niveau d'une base créée par une version plus ancienne ; renvoie
  // true si elle a modifié quelque chose (voir container.js).
  constructor({ file, seedDir, migrate = () => false }) {
    this.#file = file;
    this.#seedDir = seedDir;
    this.#migrate = migrate;
  }

  // Appelée une fois au démarrage : réutilise le fichier s'il existe, sinon le crée.
  async open() {
    let raw;
    try {
      raw = await fs.readFile(this.#file, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      this.#data = await this.#loadSeed();
      await this.#persist();
      return { created: true };
    }
    try {
      this.#data = JSON.parse(raw);
    } catch {
      throw new Error(`${this.#file} n'est pas un JSON valide. Corrige-le ou lance « npm run reset ».`);
    }
    const renamed = renameLegacyKeys(this.#data);
    // Une base créée par une version plus ancienne n'a pas toutes les collections
    // (« messages », « credentials »…) : on les ajoute sans toucher au reste.
    const seed = await this.#loadSeed();
    const missing = COLLECTIONS.filter((name) => !Array.isArray(this.#data[name]));
    for (const name of missing) this.#data[name] = seed[name];
    // Le contenu ajouté aux seeds depuis (un nouveau cours, ses leçons, son examen) est
    // ajouté lui aussi ; ce qui existe déjà n'est jamais modifié (shared/seed-merge.js).
    const added = mergeNewSeed(this.#data, seed);
    const migrated = this.#migrate(this.#data);
    if (renamed || missing.length || Object.keys(added).length || migrated) await this.#persist();
    return { created: false, migrated: missing, added };
  }

  // Remet la base dans l'état des fichiers seed (npm run reset, et les tests).
  reset() {
    return this.#enqueue(async () => {
      this.#data = await this.#loadSeed();
    });
  }

  // Lecture : une collection en mémoire. Les repositories en renvoient des copies.
  collection(name) {
    if (!this.#data) throw new Error('La base n’est pas ouverte : appelle open() d’abord.');
    return this.#data[name];
  }

  // Écriture : `mutate` modifie les données, puis le fichier est enregistré. Les appels sont
  // exécutés l'un après l'autre, dans l'ordre d'arrivée.
  transaction(mutate) {
    return this.#enqueue(() => mutate(this.#data));
  }

  #enqueue(work) {
    const run = this.#queue.then(async () => {
      const result = await work();
      await this.#persist();
      return result;
    });
    this.#queue = run.catch(() => {}); // une erreur ne bloque pas les écritures suivantes
    return run;
  }

  async #persist() {
    const tmp = `${this.#file}.${process.pid}.tmp`;
    await fs.mkdir(path.dirname(this.#file), { recursive: true });
    await fs.writeFile(tmp, JSON.stringify(this.#data, null, 2));
    await fs.rename(tmp, this.#file);
  }

  async #loadSeed() {
    const seed = Object.fromEntries(RUNTIME_ONLY.map((n) => [n, []]));
    for (const name of COLLECTIONS.filter((n) => !RUNTIME_ONLY.includes(n))) {
      seed[name] = JSON.parse(await fs.readFile(path.join(this.#seedDir, `${name}.json`), 'utf8'));
    }
    return seed;
  }
}
