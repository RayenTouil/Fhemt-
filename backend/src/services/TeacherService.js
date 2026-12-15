// L'espace enseignant : carte de chaleur d'un cours et gestion de ses questions.
// Un enseignant ne voit et ne modifie QUE ses propres cours (vérifié par CourseAccessPolicy).
import { buildHeatmap } from '../../../shared/learning-rules.js';
import { hasErrors, validateQuestion } from '../../../shared/validation.js';
import { NotFoundError, ValidationError } from '../domain/errors.js';

export class TeacherService {
  constructor({ courses, chapters, questions, users, enrollments, mastery, access, courseService }) {
    this.courses = courses;
    this.chapters = chapters;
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
    const [chapters, studentIds] = await Promise.all([
      this.chapters.findByCourse(course.id),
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
        chapters,
        students.map((s) => ({ id: s.id, name: s.name, levels: levels.get(s.id) })),
      ),
    };
  }

  async listQuestions(user, chapterId) {
    const { chapter, course } = await this.courseService.chapterWithCourse(String(chapterId ?? ''));
    this.access.assertEdit(user, course);
    return this.questions.findByChapter(chapter.id); // AVEC les réponses : réservé à l'éditeur
  }

  async createQuestion(user, input) {
    const value = await this.#validate(user, input);
    return this.questions.create({ ...value, createdBy: user.id });
  }

  async updateQuestion(user, id, input) {
    const existing = await this.questions.findById(id);
    if (!existing) throw new NotFoundError('Question inconnue.');
    const { course } = await this.courseService.chapterWithCourse(existing.chapterId);
    this.access.assertEdit(user, course);
    const value = await this.#validate(user, input);
    return this.questions.update(id, { ...value, updatedBy: user.id });
  }

  // La question doit viser un chapitre d'un cours que l'utilisateur peut modifier.
  async #validate(user, input = {}) {
    const chapter = await this.chapters.findById(String(input.chapterId ?? ''));
    let allowed = [];
    if (chapter) {
      const course = await this.courses.findById(chapter.courseId);
      this.access.assertEdit(user, course);
      allowed = (await this.chapters.findByCourse(course.id)).map((c) => c.id);
    }
    const { value, errors } = validateQuestion(input, allowed);
    if (hasErrors(errors)) throw new ValidationError(errors);
    return value;
  }
}
