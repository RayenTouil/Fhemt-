// Le formulaire de contact du site. Ouvert à tous, même sans compte.
//
// 1. Le message est validé puis ENREGISTRÉ (rien n'est perdu, même si l'envoi échoue).
// 2. Il est envoyé par e-mail à l'équipe (CONTACT_TO), avec « Répondre à » = la personne.
// Si l'envoi échoue, l'erreur est journalisée et la personne voit la même confirmation : son
// message est bien enregistré, l'équipe le retrouvera dans la base.
import { hasErrors, validateContact } from '../../../shared/validation.js';
import { ValidationError } from '../domain/errors.js';
import { contactEmail } from '../notifications/templates.js';

export class ContactService {
  constructor({ contactMessages, email, contactTo = '', logger = console }) {
    this.contactMessages = contactMessages;
    this.email = email;
    this.contactTo = contactTo;
    this.logger = logger;
  }

  async send(input, userId = null) {
    const { value, errors } = validateContact(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    const saved = await this.contactMessages.create({ ...value, userId });
    if (!this.contactTo) {
      this.logger.warn(`Contact : message ${saved.id} enregistré, pas d'e-mail (CONTACT_TO absente).`);
      return saved;
    }
    try {
      await this.email.send({ to: this.contactTo, replyTo: saved.email, ...contactEmail(saved) });
    } catch (err) {
      this.logger.error(`Contact : message ${saved.id} enregistré, mais e-mail non envoyé (${err.message}).`);
    }
    return saved;
  }
}
