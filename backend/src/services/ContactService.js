// Le formulaire de contact du site. Ouvert à tous, même sans compte.
// L'envoi d'un e-mail à l'équipe (Mailjet, prévu dans l'architecture cible) viendra plus tard.
import { hasErrors, validateContact } from '../../../shared/validation.js';
import { ValidationError } from '../domain/errors.js';

export class ContactService {
  constructor({ messages }) {
    this.messages = messages;
  }

  async send(input, userId = null) {
    const { value, errors } = validateContact(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    return this.messages.create({ ...value, userId });
  }
}
