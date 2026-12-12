// UNE CALCULATRICE SÛRE pour l'IA (aucun eval) : un petit analyseur d'expressions.
//
// Pourquoi : un petit modèle de langage se trompe souvent dans les calculs (mesuré : 2
// exercices générés sur 2 avaient une réponse fausse). On applique donc le principe des
// « programmes assistés par un modèle » : le MODÈLE écrit le calcul (« 2 * 4000 »), la
// PLATEFORME le fait. Même idée que la calculatrice de Khanmigo ou l'interpréteur de code
// de ChatGPT.
//
// Accepte : nombres (8000, 3,1 ou 3.1, 1e-3, 125·10^-6), + − * / ^ (puissance), × · ÷,
// parenthèses, constantes pi et e, et les fonctions ci-dessous (arguments séparés par « ; »
// ou par « , » suivie d'un espace : log2(1001), min(2; 3), min(2, 3)), dont les fonctions
// spéciales des cours : Q, erfc, erf, phi, qinv, erlangb, erlanga, erlangn, npv, irr, comb, fact, asin, deg, rad…
// Fonctions spéciales des cours de télécoms (précision relative ≈ 1e-7, largement suffisante
// pour une tolérance de 1 à 2 %).
// erfc : approximation de Tchebychev (Numerical Recipes, erfcc), erreur relative < 1,2e-7.
export function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z - 1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}
// Q(x) = P(X > x) pour X gaussienne centrée réduite (probabilités d'erreur, détection).
export const qfunc = (x) => 0.5 * erfc(x / Math.SQRT2);
// Q⁻¹(p), par dichotomie (0 < p < 1).
export function qinv(p) {
  if (!(p > 0 && p < 1)) throw new CalculatorError('qinv(p) : 0 < p < 1.');
  let lo = -40;
  let hi = 40;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (qfunc(mid) > p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
// Erlang B : probabilité de blocage pour un trafic A (Erl) offert à N circuits (récurrence stable).
export function erlangb(a, n) {
  if (!(a >= 0) || !Number.isInteger(n) || n < 0 || n > 100000) throw new CalculatorError('erlangb(A; N) : A ≥ 0, N entier ≥ 0.');
  let b = 1;
  for (let k = 1; k <= n; k++) b = (a * b) / (k + a * b);
  return b;
}
// Dimensionnement : le trafic maximal (Erl) qu'acceptent N circuits avec un blocage b, et le
// nombre minimal de circuits pour écouler un trafic A avec un blocage au plus b.
export function erlanga(n, b) {
  if (!Number.isInteger(n) || n < 1 || n > 100000 || !(b > 0 && b < 1)) throw new CalculatorError('erlanga(N; b) : N entier ≥ 1, 0 < b < 1.');
  let lo = 0;
  let hi = n * 10 + 100;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (erlangb(mid, n) > b) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}
export function erlangn(a, b) {
  if (!(a >= 0) || !(b > 0 && b < 1)) throw new CalculatorError('erlangn(A; b) : A ≥ 0, 0 < b < 1.');
  let blocking = 1;
  for (let n = 1; n <= 100000; n++) {
    blocking = (a * blocking) / (n + a * blocking);
    if (blocking <= b) return n;
  }
  throw new CalculatorError('erlangn : trafic trop élevé.');
}
// Finance : valeur actuelle nette au taux r de flux cf0 (aujourd'hui), cf1 (dans 1 an)…, et
// taux de rentabilité interne (le taux qui annule la VAN), par dichotomie.
export function npv(rate, ...flows) {
  if (!(rate > -1) || !flows.length) throw new CalculatorError('npv(taux; cf0; cf1; …) : taux > −1 et au moins un flux.');
  return flows.reduce((sum, cf, t) => sum + cf / (1 + rate) ** t, 0);
}
export function irr(...flows) {
  if (flows.length < 2) throw new CalculatorError('irr(cf0; cf1; …) : au moins deux flux.');
  let lo = -0.99;
  let hi = 10;
  const f = (r) => npv(r, ...flows);
  if (f(lo) * f(hi) > 0) throw new CalculatorError('irr : pas de changement de signe de la VAN entre −99 % et 1000 %.');
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}
function fact(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new CalculatorError('fact(n) : n entier entre 0 et 170.');
  let f = 1;
  for (let k = 2; k <= n; k++) f *= k;
  return f;
}
function comb(n, k) {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || n < k) throw new CalculatorError('comb(n; k) : 0 ≤ k ≤ n entiers.');
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return Math.round(c);
}

const FUNCTIONS = {
  erfc,
  erf: (x) => 1 - erfc(x),
  q: qfunc,
  qinv,
  phi: (x) => 1 - qfunc(x), // fonction de répartition de la loi normale centrée réduite
  erlangb,
  erlanga,
  erlangn,
  npv,
  irr,
  fact,
  comb,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  deg: (x) => (x * 180) / Math.PI,
  rad: (x) => (x * Math.PI) / 180,
  sqrt: Math.sqrt,
  log2: Math.log2,
  log10: Math.log10,
  log: Math.log10, // en télécoms, « log » désigne le logarithme décimal (dB)
  ln: Math.log,
  exp: Math.exp,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
};
const CONSTANTS = { pi: Math.PI, e: Math.E };
const MAX_LENGTH = 300;

export class CalculatorError extends Error {}

export function calculate(expression) {
  const source = normalize(expression);
  if (!source) throw new CalculatorError('Expression vide.');
  if (source.length > MAX_LENGTH) throw new CalculatorError('Expression trop longue.');
  const tokens = tokenize(source);
  let pos = 0;
  const peek = () => tokens[pos];
  const take = (value) => {
    const t = tokens[pos];
    if (value !== undefined && t?.value !== value) throw new CalculatorError(`« ${value} » attendu.`);
    pos += 1;
    return t;
  };

  // expression := terme (('+'|'-') terme)*
  const expressionRule = () => {
    let left = term();
    while (peek()?.value === '+' || peek()?.value === '-') {
      const op = take().value;
      const right = term();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  // terme := facteur (('*'|'/') facteur | facteur implicite)*   (2pi, 3(1+x) : multiplication implicite)
  const term = () => {
    let left = unary();
    for (;;) {
      const t = peek();
      if (t?.value === '*' || t?.value === '/') {
        take();
        const right = unary();
        if (t.value === '/' && right === 0) throw new CalculatorError('Division par zéro.');
        left = t.value === '*' ? left * right : left / right;
      } else if (t && (t.type === 'number' || t.type === 'name' || t.value === '(')) {
        left *= unary();
      } else {
        return left;
      }
    }
  };
  // unaire := ('-'|'+') unaire | puissance
  const unary = () => {
    if (peek()?.value === '-') {
      take();
      return -unary();
    }
    if (peek()?.value === '+') {
      take();
      return unary();
    }
    return power();
  };
  // puissance := atome ('^' unaire)?   (associative à droite : 2^3^2 = 2^9)
  const power = () => {
    const base = atom();
    if (peek()?.value === '^') {
      take();
      return base ** unary();
    }
    return base;
  };
  const atom = () => {
    const t = take();
    if (!t) throw new CalculatorError('Expression incomplète.');
    if (t.type === 'number') return t.value;
    if (t.value === '(') {
      const v = expressionRule();
      take(')');
      return v;
    }
    if (t.type === 'name') {
      if (t.value in CONSTANTS && peek()?.value !== '(') return CONSTANTS[t.value];
      const fn = FUNCTIONS[t.value];
      if (!fn) throw new CalculatorError(`Fonction inconnue : ${t.value}.`);
      take('(');
      const params = [expressionRule()];
      while (peek()?.value === ';') {
        take();
        params.push(expressionRule());
      }
      take(')');
      return fn(...params);
    }
    throw new CalculatorError(`Symbole inattendu : ${t.value}.`);
  };

  const value = expressionRule();
  if (pos < tokens.length) throw new CalculatorError(`Symbole inattendu : ${tokens[pos].value}.`);
  if (!Number.isFinite(value)) throw new CalculatorError('Résultat non fini.');
  return value;
}

// Écritures « de cours » ramenées à une seule forme.
function normalize(expression) {
  return String(expression ?? '')
    .toLowerCase()
    .replace(/[×·∙⋅]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/\*\*/g, '^')
    .replace(/,\s+/g, ';') // séparateur d'arguments : « min(2, 3) »
    .replace(/(\d),(\d)/g, '$1.$2') // virgule décimale : « 3,1 »
    .replace(/(\d)[\s  ]+(?=\d{3}\b)/g, '$1') // milliers : « 30 900 »
    .trim();
}

function tokenize(source) {
  const tokens = [];
  const re = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)|([a-z_][a-z0-9_]*)|([-+*/^();]))/gy;
  let match;
  let last = 0;
  while (last < source.length && (match = re.exec(source))) {
    if (match[1] !== undefined) tokens.push({ type: 'number', value: Number(match[1]) });
    else if (match[2] !== undefined) tokens.push({ type: 'name', value: match[2] });
    else tokens.push({ type: 'op', value: match[3] });
    last = re.lastIndex;
  }
  if (source.slice(last).trim()) throw new CalculatorError(`Caractère inattendu : « ${source.slice(last).trim()[0]} ».`);
  return tokens;
}
