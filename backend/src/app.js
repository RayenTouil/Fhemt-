// L'application Express de Fhemt ? : les middlewares et toutes les routes.
//
// Pourquoi séparé de server.js ? Ici on CONSTRUIT l'application à partir de ses dépendances
// (le « container », voir container.js) ; server.js la DÉMARRE. Les tests construisent ainsi
// l'application avec leur propre base, sur un port libre.
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { aiRoutes } from './routes/ai.js';
import { assistantRoutes } from './routes/assistant.js';
import { authRoutes } from './routes/auth.js';
import { conceptRoutes } from './routes/concepts.js';
import { contactRoutes } from './routes/contact.js';
import { courseRoutes } from './routes/courses.js';
import { examRoutes } from './routes/exams.js';
import { inboxRoutes } from './routes/inbox.js';
import { masteryRoutes } from './routes/mastery.js';
import { pathRoutes } from './routes/path.js';
import { quizRoutes } from './routes/quiz.js';
import { teacherRoutes } from './routes/teacher.js';
import { userRoutes } from './routes/users.js';

// Les en-têtes de sécurité (helmet), pour une API qui ne renvoie que du JSON :
//  - Content-Security-Policy « default-src 'none' » : une réponse de l'API ouverte dans un
//    onglet ne peut rien charger ni exécuter ; frame-ancestors 'none' : jamais dans un cadre ;
//  - Strict-Transport-Security : le navigateur n'utilise plus que HTTPS pendant un an ;
//  - X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy: no-referrer ;
//  - Cross-Origin-Resource-Policy same-site : fhemt.me et api.fhemt.me sont le même site.
export const SECURITY_HEADERS = {
  contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
  strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true },
  referrerPolicy: { policy: 'no-referrer' },
  xFrameOptions: { action: 'deny' },
  crossOriginResourcePolicy: { policy: 'same-site' },
};

export function createApp({ config, services, loginLimiter, resetLimiters, messageLimiter, database }) {
  const app = express();
  app.disable('x-powered-by'); // ne pas annoncer la technologie du serveur
  if (config.production) app.set('trust proxy', 1); // derrière l'hébergeur (Render) : la vraie IP

  app.use(helmet(SECURITY_HEADERS));
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '50kb' })); // aucun formulaire du site n'en envoie plus

  const { requireUser, optionalUser } = createAuthMiddleware(services.auth);
  const deps = { ...services, requireUser, optionalUser, loginLimiter, resetLimiters, messageLimiter };

  app.use('/api/auth', authRoutes(deps));
  app.use('/api/courses', courseRoutes(deps));
  app.use('/api/concepts', conceptRoutes(deps));
  app.use('/api/exams', examRoutes(deps));
  app.use('/api/ai', aiRoutes(deps));
  app.use('/api/assistant', assistantRoutes(deps));
  app.use('/api/contact', contactRoutes(deps));
  app.use('/api/inbox', inboxRoutes(deps));
  app.use('/api/quiz', quizRoutes(deps));
  app.use('/api/mastery', masteryRoutes(deps));
  app.use('/api/path', pathRoutes(deps));
  app.use('/api/teacher', teacherRoutes(deps));
  app.use('/api/users', userRoutes(deps));

  // Test de santé : ouvre http://localhost:3000/api/health pour vérifier que l'API tourne ET
  // que la base répond (un « ping »). Sinon 503 : l'hébergeur et le réveil planifié le voient.
  app.get('/api/health', async (req, res) => {
    const time = new Date().toISOString();
    try {
      await withTimeout(database.ping(), 5000);
      res.json({ ok: true, service: 'fhemt-backend', database: 'ok', time });
    } catch {
      res.status(503).json({ ok: false, service: 'fhemt-backend', database: 'indisponible', time });
    }
  });

  app.use('/api', notFoundHandler); // toute autre adresse sous /api : une erreur 404 en JSON
  app.use(errorHandler);
  return app;
}

// Une promesse qui abandonne après `ms` millisecondes (une base qui ne répond pas du tout).
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('délai dépassé')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
