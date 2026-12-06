// `npm run reset` : remet data/db.json dans l'état des fichiers seed.
import { loadConfig } from './config.js';
import { JsonFileDatabase } from './repositories/json/JsonFileDatabase.js';

const config = loadConfig();
const db = new JsonFileDatabase({ file: config.dbFile, seedDir: config.seedDir });
await db.reset();
console.log(`${config.dbFile} remis à zéro à partir des fichiers seed.`);
