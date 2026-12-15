// GET  /api/quiz/:chapterId  -> les questions d'un chapitre (sans les réponses !)
// POST /api/quiz/answer      -> { questionId, response } : corrige (selon le type) + met à jour la maîtrise
import { Router } from 'express';

export function quizRoutes({ learning, requireUser }) {
  const router = Router();
  router.use(requireUser);

  router.get('/:chapterId', async (req, res) => {
    res.json(await learning.quiz(req.user, req.params.chapterId));
  });

  router.post('/answer', async (req, res) => {
    res.json(await learning.answer(req.user, req.body ?? {}));
  });

  return router;
}
