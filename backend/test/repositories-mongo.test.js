// Les tests de contrat (test/contracts/repositories.js) sur l'implémentation MongoDB.
//
// Ils demandent un serveur MongoDB de TEST : MONGODB_TEST_URI (dans la CI, le service mongo:8 de
// GitHub Actions). Sans cette variable, ils sont sautés. Ils n'écrivent JAMAIS dans Atlas :
// une adresse Atlas est refusée. Chaque test crée sa propre base, supprimée à la fin.
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { ConflictError } from '../src/domain/errors.js';
import { loadSeed } from '../src/repositories/json/JsonFileDatabase.js';
import { createMongoClient, MongoDatabase } from '../src/repositories/mongo/MongoDatabase.js';
import { createMongoRepositories } from '../src/repositories/mongo/repositories.js';
import { countDocuments, importSeed } from '../src/repositories/mongo/seed.js';
import { PasswordHasher } from '../src/security/PasswordHasher.js';
import { defineRepositoryContract } from './contracts/repositories.js';

const uri = process.env.MONGODB_TEST_URI;
if (uri && (uri.startsWith('mongodb+srv:') || uri.includes('.mongodb.net'))) {
  throw new Error('MONGODB_TEST_URI pointe vers Atlas : les tests utilisent seulement une base MongoDB locale ou de CI.');
}

const seed = await loadSeed(loadConfig({}).seedDir);
const client = uri ? createMongoClient(uri, 'fhemt-tests') : null;
after(() => client?.close());
let n = 0;

defineRepositoryContract(
  'MongoDB',
  async () => {
    const dbName = `fhemt_test_${process.pid}_${(n += 1)}`;
    await client.db(dbName).dropDatabase();
    const db = new MongoDatabase({ client, dbName });
    await db.open(); // crée les index (dont les index uniques)
    await importSeed(db, seed, { demo: true });
    return {
      repos: createMongoRepositories(db),
      close: () => client.db(dbName).dropDatabase(),
    };
  },
  seed,
  { skip: !uri && 'MONGODB_TEST_URI absente : tests MongoDB sautés (ils tournent dans la CI, service mongo:8)' },
);

// Ce qui est propre à MongoDB : l'import de production (npm run db:seed) et les index uniques.
describe('MongoDB : import des seeds et index', { skip: !uri && 'MONGODB_TEST_URI absente' }, () => {
  const hasher = new PasswordHasher();
  const accounts = {
    admin: { email: 'Admin@Exemple.tn', password: 'admin-tres-long-1' },
    teacher: { email: 'prof@exemple.tn', password: 'prof-tres-long-2' },
  };
  let db;
  let dbName;
  beforeEach(async () => {
    dbName = `fhemt_test_${process.pid}_${(n += 1)}`;
    await client.db(dbName).dropDatabase();
    db = new MongoDatabase({ client, dbName });
    await db.open();
  });
  afterEach(() => client.db(dbName).dropDatabase());

  it('production : le contenu et deux comptes, aucun compte de démonstration', async () => {
    await assert.rejects(importSeed(db, seed, { hasher }), /SEED_ADMIN_EMAIL et SEED_ADMIN_PASSWORD/);
    const { added, accounts: created } = await importSeed(db, seed, { accounts, hasher });
    assert.equal(added.courses, seed.courses.length);
    assert.equal(added.questions, seed.questions.length);
    assert.deepEqual(created, ['admin (u-admin)', 'teacher (u-teacher)']);

    const repos = createMongoRepositories(db);
    assert.equal(await repos.users.findByEmail(seed.users.find((u) => u.role === 'student').email), null);
    assert.equal((await repos.users.findByEmail('admin@exemple.tn')).role, 'admin');
    assert.ok(await hasher.verify('prof-tres-long-2', await repos.credentials.findHashByUserId('u-teacher')));
    // Le cours d'un autre enseignant de démonstration revient à l'enseignant de production.
    assert.ok((await repos.courses.findAll()).every((c) => c.ownerId === 'u-teacher'));
    assert.deepEqual(await repos.enrollments.courseIdsForUser('u-amira'), []);
  });

  it('relancé, il n’ajoute rien et ne change aucun compte ni contenu modifié', async () => {
    await importSeed(db, seed, { accounts, hasher });
    const repos = createMongoRepositories(db);
    const [first] = seed.courses;
    await repos.courses.update(first.id, { title: 'Titre choisi par l’enseignant' });
    const hash = await repos.credentials.findHashByUserId('u-admin');

    const again = await importSeed(db, seed, { accounts: { admin: { email: 'admin@exemple.tn', password: 'un-autre-mot-de-passe' }, teacher: accounts.teacher }, hasher });
    assert.deepEqual(again, { added: {}, accounts: [] });
    assert.equal((await repos.courses.findById(first.id)).title, 'Titre choisi par l’enseignant');
    assert.equal(await repos.credentials.findHashByUserId('u-admin'), hash);
    assert.equal((await countDocuments(db)).courses, seed.courses.length);
  });

  it('un e-mail déjà utilisé est refusé par l’index unique (ConflictError)', async () => {
    const repos = createMongoRepositories(db);
    await repos.users.create({ email: 'double@fhemt.tn', name: 'Un', role: 'student' });
    await assert.rejects(repos.users.create({ email: 'DOUBLE@fhemt.tn', name: 'Deux', role: 'student' }), ConflictError);
  });
});
