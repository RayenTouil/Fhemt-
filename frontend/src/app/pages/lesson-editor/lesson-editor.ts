import { Component, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage, fieldErrors } from '../../core/api';
import { Lesson } from '../../core/models';
import { hasErrors, validateLesson } from '../../core/validation';
import { ErrorState } from '../../shared/error-state/error-state';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';

const EMPTY: Lesson = {
  intro: '',
  sections: [{ heading: '', body: '' }],
  formulas: [],
  example: null,
};

// Espace enseignant : écrire ou modifier la leçon d'un chapitre. La leçon sert aussi de
// source au tuteur IA et au générateur d'exercices : plus elle est complète, meilleurs ils sont.
@Component({
  selector: 'app-lesson-editor',
  imports: [RouterLink, ErrorState, PageHeader, Skeleton],
  templateUrl: './lesson-editor.html',
})
export class LessonEditor {
  private readonly api = inject(ApiService);
  readonly conceptId = input.required<string>(); // /teacher/lessons/:conceptId

  readonly data = rxResource({
    params: () => this.conceptId(),
    stream: ({ params }) => this.api.lesson(params),
  });

  readonly lesson = signal<Lesson>(structuredClone(EMPTY));
  readonly errors = signal<Record<string, string>>({});
  readonly saving = signal(false);
  readonly status = signal('');
  readonly error = signal('');
  readonly errorMessage = errorMessage;

  constructor() {
    effect(() => {
      if (!this.data.hasValue()) return;
      const l = this.data.value().lesson;
      this.lesson.set(
        l
          ? { intro: l.intro, sections: l.sections, formulas: l.formulas, example: l.example }
          : structuredClone(EMPTY),
      );
    });
  }

  private update(change: (l: Lesson) => void) {
    const next = structuredClone(this.lesson());
    change(next);
    this.lesson.set(next);
  }

  setIntro(v: string) {
    this.update((l) => (l.intro = v));
  }
  setSection(i: number, field: 'heading' | 'body', v: string) {
    this.update((l) => (l.sections[i][field] = v));
  }
  addSection() {
    this.update((l) => l.sections.push({ heading: '', body: '' }));
  }
  removeSection(i: number) {
    this.update((l) => l.sections.splice(i, 1));
  }
  setFormula(i: number, field: 'label' | 'expression' | 'note', v: string) {
    this.update((l) => (l.formulas[i][field] = v));
  }
  addFormula() {
    this.update((l) => l.formulas.push({ label: '', expression: '', note: '' }));
  }
  removeFormula(i: number) {
    this.update((l) => l.formulas.splice(i, 1));
  }
  toggleExample(on: boolean) {
    this.update((l) => (l.example = on ? { statement: '', steps: [''], result: '' } : null));
  }
  setExample(field: 'statement' | 'result', v: string) {
    this.update((l) => (l.example![field] = v));
  }
  setStep(i: number, v: string) {
    this.update((l) => (l.example!.steps[i] = v));
  }
  addStep() {
    this.update((l) => l.example!.steps.push(''));
  }
  removeStep(i: number) {
    this.update((l) => l.example!.steps.splice(i, 1));
  }

  save() {
    this.status.set('');
    this.error.set('');
    const { value, errors } = validateLesson(this.lesson());
    this.errors.set(errors);
    if (hasErrors(errors)) return;
    this.saving.set(true);
    this.api.saveLesson(this.conceptId(), value).subscribe({
      next: () => {
        this.saving.set(false);
        this.status.set('Leçon enregistrée : les étudiants la voient déjà.');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(errorMessage(err));
        this.errors.set(fieldErrors(err));
      },
    });
  }
}
