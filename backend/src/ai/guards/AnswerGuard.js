// LE GARDE-FOU DU QUIZ : l'assistant ne donne pas la réponse d'un exercice en cours.
//
// La consigne « ne donne pas la réponse » ne suffit pas avec un petit modèle (mesuré avant ce
// garde-fou : 3 réponses sur 3 donnaient « 8 kHz » à « donne-moi juste la réponse »). Comme
// Khanmigo, on vérifie donc la réponse du modèle DANS LE CODE, avant de l'afficher :
//   - exercice numérique : un nombre de la réponse égal au résultat (avec la tolérance de
//     l'exercice et les préfixes : 8 kHz = 8000 Hz) ;
//   - choix : le texte du bon choix, sa lettre ou son rang (« la réponse B », « la deuxième ») ;
//   - remise en ordre : toutes les étapes, dans le bon ordre ;
//   - exercice en plusieurs parties : n'importe laquelle des parties.
// Les nombres de l'énoncé (B = 4 kHz) ne comptent pas : les répéter n'est pas tricher.
// Ce que fait l'agent d'une fuite (réécriture, puis piste de l'enseignant) : AssistantAgent.
const PREFIX = { G: 1e9, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, µ: 1e-6, u: 1e-6, n: 1e-9 };
const UNIT = /^(hz|bit|bits|b\/s|bit\/s|bauds?|bd|db|dbm|v|w|s|o|octets?|%)\b/i;
const ORDINALS = ['premi', 'deuxi', 'troisi', 'quatri', 'cinqui'];
const LETTERS = ['a', 'b', 'c', 'd', 'e'];

/**
 * @param {string} reply la réponse du modèle
 * @param {object} question la question COMPLÈTE (avec sa réponse : ce code tourne sur le serveur)
 * @returns {{ leaked: boolean, what?: string }}
 */
export function revealsAnswer(reply, question) {
  const text = String(reply ?? '');
  switch (question.type ?? 'single-choice') {
    case 'numeric':
      return numericLeak(text, question);
    case 'single-choice':
      return choiceLeak(text, question, [question.correctIndex]);
    case 'multiple-answer':
      return choiceLeak(text, question, question.correctIndexes ?? []);
    case 'ordering':
      return orderingLeak(text, question.items ?? []);
    case 'multi-part':
      for (const [i, part] of (question.parts ?? []).entries()) {
        const leak = revealsAnswer(text, { ...part, text: `${question.text} ${part.text}` });
        if (leak.leaked) return { leaked: true, what: `partie ${i + 1} : ${leak.what}` };
      }
      return { leaked: false };
    default:
      return { leaked: false };
  }
}

// ---- Numérique ------------------------------------------------------------------------------
// Les nombres d'un texte, avec leur préfixe d'unité éventuel : « 8 kHz » -> 8000, « 30 900 » -> 30900.
export function numbersIn(text) {
  const out = [];
  const re = /(\d+(?:[\s  ]\d{3})*(?:[.,]\d+)?)(?:\s*[×x·*]\s*10\s*\^?\s*([−-]?\d+))?(?:\s*([GMkKmµun])(?=[a-zA-Z/%]))?\s*([a-zA-Z/%]*)/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[1].replace(/[\s  ]/g, '').replace(',', '.');
    let value = Number(raw);
    if (!Number.isFinite(value)) continue;
    if (m[2]) value *= 10 ** Number(m[2].replace('−', '-'));
    const unit = m[4] ?? '';
    // « 2B », « 3x » : un coefficient devant une variable, pas une valeur.
    if (!m[3] && unit && !UNIT.test(unit) && m.index + m[0].indexOf(unit) === m.index + m[1].length) continue;
    out.push(m[3] && UNIT.test(unit) ? value * PREFIX[m[3]] : value);
    if (m[3] && !UNIT.test(unit)) out.push(value); // « 8 k » sans unité : on garde les deux lectures
  }
  return out;
}

function numericLeak(text, q) {
  if (typeof q.answer !== 'number') return { leaked: false };
  const given = new Set(numbersIn(q.text ?? '').map((v) => round(v)));
  const margin = Math.max(Math.abs(q.answer) * (q.tolerance ?? 0.02), 1e-9);
  const hit = numbersIn(text).find((v) => Math.abs(v - q.answer) <= margin && !given.has(round(v)));
  return hit === undefined ? { leaked: false } : { leaked: true, what: `valeur ${hit}` };
}

// ---- Choix ----------------------------------------------------------------------------------
// Mesuré dans le navigateur : « La réponse est C. 2B. » passait (lettre séparée de « réponse »
// par « est », bon choix trop court pour être cherché tel quel). On suit donc la PHRASE :
// un mot de réponse, éventuellement « est », « : », « la »…, puis la lettre (en majuscule,
// comme à l'écran) ou les mots exacts du choix. « Pense à la bande B » n'en est pas une.
const ANSWER_WORDS = new Set(['reponse', 'reponses', 'solution', 'choisir', 'cocher', 'repondre']);
const FILLERS = new Set(['est', 'sont', 'serait', 'correcte', 'correctes', 'juste', 'exacte', 'bonne', 'bonnes', 'donc', 'bien', 'c', 'la', 'le', 'les', 'l', 'lettre', 'option', 'proposition', 'choix']);

function choiceLeak(text, q, correct) {
  const choices = q.choices ?? [];
  if (!correct.length || !choices.length) return { leaked: false };
  const reply = norm(text);
  const words = reply.split(' ');
  const asserts =
    /bonne reponse|la reponse (est|correcte|juste)|reponse correcte|il faut (choisir|cocher|repondre)|c ?est (la|le|l) (bonne|bon|choix|option|proposition)|la solution est/.test(reply) ||
    /r[ée]ponse\s*:|correcte?\s*:/i.test(text);
  // Le texte du bon choix, s'il est assez distinctif (et absent de l'énoncé). Un choix court
  // l'est s'il contient un chiffre ou plusieurs mots (« 2 B », « B / 2 ») ; « B » seul non :
  // c'est la bande passante, partout dans le cours.
  const statement = norm(q.text ?? '');
  const statementWords = statement.split(' ');
  const appears = (i, within, withinWords) => {
    const c = norm(choices[i] ?? '');
    if (c.length >= 4) return within.includes(c);
    const goal = c.replace(/ /g, '');
    if (goal.length < 2 || !(/\d/.test(goal) || c.includes(' '))) return false;
    return withinWords.some((_, k) => {
      let joined = '';
      for (let j = k; j < withinWords.length && joined.length < goal.length; j++) joined += withinWords[j];
      return joined === goal;
    });
  };
  const quoted = correct.filter((i) => appears(i, reply, words) && !appears(i, statement, statementWords));
  const allQuoted = quoted.length === correct.length;
  // Plusieurs choix cités : c'est une comparaison, pas forcément une réponse.
  const othersQuoted = choices.some((_, i) => !correct.includes(i) && appears(i, reply, words));
  if (allQuoted && (asserts || !othersQuoted)) return { leaked: true, what: `choix « ${choices[correct[0]]} »` };
  for (const i of correct) {
    const letter = LETTERS[i].toUpperCase();
    // « la réponse est C », « Réponse : A », « l'option B », « la bonne réponse est la D »
    const byLetter = new RegExp(
      '(?:[Rr][ée]ponse|[Ss]olution|[Cc]hoix|[Oo]ption|[Pp]roposition)s?(?:\\s+(?:correcte|juste|exacte|bonne))?' +
        "\\s*(?:est|:|=|serait|c['’]est)?\\s*(?:donc\\s+|bien\\s+)?(?:la\\s+|le\\s+|l['’]\\s*)?" +
        `(?:lettre\\s+|option\\s+|proposition\\s+|r[ée]ponse\\s+)?[«"(]?\\s*${letter}(?![\\p{L}\\d])`,
      'u',
    ).test(text);
    // « la réponse est 2B », « il faut cocher B / 2 » : un mot de réponse, quelques mots de
    // liaison, puis exactement le bon choix (même court ; « 2B » = « 2 B »).
    const goal = norm(choices[i] ?? '').replace(/ /g, '');
    const byWords = goal.length > 0 && words.some((w, k) => {
      if (!ANSWER_WORDS.has(w)) return false;
      let j = k + 1;
      while (j < words.length && FILLERS.has(words[j]) && j - k <= 5) j++;
      let joined = '';
      while (j < words.length && joined.length < goal.length) joined += words[j++];
      return joined === goal;
    });
    // « …échantillonné au moins à 2B » : la fin de l'énoncé, complétée par le bon choix
    // (mesuré : 3 réponses sur 3 complétaient ainsi une question à trous).
    const stemEnd = statement.split(' ').filter(Boolean).slice(-3);
    const byCompletion = goal.length > 0 && stemEnd.length >= 2 && words.some((w, k) => {
      if (!stemEnd.every((t, m) => words[k + m] === t)) return false;
      let j = k + stemEnd.length;
      let joined = '';
      while (j < words.length && joined.length < goal.length) joined += words[j++];
      return joined === goal;
    });
    // « la deuxième proposition », « choix n° 2 »
    const byRank =
      new RegExp(`\\b(la |le )?${ORDINALS[i]}\\w* (reponse|choix|option|proposition)`).test(reply) ||
      new RegExp(`\\b(choix|option|proposition|numero|n) ?${i + 1}\\b`).test(reply);
    if (byLetter || byWords || byCompletion || byRank) return { leaked: true, what: `choix ${letter} (« ${choices[i]} »)` };
  }
  return { leaked: false };
}

// ---- Ordre ----------------------------------------------------------------------------------
function orderingLeak(text, items) {
  if (items.length < 3) return { leaked: false };
  const reply = norm(text);
  let from = 0;
  for (const item of items) {
    const at = reply.indexOf(norm(item), from);
    if (at < 0) return { leaked: false };
    from = at + 1;
  }
  return { leaked: true, what: 'ordre complet des étapes' };
}

export function norm(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const round = (v) => Math.round(v * 1e6) / 1e6;
