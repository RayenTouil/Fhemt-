// Routes de l'espace enseignant, TOUTES réservées aux rôles teacher et admin ; chaque
// enseignant n'agit que sur SES cours (vérifié par CourseAccessPolicy dans TeacherService).
//
// GET  /api/teacher/heatmap?courseId=…     -> la carte de chaleur des inscrits d'un cours
// GET  /api/teacher/questions?chapterId=…  -> les questions d'un chapitre, AVEC les réponses
// POST /api/teacher/questions              -> créer une question
// PUT  /api/teacher/questions/:id          -> modifier une question
import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';

export function teacherRoutes({ teacher, requireUser }) {
  const router = Router();
  router.use(requireUser, requireRole('teacher', 'admin'));

  router.get('/heatmap', async (req, res) => {
    res.json(await teacher.heatmap(req.user, req.query.courseId));
  });

  router.get('/questions', async (req, res) => {
    res.json({ questions: await teacher.listQuestions(req.user, req.query.chapterId) });
  });

  router.post('/questions', async (req, res) => {
    res.status(201).json({ question: await teacher.createQuestion(req.user, req.body ?? {}) });
  });

  router.put('/questions/:id', async (req, res) => {
    res.json({ question: await teacher.updateQuestion(req.user, req.params.id, req.body ?? {}) });
  });

  return router;
}
