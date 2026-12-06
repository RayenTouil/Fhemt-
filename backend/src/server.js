// Point d'entrée du backend de Fhemt ? : `npm start` ou `npm run dev`.
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';

const config = loadConfig();
const container = await createContainer(config);
if (container.opened.created) console.log(`${config.dbFile} créé à partir des fichiers seed.`);
if (!config.production && !process.env.FHEMT_TOKEN_SECRET) {
  console.warn('FHEMT_TOKEN_SECRET absent : secret de développement utilisé (interdit en production).');
}

if (config.aiProvider !== 'none') {
  const model = config.aiProvider === 'ollama' ? `${config.ollamaModel} sur ${config.ollamaUrl}` : config.groqModel;
  console.log(`IA : ${config.aiProvider} (${model}).`);
}

createApp(container).listen(config.port, () => {
  console.log(`API Fhemt ? prête sur http://localhost:${config.port}/api/health`);
});
