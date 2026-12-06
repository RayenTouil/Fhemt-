// Le parcours de l'étudiant : concepts, tableau de bord, parcours personnalisé, quiz.
// Les règles elles-mêmes sont dans shared/learning-rules.js (partagées avec le mode démo) ;
// ce service va chercher les données et applique ces règles.
import { buildDashboard, buildPath, nextLevel, statusOf } from '../../../shared/learning-rules.js';
import { BadRequestError, NotFoundError } from '../domain/errors.js';

export class LearningService {
  constructor({ concepts, questions, mastery, answers }) {
    this.concepts = concepts;
    this.questions = questions;
    this.mastery = mastery;
    this.answers = answers;
  }

  async listConcepts() {
    const [concepts, counts] = await Promise.all([this.concepts.findAll(), this.questions.countByConcept()]);
    return concepts.map((c) => ({ ...c, questionCount: counts[c.id] ?? 0 }));
  }

  async dashboard(userId) {
    const [concepts, levels] = await Promise.all([this.concepts.findAll(), this.mastery.levelsForUser(userId)]);
    return buildDashboard(concepts, levels);
  }

  async path(userId) {
    const [concepts, levels] = await Promise.all([this.concepts.findAll(), this.mastery.levelsForUser(userId)]);
    return buildPath(concepts, levels);
  }

  async quiz(userId, conceptId) {
    const concept = await this.concepts.findById(conceptId);
    if (!concept) throw new NotFoundError('Concept inconnu.');
    const [questions, levels] = await Promise.all([
      this.questions.findByConcept(concept.id),
      this.mastery.levelsForUser(userId),
    ]);
    return {
      concept,
      // On n'envoie jamais correctIndex ni l'explication au navigateur avant la réponse.
      questions: questions.map(({ id, text, choices }) => ({ id, text, choices })),
      level: levels[concept.id] ?? null,
    };
  }

  async answer(userId, { questionId, choiceIndex } = {}) {
    const question = await this.questions.findById(questionId);
    if (!question) throw new NotFoundError('Question inconnue.');
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= question.choices.length) {
      throw new BadRequestError("choiceIndex doit être l'indice de l'un des choix.");
    }
    const isCorrect = choiceIndex === question.correctIndex;
    // Lecture + écriture atomiques : deux réponses simultanées comptent bien toutes les deux.
    const { before, after } = await this.mastery.update(userId, question.conceptId, (current) =>
      nextLevel(current, isCorrect),
    );
    await this.answers.record({ userId, questionId, conceptId: question.conceptId, choiceIndex, isCorrect });
    return {
      isCorrect,
      correctIndex: question.correctIndex,
      explanation: question.explanation,
      mastery: { before: before ?? 0, after, status: statusOf(after) },
    };
  }
}
