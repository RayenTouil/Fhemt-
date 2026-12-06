// L'ASSISTANT de la plateforme : l'agent (AssistantAgent) + sa mémoire (une conversation par
// utilisateur et par fil) + les droits et le quota.
//
// Fils de conversation : un par CHAPITRE (« k:<conceptId> »), un par cours pour les pages
// générales (« c:<courseId> »), et un fil « général » hors cours. L'étudiant retrouve sa
// conversation en revenant sur le chapitre ; il peut l'effacer.
import { hasErrors, validateTutorMessage } from '../../../shared/validation.js';
import { TooManyRequestsError, ValidationError } from '../domain/errors.js';

export const KEEP_MESSAGES = 50; // messages gardés par fil
export const HISTORY_SENT = 10; // messages renvoyés au modèle à chaque question
const PLACES = ['lesson', 'quiz', 'dashboard', 'path', 'course', 'teacher', 'editor', 'other'];

export class AssistantService {
  constructor({ agent, limiter, conversations, lessons, users, courseService, access, services }) {
    Object.assign(this, { agent, limiter, conversations, lessons, users, courseService, access });
    this.services = services; // pour les outils de l'agent (learning, teacher, course…)
  }

  // Le contexte demandé par la page : un chapitre, un cours, ou rien. Vérifie que
  // l'utilisateur peut voir ce cours.
  async #context(user, { courseId, conceptId } = {}) {
    if (conceptId) {
      const { concept, course } = await this.courseService.conceptWithCourse(String(conceptId));
      this.access.assertSee(user, course);
      return { course, concept, threadKey: `k:${concept.id}` };
    }
    if (courseId) {
      const course = await this.services.repositories.courses.findById(String(courseId));
      this.access.assertSee(user, course);
      return { course, concept: null, threadKey: `c:${course.id}` };
    }
    return { course: null, concept: null, threadKey: 'general' };
  }

  async conversation(user, query) {
    const { threadKey } = await this.#context(user, query);
    const conv = await this.conversations.find(user.id, threadKey);
    return { messages: (conv?.messages ?? []).map(({ role, content, actions, at }) => ({ role, content, actions, at })) };
  }

  async clear(user, query) {
    const { threadKey } = await this.#context(user, query);
    return { deleted: await this.conversations.remove(user.id, threadKey) };
  }

  async message(user, body = {}) {
    const { value, errors } = validateTutorMessage({ message: body.message });
    if (hasErrors(errors)) throw new ValidationError(errors);
    const { course, concept, threadKey } = await this.#context(user, body);
    const wait = this.limiter.hit(`ai|${user.id}`);
    if (wait) throw new TooManyRequestsError(wait);

    const previous = await this.conversations.find(user.id, threadKey);
    const history = (previous?.messages ?? []).slice(-HISTORY_SENT).map(({ role, content }) => ({ role, content }));
    const lesson = concept ? await this.lessons.findByConcept(concept.id) : null;
    const place = PLACES.includes(body.place) ? body.place : 'other';

    const { reply, actions, toolsUsed, failed } = await this.agent.respond({
      user,
      place,
      course,
      concept,
      lesson,
      history,
      message: value.message,
      services: { ...this.services, assistant: this },
    });
    // Une réponse ratée n'est pas mémorisée : elle servirait de mauvais exemple au modèle.
    if (failed) return { reply, actions, toolsUsed };
    await this.conversations.append(
      user.id,
      threadKey,
      { courseId: course?.id ?? null, conceptId: concept?.id ?? null },
      [
        { role: 'user', content: value.message },
        { role: 'assistant', content: reply, actions },
      ],
      KEEP_MESSAGES,
    );
    return { reply, actions, toolsUsed };
  }

  // Pour l'enseignant du cours : les dernières questions des ÉTUDIANTS, par chapitre, sans
  // aucun identifiant ni nom.
  async studentQuestions(user, courseId, { limit = 30 } = {}) {
    const course = await this.services.repositories.courses.findById(String(courseId ?? ''));
    this.access.assertEdit(user, course);
    const [convs, concepts] = await Promise.all([
      this.conversations.findByCourse(course.id),
      this.services.repositories.concepts.findByCourse(course.id),
    ]);
    const titles = new Map(concepts.map((c) => [c.id, c.title]));
    const studentIds = new Set();
    for (const c of convs) {
      const u = await this.users.findById(c.userId);
      if (u?.role === 'student') studentIds.add(c.userId);
    }
    const questions = convs
      .filter((c) => studentIds.has(c.userId))
      .flatMap((c) =>
        c.messages
          .filter((m) => m.role === 'user')
          .map((m) => ({ conceptId: c.conceptId, chapter: c.conceptId ? (titles.get(c.conceptId) ?? '') : 'Général', question: m.content, at: m.at })),
      )
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const perChapter = {};
    for (const q of questions) perChapter[q.chapter] = (perChapter[q.chapter] ?? 0) + 1;
    return { total: questions.length, perChapter, questions: questions.slice(0, limit) };
  }
}
