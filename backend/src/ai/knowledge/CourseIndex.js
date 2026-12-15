// LA RECHERCHE DANS LE COURS (RAG : « retrieval-augmented generation »).
//
// Avant de répondre, l'assistant retrouve les PASSAGES du cours qui répondent à la question,
// les donne au modèle, numérotés, et renvoie au site leurs SOURCES (chapitre › section, avec
// un lien qui ouvre la leçon à la bonne section). C'est ce que font NotebookLM, Perplexity ou
// le « Coach » de Coursera : une réponse vérifiable, pas une réponse « de mémoire ».
//
// 1. Découpage : une leçon -> un passage par section, plus l'introduction, les formules et
//    l'exemple résolu. Un passage = une idée, avec une ancre (#s-1, #formules…) : la source
//    pointe au bon endroit. (Mesuré dans le guide du projet : des pages entières citent la
//    mauvaise page ; des passages courts, 6 bonnes sur 6.)
// 2. Recherche LEXICALE (BM25) : retrouve les passages qui contiennent les mots de la question
//    (« QAM », « Shannon »), pondérés par leur rareté. Rapide, sans modèle ni service externe.
// 3. Fraîcheur : l'index d'un cours est reconstruit dès qu'une leçon ou un chapitre change
//    (signature updatedAt + titres).
//
// Contrat : KnowledgeIndex. Implémentation : InMemoryCourseIndex (suffisant pour des dizaines
// de cours). Passer à une recherche par le sens (embeddings, Qdrant…) = une autre
// implémentation de ce contrat, rien d'autre ne change.

export class KnowledgeIndex {
  constructor() {
    if (new.target === KnowledgeIndex) throw new TypeError('KnowledgeIndex est abstraite.');
  }
  /**
   * @param {string} courseId le cours où chercher (l'appelant a vérifié que l'utilisateur le voit)
   * @param {string} query
   * @param {{ k?: number, exclude?: string[] }} options exclude : chapitres à ignorer
   * @returns {Promise<Passage[]>} du plus pertinent au moins pertinent, `score` entre 0 et 1
   */
  // eslint-disable-next-line no-unused-vars
  search(courseId, query, options) {
    return Promise.reject(new Error(`${this.constructor.name}.search() n'est pas implémentée.`));
  }
  /** @returns {Promise<Passage[]>} les passages d'un chapitre, dans l'ordre de la leçon */
  // eslint-disable-next-line no-unused-vars
  chapter(concept) {
    return Promise.reject(new Error(`${this.constructor.name}.chapter() n'est pas implémentée.`));
  }
}

/**
 * @typedef {{ id: string, courseId: string, conceptId: string, chapter: string, heading: string,
 *   anchor: string, text: string, score?: number }} Passage
 */

// ---- Découpage d'une leçon en passages ----------------------------------------------------
export function passagesOf(concept, lesson) {
  const base = { courseId: concept.courseId, conceptId: concept.id, chapter: concept.title };
  const make = (anchor, heading, text) => ({ ...base, id: `${concept.id}#${anchor}`, anchor, heading, text: text.trim() });
  if (!lesson) return [make('resume', 'Résumé du chapitre', concept.summary ?? '')].filter((p) => p.text);
  const out = [make('intro', 'Introduction', `${concept.summary ?? ''} ${lesson.intro ?? ''}`)];
  lesson.sections.forEach((s, i) => out.push(make(`s-${i + 1}`, s.heading, s.body)));
  if (lesson.formulas?.length) {
    out.push(make('formules', 'Formules clés', lesson.formulas.map((f) => `${f.label} : ${f.expression}${f.note ? ` (${f.note})` : ''}`).join('\n')));
  }
  if (lesson.example) {
    const e = lesson.example;
    out.push(make('exemple', 'Exemple résolu', [e.statement, ...e.steps.map((s, i) => `${i + 1}. ${s}`), `Résultat : ${e.result}`].join('\n')));
  }
  return out.filter((p) => p.text);
}

// ---- Analyse lexicale (français) -----------------------------------------------------------
const STOPWORDS = new Set(
  ('a au aux avec ce ces c cela comme dans de des du d elle en est et eux il ils je j la le les leur lui l ma mais me mes moi mon ' +
    'ne nos notre nous on ou où par pas pour qu que qui quoi quel quelle quels quelles sa se ses si son sur ta te tes toi ton tu un une ' +
    'vos votre vous y est sont été être avoir a ont fait faire peut peux comment pourquoi combien explique expliquer moi dis donne ' +
    'cest quest ça cette cet ses très plus moins entre sans sous chez donc alors aussi bien tout tous toute toutes the of and')
    .split(' '),
);

// Minuscules, sans accents, sans mots vides ; un mot long est tronqué à 6 lettres, ce qui
// rapproche « échantillonnage », « échantillonner » et « échantillons » (racinisation simple).
export function tokens(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOPWORDS.has(w) && (w.length > 1 || /\d/.test(w)))
    .map((w) => (w.length > 6 && !/\d/.test(w) ? w.slice(0, 6) : w));
}

class Bm25 {
  constructor(docs, { k1 = 1.2, b = 0.75 } = {}) {
    this.k1 = k1;
    this.b = b;
    this.docs = docs.map((d) => {
      const tf = new Map();
      for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
      return { tf, length: d.length };
    });
    this.avg = this.docs.reduce((s, d) => s + d.length, 0) / (this.docs.length || 1);
    this.df = new Map();
    for (const d of this.docs) for (const t of d.tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
  }
  scores(query) {
    const n = this.docs.length;
    const terms = [...new Set(query)];
    return this.docs.map((d) => {
      let s = 0;
      for (const t of terms) {
        const f = d.tf.get(t);
        if (!f) continue;
        const df = this.df.get(t);
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        s += (idf * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * d.length) / this.avg));
      }
      return s;
    });
  }
}

// ---- L'index en mémoire --------------------------------------------------------------------
const round = (x) => Math.round(x * 100) / 100;

export class InMemoryCourseIndex extends KnowledgeIndex {
  #courses = new Map(); // courseId -> { signature, passages, bm25 }
  #building = new Map();

  /**
   * @param {{ concepts, lessons }} repositories
   * @param {{ minLexical?: number }} thresholds en dessous, un passage n'est PAS pertinent
   *   (c'est ce qui permet de dire « ce n'est pas dans le cours »). Calibré sur les leçons de
   *   démonstration : le meilleur passage d'une question du cours a un BM25 ≥ 3,6 ; une
   *   question hors cours (capitale, football, pizza, algorithmique) au plus 2,8.
   */
  constructor({ concepts, lessons }, { minLexical = 3.2 } = {}) {
    super();
    Object.assign(this, { concepts, lessons, minLexical });
  }

  // Construit l'index de chaque cours au démarrage, en arrière-plan.
  async warmUp(courseIds) {
    for (const id of courseIds) await this.#entry(id).catch(() => {});
  }

  async chapter(concept) {
    const entry = await this.#entry(concept.courseId);
    return entry.passages.filter((p) => p.conceptId === concept.id);
  }

  async search(courseId, query, { k = 4, exclude = [] } = {}) {
    const entry = await this.#entry(courseId);
    const keep = entry.passages.map((p) => !exclude.includes(p.conceptId));
    if (!keep.some(Boolean) || !String(query ?? '').trim()) return [];

    const lexical = entry.bm25.scores(tokens(query));
    return entry.passages
      .map((p, i) => ({ p, i }))
      .filter(({ i }) => keep[i] && lexical[i] >= this.minLexical)
      .sort((a, b) => lexical[b.i] - lexical[a.i])
      .slice(0, k)
      // Score lisible (0-1) : le BM25 ramené à 0-1.
      .map(({ p, i }) => ({
        ...p,
        score: round(Math.min(1, lexical[i] / (Math.max(this.minLexical, 1) * 4))),
        match: { lexical: round(lexical[i]) },
      }));
  }

  // L'index du cours, reconstruit si une leçon ou un chapitre a changé. Deux recherches
  // simultanées sur un index périmé ne le reconstruisent qu'une fois.
  async #entry(courseId) {
    const concepts = await this.concepts.findByCourse(courseId);
    const lessons = await Promise.all(concepts.map((c) => this.lessons.findByConcept(c.id)));
    const signature = concepts.map((c, i) => `${c.id}:${c.title}:${c.summary?.length ?? 0}:${lessons[i]?.updatedAt ?? '-'}`).join('|');
    const current = this.#courses.get(courseId);
    if (current?.signature === signature) return current;
    const key = `${courseId}|${signature}`;
    if (!this.#building.has(key)) {
      this.#building.set(
        key,
        this.#build(concepts, lessons, signature).finally(() => this.#building.delete(key)),
      );
    }
    const entry = await this.#building.get(key);
    this.#courses.set(courseId, entry);
    return entry;
  }

  async #build(concepts, lessons, signature) {
    const passages = concepts.flatMap((c, i) => passagesOf(c, lessons[i]));
    // Le titre du chapitre et de la section font partie du texte indexé.
    const bm25 = new Bm25(passages.map((p) => tokens(`${p.chapter}. ${p.heading}. ${p.text}`)));
    return { signature, passages, bm25 };
  }
}
