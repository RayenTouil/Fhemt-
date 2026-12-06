// GET /api/mastery/me : les données du tableau de bord de l'étudiant connecté.
import { Router } from 'express';

export function masteryRoutes({ learning, requireUser }) {
  const router = Router();
  router.get('/me', requireUser, async (req, res) => {
    res.json(await learning.dashboard(req.user.id));
  });
  return router;
}
