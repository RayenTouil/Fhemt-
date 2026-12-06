// Les fonctions IA (voir ai/AiService.js). Toutes demandent d'être connecté ; les droits
// (inscrit au cours, enseignant du cours) sont vérifiés par le service.
//
// GET  /api/ai/status     -> { enabled } : le site cache les boutons IA si elle n'est pas configurée
// POST /api/ai/tutor      -> { conceptId, message, history? }  -> { reply }
// POST /api/ai/explain    -> { questionId, response }          -> { reply, score }
// POST /api/ai/feedback   -> { courseId }                      -> { summary, priorities }
// POST /api/ai/insights   -> { courseId }  (enseignant)        -> { summary, actions }
// POST /api/ai/generate   -> { conceptId, type, difficulty, count } (enseignant) -> { drafts, rejected }
import { Router } from 'express';

export function aiRoutes({ ai, requireUser }) {
  const router = Router();
  router.use(requireUser);

  router.get('/status', async (req, res) => {
    res.json(await ai.status());
  });
  router.post('/tutor', async (req, res) => {
    res.json(await ai.tutor(req.user, req.body ?? {}));
  });
  router.post('/explain', async (req, res) => {
    res.json(await ai.explain(req.user, req.body ?? {}));
  });
  router.post('/feedback', async (req, res) => {
    res.json(await ai.feedback(req.user, req.body?.courseId));
  });
  router.post('/insights', async (req, res) => {
    res.json(await ai.insights(req.user, req.body?.courseId));
  });
  router.post('/generate', async (req, res) => {
    res.json(await ai.generate(req.user, req.body ?? {}));
  });
  return router;
}
