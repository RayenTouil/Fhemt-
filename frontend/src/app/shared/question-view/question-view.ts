import { Component, computed, input, model } from '@angular/core';
import { AnswerKey, PublicPart, QuizAnswer } from '../../core/models';

// Une question telle que l'étudiant la voit, QUEL QUE SOIT SON TYPE : choix unique, plusieurs
// réponses, valeur numérique, remise en ordre, ou exercice en plusieurs étapes (le composant
// s'affiche alors lui-même pour chaque partie).
//
//   [question] : la question publique (sans la réponse)
//   [(response)] : la réponse en cours, au format attendu par l'API ({ choiceIndex }, { value }…)
//   [key] : après la correction, la bonne réponse, pour colorer les choix
@Component({
  selector: 'app-question-view',
  imports: [QuestionView],
  templateUrl: './question-view.html',
})
export class QuestionView {
  readonly question = input.required<PublicPart>();
  readonly response = model<QuizAnswer>({});
  readonly key = input<AnswerKey | null>(null);
  readonly disabled = input(false);
  readonly idPrefix = input('q');

  readonly letters = 'ABCDEF';
  readonly corrected = computed(() => this.key() !== null);

  // Remise en ordre : la liste dans l'ordre choisi par l'étudiant (positions affichées).
  readonly order = computed(() => {
    const items = this.question().items ?? [];
    const current = this.response().order;
    return current && current.length === items.length ? current : items.map((_, i) => i);
  });

  choose(index: number) {
    this.response.set({ choiceIndex: index });
  }

  toggle(index: number) {
    const picked = new Set(this.response().choiceIndexes ?? []);
    if (picked.has(index)) picked.delete(index);
    else picked.add(index);
    this.response.set({ choiceIndexes: [...picked].sort((a, b) => a - b) });
  }

  setValue(raw: string) {
    // Accepte la virgule française (3,5) et les espaces de milliers (1 411 200).
    const value = Number(raw.replace(/\s/g, '').replace(',', '.'));
    this.response.set(raw.trim() && Number.isFinite(value) ? { value } : {});
  }

  move(rank: number, delta: number) {
    const order = [...this.order()];
    const target = rank + delta;
    if (target < 0 || target >= order.length) return;
    [order[rank], order[target]] = [order[target], order[rank]];
    this.response.set({ order });
  }

  partResponse(i: number): QuizAnswer {
    return this.response().parts?.[i] ?? {};
  }

  setPart(i: number, value: QuizAnswer) {
    const parts = (this.question() as { parts?: PublicPart[] }).parts ?? [];
    const current = this.response().parts ?? parts.map(() => ({}));
    const next = [...current];
    next[i] = value;
    this.response.set({ parts: next });
  }

  partsOf(q: PublicPart): PublicPart[] {
    return (q as { parts?: PublicPart[] }).parts ?? [];
  }

  isPicked(i: number) {
    return (this.response().choiceIndexes ?? []).includes(i);
  }
  isRight(i: number) {
    const k = this.key();
    return !!k && (k.correctIndex === i || (k.correctIndexes ?? []).includes(i));
  }
}
