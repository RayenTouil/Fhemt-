// Transformer un texte en VECTEUR (embedding), pour chercher dans le cours par le SENS et
// pas seulement par les mots (« trop lentement » retrouve « fe < 2B » et « repliement »).
//
// Contrat : Embedder. Implémentations :
//   - OllamaEmbedder : un petit modèle local (ex. qwen3-embedding:0.6b, 640 Mo, multilingue) ;
//                      il tourne même quand la conversation passe par Groq : le texte du cours
//                      est alors vectorisé sur le serveur ;
//   - null           : pas de modèle configuré -> la recherche reste lexicale (BM25).
export class Embedder {
  constructor() {
    if (new.target === Embedder) throw new TypeError('Embedder est abstraite.');
  }
  /** @returns {Promise<boolean>} */
  async ready() {
    return true;
  }
  /**
   * @param {string[]} texts
   * @param {{ kind?: 'query' | 'document' }} options une question et un passage du cours ne
   *   sont pas vectorisés de la même façon (les modèles récents attendent une consigne avant
   *   la question).
   * @returns {Promise<number[][]>} un vecteur NORMALISÉ par texte
   */
  // eslint-disable-next-line no-unused-vars
  embed(texts, options) {
    return Promise.reject(new Error(`${this.constructor.name}.embed() n'est pas implémentée.`));
  }
}

const QUERY_INSTRUCTION = 'Instruct: Étant donné la question d’un étudiant, retrouve les passages du cours qui y répondent\nQuery: ';

export class OllamaEmbedder extends Embedder {
  #lastCheck = { at: -Infinity, ok: false };

  constructor({ baseUrl = 'http://localhost:11434', model, timeoutMs = 60_000, keepAlive = '30m', fetchImpl = fetch, now = () => Date.now() }) {
    super();
    Object.assign(this, { baseUrl: baseUrl.replace(/\/+$/, ''), model, timeoutMs, keepAlive, fetch: fetchImpl, now });
  }

  async ready() {
    if (this.now() - this.#lastCheck.at < 30_000) return this.#lastCheck.ok;
    let ok = false;
    try {
      const res = await this.fetch(`${this.baseUrl}/api/tags`, { signal: AbortSignal.timeout(2000) });
      const names = res.ok ? ((await res.json()).models ?? []).map((m) => m.name) : [];
      ok = names.some((n) => n === this.model || n === `${this.model}:latest`);
    } catch {
      ok = false;
    }
    this.#lastCheck = { at: this.now(), ok };
    return ok;
  }

  async embed(texts, { kind = 'document' } = {}) {
    if (!texts.length) return [];
    const input = kind === 'query' ? texts.map((t) => QUERY_INSTRUCTION + t) : texts;
    const res = await this.fetch(`${this.baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: this.model, input, keep_alive: this.keepAlive }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new Error(`Ollama embed : réponse ${res.status}`);
    const { embeddings } = await res.json();
    if (!Array.isArray(embeddings) || embeddings.length !== texts.length) throw new Error('Ollama embed : réponse inattendue.');
    return embeddings.map(normalizeVector);
  }
}

// Pour les tests : un « sac de mots » déterministe (même mot -> même dimension).
export class FakeEmbedder extends Embedder {
  constructor({ dims = 64 } = {}) {
    super();
    this.dims = dims;
    this.calls = 0;
  }
  async embed(texts) {
    this.calls += 1;
    return texts.map((t) => {
      const v = new Array(this.dims).fill(0);
      for (const w of String(t).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[^a-z0-9]+/).filter(Boolean)) {
        let h = 0;
        for (const ch of w.slice(0, 6)) h = (h * 31 + ch.charCodeAt(0)) % this.dims;
        v[h] += 1;
      }
      return normalizeVector(v);
    });
  }
}

export function createEmbedder(config) {
  return config.ollamaEmbedModel
    ? new OllamaEmbedder({ baseUrl: config.ollamaUrl, model: config.ollamaEmbedModel, keepAlive: config.ollamaKeepAlive })
    : null;
}

export function normalizeVector(v) {
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

export function cosine(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
