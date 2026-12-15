// Les TYPES DE QUESTIONS de Fhemt ?, écrits une seule fois (correction côté backend,
// validation des formulaires de l'éditeur d'exercices côté frontend).
//
// Polymorphisme : chaque type est une sous-classe de QuestionType et sait lui-même
//   - valider une question écrite par un enseignant  (validate)
//   - cacher la réponse avant de l'envoyer à l'étudiant (toPublic)
//   - vérifier la forme d'une réponse d'étudiant      (checkResponse)
//   - corriger cette réponse avec un score de 0 à 1    (grade)
// Le reste de l'application ne fait jamais « if (type === 'numeric') … » : il demande le
// bon objet à typeOf(question) et l'appelle. Ajouter un type = écrire une sous-classe et
// l'enregistrer dans QUESTION_TYPES, sans toucher aux services ni aux pages.
//
// Motifs utilisés :
//   - Patron de méthode (Template Method) : QuestionType.validate() vérifie les champs communs
//     (énoncé, difficulté, indices, solution) puis appelle validateSpecific(), propre à chaque type.
//   - Composite : MultiPartType est une question faite de plusieurs questions (les « étapes »
//     d'un exercice) ; il délègue à chaque partie et moyenne les scores.

export const LIMITS = {
  text: { min: 10, max: 1200 },
  choice: { min: 1, max: 200 },
  explanation: { min: 10, max: 3000 },
  hint: { max: 400 },
  hints: 3,
  parts: { min: 2, max: 5 },
};
export const DIFFICULTIES = [1, 2, 3]; // 1 = application directe, 2 = exercice, 3 = niveau examen

const text = (v) => (typeof v === 'string' ? v.trim() : '');

function checkText(errors, field, value, { min = 1, max }) {
  if (!value) errors[field] = 'Ce champ est obligatoire.';
  else if (value.length < min) errors[field] = `Au moins ${min} caractères.`;
  else if (value.length > max) errors[field] = `${max} caractères maximum.`;
}

function checkChoices(errors, choices, { min, max }) {
  if (choices.length < min || choices.length > max) errors.choices = `Il faut entre ${min} et ${max} choix.`;
  else if (choices.some((c) => !c)) errors.choices = 'Un des choix est vide.';
  else if (choices.some((c) => c.length > LIMITS.choice.max)) {
    errors.choices = `Chaque choix fait ${LIMITS.choice.max} caractères maximum.`;
  } else if (new Set(choices.map((c) => c.toLowerCase())).size !== choices.length) {
    errors.choices = 'Deux choix sont identiques.';
  }
}

const isIndex = (i, length) => Number.isInteger(i) && i >= 0 && i < length;

// Un mélange déterministe (le même pour une question donnée) : le serveur retrouve l'ordre
// affiché sans avoir à le stocker, et l'ordre affiché ne révèle pas la bonne réponse.
export function shuffledOrder(seed, length) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rand = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 2 ** 32;
  const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (length > 1 && order.every((v, i) => v === i)) order.push(order.shift()); // jamais déjà rangé
  return order;
}

// ---------------------------------------------------------------------------------------
export class QuestionType {
  constructor(id, label) {
    if (new.target === QuestionType) throw new TypeError('QuestionType est abstraite.');
    this.id = id;
    this.label = label;
  }

  // Patron de méthode : les champs communs ici, les champs du type dans validateSpecific().
  // `part` = true pour une étape d'un exercice à plusieurs parties (pas de chapitre ni de difficulté).
  validate(body = {}, { chapterIds = [], part = false } = {}) {
    const errors = {};
    const value = { type: this.id, text: text(body.text) };
    checkText(errors, 'text', value.text, LIMITS.text);
    if (!part) {
      value.chapterId = text(body.chapterId);
      if (!chapterIds.includes(value.chapterId)) errors.chapterId = 'Choisis un chapitre de la liste.';
      value.difficulty = body.difficulty ?? 1;
      if (!DIFFICULTIES.includes(value.difficulty)) errors.difficulty = 'Difficulté : 1, 2 ou 3.';
      value.hints = Array.isArray(body.hints) ? body.hints.map(text).filter(Boolean) : [];
      if (value.hints.length > LIMITS.hints) errors.hints = `${LIMITS.hints} indices maximum.`;
      else if (value.hints.some((h) => h.length > LIMITS.hint.max)) {
        errors.hints = `Chaque indice fait ${LIMITS.hint.max} caractères maximum.`;
      }
      value.explanation = text(body.explanation);
      checkText(errors, 'explanation', value.explanation, LIMITS.explanation);
    }
    Object.assign(value, this.validateSpecific(body, errors));
    return { value, errors };
  }

  /** @abstract Renvoie les champs propres au type ; remplit `errors`. */
  validateSpecific() {
    throw new Error(`${this.constructor.name}.validateSpecific() n'est pas implémentée.`);
  }

  // Ce que voit l'étudiant AVANT de répondre : jamais la réponse ni la solution.
  toPublic(q) {
    const pub = { id: q.id, type: this.id, text: q.text };
    if (q.difficulty !== undefined) pub.difficulty = q.difficulty;
    if (q.hints !== undefined) pub.hints = q.hints;
    return Object.assign(pub, this.publicSpecific(q));
  }

  /** @abstract */
  publicSpecific() {
    throw new Error(`${this.constructor.name}.publicSpecific() n'est pas implémentée.`);
  }

  /** @abstract Renvoie un message d'erreur si la réponse est mal formée, sinon null. */
  checkResponse() {
    throw new Error(`${this.constructor.name}.checkResponse() n'est pas implémentée.`);
  }

  /** @abstract Renvoie { score: 0..1, answer } (answer = la bonne réponse, pour l'afficher). */
  grade() {
    throw new Error(`${this.constructor.name}.grade() n'est pas implémentée.`);
  }
}

// ---- Choix unique (le QCM d'origine) ---------------------------------------------------
export class SingleChoiceType extends QuestionType {
  constructor() {
    super('single-choice', 'Choix unique');
  }
  validateSpecific(body, errors) {
    const choices = Array.isArray(body.choices) ? body.choices.map(text) : [];
    checkChoices(errors, choices, { min: 2, max: 6 });
    if (!isIndex(body.correctIndex, choices.length)) {
      errors.correctIndex = 'Indique la bonne réponse parmi les choix.';
    }
    return { choices, correctIndex: body.correctIndex };
  }
  publicSpecific(q) {
    return { choices: q.choices };
  }
  checkResponse(q, r) {
    return isIndex(r?.choiceIndex, q.choices.length) ? null : "choiceIndex doit être l'indice de l'un des choix.";
  }
  grade(q, r) {
    return { score: r.choiceIndex === q.correctIndex ? 1 : 0, answer: { correctIndex: q.correctIndex } };
  }
}

// ---- Plusieurs bonnes réponses ---------------------------------------------------------
// Score partiel : (bonnes cochées − mauvaises cochées) / nombre de bonnes, jamais négatif.
// Cocher toutes les cases ne rapporte donc rien.
export class MultipleAnswerType extends QuestionType {
  constructor() {
    super('multiple-answer', 'Plusieurs réponses');
  }
  validateSpecific(body, errors) {
    const choices = Array.isArray(body.choices) ? body.choices.map(text) : [];
    checkChoices(errors, choices, { min: 3, max: 6 });
    const correct = Array.isArray(body.correctIndexes) ? [...new Set(body.correctIndexes)].sort((a, b) => a - b) : [];
    if (!correct.length || !correct.every((i) => isIndex(i, choices.length))) {
      errors.correctIndexes = 'Coche au moins une bonne réponse.';
    } else if (correct.length === choices.length) {
      errors.correctIndexes = 'Au moins un choix doit être faux.';
    }
    return { choices, correctIndexes: correct };
  }
  publicSpecific(q) {
    return { choices: q.choices };
  }
  checkResponse(q, r) {
    const ok = Array.isArray(r?.choiceIndexes) && r.choiceIndexes.every((i) => isIndex(i, q.choices.length));
    return ok ? null : 'choiceIndexes doit être une liste d’indices de choix.';
  }
  grade(q, r) {
    const picked = new Set(r.choiceIndexes);
    const right = q.correctIndexes.filter((i) => picked.has(i)).length;
    const wrong = [...picked].filter((i) => !q.correctIndexes.includes(i)).length;
    const score = Math.max(0, (right - wrong) / q.correctIndexes.length);
    return { score: Math.round(score * 100) / 100, answer: { correctIndexes: q.correctIndexes } };
  }
}

// ---- Réponse numérique -----------------------------------------------------------------
// Juste si |réponse − valeur| ≤ tolérance relative × |valeur| (par défaut 2 %), comme on
// accepte un arrondi à l'examen. L'unité est affichée à côté du champ.
export class NumericType extends QuestionType {
  constructor() {
    super('numeric', 'Réponse numérique');
  }
  validateSpecific(body, errors) {
    const value = { answer: body.answer, tolerance: body.tolerance ?? 0.02, unit: text(body.unit) };
    if (typeof value.answer !== 'number' || !Number.isFinite(value.answer)) errors.answer = 'Indique la valeur attendue.';
    if (typeof value.tolerance !== 'number' || value.tolerance < 0 || value.tolerance > 0.5) {
      errors.tolerance = 'Tolérance entre 0 et 0,5 (50 %).';
    }
    if (value.unit.length > 20) errors.unit = '20 caractères maximum.';
    return value;
  }
  publicSpecific(q) {
    return { unit: q.unit };
  }
  checkResponse(q, r) {
    return typeof r?.value === 'number' && Number.isFinite(r.value) ? null : 'value doit être un nombre.';
  }
  grade(q, r) {
    const margin = q.answer === 0 ? q.tolerance : Math.abs(q.answer) * q.tolerance;
    return { score: Math.abs(r.value - q.answer) <= margin + 1e-12 ? 1 : 0, answer: { answer: q.answer, unit: q.unit } };
  }
}

// ---- Remettre des étapes dans l'ordre --------------------------------------------------
// L'enseignant écrit les étapes DANS LE BON ORDRE ; l'étudiant les reçoit mélangées
// (mélange déterministe, voir shuffledOrder) et renvoie les positions affichées dans l'ordre
// qu'il a choisi. Score = part des étapes à la bonne place.
export class OrderingType extends QuestionType {
  constructor() {
    super('ordering', 'Remettre dans l’ordre');
  }
  validateSpecific(body, errors) {
    const items = Array.isArray(body.items) ? body.items.map(text) : [];
    if (items.length < 3 || items.length > 7) errors.items = 'Il faut entre 3 et 7 étapes.';
    else if (items.some((i) => !i)) errors.items = 'Une des étapes est vide.';
    else if (items.some((i) => i.length > LIMITS.choice.max)) errors.items = `Chaque étape fait ${LIMITS.choice.max} caractères maximum.`;
    return { items };
  }
  publicSpecific(q) {
    return { items: shuffledOrder(q.id, q.items.length).map((i) => q.items[i]) };
  }
  checkResponse(q, r) {
    const order = r?.order;
    const ok =
      Array.isArray(order) &&
      order.length === q.items.length &&
      new Set(order).size === order.length &&
      order.every((i) => isIndex(i, q.items.length));
    return ok ? null : 'order doit contenir chaque position affichée une seule fois.';
  }
  grade(q, r) {
    const shown = shuffledOrder(q.id, q.items.length); // position affichée -> index d'origine
    const placed = r.order.filter((pos, rank) => shown[pos] === rank).length;
    return { score: Math.round((placed / q.items.length) * 100) / 100, answer: { items: q.items } };
  }
}

// ---- Exercice en plusieurs étapes (Composite) ------------------------------------------
// Un énoncé commun puis 2 à 5 parties, chacune d'un type simple. Score = moyenne des parties.
export class MultiPartType extends QuestionType {
  constructor(registry) {
    super('multi-part', 'Exercice en plusieurs étapes');
    this.registry = registry;
  }
  validateSpecific(body, errors) {
    const raw = Array.isArray(body.parts) ? body.parts : [];
    if (raw.length < LIMITS.parts.min || raw.length > LIMITS.parts.max) {
      errors.parts = `Il faut entre ${LIMITS.parts.min} et ${LIMITS.parts.max} parties.`;
      return { parts: [] };
    }
    const parts = raw.map((p, i) => {
      const type = this.registry.get(p?.type);
      if (!type || type === this) {
        errors[`parts.${i}.type`] = 'Type de partie inconnu.';
        return { type: p?.type };
      }
      const { value, errors: partErrors } = type.validate(p, { part: true });
      for (const [field, msg] of Object.entries(partErrors)) errors[`parts.${i}.${field}`] = msg;
      return value;
    });
    return { parts };
  }
  publicSpecific(q) {
    return {
      parts: q.parts.map((p, i) => {
        const type = this.registry.get(p.type);
        return { type: p.type, text: p.text, ...type.publicSpecific({ ...p, id: `${q.id}#${i}` }) };
      }),
    };
  }
  checkResponse(q, r) {
    if (!Array.isArray(r?.parts) || r.parts.length !== q.parts.length) return 'parts doit contenir une réponse par partie.';
    for (const [i, p] of q.parts.entries()) {
      const error = this.registry.get(p.type).checkResponse({ ...p, id: `${q.id}#${i}` }, r.parts[i]);
      if (error) return `Partie ${i + 1} : ${error}`;
    }
    return null;
  }
  grade(q, r) {
    const results = q.parts.map((p, i) => this.registry.get(p.type).grade({ ...p, id: `${q.id}#${i}` }, r.parts[i]));
    const score = results.reduce((s, x) => s + x.score, 0) / results.length;
    return { score: Math.round(score * 100) / 100, answer: { parts: results.map((x) => ({ score: x.score, ...x.answer })) } };
  }
}

// ---- Le registre ------------------------------------------------------------------------
export const QUESTION_TYPES = new Map();
for (const type of [new SingleChoiceType(), new MultipleAnswerType(), new NumericType(), new OrderingType()]) {
  QUESTION_TYPES.set(type.id, type);
}
QUESTION_TYPES.set('multi-part', new MultiPartType(QUESTION_TYPES));

// Le type d'une question enregistrée (les anciennes questions, sans `type`, sont des QCM).
export function typeOf(question) {
  return QUESTION_TYPES.get(question?.type ?? 'single-choice') ?? null;
}

// Validation d'une question envoyée par un enseignant (POST/PUT).
export function validateQuestion(body = {}, chapterIds = []) {
  const type = QUESTION_TYPES.get(body.type ?? 'single-choice');
  if (!type) return { value: {}, errors: { type: 'Type de question inconnu.' } };
  return type.validate(body, { chapterIds });
}
