// GET /api/mastery/me?courseId=… : le tableau de bord de l'étudiant connecté dans un cours.
import { Router } from 'express';

export function masteryRoutes({ learning, requireUser }) {
  const router = Router();
  router.get('/me', requireUser, async (req, res) => {
    res.json(await learning.dashboard(req.user, req.query.courseId));
  });
  return router;
}
