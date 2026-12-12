// Les fonctions « intelligentes » ciblées de Fhemt ? (l'assistant généraliste, avec outils et
// mémoire, est dans AssistantService). Ce service vérifie les DROITS (CourseAccessPolicy) et le
// QUOTA (RateLimiter), rassemble les données, puis délègue à une INTERACTION
// (interactions/interactions.js) qui porte le prompt, les règles et le format de sortie.
//
//   tutor()    -> TutorInteraction            (étudiant inscrit)
//   explain()  -> ExplainMistakeInteraction   (étudiant, après une réponse)
//   feedback() -> ProgressReviewInteraction   (étudiant)
//   insights() -> ClassInsightsInteraction    (enseignant du cours, données anonymes)
//   generate() -> ExerciseGeneratorInteraction (enseignant du cours ; brouillons validés ; les
//                 réponses numériques sont CALCULÉES par la plateforme à partir du « calcul »
//                 écrit par le modèle, voir tools/calculator.js)
import { buildDashboard, buildHeatmap, MASTERED } from '../../../shared/learning-rules.js';
import { QUESTION_TYPES, typeOf, validateQuestion } from '../../../shared/question-types.js';
import { hasErrors, validateTutorMessage } from '../../../shared/validation.js';
import { BadRequestError, NotFoundError, TooManyRequestsError, ValidationError } from '../domain/errors.js';
import {
  ClassInsightsInteraction,
  ExerciseGeneratorInteraction,
  ExplainMistakeInteraction,
  ProgressReviewInteraction,
  TutorInteraction,
} from './interactions/interactions.js';
import { calculate } from './tools/calculator.js';

export class AiService {
  constructor({ llm, limiter, courses, concepts, lessons, questions, mastery, answers, enrollments, users, access, courseService, knowledge = null }) {
    Object.assign(this, { llm, limiter, courses, concepts, lessons, questions, mastery, answers, enrollments, users, access, courseService, knowledge });
    this.interactions = {
      tutor: new TutorInteraction(),
      explain: new ExplainMistakeInteraction(),
      review: new ProgressReviewInteraction(),
      insights: new ClassInsightsInteraction(),
      generator: new ExerciseGeneratorInteraction(),
    };
  }

  // enabled : le site affiche les fonctions IA ; search : comment l'assistant cherche dans le
  // cours ('semantic' = par le sens et par les mots, 'lexical' = par les mots).
  async status() {
    return { enabled: await this.llm.ready(), search: this.knowledge?.semantic ? 'semantic' : 'lexical' };
  }

  #spend(user) {
    const wait = this.limiter.hit(`ai|${user.id}`);
    if (wait) throw new TooManyRequestsError(wait);
  }

  async tutor(user, body = {}) {
    const { concept, course } = await this.courseService.conceptWithCourse(String(body.conceptId ?? ''));
    await this.access.assertStudy(user, course);
    const { value, errors } = validateTutorMessage(body);
    if (hasErrors(errors)) throw new ValidationError(errors);
    this.#spend(user);
    const lesson = await this.lessons.findByConcept(concept.id);
    const reply = await this.interactions.tutor.run(this.llm, { course, concept, lesson, history: value.history, message: value.message });
    return { reply };
  }

  async explain(user, body = {}) {
    const question = await this.questions.findById(body.questionId);
    if (!question) throw new NotFoundError('Question inconnue.');
    const { concept, course } = await this.courseService.conceptWithCourse(question.conceptId);
    await this.access.assertStudy(user, course);
    const type = typeOf(question);
    const problem = type.checkResponse(question, body.response);
    if (problem) throw new BadRequestError(problem);
    this.#spend(user);
    const { score, answer } = type.grade(question, body.response);
    const reply = await this.interactions.explain.run(this.llm, {
      concept,
      question,
      typeLabel: type.label,
      publicView: type.toPublic({ ...question, hints: undefined, difficulty: undefined }),
      response: body.response,
      score,
      answer,
    });
    return { reply, score };
  }

  async feedback(user, courseId) {
    const course = await this.courses.findById(String(courseId ?? ''));
    await this.access.assertStudy(user, course);
    const concepts = await this.concepts.findByCourse(course.id);
    const [levels, recent] = await Promise.all([
      this.mastery.levelsForUser(user.id),
      this.answers.findRecent({ userId: user.id, conceptIds: concepts.map((c) => c.id), limit: 40 }),
    ]);
    if (!recent.length) {
      return { summary: 'Réponds à quelques quiz d’abord : le bilan s’appuie sur tes réponses.', priorities: [] };
    }
    this.#spend(user);
    const dash = buildDashboard(concepts, levels);
    const conceptsById = new Map(concepts.map((c) => [c.id, c]));
    const facts = {
      cours: course.title,
      seuil_maitrise: MASTERED,
      chapitres: dash.concepts.map((c) => ({
        id: c.id,
        titre: c.title,
        prerequis: c.prerequisites.map((p) => conceptsById.get(p)?.title ?? p),
        niveau: c.level,
        statut: c.status,
      })),
      dernieres_reponses: recent.map((a) => ({ chapitre: conceptsById.get(a.conceptId)?.title, score: a.score ?? Number(a.isCorrect) })),
    };
    return this.interactions.review.run(this.llm, { course, facts, conceptsById });
  }

  async insights(user, courseId) {
    const course = await this.courses.findById(String(courseId ?? ''));
    this.access.assertEdit(user, course);
    const concepts = await this.concepts.findByCourse(course.id);
    const studentIds = await this.enrollments.userIdsForCourse(course.id);
    const levels = await this.mastery.levelsForUsers(studentIds);
    // Pseudonymes : aucun nom d'étudiant ne part chez le fournisseur d'IA.
    const heat = buildHeatmap(
      concepts,
      studentIds.map((id, i) => ({ id: `etudiant-${i + 1}`, name: `Étudiant ${i + 1}`, levels: levels.get(id) })),
    );
    if (!Object.values(heat.averages).some((a) => a !== null)) {
      return { summary: 'Aucun étudiant n’a encore répondu à un quiz de ce cours.', actions: [] };
    }
    this.#spend(user);
    const recent = await this.answers.findRecent({ conceptIds: concepts.map((c) => c.id), limit: 200 });
    const conceptsById = new Map(concepts.map((c) => [c.id, c]));
    const errorRate = {};
    for (const a of recent) {
      const r = (errorRate[a.conceptId] ??= { reponses: 0, erreurs: 0 });
      r.reponses += 1;
      if (!(a.score === 1 || a.isCorrect)) r.erreurs += 1;
    }
    const facts = {
      cours: course.title,
      nombre_etudiants: studentIds.length,
      chapitres: concepts.map((c) => ({
        id: c.id,
        titre: c.title,
        prerequis: c.prerequisites.map((p) => conceptsById.get(p)?.title ?? p),
        moyenne_classe: heat.averages[c.id],
        etudiants_sous_30: heat.students.filter((s) => (s.levels[c.id] ?? 100) < 30).length,
        reponses_recentes: errorRate[c.id] ?? { reponses: 0, erreurs: 0 },
      })),
    };
    return this.interactions.insights.run(this.llm, { facts, conceptsById });
  }

  async generate(user, body = {}) {
    const { concept, course } = await this.courseService.conceptWithCourse(String(body.conceptId ?? ''));
    this.access.assertEdit(user, course);
    const type = String(body.type ?? 'single-choice');
    const difficulty = Number(body.difficulty ?? 2);
    const count = Number(body.count ?? 2);
    const errors = {};
    if (!QUESTION_TYPES.has(type)) errors.type = 'Type de question inconnu.';
    if (![1, 2, 3].includes(difficulty)) errors.difficulty = 'Difficulté : 1, 2 ou 3.';
    if (!Number.isInteger(count) || count < 1 || count > 3) errors.count = 'Entre 1 et 3 exercices à la fois.';
    if (hasErrors(errors)) throw new ValidationError(errors);
    const lesson = await this.lessons.findByConcept(concept.id);
    if (!lesson) throw new BadRequestError('Écris d’abord la leçon de ce chapitre : les exercices sont générés à partir d’elle.');
    this.#spend(user);
    const existing = (await this.questions.findByConcept(concept.id)).map((q) => q.text);
    const raw = await this.interactions.generator.run(this.llm, { concept, lesson, type, difficulty, count, existing });
    // Les brouillons passent par la MÊME validation que les questions écrites à la main.
    const drafts = [];
    let rejected = 0;
    for (const q of raw.slice(0, count)) {
      const checked = verifyNumbers({ ...q, type });
      const { value, errors: problems } = validateQuestion({ ...checked.question, type, difficulty, conceptId: concept.id }, [concept.id]);
      if (hasErrors(problems)) rejected += 1;
      else drafts.push({ ...value, ...(checked.checks.length ? { verified: checked.checks.every((c) => c.ok), checks: checked.checks } : {}) });
    }
    return { drafts, rejected };
  }
}

// Le modèle écrit le CALCUL, la plateforme le fait : la réponse d'un exercice numérique (ou
// d'une partie numérique) est remplacée par le résultat exact de son « calcul ». Chaque
// vérification est rendue à l'enseignant : calcul, résultat, et réponse du modèle si elle
// était fausse. ok = false : calcul absent ou illisible, la réponse est à vérifier à la main.
export function verifyNumbers(question) {
  const checks = [];
  const fix = (q, label) => {
    if (q.type !== 'numeric') return q;
    // « 2 * 4000 = 8000 » : la formule est avant le premier « = » (mesuré : le modèle recopie
    // parfois son propre résultat, faux, après la formule).
    const expression = typeof q.calcul === 'string' ? q.calcul.split('=')[0].trim() : '';
    const { calcul, ...rest } = q; // eslint-disable-line no-unused-vars
    try {
      if (!expression) throw new Error('aucun calcul fourni');
      const result = Number(calculate(expression).toPrecision(6));
      const modelAnswer = typeof q.answer === 'number' ? q.answer : Number(q.answer);
      const margin = Math.abs(result) * (q.tolerance ?? 0.02);
      const corrected = !(Math.abs(modelAnswer - result) <= margin + 1e-12);
      checks.push({ part: label, expression, result, ok: true, ...(corrected ? { modelAnswer: Number.isFinite(modelAnswer) ? modelAnswer : null } : {}) });
      return { ...rest, answer: result };
    } catch (err) {
      checks.push({ part: label, expression, ok: false, error: err.message });
      return rest;
    }
  };
  const out = question.type === 'multi-part' && Array.isArray(question.parts)
    ? { ...question, parts: question.parts.map((p, i) => fix(p, `partie ${i + 1}`)) }
    : fix(question, null);
  return { question: out, checks };
}
