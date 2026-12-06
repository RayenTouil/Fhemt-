// Les implémentations JSON des contrats de repositories/contracts.js.
// Chaque classe ÉTEND son contrat : partout où un service attend un UserRepository, on peut
// lui donner un JsonUserRepository aujourd'hui, un MongoUserRepository demain.
import {
  AnswerRepository,
  ConceptRepository,
  CredentialRepository,
  MasteryRepository,
  MessageRepository,
  QuestionRepository,
  UserRepository,
} from '../contracts.js';

// Un identifiant court et unique : préfixe + date + hasard (ex. « m-mi3k2x-4f1a »).
export const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const now = () => new Date().toISOString();
const copy = (value) => (value == null ? null : structuredClone(value));

export class JsonConceptRepository extends ConceptRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findAll() {
    return copy(this.db.collection('concepts'));
  }
  async findById(id) {
    return copy(this.db.collection('concepts').find((c) => c.id === id));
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
  async countByConcept() {
    const counts = {};
    for (const q of this.db.collection('questions')) counts[q.conceptId] = (counts[q.conceptId] ?? 0) + 1;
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
export function createJsonRepositories(db) {
  return {
    concepts: new JsonConceptRepository(db),
    questions: new JsonQuestionRepository(db),
    users: new JsonUserRepository(db),
    credentials: new JsonCredentialRepository(db),
    mastery: new JsonMasteryRepository(db),
    answers: new JsonAnswerRepository(db),
    messages: new JsonMessageRepository(db),
  };
}
