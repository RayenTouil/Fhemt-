// La RACINE DE COMPOSITION : le seul endroit qui choisit les implémentations concrètes et
// les branche entre elles. Tout le reste du code ne dépend que de contrats.
//
//   config ─▶ base de données ─▶ repositories ─▶ services ─▶ routes (app.js)
//
// Changer de fournisseur d'IA : remplacer GroqClient par une autre sous-classe de LlmClient.
// Passer à MongoDB : remplacer les deux lignes « JSON » ci-dessous par
//   const db = await MongoClient.connect(config.mongoUrl); const repositories = createMongoRepositories(db);
// Aucun service, aucune route ne change.
import { AiService } from './ai/AiService.js';
import { DisabledLlmClient, GroqClient } from './ai/LlmClient.js';
import { JsonFileDatabase } from './repositories/json/JsonFileDatabase.js';
import { createJsonRepositories } from './repositories/json/repositories.js';
import { PasswordHasher } from './security/PasswordHasher.js';
import { RateLimiter } from './security/RateLimiter.js';
import { TokenService } from './security/TokenService.js';
import { AuthService } from './services/AuthService.js';
import { ContactService } from './services/ContactService.js';
import { CourseAccessPolicy } from './services/CourseAccessPolicy.js';
import { CourseService } from './services/CourseService.js';
import { LearningService } from './services/LearningService.js';
import { ProfileService } from './services/ProfileService.js';
import { TeacherService } from './services/TeacherService.js';

export async function createContainer(config, { llm } = {}) {
  const db = new JsonFileDatabase({ file: config.dbFile, seedDir: config.seedDir, migrate: migrateToCourses }); // JSON
  const opened = await db.open();
  const repositories = createJsonRepositories(db); // JSON

  const tokens = new TokenService({ secret: config.tokenSecret, ttlSeconds: config.tokenTtlSeconds });
  const access = new CourseAccessPolicy(repositories);
  const course = new CourseService({ ...repositories, access });
  const shared = { ...repositories, access, courseService: course };
  llm ??= config.groqApiKey
    ? new GroqClient({ apiKey: config.groqApiKey, model: config.groqModel })
    : new DisabledLlmClient();
  const services = {
    auth: new AuthService({ ...repositories, hasher: new PasswordHasher(), tokens }),
    course,
    learning: new LearningService(shared),
    teacher: new TeacherService(shared),
    ai: new AiService({ ...shared, llm, limiter: new RateLimiter({ max: config.aiRequestsPerHour, windowMs: 60 * 60 * 1000 }) }),
    profile: new ProfileService(repositories),
    contact: new ContactService(repositories),
  };
  const loginLimiter = new RateLimiter({ max: config.loginAttempts, windowMs: config.loginWindowMs });

  return { config, db, opened, repositories, services, loginLimiter, llm };
}

// Une base créée avant les cours (un seul cours implicite) : ses chapitres sont rattachés au
// cours « Communications numériques » des seeds, et ses étudiants y sont inscrits.
const LEGACY_COURSE = 'c-comnum';
function migrateToCourses(data) {
  let changed = false;
  for (const concept of data.concepts) {
    if (!concept.courseId) {
      concept.courseId = LEGACY_COURSE;
      changed = true;
    }
  }
  if (changed) {
    for (const user of data.users.filter((u) => u.role === 'student')) {
      if (!data.enrollments.some((e) => e.userId === user.id && e.courseId === LEGACY_COURSE)) {
        data.enrollments.push({ userId: user.id, courseId: LEGACY_COURSE, enrolledAt: new Date().toISOString() });
      }
    }
  }
  return changed;
}
