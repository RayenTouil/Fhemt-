// Les règles métier de Fhemt ?, écrites UNE SEULE FOIS.
//
// Ce module est importé à deux endroits :
//  - par le backend (backend/src/services/*), qui calcule tout ;
//  - par le frontend (core/levels.ts), pour les seuils « en cours » et « maîtrisé ».
// Avant, chaque règle existait en deux copies qui pouvaient diverger sans que personne ne le
// voie. Changer une règle ici la change partout. Les types sont dans learning-rules.d.ts.
//
// Ces fonctions sont PURES : elles ne lisent ni base de données ni réseau, elles reçoivent
// des données et renvoient un résultat. On peut donc les tester sans serveur.

// ---- Maîtrise -----------------------------------------------------------------
//   bonne réponse    -> +20 points × le poids de la difficulté (1 : ×1, 2 : ×1,5, 3 : ×2)
//   mauvaise réponse -> -10 points
//   réponse en partie juste (score entre 0 et 1) -> le mélange des deux, au prorata
//   le niveau reste toujours entre 0 et 100
// Un chapitre est « maîtrisé » à partir de 70 et « en cours » à partir de 30.
export const CORRECT_DELTA = 20;
export const WRONG_DELTA = -10;
export const MASTERED = 70;
export const IN_PROGRESS = 30;
export const MAX_PATH_STEPS = 3;

export const DIFFICULTY_WEIGHT = { 1: 1, 2: 1.5, 3: 2 };

// `result` : true/false (juste ou faux) ou un score de 0 à 1 (réponse en partie juste).
export function nextLevel(current, result, difficulty = 1) {
  const score = typeof result === 'boolean' ? Number(result) : Math.max(0, Math.min(1, result));
  const gain = CORRECT_DELTA * (DIFFICULTY_WEIGHT[difficulty] ?? 1);
  const delta = Math.round(score * gain + (1 - score) * WRONG_DELTA);
  return Math.max(0, Math.min(100, (current ?? 0) + delta));
}

export function statusOf(level) {
  if (level === undefined || level === null) return 'not-assessed';
  if (level >= MASTERED) return 'mastered';
  if (level >= IN_PROGRESS) return 'in-progress';
  return 'weak';
}

// ---- Tableau de bord de l'étudiant (GET /api/mastery/me) ---------------------
// Global = moyenne sur TOUS les chapitres (un chapitre jamais évalué compte pour 0).
export function buildDashboard(chapters, levels) {
  const list = chapters.map((c) => ({
    id: c.id,
    title: c.title,
    short: c.short,
    summary: c.summary,
    prerequisites: c.prerequisites,
    level: levels[c.id] ?? null,
    status: statusOf(levels[c.id]),
  }));
  const count = (status) => list.filter((c) => c.status === status).length;
  return {
    chapters: list,
    overall: list.length ? Math.round(list.reduce((s, c) => s + (c.level ?? 0), 0) / list.length) : 0,
    counts: {
      mastered: count('mastered'),
      inProgress: count('in-progress'),
      weak: count('weak'),
      notAssessed: count('not-assessed'),
    },
    thresholds: { mastered: MASTERED, inProgress: IN_PROGRESS },
  };
}

// ---- Parcours personnalisé (GET /api/path/me) ---------------------------------
// Règle (volontairement simple et explicable) :
//  1. on parcourt les chapitres dans l'ordre du cours et on ignore ceux qui sont maîtrisés ;
//  2. si un chapitre non maîtrisé a un prérequis non maîtrisé, ce prérequis passe avant lui ;
//  3. si un chapitre faible bloque un chapitre suivant déjà commencé, on le dit dans la raison
//     (« … est un prérequis pour Nyquist (10 %) ») : c'est l'étape « Prérequis d'abord » ;
//  4. sinon : quiz de diagnostic (jamais évalué) ou entraînement (évalué mais pas maîtrisé).
// On garde au plus MAX_PATH_STEPS étapes pour que le parcours reste lisible.
export function buildPath(chapters, levels) {
  const steps = [];
  const byId = new Map(chapters.map((c) => [c.id, c]));
  const already = new Set();
  const isMastered = (id) => levels[id] !== undefined && levels[id] >= MASTERED;

  // Les chapitres déjà commencés mais pas maîtrisés qui dépendent du chapitre `id`.
  const blockedBy = (id) =>
    chapters.filter((c) => c.prerequisites.includes(id) && levels[c.id] !== undefined && !isMastered(c.id));

  const push = (chapter) => {
    if (already.has(chapter.id) || steps.length >= MAX_PATH_STEPS) return;
    already.add(chapter.id);
    const { reason, kind } = reasonFor(chapter);
    steps.push({ chapterId: chapter.id, title: chapter.title, level: levels[chapter.id] ?? null, reason, kind });
  };

  // La raison d'une étape, selon le niveau du chapitre et ce qu'il bloque.
  const reasonFor = (chapter) => {
    const level = levels[chapter.id];
    const blocked = blockedBy(chapter.id);
    if (blocked.length) {
      const list = blocked.map((b) => `« ${b.title} » (${levels[b.id]} %)`).join(' et ');
      const where = level === undefined ? 'tu ne l’as pas encore évalué' : `ton niveau y est de ${level} %`;
      return {
        kind: 'prerequisite',
        reason: `« ${chapter.title} » est un prérequis pour ${list} et ${where}. Consolide-le d'abord.`,
      };
    }
    if (level === undefined) {
      return {
        kind: 'diagnostic',
        reason: `Pas encore d'évaluation sur « ${chapter.title} » : fais le court quiz de diagnostic.`,
      };
    }
    return {
      kind: 'practice',
      reason: `Ton niveau sur « ${chapter.title} » est de ${level} %. Entraîne-toi jusqu'à ${MASTERED} %.`,
    };
  };

  for (const chapter of chapters) {
    if (steps.length >= MAX_PATH_STEPS) break;
    if (isMastered(chapter.id)) continue; // maîtrisé : rien à faire
    for (const preId of chapter.prerequisites) {
      const pre = byId.get(preId);
      if (pre && !isMastered(preId)) push(pre); // un prérequis non maîtrisé passe en premier
    }
    push(chapter); // puis le chapitre lui-même
  }
  return steps;
}

// ---- Carte de chaleur de la classe (GET /api/teacher/heatmap) -----------------
// `students` : [{ id, name, levels: { chapterId: niveau } }].
// Moyenne par chapitre sur les étudiants évalués sur ce chapitre (null si personne).
// Le chapitre bloquant = la moyenne la plus basse parmi les chapitres évalués.
export function buildHeatmap(chapters, students) {
  const averages = {};
  for (const c of chapters) {
    const assessed = students.map((s) => s.levels[c.id]).filter((l) => l !== undefined && l !== null);
    averages[c.id] = assessed.length ? Math.round(assessed.reduce((a, b) => a + b, 0) / assessed.length) : null;
  }
  const candidates = chapters.filter((c) => averages[c.id] !== null);
  const blocking = candidates.length
    ? candidates.reduce((worst, c) => (averages[c.id] < averages[worst.id] ? c : worst), candidates[0])
    : null;
  return {
    chapters: chapters.map(({ id, title, short }) => ({ id, title, short })),
    students,
    averages,
    blockingChapter: blocking ? { id: blocking.id, title: blocking.title, average: averages[blocking.id] } : null,
  };
}
