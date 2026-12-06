// GET /api/path/me : les prochaines étapes personnalisées, chacune avec sa raison.
import { Router } from 'express';

export function pathRoutes({ learning, requireUser }) {
  const router = Router();
  router.get('/me', requireUser, async (req, res) => {
    res.json({ steps: await learning.path(req.user.id) });
  });
  return router;
}
