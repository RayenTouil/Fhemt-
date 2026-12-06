// PATCH /api/users/me  { name?, preferences?: { uiMode?, reduceMotion? } }
// L'e-mail et le rôle ne sont jamais modifiables ici : même envoyés, ils sont ignorés.
import { Router } from 'express';

export function userRoutes({ profile, requireUser }) {
  const router = Router();
  router.patch('/me', requireUser, async (req, res) => {
    res.json({ user: await profile.update(req.user.id, req.body ?? {}) });
  });
  return router;
}
