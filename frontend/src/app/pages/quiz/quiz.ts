import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api';
import { AssistantService } from '../../core/assistant';
import { MASTERED } from '../../core/levels';
import { AnswerResponse, PublicPart, QuizAnswer } from '../../core/models';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { QuestionView } from '../../shared/question-view/question-view';
import { Skeleton } from '../../shared/skeleton/skeleton';

const DIFFICULTY = { 1: 'Application', 2: 'Exercice', 3: 'Niveau examen' } as const;

// Une réponse est-elle complète (prête à être envoyée) ? Dépend du type de la question.
export function isComplete(q: PublicPart & { parts?: PublicPart[] }, r: QuizAnswer): boolean {
  switch (q.type) {
    case 'single-choice':
      return r.choiceIndex !== undefined;
    case 'multiple-answer':
      return (r.choiceIndexes?.length ?? 0) > 0;
    case 'numeric':
      return r.value !== undefined;
    case 'ordering':
      return true;
    case 'multi-part':
      return (q.parts ?? []).every((p, i) => isComplete(p, r.parts?.[i] ?? {}));
  }
}

// Le quiz d'un chapitre : une question à la fois, de tous les types, corrigée par le serveur
// (POST /api/quiz/answer), avec des indices à la demande et, si l'IA est configurée,
// l'explication de l'erreur par le tuteur.
@Component({
  selector: 'app-quiz',
  imports: [RouterLink, ErrorState, PageHeader, QuestionView, Skeleton],
  templateUrl: './quiz.html',
})
export class Quiz {
  private readonly api = inject(ApiService);

  // Vient de l'URL /quiz/:chapterId (withComponentInputBinding dans app.config.ts)
  readonly chapterId = input.required<string>();

  readonly quiz = rxResource({
    params: () => this.chapterId(),
    stream: ({ params }) => this.api.quiz(params),
  });
  readonly ai = rxResource({ stream: () => this.api.aiStatus() });
  readonly aiEnabled = computed(() => this.ai.hasValue() && this.ai.value().enabled);

  readonly index = signal(0);
  readonly response = signal<QuizAnswer>({});
  readonly result = signal<AnswerResponse | null>(null);
  readonly hintsShown = signal(0);
  readonly totalScore = signal(0);
  readonly sending = signal(false);
  readonly answerError = signal('');
  readonly explanation = signal('');
  readonly explaining = signal(false);

  readonly startLevel = computed(() => (this.quiz.hasValue() ? (this.quiz.value().level ?? 0) : 0));
  readonly currentLevel = linkedSignal(() => this.startLevel());

  readonly question = computed(() =>
    this.quiz.hasValue() ? (this.quiz.value().questions[this.index()] ?? null) : null,
  );
  readonly finished = computed(() => {
    const q = this.quiz.hasValue() ? this.quiz.value() : undefined;
    return !!q && this.index() >= q.questions.length;
  });
  readonly ready = computed(() => {
    const q = this.question();
    return !!q && isComplete(q, this.response());
  });

  readonly mastered = MASTERED;
  readonly difficulty = DIFFICULTY;
  readonly errorMessage = errorMessage;
  readonly percent = (score: number) => Math.round(score * 100);

  constructor() {
    effect(() => {
      this.chapterId();
      untracked(() => this.resetProgress());
    });
    // L'assistant sait quel exercice est affiché : il aide sur CELUI-CI, sans en donner la
    // réponse tant que l'étudiant n'a pas répondu (garde-fou côté serveur).
    const assistant = inject(AssistantService);
    effect(() => assistant.setFocus(this.question()?.id ?? null));
    inject(DestroyRef).onDestroy(() => assistant.setFocus(null));
  }

  private resetProgress() {
    this.index.set(0);
    this.totalScore.set(0);
    this.resetQuestion();
  }

  private resetQuestion() {
    this.response.set({});
    this.result.set(null);
    this.hintsShown.set(0);
    this.answerError.set('');
    this.explanation.set('');
  }

  submit() {
    const q = this.question();
    if (!q || this.result() || this.sending() || !this.ready()) return;
    this.sending.set(true);
    this.answerError.set('');
    this.api.answer(q.id, this.response()).subscribe({
      next: (res) => {
        this.result.set(res);
        this.currentLevel.set(res.mastery.after);
        this.totalScore.update((s) => s + res.score);
        this.sending.set(false);
      },
      error: (err) => {
        this.answerError.set(errorMessage(err));
        this.sending.set(false);
      },
    });
  }

  explain() {
    const q = this.question();
    if (!q || this.explaining()) return;
    this.explaining.set(true);
    this.api.explain(q.id, this.response()).subscribe({
      next: ({ reply }) => {
        this.explanation.set(reply);
        this.explaining.set(false);
      },
      error: (err) => {
        this.explanation.set(errorMessage(err));
        this.explaining.set(false);
      },
    });
  }

  next() {
    this.index.update((i) => i + 1);
    this.resetQuestion();
  }

  retry() {
    this.resetProgress();
    this.quiz.reload();
  }
}
