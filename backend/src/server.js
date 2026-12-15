// Point d'entrée du backend de Fhemt ? : `npm start` ou `npm run dev`.
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';
import { describeMongoError } from './repositories/mongo/describeError.js';

const config = loadConfig();
let container;
try {
  container = await createContainer(config);
} catch (err) {
  // Le message du pilote MongoDB peut contenir l'adresse du cluster : on ne l'affiche pas.
  if (config.mongoUri) console.error(`Base : MongoDB (${config.mongoDb}) injoignable, ${describeMongoError(err)}.`);
  else console.error(`Base : fichier JSON illisible (${err.message})`);
  process.exit(1);
}
console.log(`Base : ${container.database.label}`);
if (container.opened.created) console.log(`${config.dbFile} créé à partir des fichiers seed.`);
if (container.opened.empty) console.warn('Base vide : lance « npm run db:seed » pour importer les cours.');
console.log(
  config.resendApiKey
    ? `E-mails : Resend (expéditeur ${config.mailFrom}).`
    : 'E-mails : écrits dans ce terminal (RESEND_API_KEY absente, aucun envoi).',
);
if (!config.contactTo) console.warn('CONTACT_TO absente : les messages de contact sont enregistrés sans e-mail.');
if (!config.production && !process.env.FHEMT_TOKEN_SECRET) {
  console.warn('FHEMT_TOKEN_SECRET absent : secret de développement utilisé (interdit en production).');
}

// IA : le nom du modèle seulement (jamais la clé).
if (container.llm.enabled) console.log(`IA : groq (${config.groqModel}).`);
else console.log(config.aiProvider === 'groq' ? 'IA : désactivée (GROQ_API_KEY absente).' : 'IA : désactivée.');

// L'index de recherche dans les cours, construit en arrière-plan (sans retarder le démarrage).
if (container.llm.enabled) {
  container.repositories.courses.findAll().then(async (courses) => {
    await container.knowledge.warmUp(courses.map((c) => c.id));
    console.log(`Recherche dans les cours : ${courses.length} cours indexés (par les mots).`);
  });
}

const server = createApp(container).listen(config.port, () => {
  console.log(`API Fhemt ? prête sur http://localhost:${config.port}/api/health`);
});

// Arrêt propre (Ctrl+C, ou l'hébergeur qui redémarre le service) : on n'accepte plus de
// requêtes, on laisse finir celles en cours, puis on ferme la connexion à la base.
let stopping = false;
async function stop(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} reçu : arrêt de l'API…`);
  setTimeout(() => process.exit(1), 10_000).unref(); // filet de sécurité : 10 s au plus
  await new Promise((resolve) => {
    server.close(resolve); // appelé quand la dernière requête en cours est terminée
    server.closeIdleConnections();
  });
  await container.services.passwordReset.idle(); // les e-mails « mot de passe oublié » en cours
  await container.database.close().catch(() => {});
  process.exit(0);
}
process.once('SIGINT', () => stop('SIGINT'));
process.once('SIGTERM', () => stop('SIGTERM'));
