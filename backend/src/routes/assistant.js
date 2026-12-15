// L'assistant de la plateforme (agent avec outils et mémoire, voir ai/AssistantService.js).
//
// GET    /api/assistant/conversation?courseId=&conceptId=  -> { messages } (le fil de ce contexte)
// POST   /api/assistant/message  { message, place, courseId?, conceptId?, questionId? }
//                                 -> { id, reply, actions, sources, toolsUsed }
// POST   /api/assistant/stream   (même corps) -> le déroulé EN DIRECT, une ligne JSON par événement
//                                 (application/x-ndjson) : { type: 'status' | 'delta' | 'reset' |
//                                 'done' | 'error', … } ; 'done' porte la même réponse que /message
// POST   /api/assistant/feedback { messageId, rating: 'up'|'down'|null, courseId?, conceptId? }
// DELETE /api/assistant/conversation?courseId=&conceptId=  -> { deleted } (effacer son fil)
// GET    /api/assistant/student-questions?courseId=        -> questions des étudiants, anonymes (enseignant)
import { Router } from 'express';

export const STREAM_HEADERS = {
  'content-type': 'application/x-ndjson; charset=utf-8',
  'cache-control': 'no-cache, no-transform',
  'x-accel-buffering': 'no',
};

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

  // Streaming : les en-têtes ne partent qu'au premier événement. Une erreur AVANT (validation,
  // droits, quota) reste donc une réponse HTTP normale (400, 403, 429…) ; une erreur APRÈS
  // devient un événement { type: 'error' }.
  // Pour que les morceaux arrivent UN PAR UN derrière le proxy de Render : pas de compression
  // ni de transformation (no-transform), pas de mise en mémoire tampon (X-Accel-Buffering), et
  // chaque écriture part tout de suite sur le réseau (setNoDelay).
  router.post('/stream', async (req, res) => {
    let open = false;
    const send = (event) => {
      if (!open) {
        res.status(200).set(STREAM_HEADERS);
        res.socket?.setNoDelay(true);
        res.flushHeaders();
        open = true;
      }
      res.write(`${JSON.stringify(event)}\n`);
    };
    try {
      const result = await assistant.message(req.user, req.body ?? {}, { onEvent: send });
      send({ type: 'done', ...result });
      res.end();
    } catch (err) {
      if (!open) throw err; // le middleware d'erreurs répond avec le bon statut
      if (!err.status) console.error(err);
      send({
        type: 'error',
        status: err.status ?? 500,
        error: err.status ? err.message : 'Erreur inattendue. Réessaie.',
        ...(err.code ? { code: err.code } : {}),
      });
      res.end();
    }
  });

  router.post('/feedback', async (req, res) => {
    res.json(await assistant.rate(req.user, req.body ?? {}));
  });
  router.delete('/conversation', async (req, res) => {
    res.json(await assistant.clear(req.user, ctx(req.query)));
  });
  router.get('/student-questions', async (req, res) => {
    res.json(await assistant.studentQuestions(req.user, req.query.courseId));
  });
  return router;
}
