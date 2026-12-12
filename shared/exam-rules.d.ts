// Types de exam-rules.js, pour le frontend TypeScript (le backend est en JavaScript).

export interface ExamItemSource {
  id: string;
  points: number;
  conceptId: string;
  question: Record<string, unknown> & { type?: string; text: string; explanation: string };
}
export interface ExamSectionSource {
  title: string;
  context?: string;
  items: ExamItemSource[];
}
export interface ExamSource {
  id: string;
  courseId: string;
  title: string;
  session?: string;
  durationMinutes: number;
  documents?: string;
  instructions?: string;
  sections: ExamSectionSource[];
}

export interface GradedItem {
  id: string;
  conceptId: string;
  points: number;
  earned: number;
  score: number;
  answered: boolean;
  response: unknown;
  answer: unknown;
  explanation: string;
}
export interface ExamGrade {
  score: number;
  total: number;
  mention: string;
  sections: { title: string; earned: number; points: number }[];
  concepts: Record<string, { earned: number; points: number }>;
  items: GradedItem[];
}

export declare const EXAM_TOTAL: number;
export declare const EXAM_DIFFICULTY: 3;
export declare function examTotal(exam: ExamSource): number;
export declare function sectionPoints(section: ExamSectionSource): number;
export declare function itemCount(exam: ExamSource): number;
export declare function publicExam(exam: ExamSource): unknown;
export declare function gradeExam(exam: ExamSource, responses?: Record<string, unknown>): ExamGrade;
export declare function mentionOf(score: number): string;
export declare function masteryAfterExam(
  levels: Record<string, number>,
  result: ExamGrade,
): Record<string, { before: number | null; after: number }>;
export declare function timing(
  exam: ExamSource,
  startedAt: string,
  submittedAt?: Date | string,
): { minutes: number | null; late: boolean };
export declare function validateExam(exam: ExamSource, conceptIds: string[]): string[];
