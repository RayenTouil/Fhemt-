// Le parcours de l'étudiant dans UN cours : tableau de bord, parcours personnalisé, quiz.
// Les règles sont dans shared/ (partagées avec le mode démo) : ce service va chercher les
// données, vérifie les droits (CourseAccessPolicy) et applique ces règles.
import { buildDashboard, buildPath, nextLevel, statusOf } from '../../../shared/learning-rules.js';
import { typeOf } from '../../../shared/question-types.js';
import { BadRequestError, NotFoundError } from '../domain/errors.js';

export class LearningService {
  constructor({ courses, concepts, questions, mastery, answers, access, courseService }) {
    this.courses = courses;
    this.concepts = concepts;
    this.questions = questions;
    this.mastery = mastery;
    this.answers = answers;
    this.access = access;
    this.courseService = courseService;
  }

  async #studyableCourse(user, courseId) {
    const course = await this.courses.findById(String(courseId ?? ''));
    await this.access.assertStudy(user, course);
    return course;
  }

  async dashboard(user, courseId) {
    const course = await this.#studyableCourse(user, courseId);
    const [concepts, levels] = await Promise.all([this.concepts.findByCourse(course.id), this.mastery.levelsForUser(user.id)]);
    return { course: { id: course.id, title: course.title, code: course.code }, ...buildDashboard(concepts, levels) };
  }

  async path(user, courseId) {
    const course = await this.#studyableCourse(user, courseId);
    const [concepts, levels] = await Promise.all([this.concepts.findByCourse(course.id), this.mastery.levelsForUser(user.id)]);
    return buildPath(concepts, levels);
  }

  async quiz(user, conceptId) {
    const { concept, course } = await this.courseService.conceptWithCourse(conceptId);
    await this.access.assertStudy(user, course);
    const [questions, levels] = await Promise.all([this.questions.findByConcept(concept.id), this.mastery.levelsForUser(user.id)]);
    return {
      concept,
      course: { id: course.id, title: course.title, code: course.code },
      // Du plus simple au plus difficile. Jamais de réponse ni de solution avant la réponse :
      // chaque type de question sait ce qu'il peut montrer (toPublic).
      questions: questions
        .sort((a, b) => (a.difficulty ?? 1) - (b.difficulty ?? 1))
        .map((q) => typeOf(q).toPublic({ difficulty: 1, hints: [], ...q })),
      level: levels[concept.id] ?? null,
    };
  }

  // `response` dépend du type : { choiceIndex }, { choiceIndexes }, { value }, { order }, { parts }.
  // (Ancienne forme acceptée : { questionId, choiceIndex } pour un QCM.)
  async answer(user, body = {}) {
    const question = await this.questions.findById(body.questionId);
    if (!question) throw new NotFoundError('Question inconnue.');
    const { course } = await this.courseService.conceptWithCourse(question.conceptId);
    await this.access.assertStudy(user, course);

    const type = typeOf(question);
    const response = body.response ?? (body.choiceIndex !== undefined ? { choiceIndex: body.choiceIndex } : undefined);
    const problem = type.checkResponse(question, response);
    if (problem) throw new BadRequestError(problem);

    const { score, answer } = type.grade(question, response);
    const difficulty = question.difficulty ?? 1;
    // Lecture + écriture atomiques : deux réponses simultanées comptent bien toutes les deux.
    const { before, after } = await this.mastery.update(user.id, question.conceptId, (current) =>
      nextLevel(current, score, difficulty),
    );
    await this.answers.record({
      userId: user.id,
      questionId: question.id,
      conceptId: question.conceptId,
      response,
      score,
      isCorrect: score === 1,
    });
    return {
      isCorrect: score === 1,
      score,
      answer,
      correctIndex: answer.correctIndex, // ancienne forme (QCM), gardée pour la compatibilité
      explanation: question.explanation,
      mastery: { before: before ?? 0, after, status: statusOf(after) },
    };
  }
}
