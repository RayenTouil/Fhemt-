// L'application Express de Fhemt ? : les middlewares et toutes les routes.
//
// Pourquoi séparé de server.js ? Ici on CONSTRUIT l'application à partir de ses dépendances
// (le « container », voir container.js) ; server.js la DÉMARRE. Les tests construisent ainsi
// l'application avec leur propre base, sur un port libre.
import express from 'express';
import cors from 'cors';

import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { aiRoutes } from './routes/ai.js';
import { assistantRoutes } from './routes/assistant.js';
import { authRoutes } from './routes/auth.js';
import { chapterRoutes } from './routes/chapters.js';
import { contactRoutes } from './routes/contact.js';
import { courseRoutes } from './routes/courses.js';
import { examRoutes } from './routes/exams.js';
import { masteryRoutes } from './routes/mastery.js';
import { pathRoutes } from './routes/path.js';
import { quizRoutes } from './routes/quiz.js';
import { teacherRoutes } from './routes/teacher.js';
import { userRoutes } from './modules/users/user.routes.js';

export function createApp({ config, services, loginLimiter, database }) {
  const app = express();
  app.disable('x-powered-by'); // ne pas annoncer la technologie du serveur
  if (config.production) app.set('trust proxy', 1); // derrière l'hébergeur (Render) : la vraie IP

  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '50kb' })); // aucun formulaire du site n'en envoie plus
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });

  const { requireUser, optionalUser } = createAuthMiddleware(services.auth);
  const deps = { ...services, requireUser, optionalUser, loginLimiter };

  app.use('/api/auth', authRoutes(deps));
  app.use('/api/courses', courseRoutes(deps));
  app.use('/api/chapters', chapterRoutes(deps));
  app.use('/api/exams', examRoutes(deps));
  app.use('/api/ai', aiRoutes(deps));
  app.use('/api/assistant', assistantRoutes(deps));
  app.use('/api/contact', contactRoutes(deps));
  app.use('/api/quiz', quizRoutes(deps));
  app.use('/api/mastery', masteryRoutes(deps));
  app.use('/api/path', pathRoutes(deps));
  app.use('/api/teacher', teacherRoutes(deps));
  app.use('/api/users', userRoutes(deps));

  // Test de santé : ouvre http://localhost:3000/api/health pour vérifier que l'API tourne.
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'fhemt-backend', database, time: new Date().toISOString() });
  });

  app.use('/api', notFoundHandler); // toute autre adresse sous /api : une erreur 404 en JSON
  app.use(errorHandler);
  return app;
}
