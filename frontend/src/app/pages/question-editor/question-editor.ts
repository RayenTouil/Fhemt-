import {
  Component,
  ElementRef,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage, fieldErrors } from '../../core/api';
import { CourseContext } from '../../core/course-context';
import {
  Difficulty,
  DraftCheck,
  GeneratedDraft,
  QuestionFields,
  QuestionInput,
  QuestionType,
  TeacherQuestion,
} from '../../core/models';
import { hasErrors, validateQuestion } from '../../core/validation';
import { CourseSwitcher } from '../../shared/course-switcher/course-switcher';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import {
  QuestionFieldsEditor,
  TYPE_LABELS,
  emptyFields,
} from '../../shared/question-fields-editor/question-fields-editor';
import { Skeleton } from '../../shared/skeleton/skeleton';

interface Draft {
  fields: QuestionFields;
  difficulty: Difficulty;
  hints: string[];
  explanation: string;
}
const newDraft = (): Draft => ({
  fields: emptyFields('single-choice'),
  difficulty: 1,
  hints: [],
  explanation: '',
});

// Espace enseignant : les exercices d'un chapitre, de tous les types (choix unique, plusieurs
// réponses, numérique, remise en ordre, plusieurs étapes), avec difficulté, indices et corrigé.
// Le générateur IA propose des brouillons à partir de la leçon ; l'enseignant les relit et les
// modifie avant de les enregistrer.
@Component({
  selector: 'app-question-editor',
  imports: [
    RouterLink,
    CourseSwitcher,
    EmptyState,
    ErrorState,
    PageHeader,
    QuestionFieldsEditor,
    Skeleton,
  ],
  templateUrl: './question-editor.html',
})
export class QuestionEditor {
  private readonly api = inject(ApiService);
  readonly context = inject(CourseContext);
  private readonly formHeading = viewChild<ElementRef<HTMLElement>>('formHeading');

  readonly course = rxResource({
    params: () => this.context.courseId() ?? undefined,
    stream: ({ params }) => this.api.course(params),
  });
  readonly chapters = computed(() => (this.course.hasValue() ? this.course.value().chapters : []));

  readonly chapterId = linkedSignal<string[], string>({
    source: () => this.chapters().map((c) => c.id),
    computation: (ids, previous) =>
      previous && ids.includes(previous.value) ? previous.value : (ids[0] ?? ''),
  });
  readonly chapterTitle = computed(
    () => this.chapters().find((c) => c.id === this.chapterId())?.title ?? '',
  );

  readonly questions = rxResource({
    params: () => this.chapterId() || undefined,
    stream: ({ params }) => this.api.teacherQuestions(params),
  });

  readonly editing = signal<TeacherQuestion | null>(null);
  readonly draft = signal<Draft>(newDraft());
  readonly errors = signal<Record<string, string>>({});
  readonly saving = signal(false);
  readonly status = signal('');
  readonly savedChapter = signal('');
  readonly error = signal('');

  // ---- générateur IA ----
  readonly ai = rxResource({ stream: () => this.api.aiStatus() });
  readonly aiEnabled = computed(() => this.ai.hasValue() && this.ai.value().enabled);
  readonly genType = signal<QuestionType>('numeric');
  readonly genDifficulty = signal<Difficulty>(2);
  readonly genCount = signal(2);
  readonly generating = signal(false);
  readonly drafts = signal<GeneratedDraft[]>([]);
  readonly genStatus = signal('');

  readonly typeLabels = TYPE_LABELS;
  readonly types = Object.keys(TYPE_LABELS) as QuestionType[];
  readonly difficulties: { value: Difficulty; label: string }[] = [
    { value: 1, label: '1 · Application directe' },
    { value: 2, label: '2 · Exercice de TD' },
    { value: 3, label: '3 · Niveau examen' },
  ];
  readonly errorMessage = errorMessage;

  // Les <select> renvoient du texte : on le ramène à 1, 2 ou 3.
  private toDifficulty(raw: string): Difficulty {
    const n = Number(raw);
    return n === 2 || n === 3 ? n : 1;
  }
  setDifficulty(raw: string) {
    this.patch({ difficulty: this.toDifficulty(raw) });
  }
  setGenDifficulty(raw: string) {
    this.genDifficulty.set(this.toDifficulty(raw));
  }

  patch(changes: Partial<Draft>) {
    this.draft.update((d) => ({ ...d, ...changes }));
  }
  setHint(i: number, value: string) {
    const hints = [...this.draft().hints];
    hints[i] = value;
    this.patch({ hints });
  }
  addHint() {
    this.patch({ hints: [...this.draft().hints, ''] });
  }
  removeHint(i: number) {
    this.patch({ hints: this.draft().hints.filter((_, j) => j !== i) });
  }

  selectChapter(id: string) {
    this.chapterId.set(id);
    this.newQuestion();
    this.status.set('');
    this.drafts.set([]);
  }

  newQuestion() {
    this.editing.set(null);
    this.draft.set(newDraft());
    this.errors.set({});
    this.error.set('');
  }

  edit(q: TeacherQuestion) {
    this.editing.set(q);
    this.load(q);
  }

  // Charge une question (existante ou brouillon IA) dans le formulaire.
  private load(q: QuestionInput) {
    const { chapterId, difficulty, hints, explanation, ...fields } = q;
    void chapterId;
    this.draft.set({
      fields: structuredClone(fields),
      difficulty: difficulty ?? 1,
      hints: [...(hints ?? [])],
      explanation,
    });
    this.errors.set({});
    this.error.set('');
    this.formHeading()?.nativeElement.focus();
  }

  useDraft(i: number) {
    this.editing.set(null);
    // La vérification n'est pas un champ de la question : elle reste hors du formulaire.
    const { verified, checks, ...question } = this.drafts()[i];
    void verified;
    void checks;
    this.load(question);
    this.drafts.update((list) => list.filter((_, j) => j !== i));
  }

  private input(): QuestionInput {
    const d = this.draft();
    return {
      ...d.fields,
      chapterId: this.editing()?.chapterId ?? this.chapterId(),
      difficulty: d.difficulty,
      hints: d.hints.map((h) => h.trim()).filter(Boolean),
      explanation: d.explanation,
    };
  }

  save() {
    this.status.set('');
    this.error.set('');
    const input = this.input();
    // Les MÊMES règles que le serveur (shared/question-types.js), pour prévenir tout de suite.
    const { errors } = validateQuestion(
      input as unknown as Record<string, unknown>,
      this.chapters().map((c) => c.id),
    );
    this.errors.set(errors);
    if (hasErrors(errors)) {
      this.error.set('Le formulaire contient des erreurs : corrige les champs indiqués.');
      return;
    }
    const editing = this.editing();
    const request = editing
      ? this.api.updateQuestion(editing.id, input)
      : this.api.createQuestion(input);
    this.saving.set(true);
    request.subscribe({
      next: ({ question }) => {
        this.saving.set(false);
        this.status.set(
          editing
            ? 'Exercice modifié. Les étudiants voient déjà la nouvelle version.'
            : `Exercice créé : il apparaît maintenant dans le quiz « ${this.chapterTitle()} ».`,
        );
        this.savedChapter.set(question.chapterId);
        this.newQuestion();
        this.questions.reload();
        this.course.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(errorMessage(err));
        this.errors.set(fieldErrors(err));
      },
    });
  }

  generate() {
    this.generating.set(true);
    this.genStatus.set('');
    this.api
      .generate({
        chapterId: this.chapterId(),
        type: this.genType(),
        difficulty: this.genDifficulty(),
        count: this.genCount(),
      })
      .subscribe({
        next: ({ drafts, rejected }) => {
          this.generating.set(false);
          this.drafts.set(drafts);
          this.genStatus.set(
            drafts.length
              ? `${drafts.length} brouillon(s) prêt(s) à relire${rejected ? ` (${rejected} écarté(s) car invalide(s))` : ''}. Les réponses numériques ont été recalculées par la plateforme ; relis l'énoncé et le corrigé avant d'enregistrer.`
              : "L'IA n'a produit aucun exercice valide. Réessaie, ou complète la leçon.",
          );
        },
        error: (err) => {
          this.generating.set(false);
          this.genStatus.set(errorMessage(err));
        },
      });
  }

  // La vérification d'une réponse numérique, en une phrase pour l'enseignant.
  checkText(c: DraftCheck): string {
    const where = c.part ? `${c.part} : ` : '';
    if (!c.ok)
      return `${where}calcul illisible (${c.error ?? 'absent'}) : vérifie la réponse à la main.`;
    const fixed =
      c.modelAnswer !== undefined
        ? ` (l'IA avait répondu ${c.modelAnswer ?? '—'} : corrigé)`
        : ' (identique à la réponse de l’IA)';
    return `${where}${c.expression} = ${c.result}${fixed}`;
  }

  summary(q: QuestionInput): string {
    switch (q.type) {
      case 'single-choice':
        return `Réponse : ${q.choices?.[q.correctIndex ?? 0] ?? ''}`;
      case 'multiple-answer':
        return `Réponses : ${(q.correctIndexes ?? []).map((i) => q.choices?.[i]).join(' ; ')}`;
      case 'numeric':
        return `Réponse : ${q.answer} ${q.unit ?? ''} (± ${Math.round((q.tolerance ?? 0) * 100)} %)`;
      case 'ordering':
        return `Ordre : ${(q.items ?? []).join(' → ')}`;
      case 'multi-part':
        return `${q.parts?.length ?? 0} parties`;
    }
  }
}
