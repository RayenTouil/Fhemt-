import { Component, input } from '@angular/core';
import { SidiDoor } from '../sidi/sidi-art';

// État vide : quand il n'y a encore rien à afficher, on ne laisse pas un trou blanc.
// On dit pourquoi c'est vide et quoi faire ensuite (le bouton est projeté entre les balises).
//
// Exemple :
//   <app-empty-state heading="Aucun concept évalué" message="Commence par un quiz de diagnostic.">
//     <a class="btn btn--primary" routerLink="/path">Voir mon parcours</a>
//   </app-empty-state>
@Component({
  selector: 'app-empty-state',
  imports: [SidiDoor],
  template: `
    <section class="card state state--empty">
      <app-sidi-door />
      <h2>{{ heading() }}</h2>
      @if (message()) {
        <p class="muted">{{ message() }}</p>
      }
      <div class="state__actions"><ng-content /></div>
    </section>
  `,
})
export class EmptyState {
  readonly heading = input.required<string>();
  readonly message = input('');
}
