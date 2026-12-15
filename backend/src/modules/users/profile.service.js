// Le profil de l'utilisateur connecté (page /profile). Jamais l'e-mail ni le rôle.
import { hasErrors, validateProfile } from '../../../../shared/validation.js';
import { BadRequestError, UnauthorizedError, ValidationError } from '../../domain/errors.js';

export class ProfileService {
  constructor({ users }) {
    this.users = users;
  }

  async update(userId, input) {
    const { value, errors } = validateProfile(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    if (value.name === undefined && value.preferences === undefined) {
      throw new BadRequestError('Rien à modifier : envoie un nom ou des préférences.');
    }
    const user = await this.users.update(userId, value);
    if (!user) throw new UnauthorizedError();
    return user;
  }
}
