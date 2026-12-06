// MODE DÉMO : un remplaçant du backend Express qui tourne entièrement dans le navigateur.
//
// Pourquoi ? https://fhemt.me est servi par GitHub Pages, qui n'héberge que des fichiers
// statiques. Cette classe offre exactement les mêmes méthodes qu'ApiService (api.ts) — le
// compilateur le vérifie grâce à `implements ApiContract` —, lit les mêmes fichiers seed
// (public/demo/*.json, copiés depuis backend/data/seed) et applique les mêmes règles que
// shared/learning-rules.js et shared/validation.js, le MÊME code que le backend (il n'y a plus
// de copie à garder synchronisée). Les données modifiées (progression, profils, comptes,
// questions créées, messages) sont gardées dans le localStorage : chaque visiteur a son
// propre bac à sable.
//
// Sécurité : ce mode ne protège rien (tout se passe dans le navigateur du visiteur, qui peut
// tout modifier). Il applique les mêmes règles pour que l'expérience soit identique, mais
// seule la vraie API protège réellement les comptes.
//
// app.config.ts choisit cette classe à la place d'ApiService quand environment.apiUrl est vide.
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, defer, forkJoin, of, throwError } from 'rxjs';
import { delay, map, shareReplay, switchMap } from 'rxjs/operators';
import { ApiContract } from './api';
import { AuthService } from './auth';
import {
  buildDashboard,
  buildHeatmap,
  buildPath,
  nextLevel,
  statusOf,
} from '@fhemt/shared/learning-rules.js';
import {
  AnswerResponse,
  AuthSession,
  Concept,
  ContactInput,
  Heatmap,
  MasteryResponse,
  PathStep,
  ProfileUpdate,
  QuestionInput,
  QuizResponse,
  RegistrationInput,
  TeacherQuestion,
  User,
} from './models';
import {
  FieldErrors,
  hasErrors,
  validateContact,
  validateLogin,
  validateProfile,
  validateQuestion,
  validateRegistration,
} from './validation';

interface MasteryRow {
  userId: string;
  conceptId: string;
  level: number;
}
interface Message extends ContactInput {
  id: string;
  userId: string | null;
  createdAt: string;
}
interface Credential {
  userId: string;
  passwordHash: string; // SHA-256 : jamais le mot de passe en clair, même dans le localStorage
}
// Tout ce que le visiteur peut modifier, sauvegardé dans le localStorage.
interface DemoState {
  users: User[];
  mastery: MasteryRow[];
  questions: TeacherQuestion[];
  messages: Message[];
  credentials: Credential[];
}
type SeededCollection = Exclude<keyof DemoState, 'credentials'>;

// Le mot de passe des comptes de démonstration (le même que dans backend/data/seed).
export const DEMO_PASSWORD = 'fhemt-demo';
const BAD_CREDENTIALS = 'E-mail ou mot de passe incorrect.';
const STORAGE_KEY = 'fhemt.demo';
const LATENCY = 150; // ms, pour que les états de chargement restent visibles comme avec une vraie API

const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

@Injectable({ providedIn: 'root' })
export class DemoApi implements ApiContract {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  // Les concepts du cours : chargés une fois depuis le fichier JSON statique, puis mis en cache.
  private readonly concepts$ = this.http.get<Concept[]>('demo/concepts.json').pipe(shareReplay(1));

  // L'état modifiable : depuis le localStorage, ou depuis les fichiers seed la première fois.
  // Une collection absente (sauvegarde faite par une version plus ancienne du site) est
  // complétée depuis son fichier seed. defer + shareReplay : un seul chargement, partagé.
  private state: DemoState | null = null;
  private readonly state$: Observable<DemoState> = defer(() => {
    const stored = readStored();
    const pick = <K extends SeededCollection>(key: K) =>
      stored?.[key] ? of(stored[key]) : this.http.get<DemoState[K]>(`demo/${key}.json`);
    return forkJoin({
      users: pick('users'),
      mastery: pick('mastery'),
      questions: pick('questions'),
      messages: pick('messages'),
    });
  }).pipe(
    map((seeded) => (this.state = { ...seeded, credentials: readStored()?.credentials ?? [] })),
    shareReplay(1),
  );

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /* navigation privée : les changements ne vivent que dans cet onglet */
    }
  }

  // Même forme qu'une erreur HttpClient : errorMessage() et fieldErrors() fonctionnent tels quels.
  private fail(status: number, error: string, fields?: FieldErrors) {
    return throwError(() => ({ status, error: { error, fields } }));
  }
  private invalid(fields: FieldErrors) {
    return this.fail(
      400,
      'Le formulaire contient des erreurs : corrige les champs indiqués.',
      fields,
    );
  }

  // Les mêmes vérifications que requireUser / requireRole côté serveur.
  private me(): User | null {
    return this.auth.user();
  }
  private isTeacher(user: User) {
    return user.role === 'teacher' || user.role === 'admin';
  }

  private levelsOf(state: DemoState, userId: string): Record<string, number> {
    const levels: Record<string, number> = {};
    for (const m of state.mastery) if (m.userId === userId) levels[m.conceptId] = m.level;
    return levels;
  }

  // ---- les mêmes routes que le backend ------------------------------------

  login(email: string, password: string): Observable<AuthSession> {
    const { value, errors } = validateLogin({ email, password });
    if (hasErrors(errors)) return this.invalid(errors);
    return forkJoin([this.state$, sha256(value.password)]).pipe(
      delay(LATENCY),
      switchMap(([state, hash]) => {
        const user = state.users.find((u) => u.email.toLowerCase() === value.email);
        const credential = user && state.credentials.find((c) => c.userId === user.id);
        // Un compte de démonstration sans mot de passe enregistré utilise DEMO_PASSWORD.
        const ok = credential ? credential.passwordHash === hash : value.password === DEMO_PASSWORD;
        if (!user || !ok) return this.fail(401, BAD_CREDENTIALS);
        return of(this.session(user));
      }),
    );
  }

  register(account: RegistrationInput): Observable<AuthSession> {
    const { value, errors } = validateRegistration(account);
    if (hasErrors(errors)) return this.invalid(errors);
    return forkJoin([this.state$, sha256(value.password)]).pipe(
      delay(LATENCY),
      switchMap(([state, passwordHash]) => {
        if (state.users.some((u) => u.email.toLowerCase() === value.email)) {
          return this.fail(409, 'Un compte existe déjà avec cette adresse. Connecte-toi.');
        }
        const user: User = {
          id: newId('u'),
          email: value.email,
          name: value.name,
          role: 'student',
        };
        state.users.push(user);
        state.credentials.push({ userId: user.id, passwordHash });
        this.save();
        return of(this.session(user));
      }),
    );
  }

  // En mode démo, aucun serveur ne vérifie le jeton : il sert seulement à garder la même forme.
  private session(user: User): AuthSession {
    return { user: { ...user }, token: `demo.${user.id}` };
  }

  mastery(): Observable<MasteryResponse> {
    const me = this.me();
    if (!me) return this.fail(401, "Connecte-toi d'abord.");
    return forkJoin([this.concepts$, this.state$]).pipe(
      delay(LATENCY),
      map(([concepts, state]) => buildDashboard(concepts, this.levelsOf(state, me.id))),
    );
  }

  path(): Observable<{ steps: PathStep[] }> {
    const me = this.me();
    if (!me) return this.fail(401, "Connecte-toi d'abord.");
    return forkJoin([this.concepts$, this.state$]).pipe(
      delay(LATENCY),
      map(([concepts, state]) => ({ steps: buildPath(concepts, this.levelsOf(state, me.id)) })),
    );
  }

  quiz(conceptId: string): Observable<QuizResponse> {
    const me = this.me();
    if (!me) return this.fail(401, "Connecte-toi d'abord.");
    return forkJoin([this.concepts$, this.state$]).pipe(
      delay(LATENCY),
      switchMap(([concepts, state]) => {
        const concept = concepts.find((c) => c.id === conceptId);
        if (!concept) return this.fail(404, 'Concept inconnu.');
        return of({
          concept,
          // ne jamais exposer correctIndex ni l'explication avant la réponse
          questions: state.questions
            .filter((q) => q.conceptId === conceptId)
            .map(({ id, text, choices }) => ({ id, text, choices })),
          level: this.levelsOf(state, me.id)[conceptId] ?? null,
        });
      }),
    );
  }

  answer(questionId: string, choiceIndex: number): Observable<AnswerResponse> {
    const me = this.me();
    if (!me) return this.fail(401, "Connecte-toi d'abord.");
    return this.state$.pipe(
      delay(LATENCY),
      switchMap((state) => {
        const question = state.questions.find((q) => q.id === questionId);
        if (!question) return this.fail(404, 'Question inconnue.');
        if (
          !Number.isInteger(choiceIndex) ||
          choiceIndex < 0 ||
          choiceIndex >= question.choices.length
        ) {
          return this.fail(400, "choiceIndex doit être l'indice de l'un des choix.");
        }
        const isCorrect = choiceIndex === question.correctIndex;
        const before = this.levelsOf(state, me.id)[question.conceptId];
        const after = nextLevel(before, isCorrect);
        const row = state.mastery.find(
          (m) => m.userId === me.id && m.conceptId === question.conceptId,
        );
        if (row) row.level = after;
        else state.mastery.push({ userId: me.id, conceptId: question.conceptId, level: after });
        this.save();
        return of({
          isCorrect,
          correctIndex: question.correctIndex,
          explanation: question.explanation,
          mastery: { before: before ?? 0, after, status: statusOf(after) },
        });
      }),
    );
  }

  concepts(): Observable<{ concepts: Concept[] }> {
    return forkJoin([this.concepts$, this.state$]).pipe(
      delay(LATENCY),
      map(([concepts, state]) => ({
        concepts: concepts.map((c) => ({
          ...c,
          questionCount: state.questions.filter((q) => q.conceptId === c.id).length,
        })),
      })),
    );
  }

  // PATCH /api/users/me : le nom et les préférences, jamais l'e-mail ni le rôle.
  updateProfile(changes: ProfileUpdate): Observable<{ user: User }> {
    const me = this.me();
    if (!me) return this.fail(401, "Connecte-toi d'abord.");
    const { value, errors } = validateProfile(changes);
    if (hasErrors(errors)) return this.invalid(errors);
    if (value.name === undefined && value.preferences === undefined) {
      return this.fail(400, 'Rien à modifier : envoie un nom ou des préférences.');
    }
    return this.state$.pipe(
      delay(LATENCY),
      switchMap((state) => {
        const user = state.users.find((u) => u.id === me.id);
        if (!user) return this.fail(401, "Connecte-toi d'abord.");
        if (value.name !== undefined) user.name = value.name;
        if (value.preferences !== undefined) {
          user.preferences = {
            uiMode: 'classique',
            reduceMotion: false,
            ...user.preferences,
            ...value.preferences,
          };
        }
        this.save();
        return of({ user: { ...user } });
      }),
    );
  }

  // POST /api/contact : ouvert à tous, même sans compte.
  sendContact(message: ContactInput): Observable<{ ok: boolean; id: string }> {
    const { value, errors } = validateContact(message);
    if (hasErrors(errors)) return this.invalid(errors);
    return this.state$.pipe(
      delay(LATENCY),
      map((state) => {
        const saved: Message = {
          ...value,
          id: newId('m'),
          userId: this.me()?.id ?? null,
          createdAt: new Date().toISOString(),
        };
        state.messages.push(saved);
        this.save();
        return { ok: true, id: saved.id };
      }),
    );
  }

  heatmap(): Observable<Heatmap> {
    const me = this.me();
    if (!me) return this.fail(401, "Connecte-toi d'abord.");
    if (!this.isTeacher(me))
      return this.fail(403, 'Cette page est réservée aux comptes enseignant ou administrateur.');
    return forkJoin([this.concepts$, this.state$]).pipe(
      delay(LATENCY),
      map(([concepts, state]) => {
        const students = state.users
          .filter((u) => u.role === 'student')
          .map((s) => ({ id: s.id, name: s.name, levels: this.levelsOf(state, s.id) }));
        return buildHeatmap(concepts, students);
      }),
    );
  }

  // GET /api/teacher/questions?conceptId=… (avec les réponses : réservé aux enseignants)
  teacherQuestions(conceptId: string): Observable<{ questions: TeacherQuestion[] }> {
    const denied = this.teacherOnly();
    if (denied) return denied;
    return forkJoin([this.concepts$, this.state$]).pipe(
      delay(LATENCY),
      switchMap(([concepts, state]) => {
        if (!concepts.some((c) => c.id === conceptId)) return this.fail(404, 'Concept inconnu.');
        return of({ questions: state.questions.filter((q) => q.conceptId === conceptId) });
      }),
    );
  }

  createQuestion(input: QuestionInput): Observable<{ question: TeacherQuestion }> {
    const denied = this.teacherOnly();
    if (denied) return denied;
    return forkJoin([this.concepts$, this.state$]).pipe(
      delay(LATENCY),
      switchMap(([concepts, state]) => {
        const { value, errors } = validateQuestion(
          input,
          concepts.map((c) => c.id),
        );
        if (hasErrors(errors)) return this.invalid(errors);
        const question: TeacherQuestion = {
          id: newId(`q-${value.conceptId}`),
          ...value,
          createdBy: this.me()?.id,
        };
        state.questions.push(question);
        this.save();
        return of({ question });
      }),
    );
  }

  updateQuestion(id: string, input: QuestionInput): Observable<{ question: TeacherQuestion }> {
    const denied = this.teacherOnly();
    if (denied) return denied;
    return forkJoin([this.concepts$, this.state$]).pipe(
      delay(LATENCY),
      switchMap(([concepts, state]) => {
        const question = state.questions.find((q) => q.id === id);
        if (!question) return this.fail(404, 'Question inconnue.');
        const { value, errors } = validateQuestion(
          input,
          concepts.map((c) => c.id),
        );
        if (hasErrors(errors)) return this.invalid(errors);
        Object.assign(question, value, { updatedAt: new Date().toISOString() });
        this.save();
        return of({ question: { ...question } });
      }),
    );
  }

  // requireUser + requireRole('teacher', 'admin') : renvoie une erreur, ou null si c'est permis.
  private teacherOnly(): Observable<never> | null {
    const me = this.me();
    if (!me) return this.fail(401, "Connecte-toi d'abord.");
    if (!this.isTeacher(me))
      return this.fail(403, 'Cette page est réservée aux comptes enseignant ou administrateur.');
    return null;
  }
}

// L'empreinte SHA-256 d'un mot de passe (API Web Crypto du navigateur), en hexadécimal.
function sha256(text: string): Observable<string> {
  return defer(async () => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  });
}

function readStored(): Partial<DemoState> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<DemoState>) : null;
  } catch {
    return null;
  }
}
