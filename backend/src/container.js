// La RACINE DE COMPOSITION : le seul endroit qui choisit les implémentations concrètes et
// les branche entre elles. Tout le reste du code ne dépend que de contrats.
//
//   config ─▶ base de données ─▶ repositories ─▶ services ─▶ routes (app.js)
//
// Changer de fournisseur d'IA : AI_PROVIDER dans backend/.env (voir createLlmClient).
// La base : MongoDB si MONGODB_URI est définie, sinon le fichier JSON (voir openDatabase). Les
// deux implémentent les mêmes contrats : aucun service, aucune route ne voit la différence.
import { AiService } from './ai/AiService.js';
import { AssistantAgent } from './ai/AssistantAgent.js';
import { AssistantService } from './ai/AssistantService.js';
import { createTools } from './ai/tools/tools.js';
import { createLlmClient } from './ai/LlmClient.js';
import { createEmbedder } from './ai/knowledge/Embedder.js';
import { InMemoryCourseIndex } from './ai/knowledge/CourseIndex.js';
import { JsonFileDatabase } from './repositories/json/JsonFileDatabase.js';
import { migrateJsonData } from './repositories/json/migrations.js';
import { createJsonRepositories } from './repositories/json/repositories.js';
import { MongoDatabase } from './repositories/mongo/MongoDatabase.js';
import { ConsoleEmailSender } from './notifications/EmailSender.js';
import { ResendEmailSender } from './notifications/ResendEmailSender.js';
import { createMongoRepositories } from './repositories/mongo/repositories.js';
import { PasswordHasher } from './security/PasswordHasher.js';
import { RateLimiter } from './security/RateLimiter.js';
import { TokenService } from './security/TokenService.js';
import { AuthService } from './services/AuthService.js';
import { ContactService } from './services/ContactService.js';
import { CourseAccessPolicy } from './services/CourseAccessPolicy.js';
import { CourseService } from './services/CourseService.js';
import { ExamService } from './services/ExamService.js';
import { InboxService } from './services/InboxService.js';
import { LearningService } from './services/LearningService.js';
import { PasswordResetService } from './services/PasswordResetService.js';
import { ProfileService } from './services/ProfileService.js';
import { TeacherService } from './services/TeacherService.js';

// Les options remplacent une dépendance externe (tests) : llm, embedder, email.
export async function createContainer(config, { llm, embedder, email } = {}) {
  const { db, opened, repositories, label } = await openDatabase(config);
  // Ce que le serveur et GET /api/health savent de la base : son nom, un test, la fermeture.
  const database = { label, opened, ping: () => db.ping(), close: () => db.close() };

  const tokens = new TokenService({ secret: config.tokenSecret, ttlSeconds: config.tokenTtlSeconds });
  const access = new CourseAccessPolicy(repositories);
  const course = new CourseService({ ...repositories, access });
  const shared = { ...repositories, access, courseService: course };
  llm ??= createLlmClient(config);
  email ??= createEmailSender(config);
  const hasher = new PasswordHasher();
  const services = {
    auth: new AuthService({ ...repositories, hasher, tokens }),
    passwordReset: new PasswordResetService({ ...repositories, hasher, email, appUrl: config.appUrl }),
    course,
    learning: new LearningService(shared),
    teacher: new TeacherService(shared),
    profile: new ProfileService(repositories),
    exams: new ExamService(shared),
    contact: new ContactService({ ...repositories, email, contactTo: config.contactTo }),
    inbox: new InboxService(repositories),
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
  const messageLimiter = new RateLimiter(config.messageLimits);
  const { perIp, perEmail, attemptsPerIp, windowMs } = config.resetLimits;
  const resetLimiters = {
    byIp: new RateLimiter({ max: perIp, windowMs }),
    byEmail: new RateLimiter({ max: perEmail, windowMs }),
    resetByIp: new RateLimiter({ max: attemptsPerIp, windowMs }),
  };

  return { config, db, opened, database, repositories, services, loginLimiter, resetLimiters, messageLimiter, llm, knowledge, email };
}

// Resend s'il y a une clé ; sinon les e-mails sont écrits dans les logs (en production, sans
// leur contenu : un lien de réinitialisation ne doit pas traîner dans les journaux).
function createEmailSender(config) {
  if (config.resendApiKey) return new ResendEmailSender({ apiKey: config.resendApiKey, from: config.mailFrom });
  return new ConsoleEmailSender({ showBody: !config.production });
}

// LE choix de la base, fait ici seulement. L'URI n'est jamais journalisée : seul le nom de la base.
async function openDatabase(config) {
  if (config.mongoUri) {
    const db = new MongoDatabase({ uri: config.mongoUri, dbName: config.mongoDb });
    const opened = await db.open();
    return { db, opened, repositories: createMongoRepositories(db), label: `MongoDB (${config.mongoDb})` };
  }
  const db = new JsonFileDatabase({ file: config.dbFile, seedDir: config.seedDir, migrate: migrateJsonData });
  const opened = await db.open();
  return { db, opened, repositories: createJsonRepositories(db), label: 'fichier JSON' };
}
