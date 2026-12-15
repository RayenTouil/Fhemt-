// Un chapitre et sa leçon :
// PUT /api/chapters/:id          -> modifier le chapitre (titre, résumé, prérequis)
// GET /api/chapters/:id/lesson   -> la leçon (toute personne qui voit le cours)
// PUT /api/chapters/:id/lesson   -> écrire ou remplacer la leçon (l'enseignant du cours)
import { Router } from 'express';

export function chapterRoutes({ course, requireUser }) {
  const router = Router();
  router.use(requireUser);

  router.put('/:id', async (req, res) => {
    res.json({ chapter: await course.updateChapter(req.user, req.params.id, req.body ?? {}) });
  });
  router.get('/:id/lesson', async (req, res) => {
    res.json(await course.lesson(req.user, req.params.id));
  });
  router.put('/:id/lesson', async (req, res) => {
    res.json({ lesson: await course.saveLesson(req.user, req.params.id, req.body ?? {}) });
  });
  return router;
}
