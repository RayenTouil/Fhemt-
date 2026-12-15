// npm run db:seed : importe les cours dans la base MongoDB (MONGODB_URI, base MONGODB_DB) et
// crée les index. À lancer une fois après la création de la base, puis à chaque nouveau cours
// ajouté aux seeds (npm run seed:build) : il n'ajoute que ce qui manque.
//
//   npm run db:seed              production : le contenu des cours, un compte admin et un compte
//                                enseignant (SEED_ADMIN_* et SEED_TEACHER_* dans backend/.env)
//   npm run db:seed -- --demo    base locale de développement : tout, comptes de démonstration
//                                compris (refusé sur Atlas : leurs mots de passe sont publics)
//
// N'affiche jamais l'URI : seulement le nom de la base et le nombre de documents.
import { loadConfig } from '../src/config.js';
import { loadSeed } from '../src/repositories/json/JsonFileDatabase.js';
import { describeMongoError } from '../src/repositories/mongo/describeError.js';
import { MongoDatabase } from '../src/repositories/mongo/MongoDatabase.js';
import { countDocuments, importSeed } from '../src/repositories/mongo/seed.js';
import { PasswordHasher } from '../src/security/PasswordHasher.js';

const config = loadConfig();
const demo = process.argv.includes('--demo');

if (!config.mongoUri) {
  console.error('MONGODB_URI absent : ajoute-la dans backend/.env (voir .env.example).');
  process.exit(1);
}
const remote = config.mongoUri.startsWith('mongodb+srv:') || config.mongoUri.includes('.mongodb.net');
if (demo && (remote || config.production)) {
  console.error('--demo refusé : les comptes de démonstration ont un mot de passe public. Seulement sur une base locale.');
  process.exit(1);
}

const db = new MongoDatabase({ uri: config.mongoUri, dbName: config.mongoDb });
try {
  try {
    await db.open(); // crée aussi les index
  } catch (err) {
    throw new Error(`connexion impossible, ${describeMongoError(err)}`);
  }
  console.log(`Base : MongoDB (${config.mongoDb}) · import ${demo ? 'de démonstration' : 'de production'}`);
  const seed = await loadSeed(config.seedDir);
  const { added, accounts } = await importSeed(db, seed, { demo, accounts: config.seedAccounts, hasher: new PasswordHasher() });

  const news = Object.entries(added).map(([name, n]) => `${name} +${n}`);
  console.log(news.length ? `Ajouté : ${news.join(', ')}` : 'Rien à ajouter : la base contient déjà tout le contenu des seeds.');
  if (accounts.length) console.log(`Comptes créés : ${accounts.join(', ')}`);
  console.log('Documents par collection :');
  for (const [name, n] of Object.entries(await countDocuments(db))) console.log(`  ${name.padEnd(16)} ${n}`);
} catch (err) {
  console.error(`db:seed : échec, ${err.message}`);
  process.exitCode = 1;
} finally {
  await db.close().catch(() => {});
}
