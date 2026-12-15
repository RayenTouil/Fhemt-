// Les implémentations MongoDB des contrats de repositories/contracts.js.
// Elles renvoient EXACTEMENT les mêmes objets que les implémentations JSON (vérifié par
// test/repositories.contract.test.js) : les services ne voient aucune différence.
//
// Deux habitudes partout :
//  - lean() + projection HIDDEN : des objets JavaScript simples, sans l'_id interne de MongoDB ;
//  - tri par _id croissant quand l'ordre compte : c'est l'ordre d'insertion, comme dans le
//    tableau du fichier JSON.
import {
  AnswerRepository,
  ChapterRepository,
  ConversationRepository,
  CourseRepository,
  CredentialRepository,
  EnrollmentRepository,
  ExamAttemptRepository,
  ExamRepository,
  LessonRepository,
  MasteryRepository,
  MessageRepository,
  QuestionRepository,
  UserRepository,
} from '../contracts.js';
import { newId, now } from '../ids.js';

const HIDDEN = { _id: 0 };
const AFTER = { returnDocument: 'after', projection: HIDDEN, lean: true };
const DUPLICATE_KEY = 11000; // code d'erreur MongoDB : un index unique refuse l'écriture
const isDuplicate = (err) => err?.code === DUPLICATE_KEY;
const escapeRegExp = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class MongoCourseRepository extends CourseRepository {
  constructor(db) {
    super();
    this.model = db.model('courses');
  }
  findAll() {
    return this.model.find({}, HIDDEN).sort({ _id: 1 }).lean();
  }
  findById(id) {
    return this.model.findOne({ id }, HIDDEN).lean();
  }
  findByCode(code) {
    return this.model.findOne({ code: new RegExp(`^${escapeRegExp(code)}$`, 'i') }, HIDDEN).lean();
  }
  async create(data) {
    const course = { id: newId('c'), ...data, createdAt: now() };
    await this.model.create(course);
    return course;
  }
  update(id, changes) {
    return this.model.findOneAndUpdate({ id }, { $set: { ...changes, updatedAt: now() } }, AFTER);
  }
}

export class MongoEnrollmentRepository extends EnrollmentRepository {
  constructor(db) {
    super();
    this.model = db.model('enrollments');
  }
  async isEnrolled(userId, courseId) {
    return (await this.model.exists({ userId, courseId })) !== null;
  }
  async courseIdsForUser(userId) {
    return (await this.model.find({ userId }, { courseId: 1 }).sort({ _id: 1 }).lean()).map((e) => e.courseId);
  }
  async userIdsForCourse(courseId) {
    return (await this.model.find({ courseId }, { userId: 1 }).sort({ _id: 1 }).lean()).map((e) => e.userId);
  }
  async enroll(userId, courseId) {
    try {
      await this.model.updateOne({ userId, courseId }, { $setOnInsert: { enrolledAt: now() } }, { upsert: true });
    } catch (err) {
      if (!isDuplicate(err)) throw err; // deux clics en même temps : déjà inscrit, très bien
    }
  }
}

export class MongoChapterRepository extends ChapterRepository {
  constructor(db) {
    super();
    this.model = db.model('chapters');
  }
  // `order` est un détail de rangement : il ne sort pas du repository.
  findByCourse(courseId) {
    return this.model.find({ courseId }, { ...HIDDEN, order: 0 }).sort({ order: 1 }).lean();
  }
  findById(id) {
    return this.model.findOne({ id }, { ...HIDDEN, order: 0 }).lean();
  }
  async create(data) {
    const last = await this.model.findOne({ courseId: data.courseId }, { order: 1 }).sort({ order: -1 }).lean();
    const chapter = { id: newId('k'), ...data, createdAt: now() };
    await this.model.create({ ...chapter, order: (last?.order ?? -1) + 1 }); // à la fin du cours
    return chapter;
  }
  update(id, changes) {
    return this.model.findOneAndUpdate(
      { id },
      { $set: { ...changes, updatedAt: now() } },
      { ...AFTER, projection: { ...HIDDEN, order: 0 } },
    );
  }
}

export class MongoLessonRepository extends LessonRepository {
  constructor(db) {
    super();
    this.model = db.model('lessons');
  }
  findByChapter(chapterId) {
    return this.model.findOne({ chapterId }, HIDDEN).lean();
  }
  async chapterIdsWithLesson(chapterIds) {
    return (await this.model.find({ chapterId: { $in: chapterIds } }, { chapterId: 1 }).sort({ _id: 1 }).lean()).map(
      (l) => l.chapterId,
    );
  }
  async save(chapterId, lesson) {
    const saved = { ...lesson, chapterId, updatedAt: now() };
    await this.model.replaceOne({ chapterId }, saved, { upsert: true });
    return saved;
  }
}

export class MongoQuestionRepository extends QuestionRepository {
  constructor(db) {
    super();
    this.model = db.model('questions');
  }
  findById(id) {
    return this.model.findOne({ id }, HIDDEN).lean();
  }
  findByChapter(chapterId) {
    return this.model.find({ chapterId }, HIDDEN).sort({ _id: 1 }).lean();
  }
  async countByChapter(chapterIds) {
    const rows = await this.model.aggregate([
      { $match: { chapterId: { $in: chapterIds } } },
      { $group: { _id: '$chapterId', count: { $sum: 1 } } },
    ]);
    return Object.fromEntries(rows.map((r) => [r._id, r.count]));
  }
  async create(data) {
    const question = { id: newId(`q-${data.chapterId}`), ...data, createdAt: now() };
    await this.model.create(question);
    return question;
  }
  update(id, changes) {
    return this.model.findOneAndUpdate({ id }, { $set: { ...changes, updatedAt: now() } }, AFTER);
  }
}

export class MongoUserRepository extends UserRepository {
  constructor(db) {
    super();
    this.model = db.model('users');
  }
  findById(id) {
    return this.model.findOne({ id }, HIDDEN).lean();
  }
  findByEmail(email) {
    return this.model.findOne({ email: String(email).toLowerCase() }, HIDDEN).lean();
  }
  findByRole(role) {
    return this.model.find({ role }, HIDDEN).sort({ _id: 1 }).lean();
  }
  async create({ email, name, role }) {
    const user = { id: newId('u'), email: email.toLowerCase(), name, role, createdAt: now() };
    await this.model.create(user);
    return user;
  }
  // Seuls le nom et les préférences changent ; les préférences reçues complètent les anciennes.
  update(id, { name, preferences }) {
    const set = { updatedAt: now() };
    if (name !== undefined) set.name = name;
    for (const [key, value] of Object.entries(preferences ?? {})) set[`preferences.${key}`] = value;
    return this.model.findOneAndUpdate({ id }, { $set: set }, AFTER);
  }
}

export class MongoCredentialRepository extends CredentialRepository {
  constructor(db) {
    super();
    this.model = db.model('credentials');
  }
  async findHashByUserId(userId) {
    return (await this.model.findOne({ userId }, { passwordHash: 1 }).lean())?.passwordHash ?? null;
  }
  async save(userId, passwordHash) {
    await this.model.updateOne({ userId }, { $set: { passwordHash, updatedAt: now() } }, { upsert: true });
  }
}

export class MongoMasteryRepository extends MasteryRepository {
  constructor(db) {
    super();
    this.model = db.model('mastery');
  }
  async levelsForUser(userId) {
    return (await this.levelsForUsers([userId])).get(userId);
  }
  async levelsForUsers(userIds) {
    const result = new Map(userIds.map((id) => [id, {}]));
    for (const m of await this.model.find({ userId: { $in: userIds } }, { userId: 1, chapterId: 1, level: 1 }).lean()) {
      result.get(m.userId)[m.chapterId] = m.level;
    }
    return result;
  }
  // Lecture puis écriture ATOMIQUES, par « comparer puis échanger » : on n'écrit le nouveau
  // niveau que si personne ne l'a changé depuis notre lecture ; sinon on relit et on recommence.
  // Deux réponses simultanées sont donc toutes les deux comptées.
  async update(userId, chapterId, computeNext) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const row = await this.model.findOne({ userId, chapterId }, { level: 1 }).lean();
      const before = row?.level;
      const after = computeNext(before);
      if (row) {
        const { matchedCount } = await this.model.updateOne(
          { userId, chapterId, level: before },
          { $set: { level: after, updatedAt: now() } },
        );
        if (matchedCount === 1) return { before, after };
      } else {
        try {
          await this.model.create({ userId, chapterId, level: after, updatedAt: now() });
          return { before, after };
        } catch (err) {
          if (!isDuplicate(err)) throw err; // une autre réponse l'a créé juste avant : on recommence
        }
      }
    }
    throw new Error('Maîtrise : trop de mises à jour simultanées, réessaie.');
  }
}

export class MongoAnswerRepository extends AnswerRepository {
  constructor(db) {
    super();
    this.model = db.model('answers');
  }
  async record(entry) {
    await this.model.create({ ...entry, at: now() });
  }
  findRecent({ userId = null, chapterIds, limit = 50 }) {
    const filter = { chapterId: { $in: chapterIds }, ...(userId === null ? {} : { userId }) };
    return this.model.find(filter, HIDDEN).sort({ _id: -1 }).limit(limit).lean();
  }
}

export class MongoConversationRepository extends ConversationRepository {
  constructor(db) {
    super();
    this.model = db.model('conversations');
  }
  find(userId, threadKey) {
    return this.model.findOne({ userId, threadKey }, HIDDEN).lean();
  }
  // Ajoute les messages et ne garde que les `keep` derniers ($slice), en une seule écriture.
  async append(userId, threadKey, { courseId = null, chapterId = null }, messages, keep = 50) {
    const at = now();
    const update = {
      $setOnInsert: { courseId, chapterId, createdAt: at },
      $push: { messages: { $each: messages.map((m) => ({ id: newId('msg'), ...m, at })), $slice: -keep } },
      $set: { updatedAt: at },
    };
    try {
      return await this.model.findOneAndUpdate({ userId, threadKey }, update, { ...AFTER, upsert: true });
    } catch (err) {
      if (!isDuplicate(err)) throw err; // le fil a été créé au même instant : on y ajoute
      return this.model.findOneAndUpdate({ userId, threadKey }, update, AFTER);
    }
  }
  async remove(userId, threadKey) {
    return (await this.model.deleteOne({ userId, threadKey })).deletedCount > 0;
  }
  findByCourse(courseId) {
    return this.model.find({ courseId }, HIDDEN).sort({ _id: 1 }).lean();
  }
  async rate(userId, threadKey, messageId, rating) {
    const filter = { userId, threadKey, messages: { $elemMatch: { id: messageId, role: 'assistant' } } };
    const change = rating ? { $set: { 'messages.$.rating': rating } } : { $unset: { 'messages.$.rating': '' } };
    return (await this.model.updateOne(filter, change)).matchedCount > 0;
  }
}

export class MongoMessageRepository extends MessageRepository {
  constructor(db) {
    super();
    this.model = db.model('messages');
  }
  async create(data) {
    const message = { id: newId('m'), ...data, createdAt: now() };
    await this.model.create(message);
    return message;
  }
  findAll() {
    return this.model.find({}, HIDDEN).sort({ _id: 1 }).lean();
  }
}

export class MongoExamRepository extends ExamRepository {
  constructor(db) {
    super();
    this.model = db.model('exams');
  }
  findByCourse(courseId) {
    return this.model.find({ courseId }, HIDDEN).sort({ _id: 1 }).lean();
  }
  findById(id) {
    return this.model.findOne({ id }, HIDDEN).lean();
  }
}

export class MongoExamAttemptRepository extends ExamAttemptRepository {
  constructor(db) {
    super();
    this.model = db.model('examAttempts');
  }
  async record(attempt) {
    const row = { id: newId('att'), ...attempt, submittedAt: attempt.submittedAt ?? now() };
    await this.model.create(row);
    return row;
  }
  findByUserAndExam(userId, examId) {
    return this.model.find({ userId, examId }, HIDDEN).sort({ submittedAt: -1, _id: -1 }).lean();
  }
  findByExam(examId) {
    return this.model.find({ examId }, HIDDEN).sort({ _id: 1 }).lean();
  }
}

// Fabrique : toutes les implémentations MongoDB branchées sur la même base.
export function createMongoRepositories(db) {
  return {
    courses: new MongoCourseRepository(db),
    enrollments: new MongoEnrollmentRepository(db),
    chapters: new MongoChapterRepository(db),
    lessons: new MongoLessonRepository(db),
    questions: new MongoQuestionRepository(db),
    users: new MongoUserRepository(db),
    credentials: new MongoCredentialRepository(db),
    mastery: new MongoMasteryRepository(db),
    answers: new MongoAnswerRepository(db),
    messages: new MongoMessageRepository(db),
    conversations: new MongoConversationRepository(db),
    exams: new MongoExamRepository(db),
    examAttempts: new MongoExamAttemptRepository(db),
  };
}
