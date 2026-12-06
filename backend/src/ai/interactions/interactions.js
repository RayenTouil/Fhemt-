// Les interactions de Fhemt ? avec l'IA, une classe chacune (voir Interaction.js et docs/AGENT.md).
import { MASTERED } from '../../../../shared/learning-rules.js';
import { QUESTION_TYPES } from '../../../../shared/question-types.js';
import { chapterText, Interaction } from './Interaction.js';
import { GROUNDING, GUIDANCE, jsonOnly, PRIVACY, STYLE, TOOL_USE } from './policy.js';

// ---- Étudiant : le tuteur d'un chapitre (sans outils) ----------------------------------
// input : { course, concept, lesson, history, message }
export class TutorInteraction extends Interaction {
  constructor() {
    super({ id: 'tutor', audience: 'student', maxTokens: 600, temperature: 0.4 });
  }
  system({ course, concept, lesson }) {
    return [
      `Tu es le tuteur du cours « ${course.title} », chapitre « ${concept.title} ».`,
      STYLE,
      GROUNDING,
      GUIDANCE,
      'Réponse : 180 mots maximum.',
      '--- CONTENU DU COURS ---',
      chapterText(concept, lesson),
    ].join('\n\n');
  }
  conversation({ history = [], message }) {
    return [...history, { role: 'user', content: message }];
  }
}

// ---- Étudiant : expliquer une erreur, juste après la correction -------------------------
// input : { concept, question, typeLabel, publicView, response, score, answer }
export class ExplainMistakeInteraction extends Interaction {
  constructor() {
    super({ id: 'explain-mistake', audience: 'student', maxTokens: 450 });
  }
  system({ concept }) {
    return [
      `Tu es le tuteur du chapitre « ${concept.title} ».`,
      STYLE,
      "Un étudiant vient de répondre à un exercice. Explique en 120 mots maximum : ce que sa réponse montre comme " +
        "confusion probable, puis la démarche correcte. Appuie-toi sur le corrigé de l'enseignant, qui fait foi. " +
        'Bienveillant, précis, sans répéter tout l’énoncé.',
    ].join('\n\n');
  }
  conversation({ question, typeLabel, publicView, response, score, answer }) {
    return [
      {
        role: 'user',
        content: [
          `Exercice (${typeLabel}) : ${question.text}`,
          `Données de l'exercice : ${JSON.stringify(publicView)}`,
          `Réponse de l'étudiant : ${JSON.stringify(response)}`,
          `Score obtenu : ${Math.round(score * 100)} %`,
          `Bonne réponse : ${JSON.stringify(answer)}`,
          `Corrigé de l'enseignant : ${question.explanation}`,
        ].join('\n'),
      },
    ];
  }
}

// ---- Étudiant : bilan personnalisé et priorités de révision ------------------------------
// input : { course, facts, conceptsById }
export class ProgressReviewInteraction extends Interaction {
  constructor() {
    super({ id: 'progress-review', audience: 'student', output: 'json', maxTokens: 700 });
  }
  system() {
    return [
      'Tu es le coach de révision de la plateforme Fhemt ?.',
      STYLE,
      `À partir des DONNÉES (niveaux par chapitre, seuil de maîtrise ${MASTERED} %, prérequis, dernières réponses), ` +
        'rédige un bilan honnête et encourageant. Respecte les prérequis : un prérequis faible passe avant le ' +
        'chapitre qui en dépend.',
      jsonOnly('{ "summary": "3 phrases maximum", "priorities": [ { "conceptId": "id d’un chapitre des données", "advice": "1 à 2 phrases concrètes" } ] } avec au plus 3 priorités.'),
    ].join('\n\n');
  }
  conversation({ facts }) {
    return [{ role: 'user', content: `DONNÉES : ${JSON.stringify(facts)}` }];
  }
  // Le modèle ne choisit que parmi les chapitres réels du cours.
  parse(result, { conceptsById }) {
    return {
      summary: String(result.summary ?? '').slice(0, 1000),
      priorities: (Array.isArray(result.priorities) ? result.priorities : [])
        .filter((p) => conceptsById.has(p?.conceptId))
        .slice(0, 3)
        .map((p) => ({ conceptId: p.conceptId, title: conceptsById.get(p.conceptId).title, advice: String(p.advice ?? '').slice(0, 500) })),
    };
  }
}

// ---- Enseignant : où la classe bloque et quoi faire en séance ----------------------------
// input : { facts, conceptsById } (facts sont anonymes)
export class ClassInsightsInteraction extends Interaction {
  constructor() {
    super({ id: 'class-insights', audience: 'teacher', output: 'json', maxTokens: 800 });
  }
  system() {
    return [
      "Tu assistes un enseignant de Sup'Com qui prépare sa prochaine séance.",
      STYLE,
      PRIVACY,
      'À partir des DONNÉES de la classe, identifie où la classe bloque et pourquoi (pense aux prérequis), puis ' +
        'propose des actions concrètes pour la séance.',
      jsonOnly('{ "summary": "4 phrases maximum", "actions": [ { "conceptId": "id d’un chapitre des données", "action": "1 à 2 phrases" } ] } avec au plus 4 actions.'),
    ].join('\n\n');
  }
  conversation({ facts }) {
    return [{ role: 'user', content: `DONNÉES : ${JSON.stringify(facts)}` }];
  }
  parse(result, { conceptsById }) {
    return {
      summary: String(result.summary ?? '').slice(0, 1500),
      actions: (Array.isArray(result.actions) ? result.actions : [])
        .filter((a) => conceptsById.has(a?.conceptId))
        .slice(0, 4)
        .map((a) => ({ conceptId: a.conceptId, title: conceptsById.get(a.conceptId).title, action: String(a.action ?? '').slice(0, 500) })),
    };
  }
}

// ---- Enseignant : brouillons d'exercices à partir de la leçon ----------------------------
// input : { concept, lesson, type, difficulty, count, existing }
const TYPE_SCHEMAS = {
  'single-choice': '{ "type": "single-choice", "text": "…", "choices": ["…", "…", "…", "…"], "correctIndex": 0, "hints": ["…"], "explanation": "solution détaillée…" }',
  'multiple-answer': '{ "type": "multiple-answer", "text": "…", "choices": ["…", "…", "…", "…"], "correctIndexes": [0, 2], "hints": ["…"], "explanation": "…" }',
  numeric: '{ "type": "numeric", "text": "…", "answer": 8000, "tolerance": 0.02, "unit": "Hz", "hints": ["…"], "explanation": "calcul détaillé…" }',
  ordering: '{ "type": "ordering", "text": "Remets les étapes dans l\'ordre…", "items": ["étape 1", "étape 2", "étape 3", "étape 4"], "hints": ["…"], "explanation": "…" }',
  'multi-part':
    '{ "type": "multi-part", "text": "énoncé commun…", "parts": [ { "type": "numeric", "text": "a) …", "answer": 1, "tolerance": 0.02, "unit": "…" }, { "type": "single-choice", "text": "b) …", "choices": ["…", "…"], "correctIndex": 1 } ], "hints": ["…"], "explanation": "corrigé de chaque partie…" }',
};
const LEVEL_TEXT = { 1: 'application directe du cours', 2: 'exercice de TD', 3: 'niveau examen, en plusieurs raisonnements' };

export class ExerciseGeneratorInteraction extends Interaction {
  constructor() {
    super({ id: 'exercise-generator', audience: 'teacher', output: 'json', maxTokens: 2500, temperature: 0.7 });
  }
  system({ concept, lesson, type, difficulty, count, existing }) {
    return [
      "Tu aides un enseignant de Sup'Com à préparer des exercices.",
      STYLE,
      `Écris ${count} exercice(s) NOUVEAUX du type « ${QUESTION_TYPES.get(type).label} », difficulté ${difficulty} ` +
        `(${LEVEL_TEXT[difficulty]}), STRICTEMENT dans le périmètre du CONTENU DU COURS. Valeurs numériques ` +
        'réalistes ; fais chaque calcul étape par étape dans « explanation » et vérifie que « answer » est ' +
        'exactement le résultat de ce calcul, avec la bonne unité. Ne reprends pas un exercice existant.',
      jsonOnly(`{ "questions": [ ${TYPE_SCHEMAS[type]} ] }`),
      '--- CONTENU DU COURS ---',
      chapterText(concept, lesson),
      `--- EXERCICES EXISTANTS (à ne pas répéter) ---\n${existing.map((t) => `- ${t}`).join('\n') || '(aucun)'}`,
    ].join('\n\n');
  }
  conversation({ count }) {
    return [{ role: 'user', content: `Génère ${count} exercice(s).` }];
  }
  parse(result) {
    return Array.isArray(result.questions) ? result.questions : [];
  }
}

// ---- L'assistant de la plateforme (agent avec outils) ------------------------------------
// N'utilise pas run() : la boucle d'outils est dans AssistantAgent. Cette classe ne fait que
// construire le message système selon le rôle et la page où se trouve l'utilisateur.
// input : { user, place, course, concept, lesson }
const PLACES = {
  lesson: 'la leçon du chapitre',
  quiz: 'le quiz du chapitre (ne donne pas les réponses des exercices en cours)',
  dashboard: 'son tableau de bord',
  path: 'son parcours personnalisé',
  course: 'la page du cours',
  teacher: "l'espace enseignant (carte de chaleur de la classe)",
  editor: "l'éditeur de cours ou d'exercices",
  other: 'la plateforme',
};

export class AssistantInteraction extends Interaction {
  constructor() {
    super({ id: 'assistant', audience: 'student', maxTokens: 700, temperature: 0.2 });
  }
  system({ user, place, course, concept, lesson, facts = [] }) {
    const teacher = user.role !== 'student';
    return [
      `Tu es l'assistant de Fhemt ?, une plateforme d'apprentissage. Tu parles à ${user.name}, ` +
        `${teacher ? 'enseignant' : 'étudiant'}, qui se trouve sur ${PLACES[place] ?? PLACES.other}.`,
      STYLE,
      GROUNDING,
      teacher ? PRIVACY : GUIDANCE,
      course ? `Cours courant : « ${course.title} » (id ${course.id}).` : 'Aucun cours choisi pour l’instant.',
      concept ? `Chapitre courant : « ${concept.title} » (id ${concept.id}).\n--- CONTENU DU COURS ---\n${chapterText(concept, lesson)}` : '',
      facts.length
        ? `--- DONNÉES DE LA PLATEFORME (exactes, à utiliser telles quelles) ---\n${facts.map((f) => `[${f.name}] ${f.data}`).join('\n')}`
        : '',
      TOOL_USE, // en dernier : c'est la position qui fait respecter la règle par un petit modèle
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  conversation({ history = [], message }) {
    return [...history, { role: 'user', content: message }];
  }
}
