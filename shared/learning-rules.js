// Les règles métier de Fhemt ?, écrites UNE SEULE FOIS.
//
// Ce module est importé à deux endroits :
//  - par le backend (backend/src/services/*), qui reste la vraie autorité ;
//  - par le mode démo du frontend (frontend/src/app/core/demo-api.ts), qui joue le rôle du
//    serveur sur GitHub Pages.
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
// Un concept est « maîtrisé » à partir de 70 et « en cours » à partir de 30.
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
// Global = moyenne sur TOUS les concepts (un concept jamais évalué compte pour 0).
export function buildDashboard(concepts, levels) {
  const list = concepts.map((c) => ({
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
    concepts: list,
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
//  1. on parcourt les concepts dans l'ordre du cours et on ignore ceux qui sont maîtrisés ;
//  2. si un concept non maîtrisé a un prérequis non maîtrisé, ce prérequis passe avant lui ;
//  3. si un concept faible bloque un concept suivant déjà commencé, on le dit dans la raison
//     (« … est un prérequis pour Nyquist (10 %) ») : c'est l'étape « Prérequis d'abord » ;
//  4. sinon : quiz de diagnostic (jamais évalué) ou entraînement (évalué mais pas maîtrisé).
// On garde au plus MAX_PATH_STEPS étapes pour que le parcours reste lisible.
export function buildPath(concepts, levels) {
  const steps = [];
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const already = new Set();
  const isMastered = (id) => levels[id] !== undefined && levels[id] >= MASTERED;

  // Les concepts déjà commencés mais pas maîtrisés qui dépendent du concept `id`.
  const blockedBy = (id) =>
    concepts.filter((c) => c.prerequisites.includes(id) && levels[c.id] !== undefined && !isMastered(c.id));

  const push = (concept) => {
    if (already.has(concept.id) || steps.length >= MAX_PATH_STEPS) return;
    already.add(concept.id);
    const { reason, kind } = reasonFor(concept);
    steps.push({ conceptId: concept.id, title: concept.title, level: levels[concept.id] ?? null, reason, kind });
  };

  // La raison d'une étape, selon le niveau du concept et ce qu'il bloque.
  const reasonFor = (concept) => {
    const level = levels[concept.id];
    const blocked = blockedBy(concept.id);
    if (blocked.length) {
      const list = blocked.map((b) => `« ${b.title} » (${levels[b.id]} %)`).join(' et ');
      const where = level === undefined ? 'tu ne l’as pas encore évalué' : `ton niveau y est de ${level} %`;
      return {
        kind: 'prerequisite',
        reason: `« ${concept.title} » est un prérequis pour ${list} et ${where}. Consolide-le d'abord.`,
      };
    }
    if (level === undefined) {
      return {
        kind: 'diagnostic',
        reason: `Pas encore d'évaluation sur « ${concept.title} » : fais le court quiz de diagnostic.`,
      };
    }
    return {
      kind: 'practice',
      reason: `Ton niveau sur « ${concept.title} » est de ${level} %. Entraîne-toi jusqu'à ${MASTERED} %.`,
    };
  };

  for (const concept of concepts) {
    if (steps.length >= MAX_PATH_STEPS) break;
    if (isMastered(concept.id)) continue; // maîtrisé : rien à faire
    for (const preId of concept.prerequisites) {
      const pre = byId.get(preId);
      if (pre && !isMastered(preId)) push(pre); // un prérequis non maîtrisé passe en premier
    }
    push(concept); // puis le concept lui-même
  }
  return steps;
}

// ---- Carte de chaleur de la classe (GET /api/teacher/heatmap) -----------------
// `students` : [{ id, name, levels: { conceptId: niveau } }].
// Moyenne par concept sur les étudiants évalués sur ce concept (null si personne).
// Le concept bloquant = la moyenne la plus basse parmi les concepts évalués.
export function buildHeatmap(concepts, students) {
  const averages = {};
  for (const c of concepts) {
    const assessed = students.map((s) => s.levels[c.id]).filter((l) => l !== undefined && l !== null);
    averages[c.id] = assessed.length ? Math.round(assessed.reduce((a, b) => a + b, 0) / assessed.length) : null;
  }
  const candidates = concepts.filter((c) => averages[c.id] !== null);
  const blocking = candidates.length
    ? candidates.reduce((worst, c) => (averages[c.id] < averages[worst.id] ? c : worst), candidates[0])
    : null;
  return {
    concepts: concepts.map(({ id, title, short }) => ({ id, title, short })),
    students,
    averages,
    blockingConcept: blocking ? { id: blocking.id, title: blocking.title, average: averages[blocking.id] } : null,
  };
}
