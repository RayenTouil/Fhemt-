// GET  /api/quiz/:conceptId  -> les questions d'un concept (sans les réponses !)
// POST /api/quiz/answer      -> { questionId, choiceIndex } : corrige + met à jour la maîtrise
import { Router } from 'express';

export function quizRoutes({ learning, requireUser }) {
  const router = Router();
  router.use(requireUser);

  router.get('/:conceptId', async (req, res) => {
    res.json(await learning.quiz(req.user.id, req.params.conceptId));
  });

  router.post('/answer', async (req, res) => {
    res.json(await learning.answer(req.user.id, req.body ?? {}));
  });

  return router;
}
