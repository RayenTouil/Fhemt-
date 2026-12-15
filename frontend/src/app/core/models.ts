// La forme des données échangées avec le backend (voir backend/src/routes).
// Des interfaces TypeScript : elles décrivent seulement des objets, elles ne produisent aucun code.

export type Role = 'student' | 'teacher' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  preferences?: UserPreferences; // absent tant que l'utilisateur n'a rien enregistré
}

// POST /api/auth/login et /api/auth/register : l'utilisateur et son jeton de session signé.
export interface AuthSession {
  user: User;
  token: string;
}

// POST /api/auth/register : un nouveau compte (toujours étudiant, décidé par le serveur).
export interface RegistrationInput {
  email: string;
  name: string;
  password: string;
}

// Les préférences modifiables dans la page Profil.
export interface UserPreferences {
  uiMode: 'classique' | 'fiche'; // l'habillage du site
  reduceMotion: boolean; // couper les animations
}

// PATCH /api/users/me : on n'envoie que ce qui change.
export interface ProfileUpdate {
  name?: string;
  preferences?: Partial<UserPreferences>;
}

// POST /api/contact
export interface ContactInput {
  name: string;
  email: string;
  subject: string;
  message: string;
}

// ---- Cours ------------------------------------------------------------------------
export interface Course {
  id: string;
  code: string;
  title: string;
  description: string;
  ownerId: string;
  published: boolean;
}

// GET /api/courses : une ligne du catalogue.
export interface CourseSummary extends Course {
  ownerName: string;
  chapterCount: number;
  enrolled: boolean;
  canEdit: boolean;
}

export interface CourseInput {
  title: string;
  code: string;
  description: string;
  published: boolean;
}

// Un chapitre du cours (« chapter »), avec ses prérequis dans le même cours.
export interface Chapter {
  id: string;
  courseId: string;
  title: string;
  short: string;
  summary: string;
  prerequisites: string[];
  questionCount?: number;
  hasLesson?: boolean;
}

export interface ChapterInput {
  title: string;
  short: string;
  summary: string;
  prerequisites: string[];
}

// GET /api/courses/:id
export interface CourseDetail {
  course: Course & { ownerName: string };
  chapters: Chapter[];
  enrolled: boolean;
  canStudy: boolean;
  canEdit: boolean;
}

export type CourseRef = Pick<Course, 'id' | 'title' | 'code'>;

// ---- Leçons -----------------------------------------------------------------------
export interface Lesson {
  intro: string;
  sections: { heading: string; body: string }[];
  formulas: { label: string; expression: string; note: string }[];
  example: { statement: string; steps: string[]; result: string } | null;
}

// GET /api/chapters/:id/lesson
export interface LessonResponse {
  chapter: Chapter;
  course: CourseRef;
  lesson: (Lesson & { updatedAt?: string }) | null;
  canEdit: boolean;
  canStudy: boolean;
}

// ---- Questions et exercices -------------------------------------------------------
export type QuestionType =
  'single-choice' | 'multiple-answer' | 'numeric' | 'ordering' | 'multi-part';
export type Difficulty = 1 | 2 | 3;

// Les champs propres à chaque type (une question n'a que ceux de son type).
export interface QuestionFields {
  type: QuestionType;
  text: string;
  choices?: string[];
  correctIndex?: number; // choix unique
  correctIndexes?: number[]; // plusieurs réponses
  answer?: number; // numérique
  tolerance?: number;
  unit?: string;
  items?: string[]; // remise en ordre (dans le BON ordre côté enseignant)
  parts?: QuestionFields[]; // exercice en plusieurs étapes
}

// Une question telle que l'enseignant la crée ou la modifie (avec la réponse).
export interface QuestionInput extends QuestionFields {
  chapterId: string;
  difficulty: Difficulty;
  hints: string[];
  explanation: string;
}

// Une question complète, vue par l'enseignant (GET /api/teacher/questions).
export interface TeacherQuestion extends QuestionInput {
  id: string;
  createdBy?: string;
  updatedAt?: string;
}

// Ce que voit l'étudiant avant de répondre : jamais la réponse.
export interface PublicPart {
  type: QuestionType;
  text: string;
  choices?: string[];
  unit?: string;
  items?: string[]; // mélangées
}
export interface QuizQuestion extends PublicPart {
  id: string;
  difficulty: Difficulty;
  hints: string[];
  parts?: PublicPart[];
}

// La réponse de l'étudiant, selon le type.
export interface QuizAnswer {
  choiceIndex?: number;
  choiceIndexes?: number[];
  value?: number;
  order?: number[]; // positions affichées, dans l'ordre choisi
  parts?: QuizAnswer[];
}

// La bonne réponse, renvoyée après la correction.
export interface AnswerKey {
  correctIndex?: number;
  correctIndexes?: number[];
  answer?: number;
  unit?: string;
  items?: string[];
  parts?: (AnswerKey & { score: number })[];
}

export type MasteryStatus = 'mastered' | 'in-progress' | 'weak' | 'not-assessed';

export interface ChapterMastery {
  id: string;
  title: string;
  short: string;
  summary: string;
  prerequisites: string[];
  level: number | null; // null = jamais évalué
  status: MasteryStatus;
}

export interface MasteryResponse {
  course: CourseRef;
  chapters: ChapterMastery[];
  overall: number;
  counts: { mastered: number; inProgress: number; weak: number; notAssessed: number };
  thresholds: { mastered: number; inProgress: number };
}

export interface PathStep {
  chapterId: string;
  title: string;
  level: number | null;
  reason: string;
  kind: 'prerequisite' | 'diagnostic' | 'practice';
}

export interface QuizResponse {
  chapter: Chapter;
  course: CourseRef;
  questions: QuizQuestion[];
  level: number | null;
}

export interface AnswerResponse {
  isCorrect: boolean;
  score: number; // 0 à 1 (réponse en partie juste)
  answer: AnswerKey;
  correctIndex?: number;
  explanation: string;
  mastery: { before: number; after: number; status: MasteryStatus };
}

export interface Heatmap {
  course: CourseRef;
  chapters: { id: string; title: string; short: string }[];
  students: { id: string; name: string; levels: Record<string, number> }[];
  averages: Record<string, number | null>; // null = personne n'a encore été évalué
  blockingChapter: { id: string; title: string; average: number } | null;
}

// ---- IA ---------------------------------------------------------------------------
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// ---- L'assistant de la plateforme (agent avec outils et mémoire) ---------------------
export type AssistantPlace =
  'lesson' | 'quiz' | 'exam' | 'dashboard' | 'path' | 'course' | 'teacher' | 'editor' | 'other';

// Où se trouve l'utilisateur : détermine le fil de conversation et les données de l'agent.
// questionId : l'exercice affiché pendant un quiz (l'assistant le voit, sans en donner la réponse).
export interface AssistantContext {
  place: AssistantPlace;
  courseId?: string;
  chapterId?: string;
  questionId?: string;
}

// Une source citée par l'assistant : « [1] Chapitre › Section », qui ouvre la leçon à la
// bonne section (route + fragment).
export interface AssistantSource {
  n: number;
  chapterId: string;
  chapter: string;
  heading: string;
  route: string[];
  fragment: string;
}

export type AssistantRating = 'up' | 'down' | null;

// Un bouton proposé par l'agent (il ne modifie rien : il ouvre une page).
export interface AssistantAction {
  kind: string;
  label: string;
  route: string[];
}

export interface AssistantMessage extends ChatMessage {
  id?: string;
  actions?: AssistantAction[];
  sources?: AssistantSource[];
  rating?: AssistantRating;
  at?: string;
  // Pendant le streaming : le texte arrive encore, et ce que fait l'assistant (« Je cherche… »).
  pending?: boolean;
  status?: string;
}

export interface AssistantReply {
  id?: string;
  reply: string;
  actions: AssistantAction[];
  sources: AssistantSource[];
  toolsUsed: string[];
  guard?: 'rewritten' | 'replaced';
}

// POST /api/assistant/stream : le déroulé d'une réponse, en direct.
export type AssistantEvent =
  | { type: 'status'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'reset' }
  | ({ type: 'done' } & AssistantReply)
  | { type: 'error'; status: number; error: string };

// ---- Examens blancs (voir shared/exam-rules.js) --------------------------------------
// GET /api/exams?courseId= : les examens d'un cours, avec mes résultats.
export interface ExamSummary {
  id: string;
  title: string;
  session: string;
  durationMinutes: number;
  documents: string;
  total: number;
  itemCount: number;
  sections: { title: string; points: number }[];
  attempts: number;
  best: number | null;
  last: { score: number; submittedAt: string } | null;
}
// Une question d'examen telle que l'étudiant la voit (jamais la réponse ni d'indice).
export interface ExamQuestion extends PublicPart {
  id: string;
  parts?: PublicPart[];
}
export interface ExamItem {
  id: string;
  points: number;
  chapterId: string;
  question: ExamQuestion;
}
export interface ExamSection {
  title: string;
  context: string;
  points: number;
  items: ExamItem[];
}
export interface PublicExam {
  id: string;
  courseId: string;
  title: string;
  session: string;
  durationMinutes: number;
  documents: string;
  instructions: string;
  total: number;
  sections: ExamSection[];
}
export interface ExamAttemptSummary {
  id: string;
  score: number;
  total: number;
  mention: string;
  submittedAt: string;
  minutes: number | null;
  late: boolean;
}
// GET /api/exams/:id
export interface ExamResponse {
  exam: PublicExam;
  course: CourseRef;
  chapters: { id: string; title: string }[];
  attempts: ExamAttemptSummary[];
}
// POST /api/exams/:id/submit : la copie corrigée.
export interface GradedExamItem {
  id: string;
  chapterId: string;
  points: number;
  earned: number;
  score: number;
  answered: boolean;
  response: QuizAnswer | null;
  answer: AnswerKey;
  explanation: string;
}
export interface ExamResult {
  attemptId: string;
  submittedAt: string;
  minutes: number | null;
  late: boolean;
  score: number;
  total: number;
  mention: string;
  sections: { title: string; earned: number; points: number }[];
  chapters: Record<string, { earned: number; points: number }>;
  items: GradedExamItem[];
  mastery: Record<string, { before: number | null; after: number }>;
}

// GET /api/assistant/student-questions : les questions des étudiants, sans nom.
export interface StudentQuestions {
  total: number;
  perChapter: Record<string, number>;
  // Réponses de l'assistant notées 👎 par les étudiants, par chapitre.
  unhelpful?: Record<string, number>;
  questions: { chapterId: string | null; chapter: string; question: string; at: string }[];
}
export interface AiFeedback {
  summary: string;
  priorities: { chapterId: string; title: string; advice: string }[];
}
export interface AiInsights {
  summary: string;
  actions: { chapterId: string; title: string; action: string }[];
}
export interface GenerateRequest {
  chapterId: string;
  type: QuestionType;
  difficulty: Difficulty;
  count: number;
}
// La vérification d'une réponse numérique générée : le modèle a écrit le calcul, la
// plateforme l'a fait (modelAnswer : ce que le modèle avait répondu, s'il se trompait).
export interface DraftCheck {
  part: string | null;
  expression: string;
  ok: boolean;
  result?: number;
  modelAnswer?: number | null;
  error?: string;
}
export type GeneratedDraft = QuestionInput & { verified?: boolean; checks?: DraftCheck[] };
export interface GenerateResponse {
  drafts: GeneratedDraft[];
  rejected: number;
}
