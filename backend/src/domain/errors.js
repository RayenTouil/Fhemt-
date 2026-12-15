// Les erreurs « métier » de l'application : une classe par réponse HTTP d'erreur.
//
// Polymorphisme : le gestionnaire d'erreurs (http/error-handler.js) ne connaît que la classe
// mère AppError. Il lui demande son statut et sa forme JSON (toJSON) sans savoir de quelle
// erreur il s'agit ; ValidationError, par exemple, ajoute le détail champ par champ.
// Les services lancent ces erreurs ; ils ne connaissent ni Express ni `res`.

export class AppError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = new.target.name;
    this.status = status;
  }

  toJSON() {
    return { error: this.message };
  }
}

export class BadRequestError extends AppError {
  constructor(message) {
    super(message, 400);
  }
}

export class ValidationError extends AppError {
  constructor(fields, message = 'Le formulaire contient des erreurs : corrige les champs indiqués.') {
    super(message, 400);
    this.fields = fields;
  }

  toJSON() {
    return { error: this.message, fields: this.fields };
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Connecte-toi d'abord.") {
    super(message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message) {
    super(message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message) {
    super(message, 404);
  }
}

// Un lien « mot de passe oublié » inutilisable. `code` dit pourquoi au site, qui affiche le
// bon message : 'invalid' (faux ou inconnu), 'expired' (plus de 30 min), 'used' (déjà servi).
export class ResetLinkError extends AppError {
  constructor(code, message) {
    super(message, 400);
    this.code = code;
  }

  toJSON() {
    return { error: this.message, code: this.code };
  }
}

export class ConflictError extends AppError {
  constructor(message) {
    super(message, 409);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(retryAfterSeconds) {
    super(`Trop de tentatives. Réessaie dans ${Math.ceil(retryAfterSeconds / 60)} min.`, 429);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// Le service d'IA n'est pas configuré (pas de clé) ou est momentanément indisponible.
export class ServiceUnavailableError extends AppError {
  constructor(message) {
    super(message, 503);
  }
}

// Le fournisseur d'IA refuse pour l'instant (trop de demandes chez lui : Groq répond 429).
// Ce n'est ni une panne ni le quota de l'utilisateur : un message clair, et réessayer plus tard.
export class AiBusyError extends AppError {
  constructor() {
    super("L'assistant est très demandé, réessaie dans une minute.", 503);
    this.code = 'ai_busy';
  }
  toJSON() {
    return { error: this.message, code: this.code };
  }
}

// Le fournisseur d'IA a répondu par une erreur, ou par une réponse inutilisable.
export class BadGatewayError extends AppError {
  constructor(message) {
    super(message, 502);
  }
}
