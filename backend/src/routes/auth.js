// POST /api/auth/register  { email, name, password }  -> 201 { user, token }
// POST /api/auth/login     { email, password }        -> { user, token }
// Les deux routes sont limitées (contre l'essai de mots de passe et les inscriptions en masse) :
//  - inscription : chaque tentative compte ;
//  - connexion : seuls les ÉCHECS comptent, et une connexion réussie remet le compteur à zéro.
//    Un étudiant qui se connecte sur plusieurs appareils n'est donc jamais bloqué.
import { Router } from 'express';
import { TooManyRequestsError, UnauthorizedError } from '../domain/errors.js';
import { rateLimit } from '../middleware/rate-limit.js';

export function authRoutes({ auth, loginLimiter }) {
  const router = Router();
  // Une clé par (adresse IP, e-mail) : une classe derrière le même Wi-Fi peut se connecter.
  const keyOf = (req) => `${req.ip}|${String(req.body?.email ?? '').toLowerCase()}`;
  const limited = rateLimit(loginLimiter, keyOf);

  router.post('/register', limited, async (req, res) => {
    res.status(201).json(await auth.register(req.body ?? {}));
  });

  router.post('/login', async (req, res) => {
    const key = keyOf(req);
    const wait = loginLimiter.retryAfter(key);
    if (wait) {
      res.set('Retry-After', String(wait));
      throw new TooManyRequestsError(wait);
    }
    try {
      const session = await auth.login(req.body ?? {});
      loginLimiter.reset(key);
      res.json(session);
    } catch (err) {
      if (err instanceof UnauthorizedError) loginLimiter.record(key); // mauvais mot de passe
      throw err;
    }
  });

  return router;
}
