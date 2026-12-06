// QUI peut faire QUOI sur un cours : les règles pures, partagées par le backend
// (backend/src/services/CourseAccessPolicy.js) et par le mode démo du frontend.
//
//   voir    : le cours est publié, ou on en est l'éditeur
//   étudier : (publié ET inscrit) ou éditeur
//   éditer  : propriétaire du cours (enseignant) ou administrateur

export function isCourseEditor(user, course) {
  return Boolean(user && course) && (user.role === 'admin' || (user.role === 'teacher' && course.ownerId === user.id));
}

export function canSeeCourse(user, course) {
  return Boolean(course) && (course.published || isCourseEditor(user, course));
}

export function canStudyCourse(user, course, enrolled) {
  return isCourseEditor(user, course) || (Boolean(course?.published) && Boolean(user) && enrolled);
}

// Vrai si donner `prerequisites` au chapitre `id` crée une boucle dans le graphe des prérequis.
// `others` : les autres chapitres du cours.
export function createsCycle(id, prerequisites, others) {
  const byId = new Map(others.map((c) => [c.id, c]));
  const seen = new Set();
  const stack = [...prerequisites];
  while (stack.length) {
    const current = stack.pop();
    if (current === id) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    stack.push(...(byId.get(current)?.prerequisites ?? []));
  }
  return false;
}
