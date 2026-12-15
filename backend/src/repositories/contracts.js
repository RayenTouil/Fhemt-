// Les CONTRATS d'accès aux données (le motif « Repository »).
//
// Chaque classe ci-dessous est abstraite : elle décrit les opérations dont les services ont
// besoin, sans dire où les données sont rangées. Les services ne dépendent QUE de ces
// contrats (principe d'inversion des dépendances) ; ils reçoivent une implémentation dans
// leur constructeur (voir container.js).
//
// Deux implémentations : repositories/mongo (MongoDB Atlas, en production) et repositories/json
// (un fichier JSON, pour développer hors ligne et pour les tests). container.js choisit l'une
// ou l'autre ; les mêmes tests de contrat (test/contracts/) vérifient qu'elles se comportent
// exactement de la même façon.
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

export class CourseRepository extends AbstractRepository {
  /** @returns {Promise<object[]>} */
  findAll() { return this.notImplemented('findAll'); }
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
  /** @returns {Promise<object|null>} recherche insensible à la casse */
  findByCode(code) { return this.notImplemented('findByCode'); }
  /** @returns {Promise<object>} */
  create(data) { return this.notImplemented('create'); }
  /** @returns {Promise<object|null>} */
  update(id, changes) { return this.notImplemented('update'); }
}

export class EnrollmentRepository extends AbstractRepository {
  /** @returns {Promise<boolean>} */
  isEnrolled(userId, courseId) { return this.notImplemented('isEnrolled'); }
  /** @returns {Promise<string[]>} les identifiants des cours suivis */
  courseIdsForUser(userId) { return this.notImplemented('courseIdsForUser'); }
  /** @returns {Promise<string[]>} les identifiants des étudiants inscrits */
  userIdsForCourse(courseId) { return this.notImplemented('userIdsForCourse'); }
  /** @returns {Promise<void>} sans effet si déjà inscrit */
  enroll(userId, courseId) { return this.notImplemented('enroll'); }
}

// Un « concept » est un chapitre d'un cours ; ses prérequis sont des chapitres du même cours.
export class ConceptRepository extends AbstractRepository {
  /** @returns {Promise<object[]>} les chapitres d'un cours, dans l'ordre */
  findByCourse(courseId) { return this.notImplemented('findByCourse'); }
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
  /** @returns {Promise<object>} ajouté à la fin du cours */
  create(data) { return this.notImplemented('create'); }
  /** @returns {Promise<object|null>} */
  update(id, changes) { return this.notImplemented('update'); }
}

export class LessonRepository extends AbstractRepository {
  /** @returns {Promise<object|null>} la leçon d'un chapitre */
  findByConcept(conceptId) { return this.notImplemented('findByConcept'); }
  /** @returns {Promise<string[]>} les chapitres qui ont une leçon, parmi ceux demandés */
  conceptIdsWithLesson(conceptIds) { return this.notImplemented('conceptIdsWithLesson'); }
  /** @returns {Promise<object>} crée ou remplace la leçon */
  save(conceptId, lesson) { return this.notImplemented('save'); }
}

export class QuestionRepository extends AbstractRepository {
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
  /** @returns {Promise<object[]>} */
  findByConcept(conceptId) { return this.notImplemented('findByConcept'); }
  /** @returns {Promise<Record<string, number>>} { conceptId: nombre de questions } */
  countByConcept(conceptIds) { return this.notImplemented('countByConcept'); }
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
  /**
   * Note la date du dernier changement de mot de passe : les jetons de session émis AVANT
   * sont refusés (AuthService.authenticate), ce qui déconnecte les anciennes sessions.
   * @returns {Promise<void>}
   */
  setPasswordChangedAt(id, at) { return this.notImplemented('setPasswordChangedAt'); }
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
  /** @returns {Promise<void>} l'historique des réponses */
  record(entry) { return this.notImplemented('record'); }
  /**
   * Les réponses les plus récentes sur ces chapitres (d'un étudiant, ou de tous si userId est null).
   * @returns {Promise<object[]>} de la plus récente à la plus ancienne
   */
  findRecent({ userId = null, conceptIds, limit = 50 }) { return this.notImplemented('findRecent'); }
}

// Les demandes « mot de passe oublié » : { id, userId, tokenHash, expiresAt, usedAt, createdAt }.
// On ne garde que l'EMPREINTE (SHA-256) du jeton envoyé par e-mail, jamais le jeton lui-même :
// quelqu'un qui lirait la base ne pourrait pas s'en servir.
export class PasswordResetRepository extends AbstractRepository {
  /** @returns {Promise<object>} la demande enregistrée */
  create({ userId, tokenHash, expiresAt }) { return this.notImplemented('create'); }
  /** @returns {Promise<object|null>} */
  findByTokenHash(tokenHash) { return this.notImplemented('findByTokenHash'); }
  /**
   * Marque la demande comme utilisée, de façon ATOMIQUE : deux requêtes simultanées avec le même
   * lien ne peuvent pas réussir toutes les deux.
   * @returns {Promise<boolean>} vrai si c'est cet appel qui l'a marquée
   */
  markUsed(id) { return this.notImplemented('markUsed'); }
  /** @returns {Promise<void>} toutes les demandes encore valables de cet utilisateur deviennent inutilisables */
  invalidateForUser(userId) { return this.notImplemented('invalidateForUser'); }
}

// LA MESSAGERIE entre utilisateurs (distincte des conversations de l'assistant IA).
// Un FIL relie deux personnes, à propos d'un cours (ou sans cours, pour l'administrateur) :
// { id, participants: [a, b] (triés), pairKey: 'a|b', courseId, lastMessage: { senderId, preview,
//   at } | null, lastMessageAt, unread: { [userId]: nombre de messages non lus }, createdAt }.
export class InboxRepository extends AbstractRepository {
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
  /** @returns {Promise<object[]>} les fils d'une personne, du plus récent au plus ancien */
  findForUser(userId) { return this.notImplemented('findForUser'); }
  /**
   * Le fil entre ces deux personnes pour ce cours ; créé s'il n'existe pas (jamais en double).
   * @returns {Promise<object>}
   */
  findOrCreate({ participants, courseId }) { return this.notImplemented('findOrCreate'); }
  /**
   * Note un nouveau message : aperçu, date, et un non-lu de plus pour le destinataire.
   * @returns {Promise<void>}
   */
  recordMessage(threadId, recipientId, { senderId, preview, at }) { return this.notImplemented('recordMessage'); }
  /** @returns {Promise<void>} plus aucun message non lu pour cette personne dans ce fil */
  markRead(threadId, userId) { return this.notImplemented('markRead'); }
  /** @returns {Promise<number>} le total de ses messages non lus, tous fils confondus */
  unreadTotal(userId) { return this.notImplemented('unreadTotal'); }
}

// Les messages d'un fil : { id, threadId, senderId, text, at }.
export class DirectMessageRepository extends AbstractRepository {
  /** @returns {Promise<object>} le message enregistré */
  create({ threadId, senderId, text }) { return this.notImplemented('create'); }
  /** @returns {Promise<object[]>} les `limit` derniers messages du fil, du plus ancien au plus récent */
  findByThread(threadId, limit) { return this.notImplemented('findByThread'); }
}

// La mémoire de l'assistant : UNE conversation par utilisateur et par « fil » (un chapitre,
// ou le cours en général). { userId, threadKey, courseId, conceptId, messages: [{ id, role, content, at, … }] }
export class ConversationRepository extends AbstractRepository {
  /** @returns {Promise<object|null>} */
  find(userId, threadKey) { return this.notImplemented('find'); }
  /**
   * Ajoute des messages au fil (le crée au besoin) et ne garde que les `keep` derniers.
   * @returns {Promise<object>} la conversation à jour
   */
  append(userId, threadKey, { courseId, conceptId }, messages, keep) { return this.notImplemented('append'); }
  /** @returns {Promise<boolean>} vrai si un fil a été supprimé */
  remove(userId, threadKey) { return this.notImplemented('remove'); }
  /** @returns {Promise<object[]>} toutes les conversations d'un cours */
  findByCourse(courseId) { return this.notImplemented('findByCourse'); }
  /**
   * Note une réponse de l'assistant ('up' | 'down' | null pour annuler).
   * @returns {Promise<boolean>} faux si ce message n'existe pas dans ce fil
   */
  rate(userId, threadKey, messageId, rating) { return this.notImplemented('rate'); }
}

// Les examens blancs d'un cours (contenu, comme les questions) : voir shared/exam-rules.js.
export class ExamRepository extends AbstractRepository {
  /** @returns {Promise<object[]>} les examens d'un cours */
  findByCourse(courseId) { return this.notImplemented('findByCourse'); }
  /** @returns {Promise<object|null>} */
  findById(id) { return this.notImplemented('findById'); }
}

// Les copies rendues : { id, userId, examId, courseId, startedAt, submittedAt, minutes, late,
// responses, score, total, sections, concepts, items }.
export class ExamAttemptRepository extends AbstractRepository {
  /** @returns {Promise<object>} la copie enregistrée */
  record(attempt) { return this.notImplemented('record'); }
  /** @returns {Promise<object[]>} les copies d'un étudiant pour un examen, de la plus récente à la plus ancienne */
  findByUserAndExam(userId, examId) { return this.notImplemented('findByUserAndExam'); }
  /** @returns {Promise<object[]>} toutes les copies d'un examen (vue enseignant) */
  findByExam(examId) { return this.notImplemented('findByExam'); }
}

// Les messages du formulaire de contact (à ne pas confondre avec la messagerie entre
// utilisateurs ni avec les conversations de l'assistant IA).
export class ContactMessageRepository extends AbstractRepository {
  /** @returns {Promise<object>} */
  create(data) { return this.notImplemented('create'); }
  /** @returns {Promise<object[]>} */
  findAll() { return this.notImplemented('findAll'); }
}
