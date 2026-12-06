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

// Un chapitre du cours (« concept »), avec ses prérequis dans le même cours.
export interface Concept {
  id: string;
  courseId: string;
  title: string;
  short: string;
  summary: string;
  prerequisites: string[];
  questionCount?: number;
  hasLesson?: boolean;
}

export interface ConceptInput {
  title: string;
  short: string;
  summary: string;
  prerequisites: string[];
}

// GET /api/courses/:id
export interface CourseDetail {
  course: Course & { ownerName: string };
  concepts: Concept[];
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

// GET /api/concepts/:id/lesson
export interface LessonResponse {
  concept: Concept;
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
  conceptId: string;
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

export interface ConceptMastery {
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
  concepts: ConceptMastery[];
  overall: number;
  counts: { mastered: number; inProgress: number; weak: number; notAssessed: number };
  thresholds: { mastered: number; inProgress: number };
}

export interface PathStep {
  conceptId: string;
  title: string;
  level: number | null;
  reason: string;
  kind: 'prerequisite' | 'diagnostic' | 'practice';
}

export interface QuizResponse {
  concept: Concept;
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
  concepts: { id: string; title: string; short: string }[];
  students: { id: string; name: string; levels: Record<string, number> }[];
  averages: Record<string, number | null>; // null = personne n'a encore été évalué
  blockingConcept: { id: string; title: string; average: number } | null;
}

// ---- IA ---------------------------------------------------------------------------
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// ---- L'assistant de la plateforme (agent avec outils et mémoire) ---------------------
export type AssistantPlace =
  'lesson' | 'quiz' | 'dashboard' | 'path' | 'course' | 'teacher' | 'editor' | 'other';

// Où se trouve l'utilisateur : détermine le fil de conversation et les données de l'agent.
export interface AssistantContext {
  place: AssistantPlace;
  courseId?: string;
  conceptId?: string;
}

// Un bouton proposé par l'agent (il ne modifie rien : il ouvre une page).
export interface AssistantAction {
  kind: string;
  label: string;
  route: string[];
}

export interface AssistantMessage extends ChatMessage {
  actions?: AssistantAction[];
  at?: string;
}

export interface AssistantReply {
  reply: string;
  actions: AssistantAction[];
  toolsUsed: string[];
}

// GET /api/assistant/student-questions : les questions des étudiants, sans nom.
export interface StudentQuestions {
  total: number;
  perChapter: Record<string, number>;
  questions: { conceptId: string | null; chapter: string; question: string; at: string }[];
}
export interface AiFeedback {
  summary: string;
  priorities: { conceptId: string; title: string; advice: string }[];
}
export interface AiInsights {
  summary: string;
  actions: { conceptId: string; title: string; action: string }[];
}
export interface GenerateRequest {
  conceptId: string;
  type: QuestionType;
  difficulty: Difficulty;
  count: number;
}
export interface GenerateResponse {
  drafts: QuestionInput[];
  rejected: number;
}
