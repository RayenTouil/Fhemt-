// La base MongoDB : connexion, index, et données de démonstration au premier démarrage.
//
// Même comportement que le fichier JSON (repositories/json/JsonFileDatabase.js) :
//  - une base VIDE est remplie avec les fichiers seed (data/seed/*.json) ;
//  - une base existante reçoit seulement le NOUVEAU contenu des seeds (un nouveau cours, ses
//    leçons…) ; ce qui existe déjà n'est jamais modifié (règle de shared/seed-merge.js) ;
//  - reset() remet la base dans l'état des seeds (npm run reset, et les tests).
import mongoose from 'mongoose';
import { SEED_KEYS } from '../../../../shared/seed-merge.js';
import { COLLECTIONS, loadSeedFiles } from '../seed-files.js';
import { SCHEMAS } from './models.js';

export class MongoDatabase {
  #uri;
  #seedDir;
  #connection = null;
  #models = {};

  constructor({ uri, seedDir }) {
    this.#uri = uri;
    this.#seedDir = seedDir;
  }

  // Appelée une fois au démarrage.
  async open() {
    this.#connection = await mongoose.createConnection(this.#uri, { serverSelectionTimeoutMS: 10_000 }).asPromise();
    for (const name of COLLECTIONS) this.#models[name] = this.#connection.model(name, SCHEMAS[name], name);
    await Promise.all(Object.values(this.#models).map((model) => model.createIndexes()));

    const seed = await loadSeedFiles(this.#seedDir);
    const isEmpty = (await this.model('users').estimatedDocumentCount()) === 0 && (await this.model('courses').estimatedDocumentCount()) === 0;
    if (isEmpty) {
      await this.#insertSeed(seed);
      return { created: true };
    }
    return { created: false, added: await this.#addNewSeedContent(seed) };
  }

  /** @returns {import('mongoose').Model} le modèle d'une collection */
  model(name) {
    const model = this.#models[name];
    if (!model) throw new Error(`Collection inconnue ou base non ouverte : ${name}`);
    return model;
  }

  get name() {
    return this.#connection?.name ?? '';
  }

  // Vide toutes les collections, puis remet les données de démonstration.
  async reset() {
    for (const name of COLLECTIONS) await this.model(name).deleteMany({});
    await this.#insertSeed(await loadSeedFiles(this.#seedDir));
  }

  // Supprime toute la base (seulement pour les bases de test).
  async dropDatabase() {
    await this.#connection.dropDatabase();
  }

  async close() {
    await this.#connection?.close();
    this.#connection = null;
  }

  async #insertSeed(seed) {
    for (const name of COLLECTIONS) {
      const rows = name === 'chapters' ? numberChapters(seed.chapters ?? [], {}) : (seed[name] ?? []);
      if (rows.length) await this.model(name).insertMany(rows, { ordered: true });
    }
  }

  // Le contenu ajouté aux seeds depuis la création de la base (même règle que seed-merge.js).
  async #addNewSeedContent(seed) {
    const added = {};
    for (const [name, keyOf] of Object.entries(SEED_KEYS)) {
      const existing = await this.model(name).find({}, { _id: 0 }).lean();
      const known = new Set(existing.map(keyOf));
      let fresh = (seed[name] ?? []).filter((row) => !known.has(keyOf(row)));
      if (!fresh.length) continue;
      if (name === 'chapters') fresh = numberChapters(fresh, lastOrderByCourse(existing));
      await this.model(name).insertMany(fresh, { ordered: true });
      added[name] = fresh.length;
    }
    return added;
  }
}

// Donne à chaque chapitre son rang dans son cours (0, 1, 2…), à la suite des chapitres existants.
function numberChapters(chapters, lastOrder) {
  const next = { ...lastOrder };
  return chapters.map((c) => {
    next[c.courseId] = (next[c.courseId] ?? -1) + 1;
    return { ...c, order: next[c.courseId] };
  });
}

function lastOrderByCourse(chapters) {
  const last = {};
  for (const c of chapters) last[c.courseId] = Math.max(last[c.courseId] ?? -1, c.order ?? -1);
  return last;
}
