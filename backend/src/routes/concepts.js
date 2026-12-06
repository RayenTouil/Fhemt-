// GET /api/concepts : la liste des concepts du cours, avec leurs prérequis.
import { Router } from 'express';

export function conceptRoutes({ learning }) {
  const router = Router();
  router.get('/', async (req, res) => {
    res.json({ concepts: await learning.listConcepts() });
  });
  return router;
}
