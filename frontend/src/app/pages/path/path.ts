import { Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { CourseContext } from '../../core/course-context';
import { MASTERED, actionLabel } from '../../core/levels';
import { CourseSwitcher } from '../../shared/course-switcher/course-switcher';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';

// Parcours personnalisé : au plus trois prochaines étapes, chacune avec sa raison
// dans le cours choisi (règle dans shared/learning-rules.js, partagée avec le backend).
@Component({
  selector: 'app-path',
  imports: [RouterLink, CourseSwitcher, EmptyState, ErrorState, PageHeader, Skeleton, StatusBadge],
  templateUrl: './path.html',
})
export class PathPage {
  private readonly api = inject(ApiService);

  readonly context = inject(CourseContext);
  readonly path = rxResource({
    params: () => this.context.courseId() ?? undefined,
    stream: ({ params }) => this.api.path(params),
  });

  readonly errorMessage = errorMessage;
  readonly actionLabel = actionLabel;
  readonly mastered = MASTERED;
}
