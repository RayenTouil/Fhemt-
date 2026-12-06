// L'espace enseignant : carte de chaleur d'un cours et gestion de ses questions.
// Un enseignant ne voit et ne modifie QUE ses propres cours (vérifié par CourseAccessPolicy).
import { buildHeatmap } from '../../../shared/learning-rules.js';
import { hasErrors, validateQuestion } from '../../../shared/validation.js';
import { NotFoundError, ValidationError } from '../domain/errors.js';

export class TeacherService {
  constructor({ courses, concepts, questions, users, enrollments, mastery, access, courseService }) {
    this.courses = courses;
    this.concepts = concepts;
    this.questions = questions;
    this.users = users;
    this.enrollments = enrollments;
    this.mastery = mastery;
    this.access = access;
    this.courseService = courseService;
  }

  async heatmap(user, courseId) {
    const course = await this.courses.findById(String(courseId ?? ''));
    this.access.assertEdit(user, course);
    const [concepts, studentIds] = await Promise.all([
      this.concepts.findByCourse(course.id),
      this.enrollments.userIdsForCourse(course.id),
    ]);
    const students = (await Promise.all(studentIds.map((id) => this.users.findById(id)))).filter(
      (u) => u && u.role === 'student',
    );
    // Les niveaux de toute la classe en UNE requête (et non une requête par étudiant).
    const levels = await this.mastery.levelsForUsers(students.map((s) => s.id));
    return {
      course: { id: course.id, title: course.title, code: course.code },
      ...buildHeatmap(
        concepts,
        students.map((s) => ({ id: s.id, name: s.name, levels: levels.get(s.id) })),
      ),
    };
  }

  async listQuestions(user, conceptId) {
    const { concept, course } = await this.courseService.conceptWithCourse(String(conceptId ?? ''));
    this.access.assertEdit(user, course);
    return this.questions.findByConcept(concept.id); // AVEC les réponses : réservé à l'éditeur
  }

  async createQuestion(user, input) {
    const value = await this.#validate(user, input);
    return this.questions.create({ ...value, createdBy: user.id });
  }

  async updateQuestion(user, id, input) {
    const existing = await this.questions.findById(id);
    if (!existing) throw new NotFoundError('Question inconnue.');
    const { course } = await this.courseService.conceptWithCourse(existing.conceptId);
    this.access.assertEdit(user, course);
    const value = await this.#validate(user, input);
    return this.questions.update(id, { ...value, updatedBy: user.id });
  }

  // La question doit viser un chapitre d'un cours que l'utilisateur peut modifier.
  async #validate(user, input = {}) {
    const concept = await this.concepts.findById(String(input.conceptId ?? ''));
    let allowed = [];
    if (concept) {
      const course = await this.courses.findById(concept.courseId);
      this.access.assertEdit(user, course);
      allowed = (await this.concepts.findByCourse(course.id)).map((c) => c.id);
    }
    const { value, errors } = validateQuestion(input, allowed);
    if (hasErrors(errors)) throw new ValidationError(errors);
    return value;
  }
}
