// La RACINE DE COMPOSITION : le seul endroit qui choisit les implémentations concrètes et
// les branche entre elles. Tout le reste du code ne dépend que de contrats.
//
//   config ─▶ base de données ─▶ repositories ─▶ services ─▶ routes (app.js)
//
// Passer à MongoDB : remplacer les deux lignes « JSON » ci-dessous par
//   const db = await MongoClient.connect(config.mongoUrl); const repositories = createMongoRepositories(db);
// Aucun service, aucune route ne change.
import { JsonFileDatabase } from './repositories/json/JsonFileDatabase.js';
import { createJsonRepositories } from './repositories/json/repositories.js';
import { PasswordHasher } from './security/PasswordHasher.js';
import { RateLimiter } from './security/RateLimiter.js';
import { TokenService } from './security/TokenService.js';
import { AuthService } from './services/AuthService.js';
import { ContactService } from './services/ContactService.js';
import { LearningService } from './services/LearningService.js';
import { ProfileService } from './services/ProfileService.js';
import { TeacherService } from './services/TeacherService.js';

export async function createContainer(config) {
  const db = new JsonFileDatabase({ file: config.dbFile, seedDir: config.seedDir }); // JSON
  const opened = await db.open();
  const repositories = createJsonRepositories(db); // JSON

  const tokens = new TokenService({ secret: config.tokenSecret, ttlSeconds: config.tokenTtlSeconds });
  const services = {
    auth: new AuthService({ ...repositories, hasher: new PasswordHasher(), tokens }),
    learning: new LearningService(repositories),
    teacher: new TeacherService(repositories),
    profile: new ProfileService(repositories),
    contact: new ContactService(repositories),
  };
  const loginLimiter = new RateLimiter({ max: config.loginAttempts, windowMs: config.loginWindowMs });

  return { config, db, opened, repositories, services, loginLimiter };
}
