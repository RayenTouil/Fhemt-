import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'fhemt.course';

// Le cours sur lequel l'utilisateur travaille en ce moment. Les pages « Ma maîtrise »,
// « Mon parcours », « Carte des chapitres » et « Ma classe » montrent CE cours ; on en
// change avec le sélecteur (shared/course-switcher) ou depuis le catalogue.
@Injectable({ providedIn: 'root' })
export class CourseContext {
  readonly courseId = signal<string | null>(readStored());

  select(courseId: string) {
    this.courseId.set(courseId);
    try {
      localStorage.setItem(STORAGE_KEY, courseId);
    } catch {
      /* navigation privée : le choix ne survit pas au rechargement */
    }
  }

  clear() {
    this.courseId.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* rien à faire */
    }
  }
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
