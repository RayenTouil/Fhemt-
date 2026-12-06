// Contrôle d'accès.
//
// Vérification 0 (authentification) : le navigateur envoie « Authorization: Bearer <jeton> »,
// un jeton SIGNÉ par le serveur à la connexion (voir security/TokenService.js). Un jeton
// modifié, expiré ou absent = personne n'est connecté.
// Vérification 1 (autorisation, RBAC) : le rôle de l'utilisateur permet-il cette action ?
// Le rôle est relu dans la base à chaque requête : un changement de rôle s'applique tout de suite.
import { ForbiddenError, UnauthorizedError } from '../domain/errors.js';

const ROLE_LABELS = { student: 'étudiant', teacher: 'enseignant', admin: 'administrateur' };

function bearerToken(req) {
  const [scheme, token] = (req.header('authorization') || '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

export function createAuthMiddleware(authService) {
  // req.user = l'utilisateur connecté, ou null (routes ouvertes à tous, comme /contact).
  async function optionalUser(req, res, next) {
    const token = bearerToken(req);
    req.user = token ? await authService.authenticate(token) : null;
    next();
  }

  async function requireUser(req, res, next) {
    const token = bearerToken(req);
    const user = token ? await authService.authenticate(token) : null;
    if (!user) throw new UnauthorizedError();
    req.user = user;
    next();
  }

  return { optionalUser, requireUser };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      const allowed = roles.map((r) => ROLE_LABELS[r] || r).join(' ou ');
      throw new ForbiddenError(`Cette page est réservée aux comptes ${allowed}.`);
    }
    next();
  };
}
