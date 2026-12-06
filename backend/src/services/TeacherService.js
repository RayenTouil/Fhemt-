// L'espace enseignant : carte de chaleur de la classe et gestion des questions.
// Le contrôle d'accès (rôle enseignant ou admin) est fait avant, par le middleware.
import { buildHeatmap } from '../../../shared/learning-rules.js';
import { hasErrors, validateQuestion } from '../../../shared/validation.js';
import { NotFoundError, ValidationError } from '../domain/errors.js';

export class TeacherService {
  constructor({ concepts, questions, users, mastery }) {
    this.concepts = concepts;
    this.questions = questions;
    this.users = users;
    this.mastery = mastery;
  }

  async heatmap() {
    const [concepts, students] = await Promise.all([this.concepts.findAll(), this.users.findByRole('student')]);
    // Les niveaux de toute la classe en UNE requête (et non une requête par étudiant).
    const levels = await this.mastery.levelsForUsers(students.map((s) => s.id));
    return buildHeatmap(
      concepts,
      students.map((s) => ({ id: s.id, name: s.name, levels: levels.get(s.id) })),
    );
  }

  async listQuestions(conceptId) {
    await this.#requireConcept(conceptId);
    return this.questions.findByConcept(conceptId); // AVEC les réponses : réservé aux enseignants
  }

  async createQuestion(input, authorId) {
    const value = await this.#validate(input);
    return this.questions.create({ ...value, createdBy: authorId });
  }

  async updateQuestion(id, input, authorId) {
    if (!(await this.questions.findById(id))) throw new NotFoundError('Question inconnue.');
    const value = await this.#validate(input);
    return this.questions.update(id, { ...value, updatedBy: authorId });
  }

  async #requireConcept(conceptId) {
    if (!(await this.concepts.findById(conceptId))) throw new NotFoundError('Concept inconnu.');
  }

  async #validate(input) {
    const ids = (await this.concepts.findAll()).map((c) => c.id);
    const { value, errors } = validateQuestion(input, ids);
    if (hasErrors(errors)) throw new ValidationError(errors);
    return value;
  }
}
