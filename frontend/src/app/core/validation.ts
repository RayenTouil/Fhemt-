// Les règles de validation des formulaires sont écrites UNE fois, dans shared/validation.js
// (à la racine du dépôt), et utilisées à trois endroits :
//  - par le backend (la vraie autorité : il ne fait jamais confiance au navigateur) ;
//  - par les formulaires (Validators d'Angular) pour prévenir pendant la saisie ;
//  - par DemoApi (mode démo), qui joue le rôle du serveur et doit refuser les mêmes données.
// Avant, ce fichier était une copie de celle du backend : les deux pouvaient diverger.
export {
  CONTACT_SUBJECTS,
  EMAIL_PATTERN,
  LIMITS,
  UI_MODES,
  hasErrors,
  validateConcept,
  validateContact,
  validateCourse,
  validateDirectMessage,
  validateLesson,
  validateLogin,
  validateProfile,
  validateQuestion,
  validateRegistration,
  validateTutorMessage,
} from '@fhemt/shared/validation.js';
export type { FieldErrors } from '@fhemt/shared/validation.js';
