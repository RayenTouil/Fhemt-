// L'ASSISTANT de la plateforme : l'agent (AssistantAgent) + sa mémoire (une conversation par
// utilisateur et par fil) + les droits et le quota.
//
// Fils de conversation : un par CHAPITRE (« k:<conceptId> »), un par cours pour les pages
// générales (« c:<courseId> »), et un fil « général » hors cours. L'étudiant retrouve sa
// conversation en revenant sur le chapitre ; il peut l'effacer, et noter chaque réponse.
//
// Sur un quiz, la page indique l'EXERCICE affiché (questionId) : l'assistant voit l'énoncé
// public et les pistes de l'enseignant ; la solution seulement si l'étudiant a déjà répondu
// (ou pour l'enseignant du cours). Sinon le garde-fou du quiz s'applique (AssistantAgent).
import { hasErrors, validateTutorMessage } from '../../../shared/validation.js';
import { typeOf } from '../../../shared/question-types.js';
import { NotFoundError, TooManyRequestsError, ValidationError } from '../domain/errors.js';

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
  async #context(user, { courseId, conceptId, questionId } = {}) {
    if (questionId) {
      const question = await this.services.repositories.questions.findById(String(questionId));
      if (!question || (conceptId && question.conceptId !== String(conceptId))) throw new NotFoundError('Exercice inconnu.');
      const { concept, course } = await this.courseService.conceptWithCourse(question.conceptId);
      this.access.assertSee(user, course);
      // Comme la page du quiz : réservé aux inscrits (et à l'enseignant du cours). L'assistant
      // ne doit pas montrer un énoncé que l'utilisateur ne peut pas ouvrir lui-même.
      if (!this.access.isEditor(user, course)) await this.access.assertStudy(user, course);
      return { course, concept, threadKey: `k:${concept.id}`, focus: await this.#focus(user, course, question) };
    }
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

  // L'exercice affiché : ce que l'assistant peut en savoir. La solution n'est jointe que si
  // elle n'est plus un secret pour cet utilisateur.
  async #focus(user, course, question) {
    const type = typeOf(question);
    const editor = this.access.isEditor(user, course);
    const attempt = editor
      ? null
      : (await this.services.repositories.answers.findRecent({ userId: user.id, conceptIds: [question.conceptId], limit: 500 })).find(
          (a) => a.questionId === question.id,
        );
    const reveal = editor || !!attempt;
    const publicView = type.toPublic({ ...question, hints: undefined, difficulty: undefined });
    return {
      question, // complète : sert au garde-fou, jamais envoyée telle quelle au modèle
      publicView,
      typeLabel: type.label,
      hints: question.hints ?? [],
      reveal,
      ...(reveal
        ? { attempt: attempt ? { score: attempt.score ?? Number(attempt.isCorrect) } : null, answer: solutionOf(question), explanation: question.explanation }
        : {}),
    };
  }

  async conversation(user, query) {
    const { threadKey } = await this.#context(user, query);
    const conv = await this.conversations.find(user.id, threadKey);
    return {
      messages: (conv?.messages ?? []).map(({ id, role, content, actions, sources, rating, at }) => ({ id, role, content, actions, sources, rating, at })),
    };
  }

  async clear(user, query) {
    const { threadKey } = await this.#context(user, query);
    return { deleted: await this.conversations.remove(user.id, threadKey) };
  }

  // onEvent : le déroulé en direct (statut, morceaux de texte), pour la route en streaming.
  // Les erreurs de validation, de droits ou de quota sont levées AVANT le premier événement.
  async message(user, body = {}, { onEvent } = {}) {
    const { value, errors } = validateTutorMessage({ message: body.message });
    if (hasErrors(errors)) throw new ValidationError(errors);
    const { course, concept, threadKey, focus } = await this.#context(user, body);
    const wait = this.limiter.hit(`ai|${user.id}`);
    if (wait) throw new TooManyRequestsError(wait);

    const previous = await this.conversations.find(user.id, threadKey);
    const history = (previous?.messages ?? []).slice(-HISTORY_SENT).map(({ role, content }) => ({ role, content }));
    const lesson = concept ? await this.lessons.findByConcept(concept.id) : null;
    const place = PLACES.includes(body.place) ? body.place : 'other';

    const { reply, actions, sources, toolsUsed, failed, guard } = await this.agent.respond(
      {
        user,
        place,
        course,
        concept,
        lesson,
        focus,
        history,
        message: value.message,
        services: { ...this.services, assistant: this },
      },
      { onEvent },
    );
    const extra = guard ? { guard } : {};
    // Une réponse ratée n'est pas mémorisée : elle servirait de mauvais exemple au modèle.
    if (failed) return { reply, actions, sources, toolsUsed, ...extra };
    const conv = await this.conversations.append(
      user.id,
      threadKey,
      { courseId: course?.id ?? null, conceptId: concept?.id ?? null },
      [
        { role: 'user', content: value.message },
        { role: 'assistant', content: reply, actions, sources },
      ],
      KEEP_MESSAGES,
    );
    return { id: conv.messages.at(-1).id, reply, actions, sources, toolsUsed, ...extra };
  }

  // 👍 / 👎 sur une réponse de l'assistant (rating null : annuler). Les notes négatives
  // remontent, anonymes, à l'enseignant : « réponses jugées peu utiles » par chapitre.
  async rate(user, body = {}) {
    const rating = body.rating ?? null;
    if (![null, 'up', 'down'].includes(rating)) throw new ValidationError({ rating: 'Note : up, down ou null.' });
    const { threadKey } = await this.#context(user, body);
    const ok = await this.conversations.rate(user.id, threadKey, String(body.messageId ?? ''), rating);
    if (!ok) throw new NotFoundError('Réponse introuvable dans cette conversation.');
    return { rating };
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
    const students = convs.filter((c) => studentIds.has(c.userId));
    const unhelpful = {};
    for (const c of students) {
      const chapter = c.conceptId ? (titles.get(c.conceptId) ?? '') : 'Général';
      for (const m of c.messages) if (m.role === 'assistant' && m.rating === 'down') unhelpful[chapter] = (unhelpful[chapter] ?? 0) + 1;
    }
    const questions = students
      .flatMap((c) =>
        c.messages
          .filter((m) => m.role === 'user')
          .map((m) => ({ conceptId: c.conceptId, chapter: c.conceptId ? (titles.get(c.conceptId) ?? '') : 'Général', question: m.content, at: m.at })),
      )
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const perChapter = {};
    for (const q of questions) perChapter[q.chapter] = (perChapter[q.chapter] ?? 0) + 1;
    return { total: questions.length, perChapter, unhelpful, questions: questions.slice(0, limit) };
  }
}

// La solution d'un exercice, lisible par le modèle (le texte des bons choix, pas leur indice).
function solutionOf(q) {
  switch (q.type ?? 'single-choice') {
    case 'single-choice':
      return { bon_choix: q.choices?.[q.correctIndex] };
    case 'multiple-answer':
      return { bons_choix: (q.correctIndexes ?? []).map((i) => q.choices?.[i]) };
    case 'numeric':
      return { valeur: q.answer, unite: q.unit };
    case 'ordering':
      return { ordre: q.items };
    case 'multi-part':
      return { parties: (q.parts ?? []).map(solutionOf) };
    default:
      return {};
  }
}
