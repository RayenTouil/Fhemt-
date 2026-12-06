// Les CONTRATS d'accès aux données (le motif « Repository »).
//
// Chaque classe ci-dessous est abstraite : elle décrit les opérations dont les services ont
// besoin, sans dire où les données sont rangées. Les services ne dépendent QUE de ces
// contrats (principe d'inversion des dépendances) ; ils reçoivent une implémentation dans
// leur constructeur (voir container.js).
//
// Implémentation actuelle : repositories/json (un fichier JSON, pour le MVP).
// Implémentation prévue  : repositories/mongo, qui étendra les mêmes classes.
// Passer à MongoDB = écrire ces classes et changer UNE ligne dans container.js.
//
// Toutes les méthodes sont asynchrones (elles renvoient une Promise), comme le sera
// n'importe quelle vraie base de données. Elles renvoient des COPIES : modifier un objet
// reçu ne modifie jamais la base sans passer par une méthode du repository.

class AbstractRepository {
  constructor() {
    if (new.target === AbstractRepository || Object.getPrototypeOf(new.target) === AbstractRepository) {
      throw new TypeError(`${new.target.name} est abstraite : utilise une implémentation (ex. Json${new.target.name}).`);
    }
  }

  notImplemented(method) {
    return Promise.reject(new Error(`${this.constructor.name}.${method}() n'est pas implémentée.`));
  }
}

export class ConceptRepository extends AbstractRepository {
  /** @returns {Promise<object[]>} les concepts, dans l'ordre du cours */
  findAll() { return this.notImplemented('findAll'); }
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
}

export class QuestionRepository extends AbstractRepository {
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
  /** @returns {Promise<object[]>} */
  findByConcept(conceptId) { return this.notImplemented('findByConcept'); }
  /** @returns {Promise<Record<string, number>>} { conceptId: nombre de questions } */
  countByConcept() { return this.notImplemented('countByConcept'); }
  /** @returns {Promise<object>} la question créée */
  create(data) { return this.notImplemented('create'); }
  /** @returns {Promise<object|null>} la question modifiée, null si elle n'existe pas */
  update(id, changes) { return this.notImplemented('update'); }
}

export class UserRepository extends AbstractRepository {
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
  /** @returns {Promise<object|null>} recherche insensible à la casse */
  findByEmail(email) { return this.notImplemented('findByEmail'); }
  /** @returns {Promise<object[]>} */
  findByRole(role) { return this.notImplemented('findByRole'); }
  /** @returns {Promise<object>} */
  create(data) { return this.notImplemented('create'); }
  /** @returns {Promise<object|null>} */
  update(id, changes) { return this.notImplemented('update'); }
}

// Les mots de passe sont rangés À PART des utilisateurs : un objet User renvoyé par l'API
// ne peut donc jamais contenir d'empreinte de mot de passe, même par erreur.
export class CredentialRepository extends AbstractRepository {
  /** @returns {Promise<string|null>} l'empreinte du mot de passe */
  findHashByUserId(userId) { return this.notImplemented('findHashByUserId'); }
  /** @returns {Promise<void>} */
  save(userId, passwordHash) { return this.notImplemented('save'); }
}

export class MasteryRepository extends AbstractRepository {
  /** @returns {Promise<Record<string, number>>} { conceptId: niveau } */
  levelsForUser(userId) { return this.notImplemented('levelsForUser'); }
  /** @returns {Promise<Map<string, Record<string, number>>>} en UNE requête (pas une par étudiant) */
  levelsForUsers(userIds) { return this.notImplemented('levelsForUsers'); }
  /**
   * Lit puis écrit un niveau de façon ATOMIQUE : deux réponses envoyées en même temps ne
   * peuvent pas se marcher dessus (avec MongoDB : un findOneAndUpdate).
   * @param {(current: number|undefined) => number} computeNext
   * @returns {Promise<{ before: number|undefined, after: number }>}
   */
  update(userId, conceptId, computeNext) { return this.notImplemented('update'); }
}

export class AnswerRepository extends AbstractRepository {
  /** @returns {Promise<void>} l'historique des réponses (pour de futures statistiques) */
  record(entry) { return this.notImplemented('record'); }
}

export class MessageRepository extends AbstractRepository {
  /** @returns {Promise<object>} */
  create(data) { return this.notImplemented('create'); }
  /** @returns {Promise<object[]>} */
  findAll() { return this.notImplemented('findAll'); }
}
