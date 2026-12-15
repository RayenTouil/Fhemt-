// Les implémentations JSON des contrats de repositories/contracts.js.
// Chaque classe ÉTEND son contrat : partout où un service attend un UserRepository, on peut
// lui donner un JsonUserRepository aujourd'hui, un MongoUserRepository demain.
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

// Un identifiant court et unique : préfixe + date + hasard (ex. « m-mi3k2x-4f1a »).
export const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const now = () => new Date().toISOString();
const copy = (value) => (value == null ? null : structuredClone(value));

export class JsonCourseRepository extends CourseRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findAll() {
    return copy(this.db.collection('courses'));
  }
  async findById(id) {
    return copy(this.db.collection('courses').find((c) => c.id === id));
  }
  async findByCode(code) {
    const wanted = String(code).toUpperCase();
    return copy(this.db.collection('courses').find((c) => c.code.toUpperCase() === wanted));
  }
  create(data) {
    return this.db.transaction((d) => {
      const course = { id: newId('c'), ...data, createdAt: now() };
      d.courses.push(course);
      return copy(course);
    });
  }
  update(id, changes) {
    return this.db.transaction((d) => {
      const course = d.courses.find((c) => c.id === id);
      if (!course) return null;
      Object.assign(course, changes, { updatedAt: now() });
      return copy(course);
    });
  }
}

export class JsonEnrollmentRepository extends EnrollmentRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async isEnrolled(userId, courseId) {
    return this.db.collection('enrollments').some((e) => e.userId === userId && e.courseId === courseId);
  }
  async courseIdsForUser(userId) {
    return this.db.collection('enrollments').filter((e) => e.userId === userId).map((e) => e.courseId);
  }
  async userIdsForCourse(courseId) {
    return this.db.collection('enrollments').filter((e) => e.courseId === courseId).map((e) => e.userId);
  }
  enroll(userId, courseId) {
    return this.db.transaction((d) => {
      if (!d.enrollments.some((e) => e.userId === userId && e.courseId === courseId)) {
        d.enrollments.push({ userId, courseId, enrolledAt: now() });
      }
    });
  }
}

export class JsonChapterRepository extends ChapterRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findByCourse(courseId) {
    return copy(this.db.collection('chapters').filter((c) => c.courseId === courseId));
  }
  async findById(id) {
    return copy(this.db.collection('chapters').find((c) => c.id === id));
  }
  create(data) {
    return this.db.transaction((d) => {
      const chapter = { id: newId('k'), ...data, createdAt: now() };
      d.chapters.push(chapter); // l'ordre du tableau = l'ordre des chapitres
      return copy(chapter);
    });
  }
  update(id, changes) {
    return this.db.transaction((d) => {
      const chapter = d.chapters.find((c) => c.id === id);
      if (!chapter) return null;
      Object.assign(chapter, changes, { updatedAt: now() });
      return copy(chapter);
    });
  }
}

export class JsonLessonRepository extends LessonRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findByChapter(chapterId) {
    return copy(this.db.collection('lessons').find((l) => l.chapterId === chapterId));
  }
  async chapterIdsWithLesson(chapterIds) {
    const wanted = new Set(chapterIds);
    return this.db.collection('lessons').filter((l) => wanted.has(l.chapterId)).map((l) => l.chapterId);
  }
  save(chapterId, lesson) {
    return this.db.transaction((d) => {
      const saved = { ...lesson, chapterId, updatedAt: now() };
      const i = d.lessons.findIndex((l) => l.chapterId === chapterId);
      if (i >= 0) d.lessons[i] = saved;
      else d.lessons.push(saved);
      return copy(saved);
    });
  }
}

export class JsonQuestionRepository extends QuestionRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findById(id) {
    return copy(this.db.collection('questions').find((q) => q.id === id));
  }
  async findByChapter(chapterId) {
    return copy(this.db.collection('questions').filter((q) => q.chapterId === chapterId));
  }
  async countByChapter(chapterIds) {
    const wanted = new Set(chapterIds);
    const counts = {};
    for (const q of this.db.collection('questions')) {
      if (wanted.has(q.chapterId)) counts[q.chapterId] = (counts[q.chapterId] ?? 0) + 1;
    }
    return counts;
  }
  create(data) {
    return this.db.transaction((d) => {
      const question = { id: newId(`q-${data.chapterId}`), ...data, createdAt: now() };
      d.questions.push(question);
      return copy(question);
    });
  }
  update(id, changes) {
    return this.db.transaction((d) => {
      const question = d.questions.find((q) => q.id === id);
      if (!question) return null;
      Object.assign(question, changes, { updatedAt: now() });
      return copy(question);
    });
  }
}

export class JsonUserRepository extends UserRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findById(id) {
    return copy(this.db.collection('users').find((u) => u.id === id));
  }
  async findByEmail(email) {
    const wanted = String(email).toLowerCase();
    return copy(this.db.collection('users').find((u) => u.email.toLowerCase() === wanted));
  }
  async findByRole(role) {
    return copy(this.db.collection('users').filter((u) => u.role === role));
  }
  create({ email, name, role }) {
    return this.db.transaction((d) => {
      const user = { id: newId('u'), email: email.toLowerCase(), name, role, createdAt: now() };
      d.users.push(user);
      return copy(user);
    });
  }
  update(id, { name, preferences }) {
    return this.db.transaction((d) => {
      const user = d.users.find((u) => u.id === id);
      if (!user) return null;
      if (name !== undefined) user.name = name;
      if (preferences !== undefined) user.preferences = { ...user.preferences, ...preferences };
      user.updatedAt = now();
      return copy(user);
    });
  }
}

export class JsonCredentialRepository extends CredentialRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findHashByUserId(userId) {
    return this.db.collection('credentials').find((c) => c.userId === userId)?.passwordHash ?? null;
  }
  save(userId, passwordHash) {
    return this.db.transaction((d) => {
      const row = d.credentials.find((c) => c.userId === userId);
      if (row) Object.assign(row, { passwordHash, updatedAt: now() });
      else d.credentials.push({ userId, passwordHash, updatedAt: now() });
    });
  }
}

export class JsonMasteryRepository extends MasteryRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async levelsForUser(userId) {
    return (await this.levelsForUsers([userId])).get(userId);
  }
  async levelsForUsers(userIds) {
    const result = new Map(userIds.map((id) => [id, {}]));
    for (const m of this.db.collection('mastery')) {
      const levels = result.get(m.userId);
      if (levels) levels[m.chapterId] = m.level;
    }
    return result;
  }
  update(userId, chapterId, computeNext) {
    // Lecture ET écriture dans la même transaction : aucune autre écriture ne passe entre les deux.
    return this.db.transaction((d) => {
      const row = d.mastery.find((m) => m.userId === userId && m.chapterId === chapterId);
      const before = row?.level;
      const after = computeNext(before);
      if (row) Object.assign(row, { level: after, updatedAt: now() });
      else d.mastery.push({ userId, chapterId, level: after, updatedAt: now() });
      return { before, after };
    });
  }
}

export class JsonAnswerRepository extends AnswerRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async record(entry) {
    await this.db.transaction((d) => {
      d.answers.push({ ...entry, at: now() });
    });
  }
  async findRecent({ userId = null, chapterIds, limit = 50 }) {
    const wanted = new Set(chapterIds);
    const rows = this.db
      .collection('answers')
      .filter((a) => wanted.has(a.chapterId) && (userId === null || a.userId === userId));
    return copy(rows.slice(-limit).reverse());
  }
}

export class JsonConversationRepository extends ConversationRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async find(userId, threadKey) {
    return copy(this.db.collection('conversations').find((c) => c.userId === userId && c.threadKey === threadKey));
  }
  append(userId, threadKey, { courseId = null, chapterId = null }, messages, keep = 50) {
    return this.db.transaction((d) => {
      let conv = d.conversations.find((c) => c.userId === userId && c.threadKey === threadKey);
      if (!conv) {
        conv = { userId, threadKey, courseId, chapterId, messages: [], createdAt: now() };
        d.conversations.push(conv);
      }
      conv.messages.push(...messages.map((m) => ({ id: newId('msg'), ...m, at: now() })));
      conv.messages = conv.messages.slice(-keep);
      conv.updatedAt = now();
      return copy(conv);
    });
  }
  remove(userId, threadKey) {
    return this.db.transaction((d) => {
      const before = d.conversations.length;
      d.conversations = d.conversations.filter((c) => !(c.userId === userId && c.threadKey === threadKey));
      return d.conversations.length < before;
    });
  }
  async findByCourse(courseId) {
    return copy(this.db.collection('conversations').filter((c) => c.courseId === courseId));
  }
  rate(userId, threadKey, messageId, rating) {
    return this.db.transaction((d) => {
      const conv = d.conversations.find((c) => c.userId === userId && c.threadKey === threadKey);
      const message = conv?.messages.find((m) => m.id === messageId && m.role === 'assistant');
      if (!message) return false;
      if (rating) message.rating = rating;
      else delete message.rating;
      return true;
    });
  }
}

export class JsonMessageRepository extends MessageRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  create(data) {
    return this.db.transaction((d) => {
      const message = { id: newId('m'), ...data, createdAt: now() };
      d.messages.push(message);
      return copy(message);
    });
  }
  async findAll() {
    return copy(this.db.collection('messages'));
  }
}

// Fabrique : toutes les implémentations JSON branchées sur la même base.
export class JsonExamRepository extends ExamRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findByCourse(courseId) {
    return copy(this.db.collection('exams').filter((x) => x.courseId === courseId));
  }
  async findById(id) {
    return copy(this.db.collection('exams').find((x) => x.id === id));
  }
}

export class JsonExamAttemptRepository extends ExamAttemptRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  record(attempt) {
    return this.db.transaction((d) => {
      const row = { id: newId('att'), ...attempt, submittedAt: attempt.submittedAt ?? now() };
      d.examAttempts.push(row);
      return copy(row);
    });
  }
  async findByUserAndExam(userId, examId) {
    return copy(
      this.db
        .collection('examAttempts')
        .filter((a) => a.userId === userId && a.examId === examId)
        .sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt))),
    );
  }
  async findByExam(examId) {
    return copy(this.db.collection('examAttempts').filter((a) => a.examId === examId));
  }
}

export function createJsonRepositories(db) {
  return {
    courses: new JsonCourseRepository(db),
    enrollments: new JsonEnrollmentRepository(db),
    chapters: new JsonChapterRepository(db),
    lessons: new JsonLessonRepository(db),
    questions: new JsonQuestionRepository(db),
    users: new JsonUserRepository(db),
    credentials: new JsonCredentialRepository(db),
    mastery: new JsonMasteryRepository(db),
    answers: new JsonAnswerRepository(db),
    messages: new JsonMessageRepository(db),
    conversations: new JsonConversationRepository(db),
    exams: new JsonExamRepository(db),
    examAttempts: new JsonExamAttemptRepository(db),
  };
}
