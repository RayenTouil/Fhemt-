import { Component, afterRenderEffect, inject, input } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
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
  readonly chapterId = input.required<string>(); // /lessons/:chapterId
  // #s-2, #formules… : la section citée par une source de l'assistant.
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment);

  readonly data = rxResource({
    params: () => this.chapterId(),
    stream: ({ params }) => this.api.lesson(params),
  });
  readonly assistant = inject(AssistantService);
  readonly errorMessage = errorMessage;

  constructor() {
    // Le routeur fait défiler vers l'ancre avant que la leçon soit chargée : on le refait une
    // fois la leçon affichée (et à chaque nouvelle source ouverte sur la même page).
    afterRenderEffect(() => {
      const id = this.fragment();
      if (!id || !this.data.hasValue()) return;
      document.getElementById(id)?.scrollIntoView({ block: 'start' });
    });
  }

  // Un texte en paragraphes (séparés par une ligne vide).
  paragraphs(body: string): string[] {
    return body.split(/\n\s*\n/).filter((p) => p.trim());
  }
}
