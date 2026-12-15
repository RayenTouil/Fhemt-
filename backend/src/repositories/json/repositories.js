// Les implémentations JSON des contrats de repositories/contracts.js.
// Chaque classe ÉTEND son contrat : partout où un service attend un UserRepository, on peut
// lui donner un JsonUserRepository aujourd'hui, un MongoUserRepository demain.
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
import { newId, now } from '../common.js';

export { newId };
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

export class JsonConceptRepository extends ConceptRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findByCourse(courseId) {
    return copy(this.db.collection('concepts').filter((c) => c.courseId === courseId));
  }
  async findById(id) {
    return copy(this.db.collection('concepts').find((c) => c.id === id));
  }
  create(data) {
    return this.db.transaction((d) => {
      const concept = { id: newId('k'), ...data, createdAt: now() };
      d.concepts.push(concept); // l'ordre du tableau = l'ordre des chapitres
      return copy(concept);
    });
  }
  update(id, changes) {
    return this.db.transaction((d) => {
      const concept = d.concepts.find((c) => c.id === id);
      if (!concept) return null;
      Object.assign(concept, changes, { updatedAt: now() });
      return copy(concept);
    });
  }
}

export class JsonLessonRepository extends LessonRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findByConcept(conceptId) {
    return copy(this.db.collection('lessons').find((l) => l.conceptId === conceptId));
  }
  async conceptIdsWithLesson(conceptIds) {
    const wanted = new Set(conceptIds);
    return this.db.collection('lessons').filter((l) => wanted.has(l.conceptId)).map((l) => l.conceptId);
  }
  save(conceptId, lesson) {
    return this.db.transaction((d) => {
      const saved = { ...lesson, conceptId, updatedAt: now() };
      const i = d.lessons.findIndex((l) => l.conceptId === conceptId);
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
  async findByConcept(conceptId) {
    return copy(this.db.collection('questions').filter((q) => q.conceptId === conceptId));
  }
  async countByConcept(conceptIds) {
    const wanted = new Set(conceptIds);
    const counts = {};
    for (const q of this.db.collection('questions')) {
      if (wanted.has(q.conceptId)) counts[q.conceptId] = (counts[q.conceptId] ?? 0) + 1;
    }
    return counts;
  }
  create(data) {
    return this.db.transaction((d) => {
      const question = { id: newId(`q-${data.conceptId}`), ...data, createdAt: now() };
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
  async setPasswordChangedAt(id, at) {
    await this.db.transaction((d) => {
      const user = d.users.find((u) => u.id === id);
      if (user) user.passwordChangedAt = at;
    });
  }
}

export class JsonPasswordResetRepository extends PasswordResetRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  create({ userId, tokenHash, expiresAt }) {
    return this.db.transaction((d) => {
      // Les demandes expirées ne servent plus à rien : on les retire au passage.
      d.passwordResets = d.passwordResets.filter((r) => Date.parse(r.expiresAt) > Date.now());
      const row = { id: newId('pr'), userId, tokenHash, expiresAt, usedAt: null, createdAt: now() };
      d.passwordResets.push(row);
      return copy(row);
    });
  }
  async findByTokenHash(tokenHash) {
    return copy(this.db.collection('passwordResets').find((r) => r.tokenHash === tokenHash));
  }
  markUsed(id) {
    return this.db.transaction((d) => {
      const row = d.passwordResets.find((r) => r.id === id);
      if (!row || row.usedAt) return false;
      row.usedAt = now();
      return true;
    });
  }
  async invalidateForUser(userId) {
    await this.db.transaction((d) => {
      for (const row of d.passwordResets) if (row.userId === userId && !row.usedAt) row.usedAt = now();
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
      if (levels) levels[m.conceptId] = m.level;
    }
    return result;
  }
  update(userId, conceptId, computeNext) {
    // Lecture ET écriture dans la même transaction : aucune autre écriture ne passe entre les deux.
    return this.db.transaction((d) => {
      const row = d.mastery.find((m) => m.userId === userId && m.conceptId === conceptId);
      const before = row?.level;
      const after = computeNext(before);
      if (row) Object.assign(row, { level: after, updatedAt: now() });
      else d.mastery.push({ userId, conceptId, level: after, updatedAt: now() });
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
  async findRecent({ userId = null, conceptIds, limit = 50 }) {
    const wanted = new Set(conceptIds);
    const rows = this.db
      .collection('answers')
      .filter((a) => wanted.has(a.conceptId) && (userId === null || a.userId === userId));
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
  append(userId, threadKey, { courseId = null, conceptId = null }, messages, keep = 50) {
    return this.db.transaction((d) => {
      let conv = d.conversations.find((c) => c.userId === userId && c.threadKey === threadKey);
      if (!conv) {
        conv = { userId, threadKey, courseId, conceptId, messages: [], createdAt: now() };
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

export class JsonContactMessageRepository extends ContactMessageRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  create(data) {
    return this.db.transaction((d) => {
      const message = { id: newId('m'), ...data, createdAt: now() };
      d.contactMessages.push(message);
      return copy(message);
    });
  }
  async findAll() {
    return copy(this.db.collection('contactMessages'));
  }
}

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

// Les fils de la messagerie.
const byLastMessage = (a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt));

export class JsonInboxRepository extends InboxRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findById(id) {
    return copy(this.db.collection('inboxThreads').find((t) => t.id === id));
  }
  async findForUser(userId) {
    // Le plus récent d'abord ; à égalité, le dernier créé d'abord (comme MongoDB).
    const mine = this.db.collection('inboxThreads').filter((t) => t.participants.includes(userId));
    return copy(mine.reverse().sort(byLastMessage));
  }
  findOrCreate({ participants, courseId = null }) {
    const sorted = [...participants].sort();
    const pairKey = sorted.join('|');
    return this.db.transaction((d) => {
      let thread = d.inboxThreads.find((t) => t.pairKey === pairKey && t.courseId === courseId);
      if (!thread) {
        const at = now();
        thread = { id: newId('th'), participants: sorted, pairKey, courseId, lastMessage: null, lastMessageAt: at, unread: Object.fromEntries(sorted.map((id) => [id, 0])), createdAt: at };
        d.inboxThreads.push(thread);
      }
      return copy(thread);
    });
  }
  async recordMessage(threadId, recipientId, { senderId, preview, at }) {
    await this.db.transaction((d) => {
      const thread = d.inboxThreads.find((t) => t.id === threadId);
      if (!thread) return;
      thread.lastMessage = { senderId, preview, at };
      thread.lastMessageAt = at;
      thread.unread[recipientId] = (thread.unread[recipientId] ?? 0) + 1;
    });
  }
  async markRead(threadId, userId) {
    await this.db.transaction((d) => {
      const thread = d.inboxThreads.find((t) => t.id === threadId);
      if (thread?.unread[userId]) thread.unread[userId] = 0;
    });
  }
  async unreadTotal(userId) {
    return this.db
      .collection('inboxThreads')
      .filter((t) => t.participants.includes(userId))
      .reduce((sum, t) => sum + (t.unread[userId] ?? 0), 0);
  }
}

export class JsonDirectMessageRepository extends DirectMessageRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  create({ threadId, senderId, text }) {
    return this.db.transaction((d) => {
      const message = { id: newId('dm'), threadId, senderId, text, at: now() };
      d.directMessages.push(message);
      return copy(message);
    });
  }
  async findByThread(threadId, limit = 200) {
    return copy(this.db.collection('directMessages').filter((m) => m.threadId === threadId).slice(-limit));
  }
}

// Fabrique : toutes les implémentations JSON branchées sur la même base.
export function createJsonRepositories(db) {
  return {
    courses: new JsonCourseRepository(db),
    enrollments: new JsonEnrollmentRepository(db),
    concepts: new JsonConceptRepository(db),
    lessons: new JsonLessonRepository(db),
    questions: new JsonQuestionRepository(db),
    users: new JsonUserRepository(db),
    credentials: new JsonCredentialRepository(db),
    mastery: new JsonMasteryRepository(db),
    answers: new JsonAnswerRepository(db),
    contactMessages: new JsonContactMessageRepository(db),
    passwordResets: new JsonPasswordResetRepository(db),
    inboxThreads: new JsonInboxRepository(db),
    directMessages: new JsonDirectMessageRepository(db),
    conversations: new JsonConversationRepository(db),
    exams: new JsonExamRepository(db),
    examAttempts: new JsonExamAttemptRepository(db),
  };
}
