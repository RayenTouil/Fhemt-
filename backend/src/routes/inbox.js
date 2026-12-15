// LA MESSAGERIE (connexion obligatoire) :
// GET  /api/inbox                          -> { threads, unread } mes fils et le total des non-lus
// GET  /api/inbox/unread                   -> { unread } (la pastille de la barre de navigation)
// GET  /api/inbox/new?to=&courseId=        -> { recipient, course, threadId } avant d'écrire
// GET  /api/inbox/:threadId                -> { thread, messages } et le fil est marqué comme lu
// POST /api/inbox { recipientId, courseId, text } -> 201 { threadId, message } (nouveau fil ou fil repris)
// POST /api/inbox/:threadId { text }       -> 201 { threadId, message } (réponse)
// Envoi limité : 30 messages par 10 minutes et par personne. Un non-participant reçoit 404.
import { Router } from 'express';
import { rateLimit } from '../middleware/rate-limit.js';

export function inboxRoutes({ inbox, requireUser, messageLimiter }) {
  const router = Router();
  router.use(requireUser);
  const limited = rateLimit(messageLimiter, (req) => req.user.id);

  router.get('/', async (req, res) => {
    res.json(await inbox.list(req.user));
  });

  router.get('/unread', async (req, res) => {
    res.json(await inbox.unread(req.user));
  });

  router.get('/new', async (req, res) => {
    res.json(await inbox.prepare(req.user, { to: req.query.to, courseId: req.query.courseId }));
  });

  router.get('/:threadId', async (req, res) => {
    res.json(await inbox.open(req.user, req.params.threadId));
  });

  router.post('/', limited, async (req, res) => {
    const { recipientId, courseId, text } = req.body ?? {};
    res.status(201).json(await inbox.start(req.user, { recipientId, courseId, text }));
  });

  router.post('/:threadId', limited, async (req, res) => {
    res.status(201).json(await inbox.reply(req.user, req.params.threadId, { text: req.body?.text }));
  });

  return router;
}
