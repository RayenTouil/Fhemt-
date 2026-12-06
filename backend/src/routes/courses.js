// Les cours (toutes les routes demandent d'être connecté ; les droits fins sont dans
// CourseAccessPolicy) :
//
// GET  /api/courses                 -> le catalogue (cours publiés + mes cours si je suis enseignant)
// POST /api/courses                 -> créer un cours (enseignant)
// GET  /api/courses/:id             -> le cours et ses chapitres
// PUT  /api/courses/:id             -> modifier le cours (son enseignant)
// POST /api/courses/:id/enroll      -> s'inscrire
// POST /api/courses/:id/concepts    -> ajouter un chapitre (son enseignant)
import { Router } from 'express';

export function courseRoutes({ course, requireUser }) {
  const router = Router();
  router.use(requireUser);

  router.get('/', async (req, res) => {
    res.json({ courses: await course.catalogue(req.user) });
  });
  router.post('/', async (req, res) => {
    res.status(201).json({ course: await course.create(req.user, req.body ?? {}) });
  });
  router.get('/:id', async (req, res) => {
    res.json(await course.detail(req.user, req.params.id));
  });
  router.put('/:id', async (req, res) => {
    res.json({ course: await course.update(req.user, req.params.id, req.body ?? {}) });
  });
  router.post('/:id/enroll', async (req, res) => {
    res.json(await course.enroll(req.user, req.params.id));
  });
  router.post('/:id/concepts', async (req, res) => {
    res.status(201).json({ concept: await course.createConcept(req.user, req.params.id, req.body ?? {}) });
  });
  return router;
}
