// Types de validation.js, pour le frontend TypeScript.

/** { champ: 'message d'erreur' } ; un objet vide = tout est valide. */
export type FieldErrors = Record<string, string>;
export type UiMode = 'classique' | 'fiche';

export interface LoginInput {
  email: string;
  password: string;
}
export interface RegistrationInput extends LoginInput {
  name: string;
}
export interface ResetPasswordInput {
  token: string;
  password: string;
}
export interface ContactValue {
  name: string;
  email: string;
  subject: string;
  message: string;
}
export interface ProfileValue {
  name?: string;
  preferences?: { uiMode?: UiMode; reduceMotion?: boolean };
}
export interface QuestionValue {
  conceptId: string;
  text: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
}

type Limit = { readonly min: number; readonly max: number };

export declare const EMAIL_PATTERN: RegExp;
export declare const LIMITS: {
  readonly name: Limit;
  readonly email: Limit;
  readonly password: Limit;
  readonly message: Limit;
  readonly questionText: Limit;
  readonly choice: Limit;
  readonly explanation: Limit;
  readonly courseTitle: Limit;
  readonly courseDescription: Limit;
  readonly short: Limit;
  readonly summary: Limit;
  readonly lessonIntro: Limit;
  readonly lessonBody: Limit;
  readonly tutorMessage: Limit;
  readonly directMessage: Limit;
};
export declare const CONTACT_SUBJECTS: readonly string[];
export declare const UI_MODES: readonly UiMode[];

export declare function validateLogin(input: Partial<LoginInput>): {
  value: LoginInput;
  errors: FieldErrors;
};
export declare function validateDirectMessage(input: { text?: string }): {
  value: { text: string };
  errors: FieldErrors;
};
export declare function validateForgotPassword(input: { email?: string }): {
  value: { email: string };
  errors: FieldErrors;
};
export declare function validateResetPassword(input: Partial<ResetPasswordInput>): {
  value: ResetPasswordInput;
  errors: FieldErrors;
};
export declare function validateRegistration(input: Partial<RegistrationInput>): {
  value: RegistrationInput;
  errors: FieldErrors;
};
export declare function validateContact(input: Partial<ContactValue>): {
  value: ContactValue;
  errors: FieldErrors;
};
export declare function validateProfile(input: {
  name?: string;
  preferences?: { uiMode?: string; reduceMotion?: unknown } | null;
}): { value: ProfileValue; errors: FieldErrors };
export declare function validateQuestion(
  input: Record<string, unknown>,
  conceptIds: string[],
): { value: Record<string, unknown>; errors: FieldErrors };

export interface CourseValue {
  title: string;
  code: string;
  description: string;
  published: boolean;
}
export interface ConceptValue {
  title: string;
  short: string;
  summary: string;
  prerequisites: string[];
}
export interface LessonValue {
  intro: string;
  sections: { heading: string; body: string }[];
  formulas: { label: string; expression: string; note: string }[];
  example: { statement: string; steps: string[]; result: string } | null;
}
export interface TutorMessageValue {
  message: string;
  history: { role: 'user' | 'assistant'; content: string }[];
}
export declare function validateCourse(input: Partial<CourseValue>): { value: CourseValue; errors: FieldErrors };
export declare function validateConcept(
  input: Partial<ConceptValue>,
  otherConceptIds: string[],
): { value: ConceptValue; errors: FieldErrors };
export declare function validateLesson(input: Partial<LessonValue>): { value: LessonValue; errors: FieldErrors };
export declare function validateTutorMessage(input: Partial<TutorMessageValue>): {
  value: TutorMessageValue;
  errors: FieldErrors;
};
export declare function hasErrors(errors: FieldErrors): boolean;
