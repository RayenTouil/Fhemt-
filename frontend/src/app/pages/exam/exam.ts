import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { ExamItem, ExamQuestion, ExamResult, PublicPart, QuizAnswer } from '../../core/models';
import { ErrorState } from '../../shared/error-state/error-state';
import { MasteryBar } from '../../shared/mastery-bar/mastery-bar';
import { PageHeader } from '../../shared/page-header/page-header';
import { QuestionView } from '../../shared/question-view/question-view';
import { Skeleton } from '../../shared/skeleton/skeleton';

type Phase = 'intro' | 'running' | 'done';
interface Draft {
  startedAt: string;
  responses: Record<string, QuizAnswer>;
}
const draftKey = (examId: string) => `fhemt.exam.${examId}`;
// Une copie commencée est reprise après un rechargement, jusqu'à 30 min après la fin du temps.
const RESUME_GRACE_S = 30 * 60;

// Une réponse a-t-elle été donnée (au moins une partie, pour un exercice en plusieurs étapes) ?
export function hasAnswer(
  q: PublicPart & { parts?: PublicPart[] },
  r: QuizAnswer | undefined,
): boolean {
  if (!r) return false;
  switch (q.type) {
    case 'single-choice':
      return r.choiceIndex !== undefined;
    case 'multiple-answer':
      return (r.choiceIndexes?.length ?? 0) > 0;
    case 'numeric':
      return r.value !== undefined;
    case 'ordering':
      return r.order !== undefined;
    case 'multi-part':
      return (q.parts ?? []).some((p, i) => hasAnswer(p, r.parts?.[i]));
  }
}

// 13.5 -> « 13,5 » ; 0.5 -> « 0,5 ».
export const fr = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

// L'EXAMEN BLANC : dans les conditions de l'examen (durée, barème, documents), sans assistant
// ni indice. Trois temps : la consigne, la composition chronométrée, puis la copie corrigée.
@Component({
  selector: 'app-exam',
  imports: [RouterLink, ErrorState, MasteryBar, PageHeader, QuestionView, Skeleton],
  templateUrl: './exam.html',
  styleUrl: './exam.css',
})
export class ExamPage {
  private readonly api = inject(ApiService);
  readonly examId = input.required<string>(); // /exams/:examId

  readonly data = rxResource({
    params: () => this.examId(),
    stream: ({ params }) => this.api.exam(params),
  });

  readonly phase = signal<Phase>('intro');
  readonly responses = signal<Record<string, QuizAnswer>>({});
  readonly startedAt = signal<string | null>(null);
  readonly result = signal<ExamResult | null>(null);
  readonly submitting = signal(false);
  readonly confirming = signal(false);
  readonly error = signal('');
  readonly now = signal(Date.now());
  private timer: ReturnType<typeof setInterval> | undefined;

  readonly exam = computed(() => (this.data.hasValue() ? this.data.value().exam : null));
  readonly items = computed(() => this.exam()?.sections.flatMap((s) => s.items) ?? []);
  readonly numbers = computed(() => new Map(this.items().map((it, i) => [it.id, i + 1])));
  readonly answered = computed(
    () => this.items().filter((it) => hasAnswer(it.question, this.responses()[it.id])).length,
  );
  readonly remaining = computed(() => {
    const exam = this.exam();
    if (!exam) return 0;
    const started = this.startedAt();
    const total = exam.durationMinutes * 60;
    if (!started) return total;
    return Math.max(0, Math.round(total - (this.now() - Date.parse(started)) / 1000));
  });
  readonly clock = computed(() => {
    const s = this.remaining();
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  });
  // Annonces aux lecteurs d'écran : seulement aux seuils, pas chaque seconde.
  readonly alert = computed(() => {
    const s = this.remaining();
    if (this.phase() !== 'running') return '';
    if (s <= 60) return 'Dernière minute : la copie sera rendue automatiquement.';
    if (s <= 600) return 'Moins de 10 minutes.';
    return '';
  });

  readonly titles = computed(
    () =>
      new Map((this.data.hasValue() ? this.data.value().concepts : []).map((c) => [c.id, c.title])),
  );
  readonly graded = computed(() => new Map((this.result()?.items ?? []).map((i) => [i.id, i])));
  readonly chapters = computed(() =>
    Object.entries(this.result()?.concepts ?? {})
      .map(([id, { earned, points }]) => ({
        id,
        title: this.titles().get(id) ?? id,
        earned,
        points,
        percent: points ? Math.round((100 * earned) / points) : 0,
      }))
      .sort((a, b) => a.percent - b.percent),
  );

  readonly errorMessage = errorMessage;
  readonly fr = fr;

  constructor() {
    // Une copie en cours (page rechargée) est reprise là où elle en était.
    effect(() => {
      const exam = this.exam();
      if (exam) untracked(() => this.resume(exam.id, exam.durationMinutes));
    });
    // Temps écoulé : la copie part toute seule, comme ramassée par le surveillant.
    effect(() => {
      if (this.phase() === 'running' && this.remaining() === 0) untracked(() => this.submit());
    });
    inject(DestroyRef).onDestroy(() => this.stopTimer());
  }

  start() {
    this.responses.set({});
    this.result.set(null);
    this.error.set('');
    this.startedAt.set(new Date().toISOString());
    this.phase.set('running');
    this.saveDraft();
    this.startTimer();
    window.scrollTo({ top: 0 });
  }

  setResponse(item: ExamItem, response: QuizAnswer) {
    this.responses.update((all) => ({ ...all, [item.id]: response }));
    this.saveDraft();
  }

  submit() {
    const started = this.startedAt();
    if (this.submitting() || !started) return;
    this.submitting.set(true);
    this.confirming.set(false);
    this.error.set('');
    this.api.submitExam(this.examId(), this.responses(), started).subscribe({
      next: (result) => {
        this.result.set(result);
        this.phase.set('done');
        this.submitting.set(false);
        this.stopTimer();
        this.clearDraft();
        window.scrollTo({ top: 0 });
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.submitting.set(false);
      },
    });
  }

  restart() {
    this.phase.set('intro');
    this.result.set(null);
    this.startedAt.set(null);
    this.responses.set({});
    this.data.reload(); // les copies passées, à jour
  }

  questionOf(item: ExamItem): ExamQuestion {
    return item.question;
  }

  // 90 -> « 1 h 30 » ; 45 -> « 45 min ».
  duration(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (!h) return `${m} min`;
    return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
  }

  when(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleString('fr-FR', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
  }

  private startTimer() {
    this.stopTimer();
    this.now.set(Date.now());
    this.timer = setInterval(() => this.now.set(Date.now()), 1000);
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private resume(examId: string, durationMinutes: number) {
    if (this.phase() !== 'intro') return;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey(examId)) ?? 'null') as Draft | null;
      if (!draft?.startedAt) return;
      const elapsed = (Date.now() - Date.parse(draft.startedAt)) / 1000;
      if (!(elapsed < durationMinutes * 60 + RESUME_GRACE_S)) return this.clearDraft();
      this.responses.set(draft.responses ?? {});
      this.startedAt.set(draft.startedAt);
      this.phase.set('running');
      this.startTimer();
    } catch {
      this.clearDraft();
    }
  }

  private saveDraft() {
    const startedAt = this.startedAt();
    if (!startedAt) return;
    try {
      const draft: Draft = { startedAt, responses: this.responses() };
      localStorage.setItem(draftKey(this.examId()), JSON.stringify(draft));
    } catch {
      /* navigation privée : la copie ne survit pas à un rechargement */
    }
  }

  private clearDraft() {
    try {
      localStorage.removeItem(draftKey(this.examId()));
    } catch {
      /* rien à effacer */
    }
  }
}
