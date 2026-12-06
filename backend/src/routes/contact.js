// POST /api/contact  { name, email, subject, message }
// Ouvert à tous. Si la personne est connectée, on garde aussi son identifiant.
import { Router } from 'express';

export function contactRoutes({ contact, optionalUser }) {
  const router = Router();
  router.post('/', optionalUser, async (req, res) => {
    const message = await contact.send(req.body ?? {}, req.user?.id ?? null);
    res.status(201).json({ ok: true, id: message.id }); // 201 Created
  });
  return router;
}
