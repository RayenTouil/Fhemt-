// POST /api/auth/register         { email, name, password }  -> 201 { user, token }
// POST /api/auth/login            { email, password }        -> { user, token }
// POST /api/auth/forgot-password  { email }                  -> { ok, message } (toujours le même)
// POST /api/auth/reset-password   { token, password }        -> { ok, message }
// Toutes sont limitées en nombre de tentatives (contre l'essai de mots de passe et l'envoi
// d'e-mails en masse) : par IP et e-mail pour la connexion, par IP ET par e-mail pour l'oubli.
import { Router } from 'express';
import { rateLimit } from '../middleware/rate-limit.js';

const emailOf = (req) => String(req.body?.email ?? '').trim().toLowerCase();

export function authRoutes({ auth, passwordReset, loginLimiter, resetLimiters }) {
  const router = Router();
  const limited = rateLimit(loginLimiter, (req) => `${req.ip}|${emailOf(req)}`);

  router.post('/register', limited, async (req, res) => {
    res.status(201).json(await auth.register(req.body ?? {}));
  });

  router.post('/login', limited, async (req, res) => {
    res.json(await auth.login(req.body ?? {}));
  });

  router.post(
    '/forgot-password',
    rateLimit(resetLimiters.byIp, (req) => req.ip),
    rateLimit(resetLimiters.byEmail, emailOf),
    async (req, res) => {
      res.json(await passwordReset.requestReset(req.body ?? {}));
    },
  );

  router.post('/reset-password', rateLimit(resetLimiters.resetByIp, (req) => req.ip), async (req, res) => {
    res.json(await passwordReset.resetPassword(req.body ?? {}));
  });

  return router;
}
