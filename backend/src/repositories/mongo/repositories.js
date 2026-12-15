// Les implémentations MongoDB des contrats de repositories/contracts.js.
// Mêmes méthodes, mêmes résultats que repositories/json : les services ne voient pas la
// différence (les mêmes tests de contrat tournent sur les deux, voir test/contracts/).
import {
  AnswerRepository,
  ConceptRepository,
  ConversationRepository,
  CourseRepository,
  CredentialRepository,
  EnrollmentRepository,
  ExamAttemptRepository,
  ExamRepository,
  LessonRepository,
  MasteryRepository,
  ContactMessageRepository,
  PasswordResetRepository,
  InboxRepository,
  DirectMessageRepository,
  QuestionRepository,
  UserRepository,
} from '../contracts.js';
import { ConflictError } from '../../domain/errors.js';
import { newId, now } from '../common.js';
import { fromDoc, isDuplicateKey, toDoc } from './MongoDatabase.js';

const BY_ORDER = { _seq: 1 }; // l'ordre d'insertion (voir MongoDatabase.js)
const all = async (cursor) => (await cursor.toArray()).map(fromDoc);
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Les champs internes de MongoDB ne viennent jamais des données reçues.
const external = ({ _id, _seq, _v, ...rest }) => rest;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class MongoRepository {
  constructor(db, name) {
    this.db = db;
    this.name = name;
  }
  get col() {
    return this.db.collection(this.name);
  }
  async insert(row) {
    await this.col.insertOne(toDoc(row, this.db.nextSeq()));
    return structuredClone(row);
  }
  async setById(id, changes) {
    const { id: ignored, ...set } = external(changes); // l'identifiant ne change jamais
    const doc = await this.col.findOneAndUpdate({ _id: id }, { $set: { ...set, updatedAt: now() } }, { returnDocument: 'after' });
    return fromDoc(doc);
  }
}

export class MongoCourseRepository extends CourseRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'courses');
  }
  findAll() {
    return all(this.#r.col.find().sort(BY_ORDER));
  }
  async findById(id) {
    return fromDoc(await this.#r.col.findOne({ _id: id }));
  }
  async findByCode(code) {
    const [doc] = await this.#r.col
      .find({ code: { $regex: `^${escapeRegex(code)}$`, $options: 'i' } })
      .sort(BY_ORDER)
      .limit(1)
      .toArray();
    return fromDoc(doc);
  }
  create(data) {
    return this.#r.insert({ id: newId('c'), ...data, createdAt: now() });
  }
  update(id, changes) {
    return this.#r.setById(id, changes);
  }
}

export class MongoEnrollmentRepository extends EnrollmentRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'enrollments');
  }
  async isEnrolled(userId, courseId) {
    return (await this.#r.col.countDocuments({ userId, courseId }, { limit: 1 })) > 0;
  }
  async courseIdsForUser(userId) {
    const rows = await this.#r.col.find({ userId }, { projection: { courseId: 1 } }).sort(BY_ORDER).toArray();
    return rows.map((e) => e.courseId);
  }
  async userIdsForCourse(courseId) {
    const rows = await this.#r.col.find({ courseId }, { projection: { userId: 1 } }).sort(BY_ORDER).toArray();
    return rows.map((e) => e.userId);
  }
  async enroll(userId, courseId) {
    try {
      await this.#r.col.updateOne(
        { userId, courseId },
        { $setOnInsert: { enrolledAt: now(), _seq: this.#r.db.nextSeq() } },
        { upsert: true },
      );
    } catch (err) {
      if (!isDuplicateKey(err)) throw err; // inscrit au même moment par une autre requête : rien à faire
    }
  }
}

export class MongoConceptRepository extends ConceptRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'concepts');
  }
  findByCourse(courseId) {
    return all(this.#r.col.find({ courseId }).sort(BY_ORDER)); // l'ordre d'insertion = l'ordre des chapitres
  }
  async findById(id) {
    return fromDoc(await this.#r.col.findOne({ _id: id }));
  }
  create(data) {
    return this.#r.insert({ id: newId('k'), ...data, createdAt: now() });
  }
  update(id, changes) {
    return this.#r.setById(id, changes);
  }
}

export class MongoLessonRepository extends LessonRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'lessons');
  }
  async findByConcept(conceptId) {
    return fromDoc(await this.#r.col.findOne({ conceptId }));
  }
  async conceptIdsWithLesson(conceptIds) {
    const rows = await this.#r.col
      .find({ conceptId: { $in: [...conceptIds] } }, { projection: { conceptId: 1 } })
      .sort(BY_ORDER)
      .toArray();
    return rows.map((l) => l.conceptId);
  }
  // La leçon est REMPLACÉE en entier (les anciens champs disparaissent), à la même place.
  async save(conceptId, lesson) {
    const saved = { ...external(lesson), conceptId, updatedAt: now() };
    const previous = await this.#r.col.findOne({ conceptId }, { projection: { _seq: 1 } });
    await this.#r.col.replaceOne({ conceptId }, { ...saved, _seq: previous?._seq ?? this.#r.db.nextSeq() }, { upsert: true });
    return structuredClone(saved);
  }
}

export class MongoQuestionRepository extends QuestionRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'questions');
  }
  async findById(id) {
    return fromDoc(await this.#r.col.findOne({ _id: id }));
  }
  findByConcept(conceptId) {
    return all(this.#r.col.find({ conceptId }).sort(BY_ORDER));
  }
  async countByConcept(conceptIds) {
    const rows = await this.#r.col
      .aggregate([{ $match: { conceptId: { $in: [...conceptIds] } } }, { $group: { _id: '$conceptId', n: { $sum: 1 } } }])
      .toArray();
    return Object.fromEntries(rows.map((r) => [r._id, r.n]));
  }
  create(data) {
    return this.#r.insert({ id: newId(`q-${data.conceptId}`), ...data, createdAt: now() });
  }
  update(id, changes) {
    return this.#r.setById(id, changes);
  }
}

export class MongoUserRepository extends UserRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'users');
  }
  async findById(id) {
    return fromDoc(await this.#r.col.findOne({ _id: id }));
  }
  // Les e-mails sont enregistrés en minuscules : la recherche exacte suffit (et utilise l'index).
  async findByEmail(email) {
    return fromDoc(await this.#r.col.findOne({ email: String(email).toLowerCase() }));
  }
  findByRole(role) {
    return all(this.#r.col.find({ role }).sort(BY_ORDER));
  }
  async create({ email, name, role }) {
    try {
      return await this.#r.insert({ id: newId('u'), email: email.toLowerCase(), name, role, createdAt: now() });
    } catch (err) {
      // L'index unique sur l'e-mail : deux inscriptions simultanées avec la même adresse.
      if (isDuplicateKey(err)) throw new ConflictError('Un compte existe déjà avec cette adresse. Connecte-toi.');
      throw err;
    }
  }
  async update(id, { name, preferences }) {
    const user = await this.#r.col.findOne({ _id: id });
    if (!user) return null;
    const set = { updatedAt: now() };
    if (name !== undefined) set.name = name;
    if (preferences !== undefined) set.preferences = { ...user.preferences, ...preferences };
    return fromDoc(await this.#r.col.findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: 'after' }));
  }
  async setPasswordChangedAt(id, at) {
    await this.#r.col.updateOne({ _id: id }, { $set: { passwordChangedAt: at } });
  }
}

// expiresAt est rangé comme une VRAIE date MongoDB (l'index TTL ne marche qu'avec des dates)
// et rendu à l'application au format ISO, comme partout ailleurs.
const resetFromDoc = (doc) => {
  const row = fromDoc(doc);
  if (row?.expiresAt instanceof Date) row.expiresAt = row.expiresAt.toISOString();
  return row;
};

export class MongoPasswordResetRepository extends PasswordResetRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'passwordResets');
  }
  async create({ userId, tokenHash, expiresAt }) {
    const row = { id: newId('pr'), userId, tokenHash, expiresAt, usedAt: null, createdAt: now() };
    await this.#r.col.insertOne({ ...toDoc(row, this.#r.db.nextSeq()), expiresAt: new Date(expiresAt) });
    return structuredClone(row);
  }
  async findByTokenHash(tokenHash) {
    return resetFromDoc(await this.#r.col.findOne({ tokenHash }));
  }
  async markUsed(id) {
    return (await this.#r.col.updateOne({ _id: id, usedAt: null }, { $set: { usedAt: now() } })).modifiedCount === 1;
  }
  async invalidateForUser(userId) {
    await this.#r.col.updateMany({ userId, usedAt: null }, { $set: { usedAt: now() } });
  }
}

export class MongoCredentialRepository extends CredentialRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'credentials');
  }
  async findHashByUserId(userId) {
    return (await this.#r.col.findOne({ userId }, { projection: { passwordHash: 1 } }))?.passwordHash ?? null;
  }
  async save(userId, passwordHash) {
    await this.#r.col.updateOne({ userId }, { $set: { passwordHash, updatedAt: now() } }, { upsert: true });
  }
}

export class MongoMasteryRepository extends MasteryRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'mastery');
  }
  async levelsForUser(userId) {
    return (await this.levelsForUsers([userId])).get(userId);
  }
  async levelsForUsers(userIds) {
    const result = new Map(userIds.map((id) => [id, {}]));
    const rows = await this.#r.col.find({ userId: { $in: [...userIds] } }, { projection: { userId: 1, conceptId: 1, level: 1 } }).toArray();
    for (const m of rows) result.get(m.userId)[m.conceptId] = m.level;
    return result;
  }
  // computeNext est une fonction JavaScript : MongoDB ne peut pas l'exécuter lui-même. On lit
  // le niveau et son numéro de version (_v), puis on écrit SEULEMENT si la version n'a pas
  // bougé entre-temps ; sinon une autre réponse est passée avant : on relit et on recommence.
  async update(userId, conceptId, computeNext) {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const row = await this.#r.col.findOne({ userId, conceptId });
      const before = row?.level;
      const after = computeNext(before);
      if (row) {
        const { matchedCount } = await this.#r.col.updateOne(
          { _id: row._id, _v: row._v ?? null },
          { $set: { level: after, updatedAt: now() }, $inc: { _v: 1 } },
        );
        if (matchedCount === 1) return { before, after };
      } else {
        try {
          await this.#r.col.insertOne({ userId, conceptId, level: after, updatedAt: now(), _v: 1 });
          return { before, after };
        } catch (err) {
          if (!isDuplicateKey(err)) throw err;
        }
      }
      await pause(Math.random() * Math.min(20, attempt + 1)); // laisse passer les autres
    }
    throw new Error('Maîtrise : trop de mises à jour simultanées.');
  }
}

export class MongoAnswerRepository extends AnswerRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'answers');
  }
  async record(entry) {
    await this.#r.insert({ ...external(entry), at: now() });
  }
  findRecent({ userId = null, conceptIds, limit = 50 }) {
    const filter = { conceptId: { $in: [...conceptIds] } };
    if (userId !== null) filter.userId = userId;
    return all(this.#r.col.find(filter).sort({ at: -1, _seq: -1 }).limit(limit));
  }
}

export class MongoConversationRepository extends ConversationRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'conversations');
  }
  async find(userId, threadKey) {
    return fromDoc(await this.#r.col.findOne({ userId, threadKey }));
  }
  async append(userId, threadKey, { courseId = null, conceptId = null }, messages, keep = 50) {
    const added = messages.map((m) => ({ id: newId('msg'), ...m, at: now() }));
    const push = keep > 0 ? { $each: added, $slice: -keep } : { $each: added };
    const update = {
      $setOnInsert: { courseId, conceptId, createdAt: now(), _seq: this.#r.db.nextSeq() },
      $push: { messages: push },
      $set: { updatedAt: now() },
    };
    const run = () => this.#r.col.findOneAndUpdate({ userId, threadKey }, update, { upsert: true, returnDocument: 'after' });
    let doc;
    try {
      doc = await run();
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      doc = await run(); // le fil a été créé au même moment par une autre requête : il existe maintenant
    }
    return fromDoc(doc);
  }
  async remove(userId, threadKey) {
    return (await this.#r.col.deleteOne({ userId, threadKey })).deletedCount > 0;
  }
  findByCourse(courseId) {
    return all(this.#r.col.find({ courseId }).sort(BY_ORDER));
  }
  async rate(userId, threadKey, messageId, rating) {
    const filter = { userId, threadKey, messages: { $elemMatch: { id: messageId, role: 'assistant' } } };
    const update = rating ? { $set: { 'messages.$.rating': rating } } : { $unset: { 'messages.$.rating': '' } };
    return (await this.#r.col.updateOne(filter, update)).matchedCount > 0;
  }
}

// Les messages du formulaire de contact (collection « contactMessages »).
export class MongoContactMessageRepository extends ContactMessageRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'contactMessages');
  }
  create(data) {
    return this.#r.insert({ id: newId('m'), ...data, createdAt: now() });
  }
  findAll() {
    return all(this.#r.col.find().sort(BY_ORDER));
  }
}

export class MongoExamRepository extends ExamRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'exams');
  }
  findByCourse(courseId) {
    return all(this.#r.col.find({ courseId }).sort(BY_ORDER));
  }
  async findById(id) {
    return fromDoc(await this.#r.col.findOne({ _id: id }));
  }
}

export class MongoExamAttemptRepository extends ExamAttemptRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'examAttempts');
  }
  record(attempt) {
    return this.#r.insert({ id: newId('att'), ...attempt, submittedAt: attempt.submittedAt ?? now() });
  }
  findByUserAndExam(userId, examId) {
    return all(this.#r.col.find({ userId, examId }).sort({ submittedAt: -1, _seq: 1 }));
  }
  findByExam(examId) {
    return all(this.#r.col.find({ examId }).sort(BY_ORDER));
  }
}

export class MongoInboxRepository extends InboxRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'inboxThreads');
  }
  async findById(id) {
    return fromDoc(await this.#r.col.findOne({ _id: id }));
  }
  findForUser(userId) {
    return all(this.#r.col.find({ participants: userId }).sort({ lastMessageAt: -1, _seq: -1 }));
  }
  async findOrCreate({ participants, courseId = null }) {
    const sorted = [...participants].sort();
    const pairKey = sorted.join('|');
    const at = now();
    const run = () =>
      this.#r.col.findOneAndUpdate(
        { pairKey, courseId },
        {
          $setOnInsert: {
            _id: newId('th'),
            participants: sorted,
            lastMessage: null,
            lastMessageAt: at,
            unread: Object.fromEntries(sorted.map((id) => [id, 0])),
            createdAt: at,
            _seq: this.#r.db.nextSeq(),
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
    try {
      return fromDoc(await run());
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      return fromDoc(await run()); // créé au même moment par une autre requête : il existe maintenant
    }
  }
  async recordMessage(threadId, recipientId, { senderId, preview, at }) {
    await this.#r.col.updateOne(
      { _id: threadId },
      { $set: { lastMessage: { senderId, preview, at }, lastMessageAt: at }, $inc: { [`unread.${recipientId}`]: 1 } },
    );
  }
  async markRead(threadId, userId) {
    await this.#r.col.updateOne({ _id: threadId }, { $set: { [`unread.${userId}`]: 0 } });
  }
  async unreadTotal(userId) {
    const [row] = await this.#r.col
      .aggregate([{ $match: { participants: userId } }, { $group: { _id: null, total: { $sum: { $ifNull: [`$unread.${userId}`, 0] } } } }])
      .toArray();
    return row?.total ?? 0;
  }
}

export class MongoDirectMessageRepository extends DirectMessageRepository {
  #r;
  constructor(db) {
    super();
    this.#r = new MongoRepository(db, 'directMessages');
  }
  create({ threadId, senderId, text }) {
    return this.#r.insert({ id: newId('dm'), threadId, senderId, text, at: now() });
  }
  async findByThread(threadId, limit = 200) {
    const latest = await this.#r.col.find({ threadId }).sort({ at: -1, _seq: -1 }).limit(limit).toArray();
    return latest.reverse().map(fromDoc);
  }
}

// Fabrique : toutes les implémentations MongoDB branchées sur la même connexion.
export function createMongoRepositories(db) {
  return {
    courses: new MongoCourseRepository(db),
    enrollments: new MongoEnrollmentRepository(db),
    concepts: new MongoConceptRepository(db),
    lessons: new MongoLessonRepository(db),
    questions: new MongoQuestionRepository(db),
    users: new MongoUserRepository(db),
    credentials: new MongoCredentialRepository(db),
    mastery: new MongoMasteryRepository(db),
    answers: new MongoAnswerRepository(db),
    contactMessages: new MongoContactMessageRepository(db),
    passwordResets: new MongoPasswordResetRepository(db),
    inboxThreads: new MongoInboxRepository(db),
    directMessages: new MongoDirectMessageRepository(db),
    conversations: new MongoConversationRepository(db),
    exams: new MongoExamRepository(db),
    examAttempts: new MongoExamAttemptRepository(db),
  };
}
