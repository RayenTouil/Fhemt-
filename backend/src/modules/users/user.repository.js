// Le CONTRAT d'accès aux comptes. Les services n'en connaissent que ces méthodes ; deux
// implémentations : user.json.js (fichier JSON) et user.mongo.js (MongoDB).
import { AbstractRepository } from '../../repositories/abstract-repository.js';

export class UserRepository extends AbstractRepository {
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
  /** @returns {Promise<object|null>} recherche insensible à la casse */
  findByEmail(email) { return this.notImplemented('findByEmail'); }
  /** @returns {Promise<object[]>} */
  findByRole(role) { return this.notImplemented('findByRole'); }
  /** @returns {Promise<object>} */
  create(data) { return this.notImplemented('create'); }
  /** @returns {Promise<object|null>} seuls le nom et les préférences changent */
  update(id, changes) { return this.notImplemented('update'); }
}
