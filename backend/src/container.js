// La RACINE DE COMPOSITION : le seul endroit qui choisit les implémentations concrètes et
// les branche entre elles. Tout le reste du code ne dépend que de contrats.
//
//   config ─▶ base de données ─▶ repositories ─▶ services ─▶ routes (app.js)
//
// Changer de fournisseur d'IA : AI_PROVIDER dans backend/.env (voir createLlmClient).
// Passer à MongoDB : remplacer les deux lignes « JSON » ci-dessous par
//   const db = await MongoClient.connect(config.mongoUrl); const repositories = createMongoRepositories(db);
// Aucun service, aucune route ne change.
import { AiService } from './ai/AiService.js';
import { AssistantAgent } from './ai/AssistantAgent.js';
import { AssistantService } from './ai/AssistantService.js';
import { createTools } from './ai/tools/tools.js';
import { createLlmClient } from './ai/LlmClient.js';
import { createEmbedder } from './ai/knowledge/Embedder.js';
import { InMemoryCourseIndex } from './ai/knowledge/CourseIndex.js';
import { JsonFileDatabase } from './repositories/json/JsonFileDatabase.js';
import { createJsonRepositories } from './repositories/json/repositories.js';
import { PasswordHasher } from './security/PasswordHasher.js';
import { RateLimiter } from './security/RateLimiter.js';
import { TokenService } from './security/TokenService.js';
import { AuthService } from './services/AuthService.js';
import { ContactService } from './services/ContactService.js';
import { CourseAccessPolicy } from './services/CourseAccessPolicy.js';
import { CourseService } from './services/CourseService.js';
import { ExamService } from './services/ExamService.js';
import { LearningService } from './services/LearningService.js';
import { ProfileService } from './services/ProfileService.js';
import { TeacherService } from './services/TeacherService.js';

export async function createContainer(config, { llm, embedder } = {}) {
  const db = new JsonFileDatabase({ file: config.dbFile, seedDir: config.seedDir, migrate: migrateToCourses }); // JSON
  const opened = await db.open();
  const repositories = createJsonRepositories(db); // JSON

  const tokens = new TokenService({ secret: config.tokenSecret, ttlSeconds: config.tokenTtlSeconds });
  const access = new CourseAccessPolicy(repositories);
  const course = new CourseService({ ...repositories, access });
  const shared = { ...repositories, access, courseService: course };
  llm ??= createLlmClient(config);
  const services = {
    auth: new AuthService({ ...repositories, hasher: new PasswordHasher(), tokens }),
    course,
    learning: new LearningService(shared),
    teacher: new TeacherService(shared),
    profile: new ProfileService(repositories),
    exams: new ExamService(shared),
    contact: new ContactService(repositories),
  };
  // Un seul quota IA par utilisateur, partagé par toutes les fonctions IA.
  const aiLimiter = new RateLimiter({ max: config.aiRequestsPerHour, windowMs: 60 * 60 * 1000 });
  // La recherche dans le cours (RAG) : lexicale toujours, par le sens si un modèle
  // d'embeddings est configuré (OLLAMA_EMBED_MODEL). Passer à Qdrant : changer cette ligne.
  const knowledge = new InMemoryCourseIndex(repositories, embedder === undefined ? createEmbedder(config) : embedder);
  Object.assign(services, {
    ai: new AiService({ ...shared, llm, limiter: aiLimiter, knowledge }),
    assistant: new AssistantService({
      ...shared,
      agent: new AssistantAgent({ llm, tools: createTools(), knowledge }),
      limiter: aiLimiter,
      services: { ...services, repositories, access },
    }),
  });

  const loginLimiter = new RateLimiter({ max: config.loginAttempts, windowMs: config.loginWindowMs });

  return { config, db, opened, repositories, services, loginLimiter, llm, knowledge };
}

// Une base créée avant les cours (un seul cours implicite) : ses chapitres sont rattachés au
// cours « Communications numériques » des seeds, et ses étudiants y sont inscrits.
const LEGACY_COURSE = 'c-comnum';
function migrateToCourses(data) {
  let changed = false;
  for (const chapter of data.chapters) {
    if (!chapter.courseId) {
      chapter.courseId = LEGACY_COURSE;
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
