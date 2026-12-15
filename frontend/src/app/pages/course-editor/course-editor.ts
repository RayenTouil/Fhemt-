import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { ApiService, errorMessage, fieldErrors } from '../../core/api';
import { CourseContext } from '../../core/course-context';
import { Chapter, ChapterInput, CourseInput } from '../../core/models';
import { hasErrors, validateChapter, validateCourse } from '../../core/validation';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';

const EMPTY_CHAPTER: ChapterInput = { title: '', short: '', summary: '', prerequisites: [] };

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
  readonly chapters = computed<Chapter[]>(() => this.detail.value()?.chapters ?? []);

  // ---- le cours ----
  readonly course = signal<CourseInput>({ title: '', code: '', description: '', published: false });
  readonly courseErrors = signal<Record<string, string>>({});
  readonly savingCourse = signal(false);
  readonly courseStatus = signal('');

  // ---- le chapitre en cours d'édition (id null = nouveau chapitre) ----
  readonly editingId = signal<string | null>(null);
  readonly chapter = signal<ChapterInput>({ ...EMPTY_CHAPTER });
  readonly chapterErrors = signal<Record<string, string>>({});
  readonly savingChapter = signal(false);
  readonly chapterStatus = signal('');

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
  patchChapter(changes: Partial<ChapterInput>) {
    this.chapter.update((c) => ({ ...c, ...changes }));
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
  otherChapters(): Chapter[] {
    return this.chapters().filter((c) => c.id !== this.editingId());
  }
  togglePrerequisite(id: string) {
    const set = new Set(this.chapter().prerequisites);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    this.patchChapter({ prerequisites: [...set] });
  }

  editChapter(c: Chapter) {
    this.editingId.set(c.id);
    this.chapter.set({
      title: c.title,
      short: c.short,
      summary: c.summary,
      prerequisites: [...c.prerequisites],
    });
    this.chapterErrors.set({});
    this.chapterStatus.set('');
  }
  newChapter() {
    this.editingId.set(null);
    this.chapter.set({ ...EMPTY_CHAPTER });
    this.chapterErrors.set({});
  }

  saveChapter() {
    this.chapterStatus.set('');
    this.error.set('');
    const { errors } = validateChapter(
      this.chapter(),
      this.otherChapters().map((c) => c.id),
    );
    this.chapterErrors.set(errors);
    if (hasErrors(errors)) return;
    this.savingChapter.set(true);
    const id = this.editingId();
    const request = id
      ? this.api.updateChapter(id, this.chapter())
      : this.api.createChapter(this.courseId()!, this.chapter());
    request.subscribe({
      next: ({ chapter }) => {
        this.savingChapter.set(false);
        this.chapterStatus.set(
          id ? `Chapitre « ${chapter.title} » modifié.` : `Chapitre « ${chapter.title} » ajouté.`,
        );
        this.newChapter();
        this.detail.reload();
      },
      error: (err) => {
        this.savingChapter.set(false);
        this.error.set(errorMessage(err));
        this.chapterErrors.set(fieldErrors(err));
      },
    });
  }
}
