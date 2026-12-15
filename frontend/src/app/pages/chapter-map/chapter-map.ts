import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { CourseContext } from '../../core/course-context';
import { actionLabel, levelText } from '../../core/levels';
import { CourseSwitcher } from '../../shared/course-switcher/course-switcher';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ChapterMastery } from '../../core/models';
import { UiModeService } from '../../core/ui-mode';
import { ErrorState } from '../../shared/error-state/error-state';
import { MasteryLegend } from '../../shared/mastery-legend/mastery-legend';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';
import { ChapterGraph } from './chapter-graph';

// Carte des chapitres : le cours dessiné comme un graphe (composant ChapterGraph).
// Une flèche = « à voir avant » ; la couleur d'un cercle = la maîtrise de l'étudiant connecté.
// À droite, le détail du chapitre sélectionné et le bouton pour faire son quiz.
@Component({
  selector: 'app-chapter-map',
  imports: [
    RouterLink,
    ChapterGraph,
    CourseSwitcher,
    EmptyState,
    ErrorState,
    MasteryLegend,
    PageHeader,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './chapter-map.html',
})
export class ChapterMap {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  readonly ui = inject(UiModeService);

  readonly context = inject(CourseContext);
  readonly mastery = rxResource({
    params: () => this.context.courseId() ?? undefined,
    stream: ({ params }) => this.api.mastery(params),
  });
  readonly chapters = computed<ChapterMastery[]>(() =>
    this.mastery.hasValue() ? this.mastery.value().chapters : [],
  );

  // Cliquer deux fois sur le même chapitre le désélectionne.
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(
    () => this.chapters().find((c) => c.id === this.selectedId()) ?? null,
  );

  readonly errorMessage = errorMessage;
  readonly actionLabel = actionLabel;
  readonly levelText = levelText;

  toggle(id: string) {
    this.selectedId.set(this.selectedId() === id ? null : id);
  }

  practise(chapter: ChapterMastery) {
    this.router.navigate(['/quiz', chapter.id]);
  }

  // Les titres des prérequis d'un chapitre (au lieu de leurs identifiants techniques).
  prerequisiteTitles(chapter: ChapterMastery): string {
    const titles = new Map(this.chapters().map((c) => [c.id, c.title]));
    return chapter.prerequisites.map((id) => titles.get(id) ?? id).join(', ');
  }
}
