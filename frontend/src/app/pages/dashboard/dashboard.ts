import { Component, computed, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { AuthService } from '../../core/auth';
import { CourseContext } from '../../core/course-context';
import { AiFeedback } from '../../core/models';
import { actionLabel, levelText } from '../../core/levels';
import { UiModeService } from '../../core/ui-mode';
import { CourseSwitcher } from '../../shared/course-switcher/course-switcher';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { MasteryBar } from '../../shared/mastery-bar/mastery-bar';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { StatusBadge } from '../../shared/status-badge/status-badge';

// Tableau de bord de l'étudiant : maîtrise globale, compteurs, prochaine étape et
// la maîtrise de chaque chapitre.
@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    CourseSwitcher,
    EmptyState,
    ErrorState,
    MasteryBar,
    PageHeader,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './dashboard.html',
})
export class Dashboard {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly ui = inject(UiModeService);

  // rxResource charge des données et les range dans des signaux :
  // value() (les données), isLoading(), error() et reload() pour recommencer.
  // C'est l'équivalent Angular d'un « hook » React comme useFetch.
  // `params` : tout se recharge quand l'étudiant change de cours (sélecteur en haut).
  readonly context = inject(CourseContext);
  readonly mastery = rxResource({
    params: () => this.context.courseId() ?? undefined,
    stream: ({ params }) => this.api.mastery(params),
  });
  readonly path = rxResource({
    params: () => this.context.courseId() ?? undefined,
    stream: ({ params }) => this.api.path(params),
  });

  // Bilan personnalisé par l'IA (si elle est configurée sur le serveur).
  readonly ai = rxResource({ stream: () => this.api.aiStatus() });
  readonly aiEnabled = computed(() => this.ai.hasValue() && this.ai.value().enabled);
  readonly feedback = signal<AiFeedback | null>(null);
  readonly feedbackLoading = signal(false);
  readonly feedbackError = signal('');

  // La première étape du parcours (ou null si tout est maîtrisé).
  readonly nextStep = computed(() =>
    this.path.hasValue() ? (this.path.value().steps[0] ?? null) : null,
  );

  readonly greeting = computed(() => `Bonjour ${this.auth.user()?.name ?? ''}, voici ta maîtrise`);

  readonly errorMessage = errorMessage;
  readonly actionLabel = actionLabel;
  readonly levelText = levelText;

  constructor() {
    effect(() => {
      this.context.courseId(); // nouveau cours : l'ancien bilan ne vaut plus
      this.feedback.set(null);
      this.feedbackError.set('');
    });
  }

  askFeedback() {
    const courseId = this.context.courseId();
    if (!courseId || this.feedbackLoading()) return;
    this.feedbackLoading.set(true);
    this.feedbackError.set('');
    this.api.feedback(courseId).subscribe({
      next: (f) => {
        this.feedback.set(f);
        this.feedbackLoading.set(false);
      },
      error: (err) => {
        this.feedbackError.set(errorMessage(err));
        this.feedbackLoading.set(false);
      },
    });
  }

  reload() {
    this.mastery.reload();
    this.path.reload();
  }
}
