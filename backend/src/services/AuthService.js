// Inscription, connexion et vérification des jetons.
// Le service ne connaît ni Express ni le stockage concret : il reçoit des repositories (des
// contrats) et deux outils de sécurité dans son constructeur (injection de dépendances).
import { validateLogin, validateRegistration, hasErrors } from '../../../shared/validation.js';
import { ConflictError, UnauthorizedError, ValidationError } from '../domain/errors.js';

const BAD_CREDENTIALS = 'E-mail ou mot de passe incorrect.';

export class AuthService {
  #dummyHash = null;

  constructor({ users, credentials, hasher, tokens }) {
    this.users = users;
    this.credentials = credentials;
    this.hasher = hasher;
    this.tokens = tokens;
  }

  // Un nouveau compte est TOUJOURS étudiant : le rôle est décidé ici, jamais par le client.
  async register(input) {
    const { value, errors } = validateRegistration(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    if (await this.users.findByEmail(value.email)) {
      throw new ConflictError('Un compte existe déjà avec cette adresse. Connecte-toi.');
    }
    const passwordHash = await this.hasher.hash(value.password);
    const user = await this.users.create({ email: value.email, name: value.name, role: 'student' });
    await this.credentials.save(user.id, passwordHash);
    return this.#session(user);
  }

  async login(input) {
    const { value, errors } = validateLogin(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    const user = await this.users.findByEmail(value.email);
    const hash = user ? await this.credentials.findHashByUserId(user.id) : null;
    // Même travail (et donc même durée) que le compte existe ou non : la réponse ne révèle
    // pas quelles adresses ont un compte.
    const ok = await this.hasher.verify(value.password, hash ?? (await this.#dummy()));
    if (!user || !hash || !ok) throw new UnauthorizedError(BAD_CREDENTIALS);
    return this.#session(user);
  }

  // Le jeton -> l'utilisateur à jour (son rôle est relu à chaque requête), ou null.
  // Un jeton émis AVANT le dernier changement de mot de passe est refusé : réinitialiser son
  // mot de passe déconnecte toutes les anciennes sessions (un autre ordinateur, un voleur…).
  async authenticate(token) {
    const payload = this.tokens.verifyPayload(token);
    if (!payload) return null;
    const user = await this.users.findById(payload.userId);
    if (!user) return null;
    const changedAt = user.passwordChangedAt ? Date.parse(user.passwordChangedAt) : 0;
    return payload.issuedAtMs < changedAt ? null : user;
  }

  #session(user) {
    return { user, token: this.tokens.issue(user.id) };
  }

  async #dummy() {
    this.#dummyHash ??= await this.hasher.hash('mot-de-passe-factice');
    return this.#dummyHash;
  }
}
