import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, throwError } from 'rxjs';
import { AuthService } from './auth';
import {
  AiFeedback,
  AiInsights,
  AnswerResponse,
  AssistantContext,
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
  ExamResponse,
  ExamResult,
  ExamSummary,
  GenerateRequest,
  GenerateResponse,
  Heatmap,
  DirectMessage,
  InboxPrepare,
  InboxThread,
  Lesson,
  LessonResponse,
  MasteryResponse,
  PathStep,
  ProfileUpdate,
  QuestionInput,
  QuizAnswer,
  QuizResponse,
  RegistrationInput,
  StudentQuestions,
  TeacherQuestion,
  User,
} from './models';
import { environment } from '../../environments/environment';

// L'adresse où écoute le backend Express (voir backend/src/server.js).
// Vide en production = mode démo (voir demo-api.ts et app.config.ts).
export const API_URL = environment.apiUrl;
export const DEMO_MODE = !environment.apiUrl;

// Intercepteur = du code exécuté sur chaque requête HTTP qui sort d'Angular.
// Il ajoute le jeton de session signé (« Authorization: Bearer … »), que le backend vérifie
// dans requireUser(). Si le serveur répond 401 à une requête qui portait un jeton, c'est que
// la session a expiré : on déconnecte et on renvoie vers la page de connexion.
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token();
  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(request).pipe(
    catchError((err: unknown) => {
      if (token && err instanceof HttpErrorResponse && err.status === 401) {
        auth.logout();
        void router.navigate(['/login']);
      }
      return throwError(() => err);
    }),
  );
};

// Une méthode par route du backend. Les composants appellent ces méthodes au lieu de HttpClient.
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  login(email: string, password: string) {
    return this.http.post<AuthSession>(`${API_URL}/auth/login`, { email, password });
  }

  register(account: RegistrationInput) {
    return this.http.post<AuthSession>(`${API_URL}/auth/register`, account);
  }

  // « Mot de passe oublié » : le serveur répond toujours la même chose (voir la page).
  forgotPassword(email: string) {
    return this.http.post<{ ok: boolean; message: string }>(`${API_URL}/auth/forgot-password`, {
      email,
    });
  }

  resetPassword(token: string, password: string) {
    return this.http.post<{ ok: boolean; message: string }>(`${API_URL}/auth/reset-password`, {
      token,
      password,
    });
  }

  // ---- cours, chapitres, leçons --------------------------------------------
  courses() {
    return this.http.get<{ courses: CourseSummary[] }>(`${API_URL}/courses`);
  }

  course(courseId: string) {
    return this.http.get<CourseDetail>(`${API_URL}/courses/${encodeURIComponent(courseId)}`);
  }

  enroll(courseId: string) {
    return this.http.post<CourseDetail>(
      `${API_URL}/courses/${encodeURIComponent(courseId)}/enroll`,
      {},
    );
  }

  createCourse(course: CourseInput) {
    return this.http.post<{ course: Course }>(`${API_URL}/courses`, course);
  }

  updateCourse(courseId: string, course: CourseInput) {
    return this.http.put<{ course: Course }>(
      `${API_URL}/courses/${encodeURIComponent(courseId)}`,
      course,
    );
  }

  createConcept(courseId: string, concept: ConceptInput) {
    return this.http.post<{ concept: Concept }>(
      `${API_URL}/courses/${encodeURIComponent(courseId)}/concepts`,
      concept,
    );
  }

  updateConcept(conceptId: string, concept: ConceptInput) {
    return this.http.put<{ concept: Concept }>(
      `${API_URL}/concepts/${encodeURIComponent(conceptId)}`,
      concept,
    );
  }

  lesson(conceptId: string) {
    return this.http.get<LessonResponse>(
      `${API_URL}/concepts/${encodeURIComponent(conceptId)}/lesson`,
    );
  }

  saveLesson(conceptId: string, lesson: Lesson) {
    return this.http.put<{ lesson: Lesson }>(
      `${API_URL}/concepts/${encodeURIComponent(conceptId)}/lesson`,
      lesson,
    );
  }

  // ---- progression de l'étudiant dans un cours -----------------------------
  mastery(courseId: string) {
    return this.http.get<MasteryResponse>(`${API_URL}/mastery/me`, { params: { courseId } });
  }

  path(courseId: string) {
    return this.http.get<{ steps: PathStep[] }>(`${API_URL}/path/me`, { params: { courseId } });
  }

  quiz(conceptId: string) {
    return this.http.get<QuizResponse>(`${API_URL}/quiz/${encodeURIComponent(conceptId)}`);
  }

  answer(questionId: string, response: QuizAnswer) {
    return this.http.post<AnswerResponse>(`${API_URL}/quiz/answer`, { questionId, response });
  }

  // ---- mise à jour : le profil de l'utilisateur connecté -------------------
  updateProfile(changes: ProfileUpdate) {
    return this.http.patch<{ user: User }>(`${API_URL}/users/me`, changes);
  }

  // ---- création : un message du formulaire de contact ----------------------
  sendContact(message: ContactInput) {
    return this.http.post<{ ok: boolean; id: string }>(`${API_URL}/contact`, message);
  }

  // ---- messagerie ------------------------------------------------------------
  inbox() {
    return this.http.get<{ threads: InboxThread[]; unread: number }>(`${API_URL}/inbox`);
  }

  inboxUnread() {
    return this.http.get<{ unread: number }>(`${API_URL}/inbox/unread`);
  }

  // Avant d'écrire : à qui, pour quel cours, et le fil existant s'il y en a un.
  inboxPrepare(to: string, courseId: string | null) {
    const params: Record<string, string> = { to };
    if (courseId) params['courseId'] = courseId;
    return this.http.get<InboxPrepare>(`${API_URL}/inbox/new`, { params });
  }

  inboxThread(threadId: string) {
    return this.http.get<{ thread: InboxThread; messages: DirectMessage[] }>(
      `${API_URL}/inbox/${encodeURIComponent(threadId)}`,
    );
  }

  inboxStart(recipientId: string, courseId: string | null, text: string) {
    return this.http.post<{ threadId: string; message: DirectMessage }>(`${API_URL}/inbox`, {
      recipientId,
      courseId,
      text,
    });
  }

  inboxReply(threadId: string, text: string) {
    return this.http.post<{ threadId: string; message: DirectMessage }>(
      `${API_URL}/inbox/${encodeURIComponent(threadId)}`,
      { text },
    );
  }

  // ---- espace enseignant ----------------------------------------------------
  heatmap(courseId: string) {
    return this.http.get<Heatmap>(`${API_URL}/teacher/heatmap`, { params: { courseId } });
  }

  teacherQuestions(conceptId: string) {
    return this.http.get<{ questions: TeacherQuestion[] }>(`${API_URL}/teacher/questions`, {
      params: { conceptId },
    });
  }

  createQuestion(question: QuestionInput) {
    return this.http.post<{ question: TeacherQuestion }>(`${API_URL}/teacher/questions`, question);
  }

  updateQuestion(id: string, question: QuestionInput) {
    return this.http.put<{ question: TeacherQuestion }>(
      `${API_URL}/teacher/questions/${encodeURIComponent(id)}`,
      question,
    );
  }

  // ---- IA (Groq, côté serveur) ------------------------------------------------------
  aiStatus() {
    return this.http.get<{ enabled: boolean }>(`${API_URL}/ai/status`);
  }

  explain(questionId: string, response: QuizAnswer) {
    return this.http.post<{ reply: string; score: number }>(`${API_URL}/ai/explain`, {
      questionId,
      response,
    });
  }

  feedback(courseId: string) {
    return this.http.post<AiFeedback>(`${API_URL}/ai/feedback`, { courseId });
  }

  insights(courseId: string) {
    return this.http.post<AiInsights>(`${API_URL}/ai/insights`, { courseId });
  }

  generate(request: GenerateRequest) {
    return this.http.post<GenerateResponse>(`${API_URL}/ai/generate`, request);
  }

  // ---- examens blancs ------------------------------------------------------
  exams(courseId: string) {
    return this.http.get<{ exams: ExamSummary[] }>(`${API_URL}/exams`, { params: { courseId } });
  }

  exam(examId: string) {
    return this.http.get<ExamResponse>(`${API_URL}/exams/${encodeURIComponent(examId)}`);
  }

  submitExam(examId: string, responses: Record<string, QuizAnswer>, startedAt: string) {
    return this.http.post<ExamResult>(`${API_URL}/exams/${encodeURIComponent(examId)}/submit`, {
      responses,
      startedAt,
    });
  }

  // ---- l'assistant (agent avec outils, une conversation par chapitre) ------
  assistantConversation(context: AssistantContext) {
    return this.http.get<{ messages: AssistantMessage[] }>(`${API_URL}/assistant/conversation`, {
      params: contextParams(context),
    });
  }

  assistantMessage(context: AssistantContext, message: string) {
    return this.http.post<AssistantReply>(`${API_URL}/assistant/message`, { ...context, message });
  }

  // La réponse EN DIRECT (POST /api/assistant/stream) : statut, texte morceau par morceau, puis
  // la réponse complète. HttpClient ne lit pas un flux au fil de l'eau : fetch le fait.
  // Une erreur HTTP (400, 403, 429…) arrive comme une erreur d'HttpClient (même errorMessage).
  assistantStream(context: AssistantContext, message: string): Observable<AssistantEvent> {
    return new Observable<AssistantEvent>((observer) => {
      const abort = new AbortController();
      const token = this.auth.token();
      (async () => {
        const res = await fetch(`${API_URL}/assistant/stream`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ ...context, message }),
          signal: abort.signal,
        });
        if (!res.ok || !res.body) {
          // fetch ne passe pas par l'intercepteur : même règle que lui pour une session expirée.
          if (res.status === 401 && token) {
            this.auth.logout();
            void this.router.navigate(['/login']);
          }
          const error = await res.json().catch(() => ({}));
          throw { status: res.status, error };
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let at: number;
          while ((at = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, at).trim();
            buffer = buffer.slice(at + 1);
            if (line) observer.next(JSON.parse(line) as AssistantEvent);
          }
        }
        observer.complete();
      })().catch((err: unknown) => {
        if (abort.signal.aborted) return;
        observer.error(err instanceof TypeError ? { status: 0 } : err);
      });
      return () => abort.abort();
    });
  }

  assistantFeedback(context: AssistantContext, messageId: string, rating: AssistantRating) {
    return this.http.post<{ rating: AssistantRating }>(`${API_URL}/assistant/feedback`, {
      ...contextParams(context),
      messageId,
      rating,
    });
  }

  assistantClear(context: AssistantContext) {
    return this.http.delete<{ deleted: boolean }>(`${API_URL}/assistant/conversation`, {
      params: contextParams(context),
    });
  }

  studentQuestions(courseId: string) {
    return this.http.get<StudentQuestions>(`${API_URL}/assistant/student-questions`, {
      params: { courseId },
    });
  }
}

// Le fil de conversation est désigné par le chapitre, sinon par le cours.
function contextParams(context: AssistantContext): Record<string, string> {
  if (context.conceptId) return { conceptId: context.conceptId };
  return context.courseId ? { courseId: context.courseId } : {};
}

// Le « contrat » de l'API : la liste des méthodes publiques d'ApiService avec leurs types.
// DemoApi doit le respecter (implements ApiContract) : si on ajoute une méthode ici et qu'on
// oublie de l'écrire dans DemoApi, la compilation échoue. Le mode démo ne peut pas être oublié.
export type ApiContract = { [K in keyof ApiService]: ApiService[K] };

// La forme d'une erreur renvoyée par le backend (ou par DemoApi) : { error, fields? }.
interface ApiError {
  status?: number;
  error?: { error?: string; fields?: Record<string, string>; code?: string };
  cause?: unknown;
}

// rxResource emballe parfois l'erreur d'origine dans une Error (propriété `cause`) : on la déballe.
function unwrap(err: unknown): ApiError {
  const e = err as ApiError | undefined;
  return e?.cause && typeof e.cause === 'object' ? (e.cause as ApiError) : (e ?? {});
}

// Transforme une erreur HTTP en phrase affichable dans la page.
export function errorMessage(err: unknown): string {
  const e = unwrap(err);
  if (e.status === 0) {
    return environment.production
      ? 'Le serveur est injoignable. Vérifie ta connexion, puis réessaie dans un instant.'
      : 'Le serveur est injoignable. Lance-le avec « npm run dev » dans le dossier backend.';
  }
  return e.error?.error || 'Une erreur est survenue. Réessaie.';
}

// Le code d'une erreur précise, quand le serveur en donne un (ex. 'expired' pour un lien
// « mot de passe oublié » trop vieux), sinon ''.
export function errorCode(err: unknown): string {
  return unwrap(err).error?.code ?? '';
}

// Les erreurs champ par champ renvoyées par la validation du serveur (400), par exemple
// { email: 'Saisis une adresse e-mail valide.' }. Le formulaire les affiche sous chaque champ.
export function fieldErrors(err: unknown): Record<string, string> {
  return unwrap(err).error?.fields ?? {};
}
