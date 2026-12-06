import { Component, ElementRef, computed, effect, inject, viewChild } from '@angular/core';
import { AssistantService } from '../../core/assistant';

const PLACE_LABELS: Record<string, string> = {
  lesson: 'cette leçon',
  quiz: 'ce quiz',
  dashboard: 'ta progression',
  path: 'ton parcours',
  course: 'ce cours',
  teacher: 'ta classe',
  editor: 'ton cours',
  other: 'la plateforme',
};

// Le panneau de l'assistant, présent sur toutes les pages (coquille de l'application).
// Bouton flottant en bas à droite → panneau : la conversation du fil courant, des suggestions
// adaptées à la page, et les boutons proposés par l'agent. Caché si l'IA n'est pas disponible.
@Component({
  selector: 'app-assistant-panel',
  template: `
    @if (assistant.enabled()) {
      @if (assistant.open()) {
        <section
          class="assistant"
          role="dialog"
          aria-modal="false"
          aria-labelledby="assistant-title"
        >
          <header class="assistant__head">
            <div>
              <h2 id="assistant-title">Assistant</h2>
              <p class="small muted">À propos de {{ placeLabel() }}</p>
            </div>
            <div class="assistant__tools">
              @if (assistant.messages().length) {
                <button
                  type="button"
                  class="btn btn--small btn--ghost"
                  (click)="assistant.clear()"
                  title="Effacer cette conversation"
                >
                  Effacer
                </button>
              }
              <button
                type="button"
                class="btn btn--small btn--ghost"
                (click)="assistant.toggle()"
                aria-label="Fermer l'assistant"
              >
                ✕
              </button>
            </div>
          </header>

          <div class="assistant__log" #log aria-live="polite">
            @if (assistant.loading()) {
              <p class="muted small">
                <span class="spinner" aria-hidden="true"></span> Chargement…
              </p>
            }
            @for (m of assistant.messages(); track $index) {
              <div class="tutor__msg" [class.tutor__msg--me]="m.role === 'user'">
                <span class="visually-hidden">{{
                  m.role === 'user' ? 'Toi :' : 'Assistant :'
                }}</span>
                {{ m.content }}
                @if (m.actions?.length) {
                  <div class="assistant__actions">
                    @for (a of m.actions; track a.label) {
                      <button
                        type="button"
                        class="btn btn--small btn--primary"
                        (click)="assistant.go(a.route)"
                      >
                        {{ a.label }}
                      </button>
                    }
                  </div>
                }
              </div>
            } @empty {
              @if (!assistant.loading()) {
                <p class="small muted">
                  Je réponds à partir de tes cours et de ta progression. Je ne modifie jamais rien :
                  je te propose des pages à ouvrir. Vérifie toujours avec ton cours.
                </p>
              }
            }
            @if (assistant.sending()) {
              <div class="tutor__msg">
                <span class="spinner" aria-hidden="true"></span> L'assistant réfléchit…
              </div>
            }
          </div>

          @if (assistant.starters().length && !assistant.sending()) {
            <div class="assistant__starters">
              @for (s of assistant.starters(); track s) {
                <button type="button" class="chip" (click)="assistant.send(s)">{{ s }}</button>
              }
            </div>
          }
          @if (assistant.error()) {
            <p class="alert alert--error small" role="alert">{{ assistant.error() }}</p>
          }
          <form
            class="tutor__form"
            (submit)="$event.preventDefault(); assistant.send(input.value); input.value = ''"
          >
            <label class="visually-hidden" for="assistant-input">Ta question</label>
            <input
              id="assistant-input"
              #input
              type="text"
              maxlength="1000"
              placeholder="Pose ta question…"
              autocomplete="off"
              [disabled]="assistant.sending()"
            />
            <button class="btn btn--primary" type="submit" [disabled]="assistant.sending()">
              Envoyer
            </button>
          </form>
        </section>
      }
      <button
        type="button"
        class="assistant__fab"
        (click)="assistant.toggle()"
        [attr.aria-expanded]="assistant.open()"
        aria-controls="assistant-title"
      >
        {{ assistant.open() ? 'Fermer' : 'Assistant' }}
      </button>
    }
  `,
})
export class AssistantPanel {
  readonly assistant = inject(AssistantService);
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  readonly placeLabel = computed(
    () => PLACE_LABELS[this.assistant.context().place] ?? 'la plateforme',
  );

  constructor() {
    // Nouveau message : on descend en bas de la conversation.
    effect(() => {
      this.assistant.messages();
      this.assistant.sending();
      queueMicrotask(() => this.log()?.nativeElement.scrollTo({ top: 1e6 }));
    });
  }
}
