import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { ApiService, errorMessage, fieldErrors } from '../../core/api';
import { CourseContext } from '../../core/course-context';
import { Concept, ConceptInput, CourseInput } from '../../core/models';
import { hasErrors, validateConcept, validateCourse } from '../../core/validation';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';

const EMPTY_CONCEPT: ConceptInput = { title: '', short: '', summary: '', prerequisites: [] };

// Espace enseignant : créer un cours (/teacher/courses/new) ou modifier un cours existant
// (/teacher/courses/:courseId) : ses informations, puis ses chapitres et leurs prérequis.
// Les erreurs sont vérifiées dans le navigateur avec les MÊMES règles que le serveur
// (shared/validation.js), puis par le serveur lui-même.
@Component({
  selector: 'app-course-editor',
  imports: [RouterLink, ErrorState, PageHeader, Skeleton],
  templateUrl: './course-editor.html',
})
export class CourseEditor {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly context = inject(CourseContext);

  readonly courseId = input<string>(); // absent = nouveau cours
  readonly isNew = computed(() => !this.courseId() || this.courseId() === 'new');

  readonly detail = rxResource({
    params: () => (this.isNew() ? undefined : this.courseId()),
    stream: ({ params }) => (params ? this.api.course(params) : of(null)),
  });
  readonly concepts = computed<Concept[]>(() => this.detail.value()?.concepts ?? []);

  // ---- le cours ----
  readonly course = signal<CourseInput>({ title: '', code: '', description: '', published: false });
  readonly courseErrors = signal<Record<string, string>>({});
  readonly savingCourse = signal(false);
  readonly courseStatus = signal('');

  // ---- le chapitre en cours d'édition (id null = nouveau chapitre) ----
  readonly editingId = signal<string | null>(null);
  readonly concept = signal<ConceptInput>({ ...EMPTY_CONCEPT });
  readonly conceptErrors = signal<Record<string, string>>({});
  readonly savingConcept = signal(false);
  readonly conceptStatus = signal('');

  readonly error = signal('');
  readonly errorMessage = errorMessage;

  constructor() {
    effect(() => {
      const d = this.detail.value();
      if (d) {
        const { title, code, description, published } = d.course;
        this.course.set({ title, code, description, published });
      }
    });
  }

  patchCourse(changes: Partial<CourseInput>) {
    this.course.update((c) => ({ ...c, ...changes }));
  }
  patchConcept(changes: Partial<ConceptInput>) {
    this.concept.update((c) => ({ ...c, ...changes }));
  }

  saveCourse() {
    this.courseStatus.set('');
    this.error.set('');
    const { errors } = validateCourse(this.course());
    this.courseErrors.set(errors);
    if (hasErrors(errors)) return;
    this.savingCourse.set(true);
    const request = this.isNew()
      ? this.api.createCourse(this.course())
      : this.api.updateCourse(this.courseId()!, this.course());
    request.subscribe({
      next: ({ course }) => {
        this.savingCourse.set(false);
        if (this.isNew()) {
          this.context.select(course.id);
          this.router.navigate(['/teacher/courses', course.id]);
        } else {
          this.courseStatus.set(
            course.published ? 'Cours enregistré et publié.' : 'Cours enregistré (brouillon).',
          );
          this.detail.reload();
        }
      },
      error: (err) => {
        this.savingCourse.set(false);
        this.error.set(errorMessage(err));
        this.courseErrors.set(fieldErrors(err));
      },
    });
  }

  // Les prérequis possibles : les autres chapitres du cours.
  otherConcepts(): Concept[] {
    return this.concepts().filter((c) => c.id !== this.editingId());
  }
  togglePrerequisite(id: string) {
    const set = new Set(this.concept().prerequisites);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    this.patchConcept({ prerequisites: [...set] });
  }

  editConcept(c: Concept) {
    this.editingId.set(c.id);
    this.concept.set({
      title: c.title,
      short: c.short,
      summary: c.summary,
      prerequisites: [...c.prerequisites],
    });
    this.conceptErrors.set({});
    this.conceptStatus.set('');
  }
  newConcept() {
    this.editingId.set(null);
    this.concept.set({ ...EMPTY_CONCEPT });
    this.conceptErrors.set({});
  }

  saveConcept() {
    this.conceptStatus.set('');
    this.error.set('');
    const { errors } = validateConcept(
      this.concept(),
      this.otherConcepts().map((c) => c.id),
    );
    this.conceptErrors.set(errors);
    if (hasErrors(errors)) return;
    this.savingConcept.set(true);
    const id = this.editingId();
    const request = id
      ? this.api.updateConcept(id, this.concept())
      : this.api.createConcept(this.courseId()!, this.concept());
    request.subscribe({
      next: ({ concept }) => {
        this.savingConcept.set(false);
        this.conceptStatus.set(
          id ? `Chapitre « ${concept.title} » modifié.` : `Chapitre « ${concept.title} » ajouté.`,
        );
        this.newConcept();
        this.detail.reload();
      },
      error: (err) => {
        this.savingConcept.set(false);
        this.error.set(errorMessage(err));
        this.conceptErrors.set(fieldErrors(err));
      },
    });
  }
}
