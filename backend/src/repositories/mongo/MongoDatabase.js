// La connexion à MongoDB (Atlas en production), partagée par tous les repositories Mongo.
//
// - UNE seule connexion pour toute l'API : le pilote garde au plus 10 sockets ouverts
//   (maxPoolSize) et les réutilise d'une requête à l'autre. Ouverte au démarrage (open), fermée
//   proprement à l'arrêt du serveur (close).
// - L'identifiant de l'application (« u-amira », « c-comnum »…) sert de _id quand le document en
//   a un. Les repositories renvoient des objets SANS les champs internes (_id, _seq, _v).
// - _seq garde l'ORDRE d'insertion (l'ordre des chapitres d'un cours, des questions…), que
//   MongoDB ne garantit pas tout seul. Les seeds reçoivent 0, 1, 2… ; ce qui est créé ensuite,
//   un nombre tiré de l'heure, donc toujours plus grand.
import { MongoClient } from 'mongodb';

// Les index : unicité (un e-mail = un compte…) et recherches rapides. createIndex ne fait rien
// si l'index existe déjà : on peut donc l'appeler à chaque démarrage.
export const INDEXES = {
  users: [{ key: { email: 1 }, unique: true }, { key: { role: 1, _seq: 1 } }],
  credentials: [{ key: { userId: 1 }, unique: true }],
  courses: [{ key: { _seq: 1 } }],
  enrollments: [{ key: { userId: 1, courseId: 1 }, unique: true }, { key: { courseId: 1 } }],
  concepts: [{ key: { courseId: 1, _seq: 1 } }],
  lessons: [{ key: { conceptId: 1 }, unique: true }],
  questions: [{ key: { conceptId: 1, _seq: 1 } }],
  exams: [{ key: { courseId: 1, _seq: 1 } }],
  mastery: [{ key: { userId: 1, conceptId: 1 }, unique: true }],
  answers: [{ key: { userId: 1, at: -1 } }, { key: { conceptId: 1, at: -1 } }],
  conversations: [{ key: { userId: 1, threadKey: 1 }, unique: true }, { key: { courseId: 1 } }],
  examAttempts: [{ key: { userId: 1, examId: 1 } }, { key: { examId: 1 } }],
  contactMessages: [{ key: { createdAt: 1 } }],
  inboxThreads: [{ key: { participants: 1, lastMessageAt: -1 } }, { key: { pairKey: 1, courseId: 1 }, unique: true }],
  directMessages: [{ key: { threadId: 1, at: 1, _seq: 1 } }],
  // TTL : MongoDB supprime lui-même une demande dès que expiresAt est passée (à la minute près).
  passwordResets: [{ key: { tokenHash: 1 }, unique: true }, { key: { expiresAt: 1 }, expireAfterSeconds: 0 }, { key: { userId: 1 } }],
};

// Le client MongoDB de l'application. ignoreUndefined : un champ « undefined » n'est pas
// enregistré (comme JSON.stringify) ; maxPoolSize : au plus 10 sockets, réutilisés.
export function createMongoClient(uri, appName = 'fhemt-api') {
  return new MongoClient(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 10_000, ignoreUndefined: true, appName });
}

export class MongoDatabase {
  #client;
  #db = null;
  #name;
  #counter = 0;

  constructor({ uri, dbName = 'fhemt', client = null }) {
    if (!uri && !client) throw new Error('MongoDatabase : MONGODB_URI manquante.');
    this.#name = dbName;
    this.#client = client ?? createMongoClient(uri);
  }

  get name() {
    return this.#name;
  }

  // Appelée une fois au démarrage : ouvre la connexion et crée les index manquants.
  async open() {
    await this.#client.connect();
    this.#db = this.#client.db(this.#name);
    await this.ensureIndexes();
    const empty = (await this.collection('courses').estimatedDocumentCount()) === 0;
    return { created: false, empty };
  }

  async ensureIndexes() {
    for (const [name, specs] of Object.entries(INDEXES)) {
      for (const { key, ...options } of specs) await this.collection(name).createIndex(key, options);
    }
  }

  collection(name) {
    if (!this.#db) throw new Error('La base n’est pas ouverte : appelle open() d’abord.');
    return this.#db.collection(name);
  }

  // Test de santé (GET /api/health) : un aller-retour avec la base.
  async ping() {
    await this.#db.command({ ping: 1 });
    return true;
  }

  async close() {
    await this.#client.close();
  }

  // Le prochain numéro d'ordre (voir _seq plus haut) : l'heure en millisecondes × 1000 + un
  // compteur, donc croissant même pour deux insertions dans la même milliseconde.
  nextSeq() {
    this.#counter = (this.#counter + 1) % 1000;
    return Date.now() * 1000 + this.#counter;
  }
}

// Document MongoDB -> objet de l'application : _id redevient « id » (s'il vient de
// l'application), les champs internes disparaissent.
export function fromDoc(doc) {
  if (!doc) return null;
  const { _id, _seq, _v, ...rest } = doc;
  return typeof _id === 'string' ? { id: _id, ...rest } : rest;
}

// Objet de l'application -> document MongoDB (l'« id » devient _id).
export function toDoc(row, seq) {
  const { id, ...rest } = row;
  return id === undefined ? { ...rest, _seq: seq } : { _id: id, ...rest, _seq: seq };
}

// Vrai si l'erreur vient d'un index unique (« E11000 duplicate key »).
export const isDuplicateKey = (err) => err?.code === 11000;
