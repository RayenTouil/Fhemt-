// GET /api/path/me?courseId=… : les prochaines étapes personnalisées dans un cours, avec leur raison.
import { Router } from 'express';

export function pathRoutes({ learning, requireUser }) {
  const router = Router();
  router.get('/me', requireUser, async (req, res) => {
    res.json({ steps: await learning.path(req.user, req.query.courseId) });
  });
  return router;
}
