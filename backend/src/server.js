// Point d'entrée du backend de Fhemt ? : `npm start` ou `npm run dev`.
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';

const config = loadConfig();
const container = await createContainer(config);
const where = container.database === 'mongodb' ? `MongoDB (base « ${container.db.name} »)` : config.dbFile;
if (container.opened.created) console.log(`${where} : créée à partir des fichiers seed.`);
else console.log(`Base : ${where}.`);
if (!config.production && !process.env.FHEMT_TOKEN_SECRET) {
  console.warn('FHEMT_TOKEN_SECRET absent : secret de développement utilisé (interdit en production).');
}

if (config.aiProvider !== 'none') {
  const model = config.aiProvider === 'ollama' ? `${config.ollamaModel} sur ${config.ollamaUrl}` : config.groqModel;
  console.log(`IA : ${config.aiProvider} (${model}).`);
}
// Modèle local : on le charge en mémoire tout de suite, en arrière-plan (sans retarder le démarrage).
if (typeof container.llm.warmUp === 'function') {
  container.llm.warmUp().then((ok) => {
    console.log(ok ? 'IA locale : modèle chargé en mémoire.' : 'IA locale : modèle non chargé (Ollama est-il lancé ?).');
  });
}

// L'index de recherche dans les cours aussi (vectoriser les leçons prend du temps à froid).
if (config.aiProvider !== 'none') {
  container.repositories.courses.findAll().then(async (courses) => {
    const semantic = await container.knowledge.warmUp(courses.map((c) => c.id));
    console.log(`Recherche dans les cours : ${courses.length} cours indexés (${semantic ? 'par le sens et par les mots' : 'par les mots'}).`);
  });
}

createApp(container).listen(config.port, () => {
  console.log(`API Fhemt ? prête sur http://localhost:${config.port}/api/health`);
});
