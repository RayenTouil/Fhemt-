// Les examens blancs (voir services/ExamService.js et shared/exam-rules.js).
//
// GET  /api/exams?courseId=      -> { exams } : les examens du cours, avec mes résultats
// GET  /api/exams/:id            -> { exam, course, attempts } : l'examen, sans les réponses
// POST /api/exams/:id/submit     { responses: { [itemId]: réponse }, startedAt }
//                                -> la note sur 20, le détail par partie et par chapitre, le corrigé
import { Router } from 'express';

export function examRoutes({ exams, requireUser }) {
  const router = Router();
  router.use(requireUser);

  router.get('/', async (req, res) => {
    res.json(await exams.list(req.user, req.query.courseId));
  });
  router.get('/:id', async (req, res) => {
    res.json(await exams.get(req.user, req.params.id));
  });
  router.post('/:id/submit', async (req, res) => {
    res.json(await exams.submit(req.user, req.params.id, req.body ?? {}));
  });
  return router;
}
