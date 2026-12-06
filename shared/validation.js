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
  explanation: { min: 10, max: 600 },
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
  if (value.password && value.password.length < LIMITS.password.min) {
    errors.password = `Au moins ${LIMITS.password.min} caractères.`;
  }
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

// POST et PUT /api/teacher/questions
export function validateQuestion(body = {}, conceptIds = []) {
  const value = {
    conceptId: text(body.conceptId),
    text: text(body.text),
    choices: Array.isArray(body.choices) ? body.choices.map(text) : [],
    correctIndex: body.correctIndex,
    explanation: text(body.explanation),
  };
  const errors = {};
  if (!conceptIds.includes(value.conceptId)) errors.conceptId = 'Choisis un concept de la liste.';
  checkText(errors, 'text', value.text, LIMITS.questionText);

  const choices = value.choices;
  if (choices.length < 2 || choices.length > 4) errors.choices = 'Il faut entre 2 et 4 choix.';
  else if (choices.some((c) => !c)) errors.choices = 'Un des choix est vide.';
  else if (choices.some((c) => c.length > LIMITS.choice.max)) {
    errors.choices = `Chaque choix fait ${LIMITS.choice.max} caractères maximum.`;
  } else if (new Set(choices.map((c) => c.toLowerCase())).size !== choices.length) {
    errors.choices = 'Deux choix sont identiques.';
  }

  const i = value.correctIndex;
  if (!Number.isInteger(i) || i < 0 || i >= choices.length) {
    errors.correctIndex = 'Indique la bonne réponse parmi les choix.';
  }
  checkText(errors, 'explanation', value.explanation, LIMITS.explanation);
  return { value, errors };
}

export const hasErrors = (errors) => Object.keys(errors).length > 0;
