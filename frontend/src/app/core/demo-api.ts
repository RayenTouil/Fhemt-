// MODE DÉMO : un remplaçant du backend Express qui tourne entièrement dans le navigateur.
//
// Pourquoi ? https://fhemt.me est servi par GitHub Pages, qui n'héberge que des fichiers
// statiques. Cette classe offre exactement les mêmes méthodes qu'ApiService (api.ts) — le
// compilateur le vérifie grâce à `implements ApiContract` —, lit les mêmes fichiers seed
// (public/demo/*.json, copiés depuis backend/data/seed) et applique les règles de shared/
// (learning-rules, question-types, access-rules, validation) : le MÊME code que le backend,
// sans copie à garder synchronisée. Les données modifiées sont gardées dans le localStorage :
// chaque visiteur a son propre bac à sable.
//
// Sécurité : ce mode ne protège rien (tout se passe dans le navigateur du visiteur, qui peut
// tout modifier). Il applique les mêmes règles pour que l'expérience soit identique ; seule la
// vraie API protège réellement les comptes.
// IA : elle demande une clé secrète, qui ne peut pas vivre dans un site statique. En mode démo,
// aiStatus() répond « désactivée » et les pages cachent les fonctions IA.
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, defer, forkJoin, from, of, throwError } from 'rxjs';
import { catchError, delay, map, shareReplay, switchMap } from 'rxjs/operators';
import {
  canSeeCourse,
  canStudyCourse,
  createsCycle,
  isCourseEditor,
} from '@fhemt/shared/access-rules.js';
import {
  buildDashboard,
  buildHeatmap,
  buildPath,
  nextLevel,
  statusOf,
} from '@fhemt/shared/learning-rules.js';
import { typeOf } from '@fhemt/shared/question-types.js';
import type { ExamSource } from '@fhemt/shared/exam-rules.js';
import { mergeNewSeed } from '@fhemt/shared/seed-merge.js';
import type { ExamHost, StoredAttempt } from './demo-exams';
import { DEMO_PASSWORD } from './demo-password';
import { ApiContract } from './api';
import { AuthService } from './auth';
import {
  AiFeedback,
  AiInsights,
  AnswerKey,
  AnswerResponse,
  AssistantEvent,
  AssistantMessage,
  AssistantRating,
  AssistantReply,
  AuthSession,
  Concept,
  ConceptInput,
  ContactInput,
  Course,
  CourseDetail,
  CourseInput,
  CourseSummary,
  DirectMessage,
  ExamResponse,
  ExamResult,
  ExamSummary,
  GenerateResponse,
  Heatmap,
  InboxPrepare,
  InboxThread,
  Lesson,
  LessonResponse,
  MasteryResponse,
  PathStep,
  ProfileUpdate,
  QuestionInput,
  QuizAnswer,
  QuizQuestion,
  QuizResponse,
  RegistrationInput,
  StudentQuestions,
  TeacherQuestion,
  User,
} from './models';
import {
  FieldErrors,
  hasErrors,
  validateConcept,
  validateContact,
  validateCourse,
  validateLesson,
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

interface Enrollment {
  userId: string;
  courseId: string;
}
type StoredLesson = Lesson & { conceptId: string; updatedAt?: string };

// Tout ce que le visiteur peut modifier, sauvegardé dans le localStorage.
interface DemoState {
  users: User[];
  courses: Course[];
  enrollments: Enrollment[];
  concepts: Concept[];
  lessons: StoredLesson[];
  questions: TeacherQuestion[];
  mastery: MasteryRow[];
  messages: Message[];
  exams: ExamSource[];
  credentials: Credential[];
  examAttempts: StoredAttempt[];
}
type LocalCollection = 'credentials' | 'examAttempts' | 'messages';
type SeededCollection = Exclude<keyof DemoState, LocalCollection>;
const SEEDED: SeededCollection[] = [
  'users',
  'courses',
  'enrollments',
  'concepts',
  'lessons',
  'questions',
  'mastery',
  'exams',
];

// Le mot de passe des comptes de démonstration : core/demo-password.ts.
export { DEMO_PASSWORD };
const BAD_CREDENTIALS = 'E-mail ou mot de passe incorrect.';
const NOT_LOGGED_IN = "Connecte-toi d'abord.";
// Les fonctions de la version de production (e-mails, messagerie…) ne sont pas recopiées
// dans le mode démo : elles ont besoin du vrai serveur.
const SERVER_ONLY = 'Cette fonction nécessite le serveur.';
const AI_DISABLED =
  "L'IA a besoin du serveur (sa clé ne peut pas être publiée sur un site statique). Lance le backend pour l'essayer.";
const STORAGE_KEY = 'fhemt.demo';
const LATENCY = 150; // ms, pour que les états de chargement restent visibles comme avec une vraie API

const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const now = () => new Date().toISOString();

@Injectable({ providedIn: 'root' })
export class DemoApi implements ApiContract {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  // L'état modifiable : depuis le localStorage, ou depuis les fichiers seed la première fois.
  // Les fichiers seed sont TOUJOURS relus : une collection absente de la sauvegarde (version
  // plus ancienne du site) en est complétée, et le contenu ajouté depuis (un nouveau cours,
  // son examen…) est ajouté sans toucher à ce que le visiteur a déjà (shared/seed-merge.js).
  // defer + shareReplay : un seul chargement, partagé.
  private state: DemoState | null = null;
  private readonly state$: Observable<DemoState> = defer(() => {
    const stored = readStored();
    const requests: Record<string, Observable<unknown[]>> = Object.fromEntries(
      SEEDED.map((key) => [
        key,
        this.http.get<unknown[]>(`demo/${key}.json`).pipe(catchError(() => of([] as unknown[]))),
      ]),
    );
    return forkJoin(requests).pipe(
      map((loaded) => {
        const seed = loaded as unknown as Pick<DemoState, SeededCollection>;
        const state = {
          ...seed,
          ...Object.fromEntries(SEEDED.filter((k) => stored?.[k]).map((k) => [k, stored![k]])),
          credentials: stored?.credentials ?? [],
          examAttempts: stored?.examAttempts ?? [],
          messages: stored?.messages ?? [],
        } as DemoState;
        if (stored) {
          const added = mergeNewSeed(
            state as unknown as Record<string, unknown[]>,
            seed as unknown as Record<string, unknown[]>,
          );
          this.state = state;
          if (Object.keys(added).length) this.save();
        }
        return (this.state = state);
      }),
    );
  }).pipe(shareReplay(1));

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

  // Lance `work` sur l'état chargé, si quelqu'un est connecté.
  private withUser<T>(work: (state: DemoState, me: User) => Observable<T>): Observable<T> {
    const me = this.auth.user();
    if (!me) return this.fail(401, NOT_LOGGED_IN);
    return this.state$.pipe(
      delay(LATENCY),
      switchMap((state) => work(state, me)),
    );
  }

  private levelsOf(state: DemoState, userId: string): Record<string, number> {
    const levels: Record<string, number> = {};
    for (const m of state.mastery) if (m.userId === userId) levels[m.conceptId] = m.level;
    return levels;
  }
  private enrolled(state: DemoState, userId: string, courseId: string) {
    return state.enrollments.some((e) => e.userId === userId && e.courseId === courseId);
  }
  private conceptsOf(state: DemoState, courseId: string) {
    return state.concepts.filter((c) => c.courseId === courseId);
  }
  private ref(course: Course) {
    return { id: course.id, title: course.title, code: course.code };
  }

  // Les mêmes vérifications que CourseAccessPolicy (backend), avec les règles de shared/.
  private seeOrFail(me: User, course: Course | undefined): Observable<never> | null {
    return canSeeCourse(me, course) ? null : this.fail(404, 'Cours introuvable.');
  }
  private studyOrFail(state: DemoState, me: User, course: Course | undefined) {
    const hidden = this.seeOrFail(me, course);
    if (hidden || !course) return hidden ?? this.fail(404, 'Cours introuvable.');
    return canStudyCourse(me, course, this.enrolled(state, me.id, course.id))
      ? null
      : this.fail(403, 'Inscris-toi à ce cours pour accéder à ses quiz et à ta progression.');
  }
  private editOrFail(me: User, course: Course | undefined) {
    const hidden = this.seeOrFail(me, course);
    if (hidden || !course) return hidden ?? this.fail(404, 'Cours introuvable.');
    return isCourseEditor(me, course)
      ? null
      : this.fail(403, 'Seul l’enseignant responsable de ce cours peut le modifier.');
  }
  private courseOfConcept(state: DemoState, conceptId: string) {
    const concept = state.concepts.find((c) => c.id === conceptId);
    const course = concept && state.courses.find((c) => c.id === concept.courseId);
    return { concept, course };
  }

  // ---- connexion -------------------------------------------------------------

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

  // ---- cours, chapitres, leçons ----------------------------------------------

  courses(): Observable<{ courses: CourseSummary[] }> {
    return this.withUser((state, me) =>
      of({
        courses: state.courses
          .filter((c) => canSeeCourse(me, c))
          .map((c) => ({
            ...c,
            ownerName: state.users.find((u) => u.id === c.ownerId)?.name ?? 'Enseignant',
            chapterCount: this.conceptsOf(state, c.id).length,
            enrolled: this.enrolled(state, me.id, c.id),
            canEdit: isCourseEditor(me, c),
          })),
      }),
    );
  }

  course(courseId: string): Observable<CourseDetail> {
    return this.withUser((state, me) => {
      const course = state.courses.find((c) => c.id === courseId);
      const hidden = this.seeOrFail(me, course);
      if (hidden || !course) return hidden ?? this.fail(404, 'Cours introuvable.');
      return of(this.detail(state, me, course));
    });
  }

  private detail(state: DemoState, me: User, course: Course): CourseDetail {
    const enrolled = this.enrolled(state, me.id, course.id);
    return {
      course: {
        ...course,
        ownerName: state.users.find((u) => u.id === course.ownerId)?.name ?? 'Enseignant',
      },
      concepts: this.conceptsOf(state, course.id).map((c) => ({
        ...c,
        questionCount: state.questions.filter((q) => q.conceptId === c.id).length,
        hasLesson: state.lessons.some((l) => l.conceptId === c.id),
      })),
      enrolled,
      canStudy: canStudyCourse(me, course, enrolled),
      canEdit: isCourseEditor(me, course),
    };
  }

  enroll(courseId: string): Observable<CourseDetail> {
    return this.withUser((state, me) => {
      const course = state.courses.find((c) => c.id === courseId);
      const hidden = this.seeOrFail(me, course);
      if (hidden || !course) return hidden ?? this.fail(404, 'Cours introuvable.');
      if (!course.published) return this.fail(400, 'Ce cours n’est pas encore publié.');
      if (!this.enrolled(state, me.id, course.id)) {
        state.enrollments.push({ userId: me.id, courseId: course.id });
        this.save();
      }
      return of(this.detail(state, me, course));
    });
  }

  createCourse(input: CourseInput): Observable<{ course: Course }> {
    return this.withUser((state, me) => {
      if (me.role !== 'teacher' && me.role !== 'admin') {
        return this.fail(403, 'Seuls les enseignants peuvent créer un cours.');
      }
      const { value, errors } = validateCourse(input);
      if (hasErrors(errors)) return this.invalid(errors);
      if (state.courses.some((c) => c.code === value.code)) {
        return this.fail(409, `Le code ${value.code} est déjà utilisé.`);
      }
      const course: Course = { id: newId('c'), ...value, ownerId: me.id };
      state.courses.push(course);
      this.save();
      return of({ course: { ...course } });
    });
  }

  updateCourse(courseId: string, input: CourseInput): Observable<{ course: Course }> {
    return this.withUser((state, me) => {
      const course = state.courses.find((c) => c.id === courseId);
      const denied = this.editOrFail(me, course);
      if (denied || !course) return denied ?? this.fail(404, 'Cours introuvable.');
      const { value, errors } = validateCourse(input);
      if (hasErrors(errors)) return this.invalid(errors);
      if (state.courses.some((c) => c.code === value.code && c.id !== course.id)) {
        return this.fail(409, `Le code ${value.code} est déjà utilisé.`);
      }
      Object.assign(course, value);
      this.save();
      return of({ course: { ...course } });
    });
  }

  createConcept(courseId: string, input: ConceptInput): Observable<{ concept: Concept }> {
    return this.withUser((state, me) => {
      const course = state.courses.find((c) => c.id === courseId);
      const denied = this.editOrFail(me, course);
      if (denied || !course) return denied ?? this.fail(404, 'Cours introuvable.');
      const siblings = this.conceptsOf(state, course.id).map((c) => c.id);
      const { value, errors } = validateConcept(input, siblings);
      if (hasErrors(errors)) return this.invalid(errors);
      const concept: Concept = { id: newId('k'), ...value, courseId: course.id };
      state.concepts.push(concept);
      this.save();
      return of({ concept: { ...concept } });
    });
  }

  updateConcept(conceptId: string, input: ConceptInput): Observable<{ concept: Concept }> {
    return this.withUser((state, me) => {
      const { concept, course } = this.courseOfConcept(state, conceptId);
      if (!concept) return this.fail(404, 'Chapitre introuvable.');
      const denied = this.editOrFail(me, course);
      if (denied) return denied;
      const others = this.conceptsOf(state, concept.courseId).filter((c) => c.id !== concept.id);
      const { value, errors } = validateConcept(
        input,
        others.map((c) => c.id),
      );
      if (!errors['prerequisites'] && createsCycle(concept.id, value.prerequisites, others)) {
        errors['prerequisites'] =
          'Ces prérequis créeraient une boucle (A demande B qui demande A).';
      }
      if (hasErrors(errors)) return this.invalid(errors);
      Object.assign(concept, value);
      this.save();
      return of({ concept: { ...concept } });
    });
  }

  lesson(conceptId: string): Observable<LessonResponse> {
    return this.withUser((state, me) => {
      const { concept, course } = this.courseOfConcept(state, conceptId);
      if (!concept) return this.fail(404, 'Chapitre introuvable.');
      const hidden = this.seeOrFail(me, course);
      if (hidden || !course) return hidden ?? this.fail(404, 'Cours introuvable.');
      const lesson = state.lessons.find((l) => l.conceptId === concept.id) ?? null;
      return of({
        concept: { ...concept },
        course: this.ref(course),
        lesson: lesson ? structuredClone(lesson) : null,
        canEdit: isCourseEditor(me, course),
        canStudy: canStudyCourse(me, course, this.enrolled(state, me.id, course.id)),
      });
    });
  }

  saveLesson(conceptId: string, input: Lesson): Observable<{ lesson: Lesson }> {
    return this.withUser((state, me) => {
      const { concept, course } = this.courseOfConcept(state, conceptId);
      if (!concept) return this.fail(404, 'Chapitre introuvable.');
      const denied = this.editOrFail(me, course);
      if (denied) return denied;
      const { value, errors } = validateLesson(input);
      if (hasErrors(errors)) return this.invalid(errors);
      const saved: StoredLesson = { ...value, conceptId: concept.id, updatedAt: now() };
      const i = state.lessons.findIndex((l) => l.conceptId === concept.id);
      if (i >= 0) state.lessons[i] = saved;
      else state.lessons.push(saved);
      this.save();
      return of({ lesson: structuredClone(saved) });
    });
  }

  // ---- progression de l'étudiant ---------------------------------------------

  mastery(courseId: string): Observable<MasteryResponse> {
    return this.withUser((state, me) => {
      const course = state.courses.find((c) => c.id === courseId);
      const denied = this.studyOrFail(state, me, course);
      if (denied || !course) return denied ?? this.fail(404, 'Cours introuvable.');
      const dash = buildDashboard(this.conceptsOf(state, course.id), this.levelsOf(state, me.id));
      return of({ course: this.ref(course), ...dash });
    });
  }

  path(courseId: string): Observable<{ steps: PathStep[] }> {
    return this.withUser((state, me) => {
      const course = state.courses.find((c) => c.id === courseId);
      const denied = this.studyOrFail(state, me, course);
      if (denied || !course) return denied ?? this.fail(404, 'Cours introuvable.');
      return of({
        steps: buildPath(this.conceptsOf(state, course.id), this.levelsOf(state, me.id)),
      });
    });
  }

  quiz(conceptId: string): Observable<QuizResponse> {
    return this.withUser((state, me) => {
      const { concept, course } = this.courseOfConcept(state, conceptId);
      if (!concept) return this.fail(404, 'Chapitre introuvable.');
      const denied = this.studyOrFail(state, me, course);
      if (denied || !course) return denied ?? this.fail(404, 'Cours introuvable.');
      const questions = state.questions
        .filter((q) => q.conceptId === concept.id)
        .sort((a, b) => (a.difficulty ?? 1) - (b.difficulty ?? 1))
        // Chaque type de question sait ce qu'il peut montrer (jamais la réponse).
        .map(
          (q) =>
            typeOf(q)!.toPublic({
              ...q,
              difficulty: q.difficulty ?? 1,
              hints: q.hints ?? [],
            }) as QuizQuestion,
        );
      return of({
        concept: { ...concept },
        course: this.ref(course),
        questions,
        level: this.levelsOf(state, me.id)[concept.id] ?? null,
      });
    });
  }

  answer(questionId: string, response: QuizAnswer): Observable<AnswerResponse> {
    return this.withUser((state, me) => {
      const question = state.questions.find((q) => q.id === questionId);
      if (!question) return this.fail(404, 'Question inconnue.');
      const { course } = this.courseOfConcept(state, question.conceptId);
      const denied = this.studyOrFail(state, me, course);
      if (denied) return denied;
      const type = typeOf(question)!;
      const problem = type.checkResponse(question, response);
      if (problem) return this.fail(400, problem);
      const { score, answer } = type.grade(question, response);
      const key = answer as AnswerKey;
      const before = this.levelsOf(state, me.id)[question.conceptId];
      const after = nextLevel(before, score, question.difficulty ?? 1);
      const row = state.mastery.find(
        (m) => m.userId === me.id && m.conceptId === question.conceptId,
      );
      if (row) row.level = after;
      else state.mastery.push({ userId: me.id, conceptId: question.conceptId, level: after });
      this.save();
      return of({
        isCorrect: score === 1,
        score,
        answer: key,
        correctIndex: key.correctIndex,
        explanation: question.explanation,
        mastery: { before: before ?? 0, after, status: statusOf(after) },
      });
    });
  }

  // ---- profil et contact -----------------------------------------------------

  // PATCH /api/users/me : le nom et les préférences, jamais l'e-mail ni le rôle.
  updateProfile(changes: ProfileUpdate): Observable<{ user: User }> {
    const { value, errors } = validateProfile(changes);
    if (hasErrors(errors)) return this.invalid(errors);
    if (value.name === undefined && value.preferences === undefined) {
      return this.fail(400, 'Rien à modifier : envoie un nom ou des préférences.');
    }
    return this.withUser((state, me) => {
      const user = state.users.find((u) => u.id === me.id);
      if (!user) return this.fail(401, NOT_LOGGED_IN);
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
    });
  }

  // « Mot de passe oublié » : il faut envoyer un e-mail, donc le serveur (503).
  forgotPassword(): Observable<{ ok: boolean; message: string }> {
    return this.fail(503, SERVER_ONLY);
  }

  resetPassword(): Observable<{ ok: boolean; message: string }> {
    return this.fail(503, SERVER_ONLY);
  }

  // La messagerie relie de vraies personnes : seulement avec le serveur (503).
  inbox(): Observable<{ threads: InboxThread[]; unread: number }> {
    return this.fail(503, SERVER_ONLY);
  }
  inboxUnread(): Observable<{ unread: number }> {
    return this.fail(503, SERVER_ONLY);
  }
  inboxPrepare(): Observable<InboxPrepare> {
    return this.fail(503, SERVER_ONLY);
  }
  inboxThread(): Observable<{ thread: InboxThread; messages: DirectMessage[] }> {
    return this.fail(503, SERVER_ONLY);
  }
  inboxStart(): Observable<{ threadId: string; message: DirectMessage }> {
    return this.fail(503, SERVER_ONLY);
  }
  inboxReply(): Observable<{ threadId: string; message: DirectMessage }> {
    return this.fail(503, SERVER_ONLY);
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
          userId: this.auth.user()?.id ?? null,
          createdAt: now(),
        };
        state.messages.push(saved);
        this.save();
        return { ok: true, id: saved.id };
      }),
    );
  }

  // ---- espace enseignant -----------------------------------------------------

  heatmap(courseId: string): Observable<Heatmap> {
    return this.withUser((state, me) => {
      const course = state.courses.find((c) => c.id === courseId);
      const denied = this.editOrFail(me, course);
      if (denied || !course) return denied ?? this.fail(404, 'Cours introuvable.');
      const students = state.enrollments
        .filter((e) => e.courseId === course.id)
        .map((e) => state.users.find((u) => u.id === e.userId))
        .filter((u): u is User => !!u && u.role === 'student')
        .map((s) => ({ id: s.id, name: s.name, levels: this.levelsOf(state, s.id) }));
      return of({
        course: this.ref(course),
        ...buildHeatmap(this.conceptsOf(state, course.id), students),
      });
    });
  }

  // GET /api/teacher/questions?conceptId=… (avec les réponses : réservé à l'éditeur du cours)
  teacherQuestions(conceptId: string): Observable<{ questions: TeacherQuestion[] }> {
    return this.withUser((state, me) => {
      const { concept, course } = this.courseOfConcept(state, conceptId);
      if (!concept) return this.fail(404, 'Chapitre introuvable.');
      const denied = this.editOrFail(me, course);
      if (denied) return denied;
      return of({
        questions: structuredClone(state.questions.filter((q) => q.conceptId === concept.id)),
      });
    });
  }

  createQuestion(input: QuestionInput): Observable<{ question: TeacherQuestion }> {
    return this.withUser((state, me) => {
      const checked = this.checkQuestion(state, me, input);
      if (checked instanceof Observable) return checked;
      const question = { ...checked, id: newId(`q-${checked.conceptId}`), createdBy: me.id };
      state.questions.push(question);
      this.save();
      return of({ question: structuredClone(question) });
    });
  }

  updateQuestion(id: string, input: QuestionInput): Observable<{ question: TeacherQuestion }> {
    return this.withUser((state, me) => {
      const question = state.questions.find((q) => q.id === id);
      if (!question) return this.fail(404, 'Question inconnue.');
      const denied = this.editOrFail(me, this.courseOfConcept(state, question.conceptId).course);
      if (denied) return denied;
      const checked = this.checkQuestion(state, me, input);
      if (checked instanceof Observable) return checked;
      // On remplace les champs du type (une question peut changer de type).
      for (const key of Object.keys(question)) {
        if (!['id', 'createdBy'].includes(key))
          delete (question as unknown as Record<string, unknown>)[key];
      }
      Object.assign(question, checked, { updatedAt: now() });
      this.save();
      return of({ question: structuredClone(question) });
    });
  }

  // La question doit viser un chapitre d'un cours que l'utilisateur peut modifier.
  private checkQuestion(
    state: DemoState,
    me: User,
    input: QuestionInput,
  ): TeacherQuestion | Observable<never> {
    const { concept, course } = this.courseOfConcept(state, input.conceptId);
    let allowed: string[] = [];
    if (concept) {
      const denied = this.editOrFail(me, course);
      if (denied) return denied;
      allowed = this.conceptsOf(state, concept.courseId).map((c) => c.id);
    }
    const { value, errors } = validateQuestion(
      input as unknown as Record<string, unknown>,
      allowed,
    );
    if (hasErrors(errors)) return this.invalid(errors);
    return value as unknown as TeacherQuestion;
  }

  // ---- Examens blancs : module chargé à la demande (core/demo-exams.ts) -----------------

  private examHost(state: DemoState, me: User): ExamHost {
    return {
      state,
      me,
      fail: (status, error) => this.fail(status, error),
      seeOrFail: (course) => this.seeOrFail(me, course),
      studyOrFail: (course) => this.studyOrFail(state, me, course),
      isEnrolled: (courseId) => this.enrolled(state, me.id, courseId),
      ref: (course) => this.ref(course),
      newId,
      save: () => this.save(),
    };
  }

  private withExams<T>(
    work: (m: typeof import('./demo-exams'), host: ExamHost) => Observable<T>,
  ): Observable<T> {
    return this.withUser((state, me) =>
      from(import('./demo-exams')).pipe(switchMap((m) => work(m, this.examHost(state, me)))),
    );
  }

  exams(courseId: string): Observable<{ exams: ExamSummary[] }> {
    return this.withExams((m, host) => m.listExams(host, courseId));
  }

  exam(examId: string): Observable<ExamResponse> {
    return this.withExams((m, host) => m.getExam(host, examId));
  }

  submitExam(
    examId: string,
    responses: Record<string, QuizAnswer>,
    startedAt: string,
  ): Observable<ExamResult> {
    return this.withExams((m, host) => m.submitExam(host, examId, responses, startedAt));
  }

  // ---- IA : indisponible en mode démo -----------------------------------------

  aiStatus(): Observable<{ enabled: boolean }> {
    return of({ enabled: false });
  }
  explain(): Observable<{ reply: string; score: number }> {
    return this.fail(503, AI_DISABLED);
  }
  feedback(): Observable<AiFeedback> {
    return this.fail(503, AI_DISABLED);
  }
  insights(): Observable<AiInsights> {
    return this.fail(503, AI_DISABLED);
  }
  generate(): Observable<GenerateResponse> {
    return this.fail(503, AI_DISABLED);
  }
  assistantConversation(): Observable<{ messages: AssistantMessage[] }> {
    return of({ messages: [] });
  }
  assistantMessage(): Observable<AssistantReply> {
    return this.fail(503, AI_DISABLED);
  }
  assistantStream(): Observable<AssistantEvent> {
    return this.fail(503, AI_DISABLED);
  }
  assistantFeedback(): Observable<{ rating: AssistantRating }> {
    return this.fail(503, AI_DISABLED);
  }
  assistantClear(): Observable<{ deleted: boolean }> {
    return of({ deleted: false });
  }
  studentQuestions(): Observable<StudentQuestions> {
    return of({ total: 0, perChapter: {}, questions: [] });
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
