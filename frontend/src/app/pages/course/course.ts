import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth';
import { ApiService, errorMessage } from '../../core/api';
import { CourseContext } from '../../core/course-context';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';

// La page d'un cours : sa description et ses chapitres, chacun avec sa leçon et son quiz.
@Component({
  selector: 'app-course',
  imports: [RouterLink, ErrorState, PageHeader, Skeleton],
  templateUrl: './course.html',
})
export class CoursePage {
  private readonly api = inject(ApiService);
  private readonly context = inject(CourseContext);
  private readonly auth = inject(AuthService);
  // « Écrire à l'enseignant » : pour un étudiant inscrit (la règle est vérifiée par le serveur).
  readonly isStudent = computed(() => this.auth.user()?.role === 'student');

  readonly courseId = input.required<string>(); // /courses/:courseId

  readonly detail = rxResource({
    params: () => this.courseId(),
    stream: ({ params }) => this.api.course(params),
  });
  // Les examens blancs du cours (visibles par tous ceux qui voient le cours ; les passer
  // demande d'être inscrit).
  readonly exams = rxResource({
    params: () => this.courseId(),
    stream: ({ params }) => this.api.exams(params),
  });
  readonly fr = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  readonly titles = computed(
    () =>
      new Map(
        (this.detail.hasValue() ? this.detail.value().concepts : []).map((c) => [c.id, c.title]),
      ),
  );

  readonly joining = signal(false);
  readonly error = signal('');
  readonly errorMessage = errorMessage;

  constructor() {
    // Ouvrir un cours que je peux étudier en fait le cours courant (maîtrise, parcours…).
    effect(() => {
      if (this.detail.hasValue() && this.detail.value().canStudy)
        this.context.select(this.courseId());
    });
  }

  prerequisites(ids: string[]): string {
    return ids.map((id) => this.titles().get(id) ?? id).join(', ');
  }

  join() {
    this.joining.set(true);
    this.error.set('');
    this.api.enroll(this.courseId()).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.joining.set(false);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.joining.set(false);
      },
    });
  }
}
