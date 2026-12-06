import { Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { ApiService, errorMessage } from '../../core/api';
import { ChatMessage } from '../../core/models';

// Le tuteur IA d'un chapitre : l'étudiant pose une question, le serveur la transmet au modèle
// (Ollama ou Groq) AVEC la leçon du chapitre, et le tuteur répond à partir du cours. Les 10 derniers
// échanges sont renvoyés à chaque question pour que la conversation ait une mémoire.
@Component({
  selector: 'app-tutor-chat',
  template: `
    <section class="card tutor" aria-labelledby="tutor-title">
      <h2 id="tutor-title">Tuteur IA · {{ title() }}</h2>
      <p class="small muted">
        Il répond à partir de la leçon de ce chapitre. Vérifie toujours ce qu'il dit avec ton cours.
      </p>
      <div class="tutor__log" #log aria-live="polite">
        @for (m of messages(); track $index) {
          <div class="tutor__msg" [class.tutor__msg--me]="m.role === 'user'">
            <span class="visually-hidden">{{ m.role === 'user' ? 'Toi :' : 'Tuteur :' }}</span>
            {{ m.content }}
          </div>
        } @empty {
          <p class="muted small">
            Exemples : « Pourquoi faut-il échantillonner à 2B ? », « Explique-moi l'exemple résolu
            ».
          </p>
        }
        @if (sending()) {
          <div class="tutor__msg">
            <span class="spinner" aria-hidden="true"></span> Le tuteur réfléchit…
          </div>
        }
      </div>
      @if (error()) {
        <p class="alert alert--error" role="alert">{{ error() }}</p>
      }
      <form
        class="tutor__form"
        (submit)="$event.preventDefault(); send(input.value); input.value = ''"
      >
        <label class="visually-hidden" for="tutor-input">Ta question au tuteur</label>
        <input
          id="tutor-input"
          #input
          type="text"
          maxlength="1000"
          placeholder="Pose ta question…"
          autocomplete="off"
          [disabled]="sending()"
        />
        <button class="btn btn--primary" type="submit" [disabled]="sending()">Envoyer</button>
      </form>
    </section>
  `,
})
export class TutorChat {
  private readonly api = inject(ApiService);
  readonly conceptId = input.required<string>();
  readonly title = input('');
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');

  readonly messages = signal<ChatMessage[]>([]);
  readonly sending = signal(false);
  readonly error = signal('');

  send(raw: string) {
    const message = raw.trim();
    if (message.length < 2 || this.sending()) return;
    const history = this.messages().slice(-10);
    this.messages.update((m) => [...m, { role: 'user', content: message }]);
    this.sending.set(true);
    this.error.set('');
    this.api.tutor(this.conceptId(), message, history).subscribe({
      next: ({ reply }) => {
        this.messages.update((m) => [...m, { role: 'assistant', content: reply }]);
        this.sending.set(false);
        queueMicrotask(() => this.log()?.nativeElement.scrollTo({ top: 1e6 }));
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.messages.update((m) => m.slice(0, -1)); // on retire la question non traitée
        this.sending.set(false);
      },
    });
  }
}
