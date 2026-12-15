// npm run db:check : vérifie que le backend peut joindre la base MongoDB (Atlas).
//
// Lit MONGODB_URI (et MONGODB_DB, « fhemt » par défaut) dans backend/.env, ouvre une connexion et
// envoie un « ping » à la base. Il affiche SEULEMENT le résultat : jamais la chaîne de connexion,
// l'utilisateur, le mot de passe ni l'adresse du cluster (voir describeMongoError).
import { MongoClient } from 'mongodb';
import { loadConfig } from '../src/config.js';
import { describeMongoError } from '../src/repositories/mongo/describeError.js';

const { mongoUri, mongoDb } = loadConfig();

if (!mongoUri) {
  console.error('MONGODB_URI absent : ajoute-la dans backend/.env (voir .env.example).');
  process.exit(1);
}

const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 15_000, appName: 'fhemt-db-check' });
try {
  await client.connect();
  await client.db(mongoDb).command({ ping: 1 });
  console.log(`Connexion MongoDB : OK (base ${mongoDb})`);
} catch (err) {
  console.error(`Connexion MongoDB : échec, ${describeMongoError(err)}.`);
  process.exitCode = 1;
} finally {
  await client.close().catch(() => {});
}
