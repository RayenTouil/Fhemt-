import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { TutorChat } from '../../shared/tutor-chat/tutor-chat';

// La leçon d'un chapitre (sections, formules clés, exemple résolu), puis le quiz, et le tuteur IA
// du chapitre quand l'IA est configurée sur le serveur.
@Component({
  selector: 'app-lesson',
  imports: [RouterLink, EmptyState, ErrorState, PageHeader, Skeleton, TutorChat],
  templateUrl: './lesson.html',
})
export class LessonPage {
  private readonly api = inject(ApiService);
  readonly conceptId = input.required<string>(); // /lessons/:conceptId

  readonly data = rxResource({
    params: () => this.conceptId(),
    stream: ({ params }) => this.api.lesson(params),
  });
  readonly ai = rxResource({ stream: () => this.api.aiStatus() });
  readonly aiEnabled = computed(() => this.ai.hasValue() && this.ai.value().enabled);
  readonly errorMessage = errorMessage;

  // Un texte en paragraphes (séparés par une ligne vide).
  paragraphs(body: string): string[] {
    return body.split(/\n\s*\n/).filter((p) => p.trim());
  }
}
