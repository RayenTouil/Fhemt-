import { Component, computed, input, model } from '@angular/core';
import { QuestionFields, QuestionType } from '../../core/models';

export const TYPE_LABELS: Record<QuestionType, string> = {
  'single-choice': 'Choix unique',
  'multiple-answer': 'Plusieurs réponses',
  numeric: 'Réponse numérique',
  ordering: 'Remettre dans l’ordre',
  'multi-part': 'Exercice en plusieurs étapes',
};

// Les champs de départ de chaque type (quand l'enseignant change de type).
export function emptyFields(type: QuestionType, text = ''): QuestionFields {
  switch (type) {
    case 'single-choice':
      return { type, text, choices: ['', '', ''], correctIndex: 0 };
    case 'multiple-answer':
      return { type, text, choices: ['', '', '', ''], correctIndexes: [] };
    case 'numeric':
      return { type, text, answer: undefined, tolerance: 0.02, unit: '' };
    case 'ordering':
      return { type, text, items: ['', '', ''] };
    case 'multi-part':
      return { type, text, parts: [emptyFields('numeric'), emptyFields('single-choice')] };
  }
}

// L'éditeur des champs d'une question, POUR CHAQUE TYPE. Il modifie un simple objet (le
// brouillon) ; la page l'envoie à l'API. Les erreurs viennent de shared/question-types.js
// (la même validation que le serveur) : `errors` = { champ: message }, avec des champs comme
// « parts.1.answer » pour une partie d'exercice. Pour un exercice en plusieurs étapes, le
// composant s'affiche lui-même pour chaque partie.
@Component({
  selector: 'app-question-fields-editor',
  imports: [QuestionFieldsEditor],
  templateUrl: './question-fields-editor.html',
})
export class QuestionFieldsEditor {
  readonly draft = model.required<QuestionFields>();
  readonly errors = input<Record<string, string>>({});
  readonly prefix = input(''); // « parts.0. » pour une partie
  readonly part = input(false); // une partie ne peut pas être elle-même en plusieurs étapes
  readonly idPrefix = input('qe');

  readonly letters = 'ABCDEF';
  readonly types = computed(() =>
    (Object.keys(TYPE_LABELS) as QuestionType[]).filter((t) => !this.part() || t !== 'multi-part'),
  );
  readonly typeLabels = TYPE_LABELS;

  err(field: string): string {
    return this.errors()[this.prefix() + field] ?? '';
  }

  private patch(changes: Partial<QuestionFields>) {
    this.draft.set({ ...this.draft(), ...changes });
  }

  setType(type: QuestionType) {
    this.draft.set(emptyFields(type, this.draft().text));
  }
  setText(text: string) {
    this.patch({ text });
  }

  // ---- choix (choix unique et plusieurs réponses) ----
  setChoice(i: number, value: string) {
    const choices = [...(this.draft().choices ?? [])];
    choices[i] = value;
    this.patch({ choices });
  }
  addChoice() {
    this.patch({ choices: [...(this.draft().choices ?? []), ''] });
  }
  removeChoice(i: number) {
    const d = this.draft();
    const choices = (d.choices ?? []).filter((_, j) => j !== i);
    const shift = (j: number) => (j > i ? j - 1 : j);
    this.patch({
      choices,
      correctIndex: d.correctIndex === i ? 0 : shift(d.correctIndex ?? 0),
      correctIndexes: d.correctIndexes?.filter((j) => j !== i).map(shift),
    });
  }
  setCorrect(i: number) {
    this.patch({ correctIndex: i });
  }
  toggleCorrect(i: number) {
    const set = new Set(this.draft().correctIndexes ?? []);
    if (set.has(i)) set.delete(i);
    else set.add(i);
    this.patch({ correctIndexes: [...set].sort((a, b) => a - b) });
  }

  // ---- numérique ----
  setNumber(field: 'answer' | 'tolerance', raw: string) {
    const value = Number(raw.replace(/\s/g, '').replace(',', '.'));
    const parsed = raw.trim() === '' || !Number.isFinite(value) ? undefined : value;
    this.patch({ [field]: field === 'tolerance' && parsed !== undefined ? parsed / 100 : parsed });
  }
  setUnit(unit: string) {
    this.patch({ unit });
  }
  tolerancePercent(): string {
    const t = this.draft().tolerance;
    return t === undefined ? '' : String(Math.round(t * 10000) / 100);
  }

  // ---- remise en ordre ----
  setItem(i: number, value: string) {
    const items = [...(this.draft().items ?? [])];
    items[i] = value;
    this.patch({ items });
  }
  addItem() {
    this.patch({ items: [...(this.draft().items ?? []), ''] });
  }
  removeItem(i: number) {
    this.patch({ items: (this.draft().items ?? []).filter((_, j) => j !== i) });
  }

  // ---- parties d'un exercice ----
  setPart(i: number, part: QuestionFields) {
    const parts = [...(this.draft().parts ?? [])];
    parts[i] = part;
    this.patch({ parts });
  }
  addPart() {
    this.patch({ parts: [...(this.draft().parts ?? []), emptyFields('numeric')] });
  }
  removePart(i: number) {
    this.patch({ parts: (this.draft().parts ?? []).filter((_, j) => j !== i) });
  }
}
