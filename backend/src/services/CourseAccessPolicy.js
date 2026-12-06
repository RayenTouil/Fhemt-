// QUI peut faire QUOI sur un cours. Toutes les règles d'accès aux cours sont ici, et nulle
// part ailleurs : les services demandent à la politique au lieu de recopier des « if ».
//
//   voir    : le cours est publié, ou on en est l'éditeur
//   étudier : (publié ET inscrit) ou éditeur        -> quiz, maîtrise, parcours, tuteur IA
//   éditer  : propriétaire du cours (enseignant) ou administrateur
//
// Un cours non publié est INVISIBLE pour les autres : on répond 404, pas 403, pour ne pas
// révéler qu'il existe.
import { canSeeCourse, canStudyCourse, isCourseEditor } from '../../../shared/access-rules.js';
import { ForbiddenError, NotFoundError } from '../domain/errors.js';

export class CourseAccessPolicy {
  constructor({ enrollments }) {
    this.enrollments = enrollments;
  }

  // Les règles elles-mêmes sont dans shared/access-rules.js (partagées avec le mode démo) ;
  // cette classe y ajoute la lecture des inscriptions et les erreurs HTTP.
  isEditor(user, course) {
    return isCourseEditor(user, course);
  }

  canSee(user, course) {
    return canSeeCourse(user, course);
  }

  async canStudy(user, course) {
    if (isCourseEditor(user, course)) return true;
    const enrolled = Boolean(user) && (await this.enrollments.isEnrolled(user.id, course.id));
    return canStudyCourse(user, course, enrolled);
  }

  assertSee(user, course) {
    if (!course || !this.canSee(user, course)) throw new NotFoundError('Cours introuvable.');
  }

  async assertStudy(user, course) {
    this.assertSee(user, course);
    if (!(await this.canStudy(user, course))) {
      throw new ForbiddenError('Inscris-toi à ce cours pour accéder à ses quiz et à ta progression.');
    }
  }

  assertEdit(user, course) {
    this.assertSee(user, course);
    if (!this.isEditor(user, course)) throw new ForbiddenError('Seul l’enseignant responsable de ce cours peut le modifier.');
  }
}
