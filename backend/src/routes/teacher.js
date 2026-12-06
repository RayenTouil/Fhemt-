// Routes de l'espace enseignant, TOUTES réservées aux rôles teacher et admin.
//
// GET  /api/teacher/heatmap                -> la carte de chaleur de la classe
// GET  /api/teacher/questions?conceptId=…  -> les questions d'un concept, AVEC les réponses
// POST /api/teacher/questions              -> créer une question
// PUT  /api/teacher/questions/:id          -> modifier une question
import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';

export function teacherRoutes({ teacher, requireUser }) {
  const router = Router();
  router.use(requireUser, requireRole('teacher', 'admin'));

  router.get('/heatmap', async (req, res) => {
    res.json(await teacher.heatmap());
  });

  router.get('/questions', async (req, res) => {
    res.json({ questions: await teacher.listQuestions(String(req.query.conceptId || '')) });
  });

  router.post('/questions', async (req, res) => {
    res.status(201).json({ question: await teacher.createQuestion(req.body ?? {}, req.user.id) });
  });

  router.put('/questions/:id', async (req, res) => {
    res.json({ question: await teacher.updateQuestion(req.params.id, req.body ?? {}, req.user.id) });
  });

  return router;
}
