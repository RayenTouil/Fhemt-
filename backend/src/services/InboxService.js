// LA MESSAGERIE entre étudiants, enseignants et administrateur.
//
// Un fil relie deux personnes à propos d'un cours. Qui peut en COMMENCER un : la règle
// canMessage de shared/access-rules.js (un étudiant écrit aux enseignants de ses cours, un
// enseignant aux étudiants de ses cours, l'administrateur à tout le monde). Ensuite, les deux
// participants s'y répondent. Un non-participant ne voit pas le fil : 404, comme s'il n'existait
// pas. De l'autre personne, on ne montre que son nom et son rôle (jamais son e-mail).
import { canMessage } from '../../../shared/access-rules.js';
import { hasErrors, validateDirectMessage } from '../../../shared/validation.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';

const THREAD_NOT_FOUND = 'Conversation introuvable.';
const NOT_ALLOWED =
  'Tu ne peux pas écrire à cette personne : un étudiant écrit aux enseignants de ses cours, un enseignant aux étudiants de ses cours.';
const PREVIEW_LENGTH = 140;
const publicUser = (u) => (u ? { id: u.id, name: u.name, role: u.role } : { id: null, name: 'Compte supprimé', role: null });
const courseRef = (c) => (c ? { id: c.id, code: c.code, title: c.title } : null);

export class InboxService {
  constructor({ users, courses, enrollments, inboxThreads, directMessages }) {
    this.users = users;
    this.courses = courses;
    this.enrollments = enrollments;
    this.inboxThreads = inboxThreads;
    this.directMessages = directMessages;
  }

  // GET /api/inbox : mes fils (avec l'autre personne et le cours) et le total des non-lus.
  async list(user) {
    const threads = await this.inboxThreads.findForUser(user.id);
    const views = await Promise.all(threads.map((t) => this.#view(t, user)));
    return { threads: views, unread: views.reduce((sum, t) => sum + t.unread, 0) };
  }

  // GET /api/inbox/unread : la pastille de la barre de navigation.
  async unread(user) {
    return { unread: await this.inboxThreads.unreadTotal(user.id) };
  }

  // GET /api/inbox/:threadId : les messages du fil ; il est marqué comme lu.
  async open(user, threadId) {
    const thread = await this.#participantThread(user, threadId);
    const messages = await this.directMessages.findByThread(thread.id);
    if (thread.unread?.[user.id]) await this.inboxThreads.markRead(thread.id, user.id);
    return { thread: { ...(await this.#view(thread, user)), unread: 0 }, messages };
  }

  // GET /api/inbox/new?to=&courseId= : avant d'écrire, à qui et à propos de quel cours (et le
  // fil existant, s'il y en a un, pour le reprendre au lieu d'en créer un autre).
  async prepare(user, { to, courseId }) {
    const { recipient, course } = await this.#checkAllowed(user, to, courseId);
    const existing = (await this.inboxThreads.findForUser(user.id)).find(
      (t) => t.participants.includes(recipient.id) && t.courseId === (course?.id ?? null),
    );
    return { recipient: publicUser(recipient), course: courseRef(course), threadId: existing?.id ?? null };
  }

  // POST /api/inbox : un premier message (le fil est créé, ou repris s'il existe déjà).
  async start(user, { recipientId, courseId, text }) {
    const value = this.#validText(text);
    const { recipient, course } = await this.#checkAllowed(user, recipientId, courseId);
    const thread = await this.inboxThreads.findOrCreate({ participants: [user.id, recipient.id], courseId: course?.id ?? null });
    const message = await this.#post(thread, user, value);
    return { threadId: thread.id, message };
  }

  // POST /api/inbox/:threadId : répondre dans un fil dont on est participant.
  async reply(user, threadId, { text }) {
    const value = this.#validText(text);
    const thread = await this.#participantThread(user, threadId);
    return { threadId: thread.id, message: await this.#post(thread, user, value) };
  }

  #validText(text) {
    const { value, errors } = validateDirectMessage({ text });
    if (hasErrors(errors)) throw new ValidationError(errors);
    return value.text;
  }

  async #checkAllowed(user, recipientId, courseId) {
    const recipient = typeof recipientId === 'string' ? await this.users.findById(recipientId) : null;
    if (!recipient) throw new NotFoundError('Destinataire introuvable.');
    const course = typeof courseId === 'string' && courseId ? await this.courses.findById(courseId) : null;
    if (courseId && !course) throw new NotFoundError('Cours introuvable.');
    const enrolled = course ? await this.enrollments.userIdsForCourse(course.id) : [];
    if (!canMessage(user, recipient, course, enrolled)) throw new ForbiddenError(NOT_ALLOWED);
    return { recipient, course };
  }

  async #participantThread(user, threadId) {
    const thread = await this.inboxThreads.findById(threadId);
    if (!thread || !thread.participants.includes(user.id)) throw new NotFoundError(THREAD_NOT_FOUND);
    return thread;
  }

  async #post(thread, sender, text) {
    const message = await this.directMessages.create({ threadId: thread.id, senderId: sender.id, text });
    const recipientId = thread.participants.find((id) => id !== sender.id);
    const preview = text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH - 1)}…` : text;
    await this.inboxThreads.recordMessage(thread.id, recipientId, { senderId: sender.id, preview, at: message.at });
    return message;
  }

  // Ce que le site affiche d'un fil, vu par `user`.
  async #view(thread, user) {
    const otherId = thread.participants.find((id) => id !== user.id);
    const [other, course] = await Promise.all([
      this.users.findById(otherId),
      thread.courseId ? this.courses.findById(thread.courseId) : null,
    ]);
    return {
      id: thread.id,
      other: publicUser(other),
      course: courseRef(course),
      lastMessage: thread.lastMessage,
      lastMessageAt: thread.lastMessageAt,
      unread: thread.unread?.[user.id] ?? 0,
    };
  }
}
