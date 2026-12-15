import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { ApiService, DEMO_MODE, errorMessage, fieldErrors } from '../../core/api';
import { AuthService } from '../../core/auth';
import { roleLabel } from '../../core/levels';
import { DirectMessage, InboxThread, Role } from '../../core/models';
import { UnreadMessages } from '../../core/unread-messages';
import { LIMITS } from '../../core/validation';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { ErrorState } from '../../shared/error-state/error-state';
import { FieldControl, FormField } from '../../shared/form-field/form-field';
import { PageHeader } from '../../shared/page-header/page-header';
import { Skeleton } from '../../shared/skeleton/skeleton';

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
};

// La messagerie : la liste des conversations à gauche, la conversation ouverte à droite.
// Sur téléphone, l'une puis l'autre (un lien ramène à la liste).
//
// Trois adresses, une seule page :
//   /messages                        -> la liste
//   /messages/:threadId              -> une conversation (elle est marquée comme lue)
//   /messages?to=<id>&course=<id>    -> un nouveau message (bouton « Écrire » d'un cours ou de
//                                       la vue enseignant) ; si un fil existe déjà, on l'ouvre.
// Les messages s'affichent avec {{ }} : toujours comme du texte, jamais comme du HTML.
@Component({
  selector: 'app-messages',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    EmptyState,
    ErrorState,
    FieldControl,
    FormField,
    PageHeader,
    Skeleton,
  ],
  templateUrl: './messages.html',
  styleUrl: './messages.css',
})
export class Messages {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly unreadMessages = inject(UnreadMessages);
  readonly me = inject(AuthService).user;

  // Paramètres de l'adresse (withComponentInputBinding).
  readonly threadId = input<string>();
  readonly to = input<string>();
  readonly course = input<string>();

  readonly demo = DEMO_MODE;
  readonly limits = LIMITS.directMessage;
  readonly roleOf = (role: Role | null) => (role ? roleLabel(role) : '');
  readonly errorMessage = errorMessage;

  // La colonne de droite est ouverte (sur téléphone, on n'affiche qu'elle).
  readonly open = computed(() => Boolean(this.threadId() || this.to()));

  readonly threads = rxResource({
    params: () => (this.demo ? undefined : true),
    stream: () => this.api.inbox(),
  });

  readonly conversation = rxResource({
    params: () => (this.demo ? undefined : this.threadId()),
    stream: ({ params }) =>
      this.api.inboxThread(params).pipe(
        tap(({ thread }) => {
          // Le serveur vient de marquer le fil comme lu : la liste (si elle est déjà là) et la
          // pastille de la barre de navigation aussi.
          if (this.threads.hasValue()) {
            this.threads.value.update((list) => ({
              unread: Math.max(0, list.unread - this.unreadOf(list.threads, thread.id)),
              threads: list.threads.map((t) => (t.id === thread.id ? { ...t, unread: 0 } : t)),
            }));
          }
          this.unreadMessages.refresh();
        }),
      ),
  });

  // Nouveau message : à qui, pour quel cours. Si un fil existe déjà, on y va directement.
  readonly draft = rxResource({
    params: () =>
      this.demo || this.threadId() || !this.to()
        ? undefined
        : { to: this.to()!, course: this.course() ?? null },
    stream: ({ params }) =>
      params
        ? this.api.inboxPrepare(params.to, params.course).pipe(
            tap(({ threadId }) => {
              if (threadId) this.router.navigate(['/messages', threadId], { replaceUrl: true });
            }),
          )
        : of(null),
  });

  readonly form = inject(NonNullableFormBuilder).group({
    text: [
      '',
      [
        Validators.required,
        Validators.minLength(LIMITS.directMessage.min),
        Validators.maxLength(LIMITS.directMessage.max),
        Validators.pattern(/\S/),
      ],
    ],
  });
  readonly length = signal(0);
  readonly submitted = signal(false);
  readonly sending = signal(false);
  readonly sendError = signal('');
  readonly status = signal(''); // annoncé par les lecteurs d'écran (aria-live)

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
    this.form.controls.text.valueChanges.subscribe((v) => this.length.set(v.length));
    // Les derniers messages en bas : on fait défiler jusqu'à eux.
    afterRenderEffect(() => {
      this.conversation.value();
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  textError(): string {
    const err = this.form.controls.text.errors;
    if (!this.submitted() || !err) return this.sendError();
    if (err['maxlength']) return `${this.limits.max} caractères au maximum.`;
    return 'Écris ton message.';
  }

  mine(m: DirectMessage) {
    return m.senderId === this.me()?.id;
  }

  when(iso: string) {
    return new Date(iso).toLocaleString('fr-FR', DATE_FORMAT);
  }

  send() {
    this.submitted.set(true);
    this.sendError.set('');
    this.status.set('');
    if (this.form.invalid || this.sending()) return;
    const text = this.form.controls.text.value;
    const threadId = this.threadId();
    const draft = this.draft.value();
    const request = threadId
      ? this.api.inboxReply(threadId, text)
      : draft
        ? this.api.inboxStart(draft.recipient.id ?? '', draft.course?.id ?? null, text)
        : null;
    if (!request) return;
    this.sending.set(true);
    request.subscribe({
      next: ({ threadId: id, message }) => {
        this.sending.set(false);
        this.submitted.set(false);
        this.form.reset();
        this.status.set('Message envoyé.');
        this.threads.reload();
        if (threadId) {
          this.conversation.value.update((c) => c && { ...c, messages: [...c.messages, message] });
        } else {
          this.router.navigate(['/messages', id], { replaceUrl: true });
        }
      },
      error: (err) => {
        this.sending.set(false);
        this.sendError.set(fieldErrors(err)['text'] || errorMessage(err));
      },
    });
  }

  // Les non-lus d'un fil ; jamais pour celui qu'on est en train de lire.
  unreadIn(t: InboxThread) {
    return t.id === this.threadId() ? 0 : t.unread;
  }

  private unreadOf(threads: InboxThread[], id: string) {
    return threads.find((t) => t.id === id)?.unread ?? 0;
  }
}
