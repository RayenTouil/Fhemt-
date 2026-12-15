// « Mot de passe oublié » : un lien à usage unique, valable 30 minutes, envoyé par e-mail.
//
// 1. requestReset({ email }) répond TOUJOURS la même chose, que le compte existe ou non : la
//    réponse ne révèle pas qui a un compte. Le travail (jeton, e-mail) se fait en arrière-plan,
//    pour que la durée de la réponse ne le révèle pas non plus.
// 2. Le jeton : 32 octets aléatoires. Seule son EMPREINTE SHA-256 est enregistrée : une copie de
//    la base ne permet pas de changer un mot de passe.
// 3. resetPassword({ token, password }) vérifie le jeton (connu, pas expiré, pas déjà utilisé),
//    applique la règle de l'inscription, enregistre le nouveau mot de passe et note la date du
//    changement : les anciennes sessions sont alors refusées (AuthService.authenticate).
import { createHash, randomBytes } from 'node:crypto';
import { hasErrors, validateForgotPassword, validateResetPassword } from '../../../shared/validation.js';
import { ResetLinkError, ValidationError } from '../domain/errors.js';
import { passwordResetEmail } from '../notifications/templates.js';

export const RESET_TTL_MINUTES = 30;
export const RESET_REQUESTED =
  'Si un compte existe avec cette adresse, un e-mail vient de partir avec un lien valable 30 minutes. Pense à regarder dans les indésirables.';
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

export class PasswordResetService {
  #pending = new Set();

  constructor({ users, credentials, passwordResets, hasher, email, appUrl, logger = console, now = () => Date.now() }) {
    this.users = users;
    this.credentials = credentials;
    this.passwordResets = passwordResets;
    this.hasher = hasher;
    this.email = email;
    this.appUrl = appUrl;
    this.logger = logger;
    this.now = now;
  }

  async requestReset(input) {
    const { value, errors } = validateForgotPassword(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    const job = this.#sendLink(value.email).catch((err) => {
      this.logger.error(`Mot de passe oublié : lien non envoyé (${err.message}).`);
    });
    this.#pending.add(job);
    job.finally(() => this.#pending.delete(job));
    return { ok: true, message: RESET_REQUESTED };
  }

  // Attend la fin des envois en cours (tests, arrêt du serveur).
  async idle() {
    await Promise.all(this.#pending);
  }

  async #sendLink(email) {
    const user = await this.users.findByEmail(email);
    if (!user) return;
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(this.now() + RESET_TTL_MINUTES * 60 * 1000).toISOString();
    await this.passwordResets.create({ userId: user.id, tokenHash: sha256(token), expiresAt });
    const link = `${this.appUrl}/reset-password?token=${token}`;
    await this.email.send({ to: user.email, ...passwordResetEmail({ name: user.name, link, minutes: RESET_TTL_MINUTES }) });
  }

  async resetPassword(input) {
    const { value, errors } = validateResetPassword(input);
    if (errors.token) throw new ResetLinkError('invalid', "Ce lien n'est pas valable. Demande un nouveau lien.");
    if (hasErrors(errors)) throw new ValidationError(errors);

    const request = await this.passwordResets.findByTokenHash(sha256(value.token));
    if (!request) throw new ResetLinkError('invalid', "Ce lien n'est pas (ou plus) valable. Demande un nouveau lien.");
    if (request.usedAt) throw new ResetLinkError('used', 'Ce lien a déjà servi. Si besoin, demande un nouveau lien.');
    if (Date.parse(request.expiresAt) <= this.now()) {
      throw new ResetLinkError('expired', `Ce lien a expiré : il n'est valable que ${RESET_TTL_MINUTES} minutes. Demande un nouveau lien.`);
    }
    // Marqué AVANT de changer le mot de passe, et de façon atomique : deux clics simultanés
    // sur le même lien ne passent pas tous les deux.
    if (!(await this.passwordResets.markUsed(request.id))) {
      throw new ResetLinkError('used', 'Ce lien a déjà servi. Si besoin, demande un nouveau lien.');
    }
    const user = await this.users.findById(request.userId);
    if (!user) throw new ResetLinkError('invalid', "Ce lien n'est pas (ou plus) valable. Demande un nouveau lien.");

    await this.credentials.save(user.id, await this.hasher.hash(value.password));
    await this.users.setPasswordChangedAt(user.id, new Date(this.now()).toISOString());
    await this.passwordResets.invalidateForUser(user.id); // les autres liens envoyés ne servent plus
    return { ok: true, message: 'Mot de passe changé. Connecte-toi avec ton nouveau mot de passe.' };
  }
}
