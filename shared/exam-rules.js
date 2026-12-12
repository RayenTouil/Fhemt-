// LES EXAMENS BLANCS, écrits une fois pour le backend et pour le mode démo.
//
// Un examen reprend la forme des vrais examens de l'école : une durée, des documents
// autorisés ou non, des parties (« Questions de compréhension de cours », « Exercice 1 »…)
// avec un barème, 20 points au total. Chaque item est une question d'un des types de
// question-types.js (souvent un exercice en plusieurs étapes), avec ses points et son chapitre.
//
//   exam = { id, courseId, title, session, durationMinutes, documents, instructions,
//            sections: [ { title, context, items: [ { id, points, conceptId, question } ] } ] }
//
// Pendant l'examen : ni indice, ni correction (publicExam). À la fin : la note sur 20, le
// détail par partie et par chapitre, et le corrigé de chaque item (gradeExam). Le résultat
// fait évoluer la maîtrise de chaque chapitre, comme un exercice « niveau examen ».
import { nextLevel } from './learning-rules.js';
import { QUESTION_TYPES, typeOf, validateQuestion } from './question-types.js';

export const EXAM_TOTAL = 20;
export const EXAM_DIFFICULTY = 3;

const round2 = (x) => Math.round(x * 100) / 100;
const itemQuestion = (item) => ({ ...item.question, id: item.id });

export function examTotal(exam) {
  return round2(exam.sections.reduce((sum, s) => sum + sectionPoints(s), 0));
}

export function sectionPoints(section) {
  return round2(section.items.reduce((sum, it) => sum + it.points, 0));
}

export function itemCount(exam) {
  return exam.sections.reduce((n, s) => n + s.items.length, 0);
}

// Ce que voit l'étudiant pendant l'examen : jamais la réponse, ni les indices.
export function publicExam(exam) {
  return {
    id: exam.id,
    courseId: exam.courseId,
    title: exam.title,
    session: exam.session ?? '',
    durationMinutes: exam.durationMinutes,
    documents: exam.documents ?? 'Documents non autorisés',
    instructions: exam.instructions ?? '',
    total: examTotal(exam),
    sections: exam.sections.map((s) => ({
      title: s.title,
      context: s.context ?? '',
      points: sectionPoints(s),
      items: s.items.map((it) => ({
        id: it.id,
        points: it.points,
        conceptId: it.conceptId,
        question: typeOf(itemQuestion(it)).toPublic({ ...itemQuestion(it), hints: undefined, difficulty: undefined }),
      })),
    })),
  };
}

// Une réponse « vide » de la bonne forme : sert à obtenir le corrigé d'un item non répondu
// (type.grade() renvoie toujours la bonne réponse avec le score).
function blankResponse(q) {
  switch (q.type ?? 'single-choice') {
    case 'single-choice':
      return { choiceIndex: -1 };
    case 'multiple-answer':
      return { choiceIndexes: [] };
    case 'numeric':
      return { value: Number.NaN };
    case 'ordering':
      return { order: (q.items ?? []).map((_, i) => i) };
    case 'multi-part':
      return { parts: (q.parts ?? []).map((p) => blankResponse(p)) };
    default:
      return {};
  }
}

// Corrige un item. Un exercice en plusieurs étapes est corrigé PARTIE PAR PARTIE : comme à un
// vrai examen, les questions a) et b) traitées rapportent leurs points même si c) est blanche
// (le quiz, lui, demande toutes les parties avant de corriger).
function gradeItem(q, response) {
  const present = response !== undefined && response !== null;
  if ((q.type ?? 'single-choice') !== 'multi-part') {
    const type = typeOf(q);
    const answered = present && !type.checkResponse(q, response);
    const graded = type.grade(q, answered ? response : blankResponse(q));
    return { answered, score: answered ? graded.score : 0, answer: graded.answer };
  }
  const results = (q.parts ?? []).map((p, i) => {
    const part = { ...p, id: `${q.id}#${i}` };
    const type = QUESTION_TYPES.get(p.type);
    const r = present ? response.parts?.[i] : undefined;
    const valid = r !== undefined && r !== null && !type.checkResponse(part, r);
    const graded = type.grade(part, valid ? r : blankResponse(p));
    return { valid, score: valid ? graded.score : 0, answer: graded.answer };
  });
  const score = results.length ? results.reduce((sum, x) => sum + x.score, 0) / results.length : 0;
  return {
    answered: results.some((x) => x.valid),
    score: round2(score),
    answer: { parts: results.map((x) => ({ score: x.score, ...x.answer })) },
  };
}

/**
 * Corrige une copie. `responses` : { [itemId]: réponse au format de son type }. Un item sans
 * réponse, ou avec une réponse mal formée, vaut 0 (comme une question laissée blanche) ; une
 * partie blanche d'un exercice en plusieurs étapes aussi, sans pénaliser les autres.
 */
export function gradeExam(exam, responses = {}) {
  const items = [];
  const sections = [];
  const concepts = {};
  for (const s of exam.sections) {
    let earned = 0;
    for (const it of s.items) {
      const q = itemQuestion(it);
      const response = responses?.[it.id];
      const { answered, score, answer } = gradeItem(q, response);
      const got = round2(score * it.points);
      earned += got;
      const c = (concepts[it.conceptId] ??= { earned: 0, points: 0 });
      c.earned = round2(c.earned + got);
      c.points = round2(c.points + it.points);
      items.push({
        id: it.id,
        conceptId: it.conceptId,
        points: it.points,
        earned: got,
        score,
        answered,
        response: answered ? response : null,
        answer,
        explanation: it.question.explanation,
      });
    }
    sections.push({ title: s.title, earned: round2(earned), points: sectionPoints(s) });
  }
  const score = round2(sections.reduce((sum, s) => sum + s.earned, 0));
  return { score, total: examTotal(exam), mention: mentionOf(score), sections, concepts, items };
}

// L'échelle des mentions de l'enseignement supérieur tunisien (et français).
export function mentionOf(score) {
  if (score >= 16) return 'Très bien';
  if (score >= 14) return 'Bien';
  if (score >= 12) return 'Assez bien';
  if (score >= 10) return 'Passable';
  return 'Insuffisant';
}

// La maîtrise après l'examen : UNE mise à jour par chapitre, avec la part des points obtenus
// sur ce chapitre, au poids d'un exercice « niveau examen ».
export function masteryAfterExam(levels, result) {
  const updates = {};
  for (const [conceptId, { earned, points }] of Object.entries(result.concepts)) {
    if (!points) continue;
    const before = levels[conceptId];
    updates[conceptId] = { before: before ?? null, after: nextLevel(before, earned / points, EXAM_DIFFICULTY) };
  }
  return updates;
}

// Temps passé et dépassement : l'examen blanc n'est pas bloqué à la fin du temps (c'est un
// entraînement), mais la copie rendue en retard est signalée, comme le ferait un surveillant.
export function timing(exam, startedAt, submittedAt = new Date()) {
  const start = new Date(startedAt);
  if (Number.isNaN(start.getTime())) return { minutes: null, late: false };
  const minutes = Math.max(0, Math.round((new Date(submittedAt) - start) / 60000));
  return { minutes, late: minutes > exam.durationMinutes + 1 };
}

/**
 * Vérifie un examen (contenu écrit à la main ou importé) : le barème fait 20 points, chaque
 * item est une question valide d'un chapitre du cours, les identifiants sont uniques.
 * @returns {string[]} les problèmes trouvés (vide si l'examen est valide)
 */
export function validateExam(exam, conceptIds) {
  const problems = [];
  if (!exam?.id || !exam.courseId || !exam.title) problems.push('id, courseId et title sont obligatoires.');
  if (!(exam?.durationMinutes >= 30 && exam.durationMinutes <= 240)) problems.push('Durée entre 30 et 240 minutes.');
  if (!Array.isArray(exam?.sections) || !exam.sections.length) return [...problems, 'Il faut au moins une partie.'];
  const ids = new Set();
  for (const [si, s] of exam.sections.entries()) {
    if (!s.title) problems.push(`Partie ${si + 1} : titre manquant.`);
    if (!s.items?.length) problems.push(`Partie ${si + 1} : aucun item.`);
    for (const it of s.items ?? []) {
      const where = `Partie ${si + 1}, item ${it.id}`;
      if (!it.id || ids.has(it.id)) problems.push(`${where} : identifiant manquant ou en double.`);
      ids.add(it.id);
      if (!(it.points > 0) || Math.round(it.points * 4) !== it.points * 4) problems.push(`${where} : points positifs, au quart de point.`);
      if (!conceptIds.includes(it.conceptId)) problems.push(`${where} : chapitre inconnu (${it.conceptId}).`);
      const { errors } = validateQuestion({ ...it.question, conceptId: it.conceptId, difficulty: EXAM_DIFFICULTY }, conceptIds);
      for (const [field, msg] of Object.entries(errors)) problems.push(`${where} : ${field} : ${msg}`);
    }
  }
  if (examTotal(exam) !== EXAM_TOTAL) problems.push(`Le barème fait ${examTotal(exam)} points au lieu de ${EXAM_TOTAL}.`);
  return problems;
}
