// LES COURS RÉELS, écrits comme des « packs » : un fichier par cours dans data/packs/, avec le
// cours, ses chapitres, ses leçons, ses exercices et ses examens blancs, au même endroit.
// `npm run seed:build` vérifie chaque pack puis l'intègre aux fichiers seed (et à leur copie
// du site public) ; test/content.test.js refait les mêmes vérifications à chaque `npm test`.
//
// Exigence de qualité : chaque réponse numérique d'un pack est accompagnée de son « calcul »
// (ex. "3100 * log2(1 + 10^(30/10))") et RECALCULÉE ici avec la calculatrice de la plateforme.
// Une réponse fausse ou arrondie trop grossièrement empêche la construction des seeds.
import { EXAM_DIFFICULTY, validateExam } from '../../../shared/exam-rules.js';
import { validateQuestion } from '../../../shared/question-types.js';
import { hasErrors, validateLesson } from '../../../shared/validation.js';
import { calculate } from '../ai/tools/calculator.js';

export const MIN_QUESTIONS_PER_CHAPTER = 5;

// Une réponse numérique stockée doit être à moins d'un QUART de sa tolérance de la valeur
// exacte (la tolérance sert à l'étudiant qui arrondit, pas à l'auteur).
function checkNumbers(node, label, problems) {
  if (node?.type === 'numeric') {
    if (typeof node.calcul !== 'string' || !node.calcul.trim()) {
      problems.push(`${label} : « calcul » manquant (chaque réponse numérique est recalculée).`);
      return;
    }
    let value;
    try {
      value = calculate(node.calcul);
    } catch (err) {
      problems.push(`${label} : calcul illisible « ${node.calcul} » (${err.message}).`);
      return;
    }
    const tolerance = node.tolerance ?? 0.02;
    const margin = node.answer === 0 ? tolerance : Math.abs(node.answer) * tolerance;
    if (!(Math.abs(value - node.answer) <= margin / 4)) {
      problems.push(`${label} : réponse ${node.answer} mais « ${node.calcul} » = ${value}.`);
    }
  }
  if (node?.type === 'multi-part') (node.parts ?? []).forEach((p, i) => checkNumbers(p, `${label}, partie ${i + 1}`, problems));
}

function hasCycle(chapters) {
  const byId = new Map(chapters.map((c) => [c.id, c]));
  const state = new Map(); // 1 = en cours, 2 = fini
  const visit = (id) => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    const cyclic = (byId.get(id)?.prerequisites ?? []).some(visit);
    state.set(id, 2);
    return cyclic;
  };
  return chapters.some((c) => visit(c.id));
}

/** @returns {string[]} les problèmes d'un pack (vide : le pack est prêt) */
export function checkPack(pack, name = 'pack') {
  const problems = [];
  const course = pack?.course;
  if (!course?.id || !course.code || !course.title || !course.ownerId) return [`${name} : course.id, code, title et ownerId obligatoires.`];
  const chapters = pack.chapters ?? [];
  const chapterIds = chapters.map((c) => c.id);
  if (!chapters.length) problems.push(`${name} : aucun chapitre.`);
  if (new Set(chapterIds).size !== chapterIds.length) problems.push(`${name} : identifiants de chapitres en double.`);
  for (const c of chapters) {
    if (!c.title || !c.short || !c.summary) problems.push(`${name}, chapitre ${c.id} : title, short et summary obligatoires.`);
    for (const p of c.prerequisites ?? []) if (!chapterIds.includes(p)) problems.push(`${name}, chapitre ${c.id} : prérequis inconnu ${p}.`);
  }
  if (hasCycle(chapters)) problems.push(`${name} : les prérequis forment une boucle.`);

  // Leçons : une par chapitre, complète.
  for (const id of chapterIds) {
    const lesson = (pack.lessons ?? []).find((l) => l.chapterId === id);
    if (!lesson) {
      problems.push(`${name}, chapitre ${id} : leçon manquante.`);
      continue;
    }
    if (!lesson.intro || !(lesson.sections?.length >= 2)) problems.push(`${name}, leçon ${id} : une introduction et au moins 2 sections.`);
    // Les limites de l'éditeur de leçons : un enseignant doit pouvoir la modifier et l'enregistrer.
    const { errors } = validateLesson(lesson);
    if (hasErrors(errors)) problems.push(`${name}, leçon ${id} : ${Object.values(errors).join(' ')}`);
    if (!lesson.formulas?.length) problems.push(`${name}, leçon ${id} : au moins une formule clé.`);
    if (!lesson.example?.statement || !lesson.example.steps?.length || !lesson.example.result) problems.push(`${name}, leçon ${id} : un exemple résolu complet.`);
  }

  // Exercices : valides, assez nombreux et assez durs, réponses recalculées.
  const questionIds = new Set();
  for (const q of pack.questions ?? []) {
    const where = `${name}, question ${q.id}`;
    if (!q.id || questionIds.has(q.id)) problems.push(`${where} : identifiant manquant ou en double.`);
    questionIds.add(q.id);
    const { errors } = validateQuestion(q, chapterIds);
    for (const [field, msg] of Object.entries(errors)) problems.push(`${where} : ${field} : ${msg}`);
    checkNumbers(q, where, problems);
  }
  for (const id of chapterIds) {
    const mine = (pack.questions ?? []).filter((q) => q.chapterId === id);
    if (mine.length < MIN_QUESTIONS_PER_CHAPTER) problems.push(`${name}, chapitre ${id} : ${mine.length} exercices (au moins ${MIN_QUESTIONS_PER_CHAPTER}).`);
    if (!mine.some((q) => q.difficulty === 3)) problems.push(`${name}, chapitre ${id} : aucun exercice « niveau examen » (difficulté 3).`);
  }

  // Examens blancs : barème de 20 points, items valides, réponses recalculées.
  if (!pack.exams?.length) problems.push(`${name} : au moins un examen blanc.`);
  for (const exam of pack.exams ?? []) {
    for (const p of validateExam({ ...exam, courseId: course.id }, chapterIds)) problems.push(`${name}, examen ${exam.id} : ${p}`);
    for (const s of exam.sections ?? []) for (const it of s.items ?? []) checkNumbers(it.question, `${name}, examen ${exam.id}, item ${it.id}`, problems);
  }
  return problems;
}

// Les identifiants doivent être uniques entre TOUS les packs et le contenu de démonstration.
export function checkUnique(packs, base) {
  const problems = [];
  const packCourses = new Set(packs.map((p) => p.course.id));
  const seen = new Map();
  const claim = (kind, id, owner) => {
    const key = `${kind}:${id}`;
    if (seen.has(key) && seen.get(key) !== owner) problems.push(`${kind} ${id} : utilisé par ${seen.get(key)} et ${owner}.`);
    seen.set(key, owner);
  };
  for (const c of base.chapters) if (!packCourses.has(c.courseId)) claim('chapitre', c.id, 'la démo');
  for (const q of base.questions) if (!base.chapters.some((c) => c.id === q.chapterId && packCourses.has(c.courseId))) claim('question', q.id, 'la démo');
  for (const p of packs) {
    claim('cours', p.course.id, p.course.code);
    claim('code', p.course.code.toUpperCase(), p.course.code);
    for (const c of p.chapters) claim('chapitre', c.id, p.course.code);
    for (const q of p.questions) claim('question', q.id, p.course.code);
    for (const x of p.exams ?? []) claim('examen', x.id, p.course.code);
  }
  return problems;
}

// La forme ENREGISTRÉE d'une question : la valeur validée (les champs inconnus comme
// « calcul » disparaissent), avec son identifiant et son auteur.
function storedQuestion(q, chapterIds, ownerId) {
  const { value } = validateQuestion(q, chapterIds);
  return { id: q.id, ...value, createdBy: ownerId };
}

function storedExamQuestion(q, chapterId) {
  const { value } = validateQuestion({ ...q, chapterId, difficulty: EXAM_DIFFICULTY }, [chapterId]);
  const { chapterId: _c, difficulty: _d, hints: _h, ...rest } = value; // eslint-disable-line no-unused-vars
  return rest;
}

/**
 * Les seeds avec les packs : le contenu de démonstration est gardé, celui des packs est
 * (re)construit. Idempotent : recomposer des seeds déjà construits ne change rien.
 */
export function composeSeed(base, packs) {
  const courseIds = new Set(packs.map((p) => p.course.id));
  const chapterIds = new Set(packs.flatMap((p) => p.chapters.map((c) => c.id)));
  const out = {
    ...base,
    courses: base.courses.filter((c) => !courseIds.has(c.id)),
    chapters: base.chapters.filter((c) => !courseIds.has(c.courseId)),
    lessons: base.lessons.filter((l) => !chapterIds.has(l.chapterId)),
    questions: base.questions.filter((q) => !chapterIds.has(q.chapterId)),
    exams: (base.exams ?? []).filter((x) => !courseIds.has(x.courseId)),
    enrollments: base.enrollments.filter((e) => !courseIds.has(e.courseId)),
  };
  for (const pack of packs) {
    const { course } = pack;
    const ids = pack.chapters.map((c) => c.id);
    out.courses.push({ id: course.id, code: course.code, title: course.title, description: course.description, ownerId: course.ownerId, published: course.published ?? true, createdAt: course.createdAt });
    for (const c of pack.chapters) {
      out.chapters.push({ id: c.id, title: c.title, short: c.short, prerequisites: c.prerequisites ?? [], summary: c.summary, courseId: course.id });
    }
    for (const id of ids) {
      const l = pack.lessons.find((x) => x.chapterId === id);
      out.lessons.push({ chapterId: id, intro: l.intro, sections: l.sections, formulas: l.formulas, example: l.example, updatedBy: course.ownerId, updatedAt: course.createdAt });
    }
    for (const q of pack.questions) out.questions.push(storedQuestion(q, ids, course.ownerId));
    for (const x of pack.exams ?? []) {
      out.exams.push({
        id: x.id,
        courseId: course.id,
        title: x.title,
        session: x.session ?? '',
        durationMinutes: x.durationMinutes,
        documents: x.documents ?? 'Documents non autorisés',
        instructions: x.instructions ?? '',
        sections: x.sections.map((s) => ({
          title: s.title,
          context: s.context ?? '',
          items: s.items.map((it) => ({ id: it.id, points: it.points, chapterId: it.chapterId, question: storedExamQuestion(it.question, it.chapterId) })),
        })),
      });
    }
    for (const userId of pack.enroll ?? []) out.enrollments.push({ userId, courseId: course.id, enrolledAt: course.createdAt });
  }
  return out;
}

// Un résumé lisible d'un pack (pour la console de `npm run seed:build`).
export function describePack(pack) {
  const byLevel = [1, 2, 3].map((d) => pack.questions.filter((q) => q.difficulty === d).length);
  const items = (pack.exams ?? []).reduce((n, x) => n + x.sections.reduce((m, s) => m + s.items.length, 0), 0);
  return `${pack.course.code} · ${pack.chapters.length} chapitres, ${pack.lessons.length} leçons, ${pack.questions.length} exercices (difficulté 1/2/3 : ${byLevel.join('/')}), ${pack.exams?.length ?? 0} examen(s) blanc(s), ${items} items d'examen`;
}
