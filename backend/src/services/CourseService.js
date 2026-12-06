// Les cours, leurs chapitres et leurs leçons : catalogue, inscription, et outils de
// l'enseignant pour construire son cours. Les droits sont vérifiés par CourseAccessPolicy.
import { hasErrors, validateConcept, validateCourse, validateLesson } from '../../../shared/validation.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../domain/errors.js';

export class CourseService {
  constructor({ courses, concepts, lessons, questions, enrollments, users, access }) {
    this.courses = courses;
    this.concepts = concepts;
    this.lessons = lessons;
    this.questions = questions;
    this.enrollments = enrollments;
    this.users = users;
    this.access = access;
  }

  // Le chapitre et son cours, ou 404.
  async conceptWithCourse(conceptId) {
    const concept = await this.concepts.findById(conceptId);
    if (!concept) throw new NotFoundError('Chapitre introuvable.');
    return { concept, course: await this.courses.findById(concept.courseId) };
  }

  // ---- Catalogue et inscription ------------------------------------------------
  async catalogue(user) {
    const [all, enrolledIds] = await Promise.all([this.courses.findAll(), this.enrollments.courseIdsForUser(user.id)]);
    const visible = all.filter((c) => this.access.canSee(user, c));
    return Promise.all(
      visible.map(async (c) => {
        const [owner, chapters] = await Promise.all([this.users.findById(c.ownerId), this.concepts.findByCourse(c.id)]);
        return {
          ...c,
          ownerName: owner?.name ?? 'Enseignant',
          chapterCount: chapters.length,
          enrolled: enrolledIds.includes(c.id),
          canEdit: this.access.isEditor(user, c),
        };
      }),
    );
  }

  async detail(user, courseId) {
    const course = await this.courses.findById(courseId);
    this.access.assertSee(user, course);
    const chapters = await this.concepts.findByCourse(course.id);
    const ids = chapters.map((c) => c.id);
    const [counts, withLesson, owner, canStudy] = await Promise.all([
      this.questions.countByConcept(ids),
      this.lessons.conceptIdsWithLesson(ids),
      this.users.findById(course.ownerId),
      this.access.canStudy(user, course),
    ]);
    return {
      course: { ...course, ownerName: owner?.name ?? 'Enseignant' },
      concepts: chapters.map((c) => ({ ...c, questionCount: counts[c.id] ?? 0, hasLesson: withLesson.includes(c.id) })),
      enrolled: await this.enrollments.isEnrolled(user.id, course.id),
      canStudy,
      canEdit: this.access.isEditor(user, course),
    };
  }

  async enroll(user, courseId) {
    const course = await this.courses.findById(courseId);
    this.access.assertSee(user, course);
    if (!course.published) throw new BadRequestError('Ce cours n’est pas encore publié.');
    await this.enrollments.enroll(user.id, course.id);
    return this.detail(user, course.id);
  }

  // ---- Espace enseignant : cours -------------------------------------------------
  async create(user, input) {
    if (user.role !== 'teacher' && user.role !== 'admin') {
      throw new ForbiddenError('Seuls les enseignants peuvent créer un cours.');
    }
    const { value, errors } = validateCourse(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    if (await this.courses.findByCode(value.code)) throw new ConflictError(`Le code ${value.code} est déjà utilisé.`);
    return this.courses.create({ ...value, ownerId: user.id });
  }

  async update(user, courseId, input) {
    const course = await this.courses.findById(courseId);
    this.access.assertEdit(user, course);
    const { value, errors } = validateCourse(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    const sameCode = await this.courses.findByCode(value.code);
    if (sameCode && sameCode.id !== course.id) throw new ConflictError(`Le code ${value.code} est déjà utilisé.`);
    return this.courses.update(course.id, value);
  }

  // ---- Espace enseignant : chapitres ---------------------------------------------
  async createConcept(user, courseId, input) {
    const course = await this.courses.findById(courseId);
    this.access.assertEdit(user, course);
    const siblings = await this.concepts.findByCourse(course.id);
    const { value, errors } = validateConcept(input, siblings.map((c) => c.id));
    if (hasErrors(errors)) throw new ValidationError(errors);
    return this.concepts.create({ ...value, courseId: course.id });
  }

  async updateConcept(user, conceptId, input) {
    const { concept, course } = await this.conceptWithCourse(conceptId);
    this.access.assertEdit(user, course);
    const siblings = await this.concepts.findByCourse(course.id);
    const others = siblings.filter((c) => c.id !== concept.id);
    const { value, errors } = validateConcept(input, others.map((c) => c.id));
    if (!errors.prerequisites && createsCycle(concept.id, value.prerequisites, others)) {
      errors.prerequisites = 'Ces prérequis créeraient une boucle (A demande B qui demande A).';
    }
    if (hasErrors(errors)) throw new ValidationError(errors);
    return this.concepts.update(concept.id, value);
  }

  // ---- Leçons --------------------------------------------------------------------
  async lesson(user, conceptId) {
    const { concept, course } = await this.conceptWithCourse(conceptId);
    this.access.assertSee(user, course);
    return {
      concept,
      course: { id: course.id, title: course.title, code: course.code },
      lesson: await this.lessons.findByConcept(concept.id),
      canEdit: this.access.isEditor(user, course),
      canStudy: await this.access.canStudy(user, course),
    };
  }

  async saveLesson(user, conceptId, input) {
    const { concept, course } = await this.conceptWithCourse(conceptId);
    this.access.assertEdit(user, course);
    const { value, errors } = validateLesson(input);
    if (hasErrors(errors)) throw new ValidationError(errors);
    return this.lessons.save(concept.id, { ...value, updatedBy: user.id });
  }
}

// Vrai si donner `prerequisites` au chapitre `id` crée une boucle dans le graphe des prérequis.
function createsCycle(id, prerequisites, others) {
  const byId = new Map(others.map((c) => [c.id, c]));
  const seen = new Set();
  const stack = [...prerequisites];
  while (stack.length) {
    const current = stack.pop();
    if (current === id) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    stack.push(...(byId.get(current)?.prerequisites ?? []));
  }
  return false;
}
