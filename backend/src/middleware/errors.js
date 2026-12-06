// Gestion centrale des erreurs : chaque erreur devient une réponse JSON propre.
// (Express 5 envoie ici aussi les erreurs des fonctions async, sans try/catch.)
import { AppError } from '../domain/errors.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Aucune route pour ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // Polymorphisme : chaque sous-classe d'AppError connaît son statut et sa forme JSON.
  if (err instanceof AppError) return res.status(err.status).json(err.toJSON());
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: "Le corps de la requête n'est pas un JSON valide." });
  }
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.expose ? err.message : 'Requête invalide.' });
  }
  console.error(err); // une vraie erreur du serveur : on la journalise, sans la montrer au client
  res.status(500).json({ error: 'Erreur du serveur.' });
}
