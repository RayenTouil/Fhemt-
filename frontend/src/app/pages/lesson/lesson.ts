import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { AssistantService } from '../../core/assistant';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';

// La leçon d'un chapitre (sections, formules clés, exemple résolu), puis le quiz. Les questions
// sur la leçon se posent à l'assistant (panneau commun à tout le site), qui garde une
// conversation par chapitre.
@Component({
  selector: 'app-lesson',
  imports: [RouterLink, EmptyState, ErrorState, PageHeader, Skeleton],
  templateUrl: './lesson.html',
})
export class LessonPage {
  private readonly api = inject(ApiService);
  readonly conceptId = input.required<string>(); // /lessons/:conceptId

  readonly data = rxResource({
    params: () => this.conceptId(),
    stream: ({ params }) => this.api.lesson(params),
  });
  readonly assistant = inject(AssistantService);
  readonly errorMessage = errorMessage;

  // Un texte en paragraphes (séparés par une ligne vide).
  paragraphs(body: string): string[] {
    return body.split(/\n\s*\n/).filter((p) => p.trim());
  }
}
