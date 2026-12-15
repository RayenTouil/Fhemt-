import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map, startWith } from 'rxjs/operators';
import { ApiService, errorMessage } from './api';
import { AuthService } from './auth';
import { CourseContext } from './course-context';
import { AssistantContext, AssistantMessage, AssistantRating, AssistantReply } from './models';

// Les suggestions de départ, selon la page (voir docs/annexes/AGENT.md, « Points d'entrée »).
const STARTERS: Record<string, { student: string[]; teacher: string[] }> = {
  lesson: {
    student: [
      'Explique-moi cette leçon simplement',
      'Donne-moi un exemple chiffré',
      'Interroge-moi sur ce chapitre',
    ],
    teacher: [
      'Cette leçon est-elle claire pour un étudiant ?',
      'Quelles erreurs les étudiants font-ils ici ?',
    ],
  },
  quiz: {
    student: ['Rappelle-moi la notion utile', 'Donne-moi une piste sans la réponse'],
    teacher: ['Ces exercices couvrent-ils bien le chapitre ?'],
  },
  dashboard: {
    student: ['Que dois-je réviser en priorité ?', 'Résume ma progression'],
    teacher: [],
  },
  path: {
    student: ['Pourquoi cette étape d’abord ?', 'Par quoi je commence aujourd’hui ?'],
    teacher: [],
  },
  course: {
    student: ['Par quel chapitre commencer ?', 'Comment est organisé ce cours ?'],
    teacher: ['Où ma classe bloque-t-elle ?'],
  },
  teacher: {
    student: [],
    teacher: [
      'Où ma classe bloque-t-elle ?',
      'Quelles questions posent mes étudiants ?',
      'Que reprendre à la prochaine séance ?',
    ],
  },
  editor: {
    student: [],
    teacher: ['Quels chapitres manquent d’exercices ?', 'Que faudrait-il ajouter à ce cours ?'],
  },
  exam: { student: [], teacher: [] },
  other: { student: ['Comment fonctionne Fhemt ?'], teacher: ['Comment fonctionne Fhemt ?'] },
};

// Où est l'utilisateur, d'après l'URL (sans modifier les pages).
export function contextFromUrl(url: string, courseId: string | null): AssistantContext {
  const path = url.split(/[?#]/)[0];
  const seg = path.split('/').filter(Boolean);
  const base: AssistantContext = { place: 'other', ...(courseId ? { courseId } : {}) };
  if (seg[0] === 'lessons' && seg[1]) return { place: 'lesson', conceptId: seg[1] };
  if (seg[0] === 'quiz' && seg[1]) return { place: 'quiz', conceptId: seg[1] };
  // Examen blanc : comme à un vrai examen, pas d'assistant (le panneau est caché).
  if (seg[0] === 'exams') return { ...base, place: 'exam' };
  if (seg[0] === 'courses' && seg[1]) return { place: 'course', courseId: seg[1] };
  if (seg[0] === 'dashboard' || seg[0] === 'concepts') return { ...base, place: 'dashboard' };
  if (seg[0] === 'path') return { ...base, place: 'path' };
  if (seg[0] === 'teacher' && seg[1] === 'lessons' && seg[2])
    return { place: 'editor', conceptId: seg[2] };
  if (seg[0] === 'teacher' && seg[1] === 'courses' && seg[2] && seg[2] !== 'new')
    return { place: 'editor', courseId: seg[2] };
  if (seg[0] === 'teacher' && seg[1]) return { ...base, place: 'editor' };
  if (seg[0] === 'teacher') return { ...base, place: 'teacher' };
  return base;
}

// L'ASSISTANT côté site : un seul panneau pour toute l'application. Il sait où se trouve
// l'utilisateur (et, sur un quiz, quel exercice est affiché), recharge la conversation de ce fil
// (une par chapitre) et envoie les questions à l'agent du serveur. La réponse arrive EN DIRECT
// (POST /api/assistant/stream) : ce que fait l'assistant, puis le texte au fil de l'eau.
@Injectable({ providedIn: 'root' })
export class AssistantService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly courses = inject(CourseContext);
  private readonly router = inject(Router);

  readonly open = signal(false);
  readonly messages = signal<AssistantMessage[]>([]);
  readonly sending = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly enabled = signal(false);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );
  // L'exercice affiché par la page du quiz (setFocus) : l'assistant aide sur CET exercice.
  private readonly focus = signal<string | null>(null);
  readonly context = computed<AssistantContext>(() => {
    const c = contextFromUrl(this.url(), this.courses.courseId());
    const questionId = this.focus();
    return c.place === 'quiz' && questionId ? { ...c, questionId } : c;
  });
  // La clé du fil : changer de chapitre = changer de conversation.
  private readonly threadKey = computed(() => {
    const c = this.context();
    return c.conceptId ? `k:${c.conceptId}` : c.courseId ? `c:${c.courseId}` : 'general';
  });
  readonly starters = computed(() => {
    const s = STARTERS[this.context().place] ?? STARTERS['other'];
    return this.auth.isTeacher() ? s.teacher : s.student;
  });

  constructor() {
    // L'IA est-elle disponible ? (vérifié à la connexion ; le bouton est caché sinon)
    effect(() => {
      if (!this.auth.isLoggedIn()) {
        this.enabled.set(false);
        this.open.set(false);
        return;
      }
      untracked(() =>
        this.api.aiStatus().subscribe({
          next: ({ enabled }) => this.enabled.set(enabled),
          error: () => this.enabled.set(false),
        }),
      );
    });
    // Panneau ouvert et nouveau fil : on recharge sa conversation.
    effect(() => {
      this.threadKey();
      if (this.open()) untracked(() => this.load());
    });
  }

  toggle() {
    this.open.update((o) => !o);
  }

  // Appelé par la page du quiz à chaque exercice (null en la quittant).
  setFocus(questionId: string | null) {
    this.focus.set(questionId);
  }

  load() {
    this.loading.set(true);
    this.error.set('');
    this.api.assistantConversation(this.context()).subscribe({
      next: ({ messages }) => {
        this.messages.set(messages);
        this.loading.set(false);
      },
      error: (err) => {
        this.messages.set([]);
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }

  send(raw: string) {
    const message = raw.trim();
    if (message.length < 2 || this.sending()) return;
    const context = this.context();
    // La question, puis une réponse « en cours » que le flux remplit.
    this.messages.update((m) => [
      ...m,
      { role: 'user', content: message },
      { role: 'assistant', content: '', pending: true, status: 'L’assistant réfléchit…' },
    ]);
    this.sending.set(true);
    this.error.set('');
    const patch = (change: (last: AssistantMessage) => AssistantMessage) =>
      this.messages.update((m) => [...m.slice(0, -1), change(m[m.length - 1])]);
    const fail = (err: unknown) => {
      this.messages.update((m) => m.slice(0, -2)); // la question non traitée est retirée
      this.error.set(errorMessage(err));
      this.sending.set(false);
    };
    this.api.assistantStream(context, message).subscribe({
      next: (event) => {
        switch (event.type) {
          case 'status':
            return patch((last) => ({ ...last, status: event.text }));
          case 'delta':
            return patch((last) => ({
              ...last,
              content: last.content + event.text,
              status: undefined,
            }));
          case 'reset':
            return patch((last) => ({ ...last, content: '' }));
          case 'done':
            // La version finale (nettoyée, sources renumérotées) remplace le texte streamé.
            patch(() => this.toMessage(event));
            return this.sending.set(false);
          case 'error':
            return fail({ status: event.status, error: { error: event.error } });
        }
      },
      error: fail,
      complete: () => this.sending.set(false),
    });
  }

  private toMessage(reply: AssistantReply): AssistantMessage {
    return {
      id: reply.id,
      role: 'assistant',
      content: reply.reply,
      actions: reply.actions,
      sources: reply.sources,
    };
  }

  // 👍 / 👎 (un second clic sur la même note l'annule).
  rate(message: AssistantMessage, rating: Exclude<AssistantRating, null>) {
    if (!message.id) return;
    const next = message.rating === rating ? null : rating;
    const set = (value: AssistantRating) =>
      this.messages.update((list) =>
        list.map((m) => (m.id === message.id ? { ...m, rating: value } : m)),
      );
    const previous = message.rating ?? null;
    set(next);
    this.api.assistantFeedback(this.context(), message.id, next).subscribe({
      error: (err) => {
        set(previous);
        this.error.set(errorMessage(err));
      },
    });
  }

  clear() {
    this.api.assistantClear(this.context()).subscribe({
      next: () => this.messages.set([]),
      error: (err) => this.error.set(errorMessage(err)),
    });
  }

  go(route: string[], fragment?: string) {
    this.router.navigate(route, fragment ? { fragment } : {});
  }
}
