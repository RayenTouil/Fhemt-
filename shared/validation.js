// La validation des données envoyées par les formulaires, écrite UNE SEULE FOIS.
//
// Utilisée par :
//  - le backend (backend/src/services/*), qui ne fait JAMAIS confiance au client ;
//  - le frontend : les formulaires (pour prévenir pendant la saisie) et le mode démo.
// Chaque fonction renvoie { value, errors } :
//   - value  : les données nettoyées (espaces retirés), prêtes à être enregistrées ;
//   - errors : { champ: 'message' } pour chaque champ refusé ({} si tout va bien).
// Les types sont dans validation.d.ts.

export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const LIMITS = {
  name: { min: 2, max: 60 },
  email: { min: 3, max: 254 },
  password: { min: 8, max: 128 },
  message: { min: 10, max: 2000 },
  questionText: { min: 10, max: 300 },
  choice: { min: 1, max: 150 },
  explanation: { min: 10, max: 3000 },
  courseTitle: { min: 3, max: 120 },
  courseDescription: { min: 10, max: 1000 },
  short: { min: 1, max: 30 },
  summary: { min: 10, max: 400 },
  lessonIntro: { min: 10, max: 1500 },
  lessonBody: { min: 10, max: 4000 },
  tutorMessage: { min: 2, max: 1000 },
  directMessage: { min: 1, max: 2000 },
};

export const CONTACT_SUBJECTS = ['Question sur le cours', 'Signaler un problème', 'Suggestion', 'Autre'];
export const UI_MODES = ['classique', 'fiche'];

const text = (v) => (typeof v === 'string' ? v.trim() : '');

// Vérifie qu'un texte est rempli et que sa longueur est dans les limites.
function checkText(errors, field, value, { min, max }) {
  if (!value) errors[field] = 'Ce champ est obligatoire.';
  else if (value.length < min) errors[field] = `Au moins ${min} caractères.`;
  else if (value.length > max) errors[field] = `${max} caractères maximum.`;
}

function checkEmail(errors, value) {
  if (!value) errors.email = 'Ce champ est obligatoire.';
  else if (value.length > LIMITS.email.max || !EMAIL_PATTERN.test(value)) {
    errors.email = 'Saisis une adresse e-mail valide (ex. : toi@supcom.tn).';
  }
}

// La règle d'un NOUVEAU mot de passe (inscription et réinitialisation) : 8 à 128 caractères.
function checkNewPassword(errors, password) {
  if (!password) errors.password = 'Ce champ est obligatoire.';
  else if (password.length > LIMITS.password.max) errors.password = `${LIMITS.password.max} caractères maximum.`;
  else if (password.length < LIMITS.password.min) errors.password = `Au moins ${LIMITS.password.min} caractères.`;
}

// POST /api/auth/login : on vérifie seulement la forme (le mot de passe n'est jamais nettoyé).
export function validateLogin(body = {}) {
  const value = {
    email: text(body.email).toLowerCase(),
    password: typeof body.password === 'string' ? body.password : '',
  };
  const errors = {};
  checkEmail(errors, value.email);
  if (!value.password) errors.password = 'Ce champ est obligatoire.';
  else if (value.password.length > LIMITS.password.max) {
    errors.password = `${LIMITS.password.max} caractères maximum.`;
  }
  return { value, errors };
}

// POST /api/auth/register : un nouveau compte (toujours étudiant, décidé par le serveur).
export function validateRegistration(body = {}) {
  const { value: login, errors } = validateLogin(body);
  const value = { ...login, name: text(body.name) };
  checkText(errors, 'name', value.name, LIMITS.name);
  checkNewPassword(errors, value.password);
  return { value, errors };
}

// POST /api/auth/forgot-password : seulement une adresse bien formée.
export function validateForgotPassword(body = {}) {
  const value = { email: text(body.email).toLowerCase() };
  const errors = {};
  checkEmail(errors, value.email);
  return { value, errors };
}

// POST /api/auth/reset-password : le jeton du lien reçu par e-mail et le nouveau mot de passe,
// avec la même règle qu'à l'inscription.
export function validateResetPassword(body = {}) {
  const value = {
    token: text(body.token),
    password: typeof body.password === 'string' ? body.password : '',
  };
  const errors = {};
  if (!value.token || value.token.length > 200) errors.token = 'Lien incomplet : demande un nouveau lien.';
  checkNewPassword(errors, value.password);
  return { value, errors };
}

// POST /api/inbox et /api/inbox/:threadId : un message de la messagerie (1 à 2 000 caractères).
export function validateDirectMessage(body = {}) {
  const value = { text: text(body.text) };
  const errors = {};
  checkText(errors, 'text', value.text, LIMITS.directMessage);
  return { value, errors };
}

// POST /api/contact
export function validateContact(body = {}) {
  const value = {
    name: text(body.name),
    email: text(body.email).toLowerCase(),
    subject: text(body.subject),
    message: text(body.message),
  };
  const errors = {};
  checkText(errors, 'name', value.name, LIMITS.name);
  checkEmail(errors, value.email);
  if (!CONTACT_SUBJECTS.includes(value.subject)) errors.subject = 'Choisis un sujet dans la liste.';
  checkText(errors, 'message', value.message, LIMITS.message);
  return { value, errors };
}

// PATCH /api/users/me : on ne change que ce qui est envoyé (nom et/ou préférences).
export function validateProfile(body = {}) {
  const value = {};
  const errors = {};
  if (body.name !== undefined) {
    value.name = text(body.name);
    checkText(errors, 'name', value.name, LIMITS.name);
  }
  if (body.preferences !== undefined) {
    const p = body.preferences ?? {};
    value.preferences = {};
    if (p.uiMode !== undefined) {
      if (UI_MODES.includes(p.uiMode)) value.preferences.uiMode = p.uiMode;
      else errors.uiMode = 'Choisis l’habillage « classique » ou « fiche ».';
    }
    if (p.reduceMotion !== undefined) {
      if (typeof p.reduceMotion === 'boolean') value.preferences.reduceMotion = p.reduceMotion;
      else errors.reduceMotion = 'Valeur attendue : vrai ou faux.';
    }
  }
  return { value, errors };
}

// POST et PUT /api/teacher/questions : chaque type de question se valide lui-même.
export { validateQuestion } from './question-types.js';

// ---- Cours, chapitres et leçons (espace enseignant) -----------------------------
const COURSE_CODE = /^[A-Z0-9][A-Z0-9-]{1,15}$/;

// POST et PUT /api/courses
export function validateCourse(body = {}) {
  const value = {
    title: text(body.title),
    code: text(body.code).toUpperCase(),
    description: text(body.description),
    published: body.published === undefined ? false : body.published,
  };
  const errors = {};
  checkText(errors, 'title', value.title, LIMITS.courseTitle);
  if (!COURSE_CODE.test(value.code)) errors.code = 'Code de 2 à 16 caractères : lettres, chiffres, tirets (ex. COM-NUM).';
  checkText(errors, 'description', value.description, LIMITS.courseDescription);
  if (typeof value.published !== 'boolean') errors.published = 'Valeur attendue : vrai ou faux.';
  return { value, errors };
}

// POST /api/courses/:id/concepts et PUT /api/concepts/:id (un chapitre du cours)
export function validateConcept(body = {}, otherConceptIds = []) {
  const value = {
    title: text(body.title),
    short: text(body.short),
    summary: text(body.summary),
    prerequisites: Array.isArray(body.prerequisites) ? [...new Set(body.prerequisites.map(text))] : [],
  };
  const errors = {};
  checkText(errors, 'title', value.title, LIMITS.courseTitle);
  checkText(errors, 'short', value.short, LIMITS.short);
  checkText(errors, 'summary', value.summary, LIMITS.summary);
  if (value.prerequisites.some((id) => !otherConceptIds.includes(id))) {
    errors.prerequisites = 'Un prérequis doit être un autre chapitre du même cours.';
  }
  return { value, errors };
}

// PUT /api/concepts/:id/lesson
//   { intro, sections: [{ heading, body }], formulas: [{ label, expression, note }],
//     example: { statement, steps: [texte], result } }
export function validateLesson(body = {}) {
  const errors = {};
  const sections = Array.isArray(body.sections)
    ? body.sections.map((s) => ({ heading: text(s?.heading), body: text(s?.body) }))
    : [];
  const formulas = Array.isArray(body.formulas)
    ? body.formulas.map((f) => ({ label: text(f?.label), expression: text(f?.expression), note: text(f?.note) }))
    : [];
  const ex = body.example ?? null;
  const example = ex
    ? { statement: text(ex.statement), steps: Array.isArray(ex.steps) ? ex.steps.map(text).filter(Boolean) : [], result: text(ex.result) }
    : null;
  const value = { intro: text(body.intro), sections, formulas, example };

  checkText(errors, 'intro', value.intro, LIMITS.lessonIntro);
  if (!sections.length || sections.length > 8) errors.sections = 'Entre 1 et 8 sections.';
  else if (sections.some((s) => !s.heading || !s.body)) errors.sections = 'Chaque section a un titre et un texte.';
  else if (sections.some((s) => s.heading.length > 120 || s.body.length > LIMITS.lessonBody.max)) {
    errors.sections = `Titre : 120 caractères maximum ; texte : ${LIMITS.lessonBody.max} maximum.`;
  }
  if (formulas.length > 10) errors.formulas = '10 formules maximum.';
  else if (formulas.some((f) => !f.label || !f.expression)) errors.formulas = 'Chaque formule a un nom et une expression.';
  if (example && (!example.statement || !example.steps.length || !example.result)) {
    errors.example = "L'exemple a un énoncé, au moins une étape et un résultat.";
  }
  return { value, errors };
}

// POST /api/ai/... : une question posée au tuteur, ou une demande de génération.
export function validateTutorMessage(body = {}) {
  const value = {
    message: text(body.message),
    history: Array.isArray(body.history)
      ? body.history
          .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.content.slice(0, LIMITS.tutorMessage.max) }))
      : [],
  };
  const errors = {};
  checkText(errors, 'message', value.message, LIMITS.tutorMessage);
  return { value, errors };
}

export const hasErrors = (errors) => Object.keys(errors).length > 0;
