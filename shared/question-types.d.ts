// Types de question-types.js, pour le frontend TypeScript.
import { FieldErrors } from './validation.js';

export type QuestionTypeId = 'single-choice' | 'multiple-answer' | 'numeric' | 'ordering' | 'multi-part';
export type Difficulty = 1 | 2 | 3;

type AnyQuestion = object;
type AnyResponse = object | undefined;

// Chaque type de question (polymorphisme : même interface, comportement propre au type).
export interface QuestionTypeInfo {
  readonly id: QuestionTypeId;
  readonly label: string;
  /** Ce que voit l'étudiant avant de répondre (jamais la réponse). */
  toPublic(question: AnyQuestion): object;
  /** Un message d'erreur si la réponse est mal formée, sinon null. */
  checkResponse(question: AnyQuestion, response: AnyResponse): string | null;
  /** Le score de 0 à 1 et la bonne réponse. */
  grade(question: AnyQuestion, response: AnyResponse): { score: number; answer: object };
}

export declare const LIMITS: {
  readonly text: { min: number; max: number };
  readonly choice: { min: number; max: number };
  readonly explanation: { min: number; max: number };
  readonly hint: { max: number };
  readonly hints: number;
  readonly parts: { min: number; max: number };
};
export declare const DIFFICULTIES: readonly Difficulty[];
export declare const QUESTION_TYPES: ReadonlyMap<QuestionTypeId, QuestionTypeInfo>;
export declare function shuffledOrder(seed: string, length: number): number[];
export declare function typeOf(question: { type?: string } | null | undefined): QuestionTypeInfo | null;
export declare function validateQuestion(
  body: Record<string, unknown>,
  conceptIds: string[],
): { value: Record<string, unknown>; errors: FieldErrors };
