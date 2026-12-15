// L'import des fichiers seed dans MongoDB (npm run db:seed, et les tests MongoDB).
//
// Mêmes règles que shared/seed-merge.js : un enregistrement des seeds dont la clé est absente
// est ajouté ; un enregistrement présent n'est JAMAIS modifié (une leçon réécrite par un
// enseignant reste la sienne). Relancer l'import ne crée donc aucun doublon.
//
// Production (par défaut) : le CONTENU seulement (cours, chapitres, leçons, exercices, examens)
// et deux comptes, admin et enseignant, dont les mots de passe viennent de backend/.env. Aucun
// compte de démonstration : leurs mots de passe sont publics.
// Démonstration (demo: true, base locale ou de test seulement) : tout, comme le fichier JSON.
import { SEED_KEYS } from '../../../../shared/seed-merge.js';
import { hasErrors, validateRegistration } from '../../../../shared/validation.js';
import { now } from '../common.js';
import { fromDoc, INDEXES, toDoc } from './MongoDatabase.js';

const CONTENT = ['courses', 'concepts', 'lessons', 'questions', 'exams'];
const DEMO_DATA = ['users', 'credentials', 'enrollments', 'mastery'];

// L'enseignant de production garde l'identifiant de l'enseignant des seeds : les cours lui
// appartiennent déjà. Un cours d'un AUTRE enseignant de démonstration lui est rattaché aussi.
export const PRODUCTION_ACCOUNTS = [
  { key: 'admin', id: 'u-admin', role: 'admin', name: 'Administration Fhemt ?', env: 'SEED_ADMIN' },
  { key: 'teacher', id: 'u-teacher', role: 'teacher', name: 'Équipe pédagogique Fhemt ?', env: 'SEED_TEACHER' },
];

/**
 * @param {import('./MongoDatabase.js').MongoDatabase} db une base OUVERTE
 * @param {Record<string, object[]>} seed les fichiers seed (loadSeed)
 * @param {{ demo?: boolean, accounts?: object, hasher?: { hash(p: string): Promise<string> } }} options
 * @returns {Promise<{ added: Record<string, number>, accounts: string[] }>}
 */
export async function importSeed(db, seed, { demo = false, accounts = {}, hasher = null } = {}) {
  // Les comptes à créer sont vérifiés AVANT toute écriture : une variable manquante n'importe rien.
  const pending = demo ? [] : await accountsToCreate(db, accounts);
  const added = {};
  const owners = new Set(PRODUCTION_ACCOUNTS.map((a) => a.id));
  for (const name of demo ? [...CONTENT, ...DEMO_DATA] : CONTENT) {
    let rows = seed[name] ?? [];
    if (!demo && name === 'courses') {
      rows = rows.map((c) => (owners.has(c.ownerId) ? c : { ...c, ownerId: 'u-teacher' }));
    }
    const count = await insertMissing(db, name, rows);
    if (count) added[name] = count;
  }
  const created = [];
  for (const { account, value } of pending) {
    await db.collection('users').insertOne(
      toDoc({ id: account.id, email: value.email, name: account.name, role: account.role, createdAt: now() }, db.nextSeq()),
    );
    await db.collection('credentials').insertOne({ userId: account.id, passwordHash: await hasher.hash(value.password), updatedAt: now() });
    created.push(`${account.role} (${account.id})`);
  }
  return { added, accounts: created };
}

// Ajoute les enregistrements dont la clé (SEED_KEYS) n'est pas encore dans la base. Une
// collection sans clé (la maîtrise des étudiants de démonstration) n'est remplie que si elle est vide.
async function insertMissing(db, name, rows) {
  if (!rows.length) return 0;
  const col = db.collection(name);
  const keyOf = SEED_KEYS[name];
  let fresh;
  if (keyOf) {
    const existing = await col.find({}, { projection: { _id: 1, userId: 1, courseId: 1, conceptId: 1 } }).toArray();
    const known = new Set(existing.map((doc) => keyOf(fromDoc(doc))));
    fresh = rows.filter((row) => !known.has(keyOf(row)));
  } else {
    fresh = (await col.estimatedDocumentCount()) === 0 ? rows : [];
  }
  if (!fresh.length) return 0;
  // _seq = la place dans le fichier seed : l'ordre des chapitres et des questions est gardé.
  await col.insertMany(fresh.map((row) => toDoc(structuredClone(row), rows.indexOf(row))));
  return fresh.length;
}

// Les comptes de production absents de la base, avec leur e-mail et leur mot de passe vérifiés.
async function accountsToCreate(db, accounts) {
  const pending = [];
  const users = db.collection('users');
  for (const account of PRODUCTION_ACCOUNTS) {
    const { email = '', password = '' } = accounts[account.key] ?? {};
    if (await users.findOne({ $or: [{ _id: account.id }, ...(email ? [{ email: email.toLowerCase() }] : [])] })) {
      continue; // le compte existe déjà : son mot de passe et son profil ne sont jamais écrasés
    }
    if (!email || !password) {
      throw new Error(`${account.env}_EMAIL et ${account.env}_PASSWORD sont obligatoires pour créer le compte ${account.role} (backend/.env).`);
    }
    // La même règle que l'inscription (adresse valide, mot de passe de 8 caractères minimum).
    const { value, errors } = validateRegistration({ email, name: account.name, password });
    if (hasErrors(errors)) {
      const detail = Object.entries(errors).map(([field, message]) => `${field} : ${message}`).join(' ; ');
      throw new Error(`${account.env} : ${detail}`);
    }
    pending.push({ account, value });
  }
  return pending;
}

// Le nombre de documents de chaque collection de l'application.
export async function countDocuments(db) {
  const counts = {};
  for (const name of Object.keys(INDEXES)) counts[name] = await db.collection(name).countDocuments();
  return counts;
}
