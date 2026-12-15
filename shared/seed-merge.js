// AJOUTER LE NOUVEAU CONTENU DES SEEDS SANS RIEN EFFACER, écrit une fois pour le backend
// (JsonFileDatabase.open) et pour le mode démo (DemoApi, données dans le localStorage).
//
// Problème : une base déjà créée (data/db.json, ou le localStorage d'un visiteur de fhemt.me)
// ne relit jamais les fichiers seed. Un nouveau cours ajouté aux seeds n'y apparaîtrait donc
// pas. Règle : pour les collections de CONTENU, un enregistrement des seeds dont la clé est
// absente est ajouté ; un enregistrement présent n'est JAMAIS modifié (une leçon réécrite par
// un enseignant reste la sienne). Les données produites par l'utilisation (maîtrise, réponses,
// conversations, messages) ne sont jamais complétées.
export const SEED_KEYS = {
  users: (u) => u.id,
  credentials: (c) => c.userId,
  courses: (c) => c.id,
  enrollments: (e) => `${e.userId}|${e.courseId}`,
  concepts: (c) => c.id,
  lessons: (l) => l.conceptId,
  questions: (q) => q.id,
  exams: (x) => x.id,
};

/**
 * Complète `data` (modifiée sur place) avec les enregistrements de `seed` qui y manquent.
 * @returns {Record<string, number>} le nombre d'enregistrements ajoutés par collection
 */
export function mergeNewSeed(data, seed) {
  const added = {};
  for (const [name, keyOf] of Object.entries(SEED_KEYS)) {
    if (!Array.isArray(seed?.[name])) continue;
    if (!Array.isArray(data[name])) data[name] = [];
    const known = new Set(data[name].map(keyOf));
    const fresh = seed[name].filter((row) => !known.has(keyOf(row)));
    if (fresh.length) {
      data[name].push(...structuredClone(fresh));
      added[name] = fresh.length;
    }
  }
  return added;
}
