// npm run db:check : vérifie que le backend peut joindre la base MongoDB (Atlas).
//
// Lit MONGODB_URI (et MONGODB_DB, « fhemt » par défaut) dans backend/.env, ouvre une connexion et
// envoie un « ping » à la base. Il affiche SEULEMENT le résultat : jamais la chaîne de connexion,
// l'utilisateur, le mot de passe ni l'adresse du cluster (les messages d'erreur du pilote peuvent
// les contenir : on les traduit en une catégorie, sans les recopier).
import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || 'fhemt';

if (!uri) {
  console.error('MONGODB_URI absent : ajoute-la dans backend/.env (voir .env.example).');
  process.exit(1);
}

// Le type d'erreur, en mots simples. Le texte de l'erreur sert à la reconnaître, il n'est jamais affiché.
function kindOf(err) {
  const text = [err?.name, err?.code, err?.codeName, err?.message, err?.cause?.message].join(' ');
  if (/MongoParseError|Invalid scheme|Invalid connection string|URI must/i.test(text)) {
    return 'format : MONGODB_URI est mal écrite';
  }
  if (/Authentication failed|AuthenticationFailed|bad auth/i.test(text)) {
    return 'authentification : utilisateur ou mot de passe refusé';
  }
  if (/querySrv|ENOTFOUND|EAI_AGAIN|ESERVFAIL|getaddrinfo/i.test(text)) {
    return 'DNS : adresse du cluster introuvable (nom du cluster ou DNS du réseau)';
  }
  if (/not authorized|Unauthorized/i.test(text)) {
    return "droits : l'utilisateur n'a pas accès à cette base";
  }
  if (/ServerSelection|ETIMEDOUT|ECONNRESET|ECONNREFUSED|timed out|SSL|TLS|certificate/i.test(text)) {
    return "réseau : cluster injoignable (liste d'accès IP d'Atlas, pare-feu, antivirus ou Wi-Fi)";
  }
  return `autre erreur (${err?.name ?? 'inconnue'})`;
}

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15_000, appName: 'fhemt-db-check' });
try {
  await client.connect();
  await client.db(dbName).command({ ping: 1 });
  console.log(`Connexion MongoDB : OK (base ${dbName})`);
} catch (err) {
  console.error(`Connexion MongoDB : échec, ${kindOf(err)}.`);
  process.exitCode = 1;
} finally {
  await client.close().catch(() => {});
}
