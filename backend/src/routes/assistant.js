// L'assistant de la plateforme (agent avec outils et mémoire, voir ai/AssistantService.js).
//
// GET    /api/assistant/conversation?courseId=&conceptId=  -> { messages } (le fil de ce contexte)
// POST   /api/assistant/message  { message, place, courseId?, conceptId? } -> { reply, actions, toolsUsed }
// DELETE /api/assistant/conversation?courseId=&conceptId=  -> { deleted } (effacer son fil)
// GET    /api/assistant/student-questions?courseId=        -> questions des étudiants, anonymes (enseignant)
import { Router } from 'express';

export function assistantRoutes({ assistant, requireUser }) {
  const router = Router();
  router.use(requireUser);
  const ctx = (q) => ({ courseId: q.courseId || undefined, conceptId: q.conceptId || undefined });

  router.get('/conversation', async (req, res) => {
    res.json(await assistant.conversation(req.user, ctx(req.query)));
  });
  router.post('/message', async (req, res) => {
    res.json(await assistant.message(req.user, req.body ?? {}));
  });
  router.delete('/conversation', async (req, res) => {
    res.json(await assistant.clear(req.user, ctx(req.query)));
  });
  router.get('/student-questions', async (req, res) => {
    res.json(await assistant.studentQuestions(req.user, req.query.courseId));
  });
  return router;
}
