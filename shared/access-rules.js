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

// LA MESSAGERIE : qui peut ÉCRIRE à qui (commencer un fil), vérifié par le serveur.
//   - un étudiant écrit aux enseignants des cours où il est inscrit ;
//   - un enseignant écrit aux étudiants inscrits à ses cours ;
//   - l'administrateur écrit à tout le monde.
// Deux étudiants ne s'écrivent pas. `course` : le cours concerné par le fil (facultatif pour
// l'administrateur) ; `enrolledUserIds` : les inscrits de ce cours. Une fois le fil ouvert,
// ses deux participants peuvent s'y répondre.
export function canMessage(sender, recipient, course, enrolledUserIds = []) {
  if (!sender || !recipient || sender.id === recipient.id) return false;
  if (sender.role === 'admin') return true;
  if (!course) return false;
  const enrolled = (id) => enrolledUserIds.includes(id);
  if (sender.role === 'student') {
    return recipient.role === 'teacher' && course.ownerId === recipient.id && enrolled(sender.id);
  }
  if (sender.role === 'teacher') {
    return recipient.role === 'student' && course.ownerId === sender.id && enrolled(recipient.id);
  }
  return false;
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
