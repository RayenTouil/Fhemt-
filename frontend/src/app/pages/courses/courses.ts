import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { AuthService } from '../../core/auth';
import { CourseContext } from '../../core/course-context';
import { CourseSummary } from '../../core/models';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';

// Le catalogue des cours : ceux que je suis, ceux que je peux rejoindre, et (enseignant)
// ceux que j'enseigne, y compris mes brouillons non publiés.
@Component({
  selector: 'app-courses',
  imports: [NgTemplateOutlet, RouterLink, EmptyState, ErrorState, PageHeader, Skeleton],
  templateUrl: './courses.html',
})
export class Courses {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly context = inject(CourseContext);
  readonly auth = inject(AuthService);

  readonly catalogue = rxResource({ stream: () => this.api.courses() });
  readonly all = computed(() => (this.catalogue.hasValue() ? this.catalogue.value().courses : []));
  readonly teaching = computed(() => this.all().filter((c) => c.canEdit));
  readonly mine = computed(() => this.all().filter((c) => c.enrolled && !c.canEdit));
  readonly others = computed(() => this.all().filter((c) => !c.enrolled && !c.canEdit));

  readonly joining = signal<string | null>(null);
  readonly error = signal('');
  readonly errorMessage = errorMessage;

  open(course: CourseSummary) {
    if (course.enrolled || course.canEdit) this.context.select(course.id);
    this.router.navigate(['/courses', course.id]);
  }

  join(course: CourseSummary) {
    this.joining.set(course.id);
    this.error.set('');
    this.api.enroll(course.id).subscribe({
      next: () => {
        this.context.select(course.id);
        this.router.navigate(['/courses', course.id]);
      },
      error: (err) => {
        this.joining.set(null);
        this.error.set(errorMessage(err));
      },
    });
  }
}
