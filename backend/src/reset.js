// `npm run reset` : remet la base (MongoDB, ou data/db.json) dans l'état des fichiers seed.
// Attention : efface toutes les données produites par l'utilisation (comptes créés, réponses…).
import { loadConfig } from './config.js';
import { openDatabase } from './container.js';

const config = loadConfig();
const { db, kind } = await openDatabase(config);
await db.reset();
const where = kind === 'mongodb' ? `MongoDB (base « ${db.name} »)` : config.dbFile;
console.log(`${where} remise à zéro à partir des fichiers seed.`);
if (kind === 'mongodb') await db.close();
