// Les fonctions « intelligentes » de Fhemt ?, toutes ANCRÉES DANS LE COURS : chaque demande
// au modèle contient la leçon, les chapitres ou les résultats concernés, et le modèle a pour
// consigne de s'y tenir.
//
//   tutor()    : le tuteur d'un chapitre (étudiant inscrit)
//   explain()  : pourquoi ma réponse est fausse (étudiant, après une réponse)
//   feedback() : bilan personnalisé et priorités de révision (étudiant)
//   insights() : où la classe bloque et quoi reprendre en cours (enseignant du cours)
//   generate() : brouillons d'exercices à partir de la leçon (enseignant du cours) ; ils sont
//                validés par les mêmes règles que les questions écrites à la main, et
//                l'enseignant les relit avant de les enregistrer.
//
// Vie privée : les noms des étudiants ne sont jamais envoyés au fournisseur d'IA
// (insights() utilise « Étudiant 1, 2… »).
import { buildDashboard, buildHeatmap, MASTERED } from '../../../shared/learning-rules.js';
import { QUESTION_TYPES, typeOf, validateQuestion } from '../../../shared/question-types.js';
import { hasErrors, validateTutorMessage } from '../../../shared/validation.js';
import { BadRequestError, NotFoundError, TooManyRequestsError, ValidationError } from '../domain/errors.js';

const STYLE =
  "Tu réponds en français, clairement, comme un bon assistant de travaux dirigés à Sup'Com. " +
  'Formules en texte simple (ex. fe ≥ 2B, C = B·log2(1 + S/N)). Pas de Markdown lourd : des phrases courtes, ' +
  'au besoin une liste à tirets.';

// Le format JSON attendu pour chaque type, montré au modèle pour la génération d'exercices.
const TYPE_SCHEMAS = {
  'single-choice': '{ "type": "single-choice", "text": "…", "choices": ["…", "…", "…", "…"], "correctIndex": 0, "hints": ["…"], "explanation": "solution détaillée…" }',
  'multiple-answer': '{ "type": "multiple-answer", "text": "…", "choices": ["…", "…", "…", "…"], "correctIndexes": [0, 2], "hints": ["…"], "explanation": "…" }',
  numeric: '{ "type": "numeric", "text": "…", "answer": 8000, "tolerance": 0.02, "unit": "Hz", "hints": ["…"], "explanation": "calcul détaillé…" }',
  ordering: '{ "type": "ordering", "text": "Remets les étapes dans l\'ordre…", "items": ["étape 1", "étape 2", "étape 3", "étape 4"], "hints": ["…"], "explanation": "…" }',
  'multi-part':
    '{ "type": "multi-part", "text": "énoncé commun…", "parts": [ { "type": "numeric", "text": "a) …", "answer": 1, "tolerance": 0.02, "unit": "…" }, { "type": "single-choice", "text": "b) …", "choices": ["…", "…"], "correctIndex": 1 } ], "hints": ["…"], "explanation": "corrigé de chaque partie…" }',
};

export class AiService {
  constructor({ llm, limiter, courses, concepts, lessons, questions, mastery, answers, enrollments, users, access, courseService }) {
    this.llm = llm;
    this.limiter = limiter;
    this.courses = courses;
    this.concepts = concepts;
    this.lessons = lessons;
    this.questions = questions;
    this.mastery = mastery;
    this.answers = answers;
    this.enrollments = enrollments;
    this.users = users;
    this.access = access;
    this.courseService = courseService;
  }

  async status() {
    return { enabled: await this.llm.ready() };
  }

  // Une limite par utilisateur protège le quota (et la facture) de la clé.
  #spend(user) {
    const wait = this.limiter.hit(`ai|${user.id}`);
    if (wait) throw new TooManyRequestsError(wait);
  }

  // ---- Tuteur du chapitre ----------------------------------------------------------
  async tutor(user, body = {}) {
    const { concept, course } = await this.courseService.conceptWithCourse(String(body.conceptId ?? ''));
    await this.access.assertStudy(user, course);
    const { value, errors } = validateTutorMessage(body);
    if (hasErrors(errors)) throw new ValidationError(errors);
    this.#spend(user);

    const lesson = await this.lessons.findByConcept(concept.id);
    const system = [
      `Tu es le tuteur du cours « ${course.title} », chapitre « ${concept.title} ».`,
      STYLE,
      'Appuie-toi d’abord sur le CONTENU DU CHAPITRE ci-dessous. Si la question sort du cours, dis-le en une phrase ' +
        'puis donne une piste courte. Si l’étudiant demande la réponse d’un exercice, guide-le pas à pas au lieu de ' +
        'la donner tout de suite. Réponse : 180 mots maximum.',
      '--- CONTENU DU CHAPITRE ---',
      chapterText(concept, lesson),
    ].join('\n\n');
    const reply = await this.llm.complete(
      [{ role: 'system', content: system }, ...value.history, { role: 'user', content: value.message }],
      { maxTokens: 600, temperature: 0.4 },
    );
    return { reply };
  }

  // ---- Expliquer une erreur ----------------------------------------------------------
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
    const system = [
      `Tu es le tuteur du chapitre « ${concept.title} ».`,
      STYLE,
      "Un étudiant vient de répondre à un exercice. Explique en 120 mots maximum : ce que sa réponse montre comme " +
        'confusion probable, puis la démarche correcte. Bienveillant, précis, sans répéter tout l’énoncé.',
    ].join('\n\n');
    const user_ = [
      `Exercice (${type.label}) : ${question.text}`,
      `Données de l'exercice : ${JSON.stringify(type.toPublic({ ...question, hints: undefined, difficulty: undefined }))}`,
      `Réponse de l'étudiant : ${JSON.stringify(body.response)}`,
      `Score obtenu : ${Math.round(score * 100)} %`,
      `Bonne réponse : ${JSON.stringify(answer)}`,
      `Corrigé de l'enseignant : ${question.explanation}`,
    ].join('\n');
    const reply = await this.llm.complete(
      [
        { role: 'system', content: system },
        { role: 'user', content: user_ },
      ],
      { maxTokens: 450 },
    );
    return { reply, score };
  }

  // ---- Bilan personnalisé de l'étudiant ----------------------------------------------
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
    const byConcept = new Map(concepts.map((c) => [c.id, c]));
    const facts = {
      cours: course.title,
      seuil_maitrise: MASTERED,
      chapitres: dash.concepts.map((c) => ({
        id: c.id,
        titre: c.title,
        prerequis: c.prerequisites.map((p) => byConcept.get(p)?.title ?? p),
        niveau: c.level,
        statut: c.status,
      })),
      dernieres_reponses: recent.map((a) => ({ chapitre: byConcept.get(a.conceptId)?.title, score: a.score ?? Number(a.isCorrect) })),
    };
    const result = await this.llm.completeJson(
      [
        {
          role: 'system',
          content: [
            'Tu es le coach de révision de la plateforme Fhemt ?.',
            STYLE,
            'À partir des DONNÉES (niveaux par chapitre, prérequis, dernières réponses), rédige un bilan honnête et ' +
              'encourageant. Respecte les prérequis : un prérequis faible passe avant le chapitre qui en dépend. ' +
              'Réponds UNIQUEMENT en JSON : { "summary": "3 phrases maximum", "priorities": [ { "conceptId": "id d’un ' +
              'chapitre des données", "advice": "1 à 2 phrases concrètes" } ] } avec au plus 3 priorités.',
          ].join('\n\n'),
        },
        { role: 'user', content: `DONNÉES : ${JSON.stringify(facts)}` },
      ],
      { maxTokens: 700 },
    );
    return {
      summary: String(result.summary ?? '').slice(0, 1000),
      priorities: (Array.isArray(result.priorities) ? result.priorities : [])
        .filter((p) => byConcept.has(p?.conceptId))
        .slice(0, 3)
        .map((p) => ({ conceptId: p.conceptId, title: byConcept.get(p.conceptId).title, advice: String(p.advice ?? '').slice(0, 500) })),
    };
  }

  // ---- Analyse de la classe pour l'enseignant ------------------------------------------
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
    const evaluated = Object.values(heat.averages).some((a) => a !== null);
    if (!evaluated) return { summary: 'Aucun étudiant n’a encore répondu à un quiz de ce cours.', actions: [] };
    this.#spend(user);

    const recent = await this.answers.findRecent({ conceptIds: concepts.map((c) => c.id), limit: 200 });
    const byConcept = new Map(concepts.map((c) => [c.id, c]));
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
        prerequis: c.prerequisites.map((p) => byConcept.get(p)?.title ?? p),
        moyenne_classe: heat.averages[c.id],
        etudiants_sous_30: heat.students.filter((s) => (s.levels[c.id] ?? 100) < 30).length,
        reponses_recentes: errorRate[c.id] ?? { reponses: 0, erreurs: 0 },
      })),
    };
    const result = await this.llm.completeJson(
      [
        {
          role: 'system',
          content: [
            "Tu assistes un enseignant de Sup'Com qui prépare sa prochaine séance.",
            STYLE,
            'À partir des DONNÉES de la classe, identifie où la classe bloque et pourquoi (pense aux prérequis), puis ' +
              'propose des actions concrètes pour la séance. Réponds UNIQUEMENT en JSON : { "summary": "4 phrases ' +
              'maximum", "actions": [ { "conceptId": "id d’un chapitre des données", "action": "1 à 2 phrases" } ] } ' +
              'avec au plus 4 actions.',
          ].join('\n\n'),
        },
        { role: 'user', content: `DONNÉES : ${JSON.stringify(facts)}` },
      ],
      { maxTokens: 800 },
    );
    return {
      summary: String(result.summary ?? '').slice(0, 1500),
      actions: (Array.isArray(result.actions) ? result.actions : [])
        .filter((a) => byConcept.has(a?.conceptId))
        .slice(0, 4)
        .map((a) => ({ conceptId: a.conceptId, title: byConcept.get(a.conceptId).title, action: String(a.action ?? '').slice(0, 500) })),
    };
  }

  // ---- Générateur d'exercices (brouillons) --------------------------------------------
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
    const levelText = { 1: 'application directe du cours', 2: 'exercice de TD', 3: "niveau examen, en plusieurs raisonnements" }[difficulty];
    const result = await this.llm.completeJson(
      [
        {
          role: 'system',
          content: [
            "Tu aides un enseignant de Sup'Com à préparer des exercices.",
            STYLE,
            `Écris ${count} exercice(s) NOUVEAUX du type « ${QUESTION_TYPES.get(type).label} », difficulté ${difficulty} (${levelText}), ` +
              'STRICTEMENT dans le périmètre du CONTENU DU CHAPITRE. Valeurs numériques réalistes ; vérifie chaque calcul. ' +
              '« explanation » est un corrigé complet, étape par étape. Ne reprends pas un exercice existant.',
            `Réponds UNIQUEMENT en JSON : { "questions": [ ${TYPE_SCHEMAS[type]} ] }`,
            '--- CONTENU DU CHAPITRE ---',
            chapterText(concept, lesson),
            `--- EXERCICES EXISTANTS (à ne pas répéter) ---\n${existing.map((t) => `- ${t}`).join('\n') || '(aucun)'}`,
          ].join('\n\n'),
        },
        { role: 'user', content: `Génère ${count} exercice(s).` },
      ],
      { maxTokens: 2500, temperature: 0.7 },
    );

    // Les brouillons passent par la MÊME validation que les questions écrites à la main.
    const drafts = [];
    let rejected = 0;
    for (const raw of Array.isArray(result.questions) ? result.questions.slice(0, count) : []) {
      const { value, errors: problems } = validateQuestion(
        { ...raw, type, difficulty, conceptId: concept.id },
        [concept.id],
      );
      if (hasErrors(problems)) rejected += 1;
      else drafts.push(value);
    }
    return { drafts, rejected };
  }
}

// Le chapitre (et sa leçon) en texte, pour l'envoyer au modèle.
function chapterText(concept, lesson) {
  const lines = [`Chapitre : ${concept.title}`, `Résumé : ${concept.summary}`];
  if (!lesson) return [...lines, '(Pas encore de leçon écrite pour ce chapitre.)'].join('\n');
  lines.push(`Introduction : ${lesson.intro}`);
  for (const s of lesson.sections) lines.push(`## ${s.heading}\n${s.body}`);
  if (lesson.formulas.length) {
    lines.push('Formules :', ...lesson.formulas.map((f) => `- ${f.label} : ${f.expression}${f.note ? ` (${f.note})` : ''}`));
  }
  if (lesson.example) {
    lines.push(`Exemple : ${lesson.example.statement}`, ...lesson.example.steps.map((s, i) => `${i + 1}. ${s}`), `Résultat : ${lesson.example.result}`);
  }
  return lines.join('\n');
}
