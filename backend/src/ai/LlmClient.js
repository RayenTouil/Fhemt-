// L'accès à un modèle de langage (LLM), derrière un CONTRAT.
//
// AiService ne connaît que LlmClient : il lui envoie des messages et reçoit du texte (ou du
// JSON). Implémentations :
//   - OllamaClient      : un modèle qui tourne SUR LA MACHINE avec Ollama (aucune clé, les
//                         données ne quittent pas le serveur) ;
//   - GroqClient        : l'API de Groq (compatible OpenAI), avec la clé de backend/.env ;
//   - DisabledLlmClient : aucune clé configurée -> les fonctions IA répondent « non configurée »,
//                         et tout le reste de la plateforme fonctionne normalement ;
//   - FakeLlmClient     : pour les tests (réponses écrites à l'avance, aucun appel réseau).
// Le fournisseur est choisi par createLlmClient() (en bas de ce fichier) d'après AI_PROVIDER.
// Ajouter un fournisseur (Anthropic, OpenAI, Gemini…) = une sous-classe de plus et un cas de plus.
import { BadGatewayError, ServiceUnavailableError } from '../domain/errors.js';

export class LlmClient {
  constructor() {
    if (new.target === LlmClient) throw new TypeError('LlmClient est abstraite.');
  }

  get enabled() {
    return true;
  }

  // Le fournisseur répond-il en ce moment ? (GET /api/ai/status : le site cache les boutons IA
  // sinon.) Par défaut : configuré = prêt ; OllamaClient vérifie vraiment.
  async ready() {
    return this.enabled;
  }

  /**
   * @param {{ role: 'system'|'user'|'assistant', content: string }[]} messages
   * @param {{ json?: boolean, maxTokens?: number, temperature?: number }} options
   * @returns {Promise<string>} le texte de la réponse (du JSON si json: true)
   */
  // eslint-disable-next-line no-unused-vars
  complete(messages, options = {}) {
    return Promise.reject(new Error(`${this.constructor.name}.complete() n'est pas implémentée.`));
  }

  /**
   * Une étape de conversation AVEC OUTILS (pour l'agent). Format interne, le même pour tous
   * les fournisseurs (chaque sous-classe le convertit) :
   *   messages : { role: 'system'|'user'|'assistant', content, toolCalls? }
   *              | { role: 'tool', toolCallId, name, content }
   *   tools    : [{ name, description, parameters (schéma JSON) }]
   * @returns {Promise<{ content: string, toolCalls: { id: string, name: string, arguments: object }[] }>}
   * Par défaut (fournisseur sans outils) : une réponse texte, sans appel d'outil.
   */
  async chat(messages, options = {}) {
    const plain = messages
      .filter((m) => m.role !== 'tool' && !(m.toolCalls?.length && !m.content))
      .map(({ role, content }) => ({ role, content }));
    return { content: await this.complete(plain, options), toolCalls: [] };
  }

  // Demande du JSON et le décode ; une réponse illisible devient une erreur 502.
  async completeJson(messages, options = {}) {
    const raw = await this.complete(messages, { ...options, json: true });
    try {
      return JSON.parse(raw);
    } catch {
      throw new BadGatewayError("L'IA a renvoyé une réponse illisible. Réessaie.");
    }
  }
}

export class DisabledLlmClient extends LlmClient {
  get enabled() {
    return false;
  }
  complete() {
    return Promise.reject(
      new ServiceUnavailableError("L'IA n'est pas configurée sur ce serveur (clé GROQ_API_KEY absente)."),
    );
  }
}

export class GroqClient extends LlmClient {
  #apiKey;

  // Format OpenAI : les arguments d'un outil sont une CHAÎNE JSON, et chaque résultat
  // d'outil cite l'identifiant de l'appel.
  async chat(messages, { tools = [], maxTokens = 1024, temperature = 0.3 } = {}) {
    const data = await this.#post({
      model: this.model,
      messages: messages.map((m) => {
        if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
        if (m.toolCalls?.length) {
          return {
            role: 'assistant',
            content: m.content || null,
            tool_calls: m.toolCalls.map((c) => ({
              id: c.id,
              type: 'function',
              function: { name: c.name, arguments: JSON.stringify(c.arguments ?? {}) },
            })),
          };
        }
        return { role: m.role, content: m.content };
      }),
      temperature,
      max_tokens: maxTokens,
      ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })) } : {}),
    });
    const message = data?.choices?.[0]?.message ?? {};
    return {
      content: (message.content ?? '').trim(),
      toolCalls: (message.tool_calls ?? []).map((c) => ({
        id: c.id,
        name: c.function?.name,
        arguments: safeJson(c.function?.arguments),
      })),
    };
  }

  constructor({ apiKey, model, baseUrl = 'https://api.groq.com/openai/v1', timeoutMs = 30_000, fetchImpl = fetch }) {
    super();
    this.#apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
  }

  async complete(messages, { json = false, maxTokens = 1024, temperature = 0.3 } = {}) {
    const data = await this.#post({
      model: this.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    });
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new BadGatewayError("L'IA a renvoyé une réponse vide.");
    return content.trim();
  }

  async #post(body) {
    let res;
    try {
      res = await this.fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.#apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const timeout = err?.name === 'TimeoutError';
      throw new ServiceUnavailableError(timeout ? "L'IA met trop de temps à répondre. Réessaie." : "L'IA est injoignable.");
    }
    if (res.status === 429) throw new ServiceUnavailableError("L'IA est très sollicitée en ce moment. Réessaie dans une minute.");
    if (res.status === 401 || res.status === 403) {
      console.error('Groq : clé refusée (vérifie GROQ_API_KEY).');
      throw new ServiceUnavailableError("L'IA n'est pas disponible (clé refusée par le fournisseur).");
    }
    if (!res.ok) {
      console.error(`Groq : réponse ${res.status}`, (await res.text()).slice(0, 300));
      throw new BadGatewayError("L'IA a renvoyé une erreur. Réessaie.");
    }
    return res.json();
  }
}

// Ollama (https://ollama.com) : un modèle local, servi sur http://localhost:11434.
// API native : POST /api/chat { model, messages, stream: false, format: 'json'?, options }.
export class OllamaClient extends LlmClient {
  #lastCheck = { at: -Infinity, ok: false };

  constructor({
    baseUrl = 'http://localhost:11434',
    model,
    timeoutMs = 120_000,
    keepAlive = '30m',
    fetchImpl = fetch,
    now = () => Date.now(),
  }) {
    super();
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.model = model;
    this.timeoutMs = timeoutMs; // un modèle local sur un portable peut être lent
    // Combien de temps Ollama garde le modèle en mémoire après une demande (par défaut 5 min
    // chez Ollama) : recharger le modèle peut prendre plus d'une minute au premier appel.
    this.keepAlive = keepAlive;
    this.fetch = fetchImpl;
    this.now = now;
  }

  // Ollama tourne-t-il, et le modèle est-il téléchargé ? Résultat gardé 30 s.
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

  // Charge le modèle en mémoire (GPU) sans rien générer : appelé au démarrage du serveur pour
  // que le premier étudiant n'attende pas le chargement. Ne lève jamais d'erreur.
  async warmUp() {
    try {
      const res = await this.fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: this.model, messages: [], keep_alive: this.keepAlive }),
        signal: AbortSignal.timeout(this.timeoutMs * 2),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async complete(messages, { json = false, maxTokens = 1024, temperature = 0.3 } = {}) {
    const message = await this.#chatRequest({
      messages,
      ...(json ? { format: 'json' } : {}),
      options: { temperature, num_predict: maxTokens },
    });
    const content = message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new BadGatewayError("L'IA locale a renvoyé une réponse vide.");
    return content.trim();
  }

  // Format natif d'Ollama : les arguments d'un outil sont un OBJET, et un résultat d'outil
  // porte le nom de l'outil (tool_name).
  async chat(messages, { tools = [], maxTokens = 1024, temperature = 0.3 } = {}) {
    const message = await this.#chatRequest({
      messages: messages.map((m) => {
        if (m.role === 'tool') return { role: 'tool', tool_name: m.name, content: m.content };
        if (m.toolCalls?.length) {
          return {
            role: 'assistant',
            content: m.content ?? '',
            tool_calls: m.toolCalls.map((c) => ({ function: { name: c.name, arguments: c.arguments ?? {} } })),
          };
        }
        return { role: m.role, content: m.content };
      }),
      ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })) } : {}),
      options: { temperature, num_predict: maxTokens },
    });
    return {
      content: (message?.content ?? '').trim(),
      toolCalls: (message?.tool_calls ?? []).map((c, i) => ({
        id: `call_${i}`,
        name: c.function?.name,
        arguments: typeof c.function?.arguments === 'string' ? safeJson(c.function.arguments) : (c.function?.arguments ?? {}),
      })),
    };
  }

  async #chatRequest(extra) {
    let res;
    try {
      res = await this.fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: this.model, stream: false, keep_alive: this.keepAlive, ...extra }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError') {
        throw new ServiceUnavailableError("L'IA locale met trop de temps à répondre. Réessaie, ou choisis un modèle plus léger.");
      }
      throw new ServiceUnavailableError("L'IA locale (Ollama) est injoignable : lance Ollama sur le serveur (« ollama serve »).");
    }
    if (res.status === 404) {
      throw new ServiceUnavailableError(`Le modèle « ${this.model} » n'est pas installé : lance « ollama pull ${this.model} ».`);
    }
    if (!res.ok) {
      console.error(`Ollama : réponse ${res.status}`, (await res.text()).slice(0, 300));
      throw new BadGatewayError("L'IA locale a renvoyé une erreur. Réessaie.");
    }
    return (await res.json())?.message;
  }
}

// Fabrique : le seul endroit qui choisit le fournisseur, d'après la configuration
// (AI_PROVIDER = ollama | groq | none ; par défaut groq s'il y a une clé, sinon aucun).
export function createLlmClient(config) {
  switch (config.aiProvider) {
    case 'ollama':
      return new OllamaClient({
        baseUrl: config.ollamaUrl,
        model: config.ollamaModel,
        timeoutMs: config.ollamaTimeoutMs,
        keepAlive: config.ollamaKeepAlive,
      });
    case 'groq':
      return config.groqApiKey
        ? new GroqClient({ apiKey: config.groqApiKey, model: config.groqModel })
        : new DisabledLlmClient();
    default:
      return new DisabledLlmClient();
  }
}

// Pour les tests : `respond(messages, options)` renvoie le texte voulu ; les appels sont gardés.
export class FakeLlmClient extends LlmClient {
  constructor(respond) {
    super();
    this.respond = respond;
    this.calls = [];
  }
  async complete(messages, options = {}) {
    this.calls.push({ messages, options });
    const out = await this.respond(messages, options);
    return typeof out === 'string' ? out : (out?.content ?? '');
  }
  // `respond` peut renvoyer un texte, ou { content, toolCalls } pour simuler un appel d'outil.
  async chat(messages, options = {}) {
    this.calls.push({ messages, options });
    const out = await this.respond(messages, options);
    return typeof out === 'string' ? { content: out, toolCalls: [] } : { content: out?.content ?? '', toolCalls: out?.toolCalls ?? [] };
  }
}

function safeJson(text) {
  try {
    const value = JSON.parse(text ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}
