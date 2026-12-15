import { Component, computed, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { CourseContext } from '../../core/course-context';
import { labelOf, statusOf } from '../../core/levels';
import { AiInsights } from '../../core/models';
import { CourseSwitcher } from '../../shared/course-switcher/course-switcher';
import { UiModeService } from '../../core/ui-mode';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { MasteryLegend } from '../../shared/mastery-legend/mastery-legend';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';

// Espace enseignant : la carte de chaleur de la classe (une ligne par étudiant, une colonne
// par chapitre) et le chapitre où la classe bloque. Réservé aux rôles teacher et admin.
@Component({
  selector: 'app-teacher',
  imports: [
    RouterLink,
    CourseSwitcher,
    EmptyState,
    ErrorState,
    MasteryLegend,
    PageHeader,
    Skeleton,
  ],
  templateUrl: './teacher.html',
})
export class Teacher {
  private readonly api = inject(ApiService);
  readonly ui = inject(UiModeService);

  readonly context = inject(CourseContext);
  readonly heatmap = rxResource({
    params: () => this.context.courseId() ?? undefined,
    stream: ({ params }) => this.api.heatmap(params),
  });

  // Analyse de la classe par l'IA (si elle est configurée sur le serveur).
  readonly ai = rxResource({ stream: () => this.api.aiStatus() });
  readonly aiEnabled = computed(() => this.ai.hasValue() && this.ai.value().enabled);
  // Les questions posées à l'assistant par les étudiants de ce cours (anonymes).
  readonly studentQuestions = rxResource({
    params: () => (this.aiEnabled() ? (this.context.courseId() ?? undefined) : undefined),
    stream: ({ params }) => this.api.studentQuestions(params),
  });
  readonly insights = signal<AiInsights | null>(null);
  readonly insightsLoading = signal(false);
  readonly insightsError = signal('');

  constructor() {
    effect(() => {
      this.context.courseId();
      this.insights.set(null);
      this.insightsError.set('');
    });
  }

  // { chapitre: nombre } -> liste triée, le chapitre le plus demandé d'abord.
  perChapter(counts: Record<string, number>) {
    return Object.entries(counts)
      .map(([chapter, count]) => ({ chapter, count }))
      .sort((a, b) => b.count - a.count);
  }

  // Les chapitres où des réponses de l'assistant ont été notées 👎.
  unhelpful(counts: Record<string, number> | undefined) {
    return this.perChapter(counts ?? {});
  }

  askInsights() {
    const courseId = this.context.courseId();
    if (!courseId || this.insightsLoading()) return;
    this.insightsLoading.set(true);
    this.insightsError.set('');
    this.api.insights(courseId).subscribe({
      next: (i) => {
        this.insights.set(i);
        this.insightsLoading.set(false);
      },
      error: (err) => {
        this.insightsError.set(errorMessage(err));
        this.insightsLoading.set(false);
      },
    });
  }

  // La couleur d'une cellule vient de son statut (attribut data-status, voir styles.css).
  readonly statusOf = statusOf;
  readonly errorMessage = errorMessage;

  // Ce que lit un lecteur d'écran pour une cellule : « Amira, Nyquist : 70 %, maîtrisé ».
  cellLabel(student: string, chapter: string, level: number | undefined): string {
    if (level === undefined) return `${student}, ${chapter} : non évalué`;
    return `${student}, ${chapter} : ${level} %, ${labelOf(statusOf(level)).toLowerCase()}`;
  }
}
