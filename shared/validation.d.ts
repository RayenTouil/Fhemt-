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
};
export declare const CONTACT_SUBJECTS: readonly string[];
export declare const UI_MODES: readonly UiMode[];

export declare function validateLogin(input: Partial<LoginInput>): {
  value: LoginInput;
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
  input: Partial<QuestionValue>,
  conceptIds: string[],
): { value: QuestionValue; errors: FieldErrors };
export declare function hasErrors(errors: FieldErrors): boolean;
