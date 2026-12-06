// POST /api/auth/register  { email, name, password }  -> 201 { user, token }
// POST /api/auth/login     { email, password }        -> { user, token }
// Les deux routes sont limitées en nombre de tentatives (contre l'essai de mots de passe).
import { Router } from 'express';
import { rateLimit } from '../middleware/rate-limit.js';

export function authRoutes({ auth, loginLimiter }) {
  const router = Router();
  const limited = rateLimit(loginLimiter, (req) => `${req.ip}|${String(req.body?.email ?? '').toLowerCase()}`);

  router.post('/register', limited, async (req, res) => {
    res.status(201).json(await auth.register(req.body ?? {}));
  });

  router.post('/login', limited, async (req, res) => {
    res.json(await auth.login(req.body ?? {}));
  });

  return router;
}
