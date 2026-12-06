// L'accès à un modèle de langage (LLM), derrière un CONTRAT.
//
// AiService ne connaît que LlmClient : il lui envoie des messages et reçoit du texte (ou du
// JSON). Implémentations :
//   - GroqClient        : l'API de Groq (compatible OpenAI), avec la clé de backend/.env ;
//   - DisabledLlmClient : aucune clé configurée -> les fonctions IA répondent « non configurée »,
//                         et tout le reste de la plateforme fonctionne normalement ;
//   - FakeLlmClient     : pour les tests (réponses écrites à l'avance, aucun appel réseau).
// Changer de fournisseur (Anthropic, OpenAI, Gemini) = écrire une sous-classe de plus et
// changer une ligne dans container.js.
import { BadGatewayError, ServiceUnavailableError } from '../domain/errors.js';

export class LlmClient {
  constructor() {
    if (new.target === LlmClient) throw new TypeError('LlmClient est abstraite.');
  }

  get enabled() {
    return true;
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

  constructor({ apiKey, model, baseUrl = 'https://api.groq.com/openai/v1', timeoutMs = 30_000, fetchImpl = fetch }) {
    super();
    this.#apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
  }

  async complete(messages, { json = false, maxTokens = 1024, temperature = 0.3 } = {}) {
    let res;
    try {
      res = await this.fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.#apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature,
          max_tokens: maxTokens,
          ...(json ? { response_format: { type: 'json_object' } } : {}),
        }),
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
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new BadGatewayError("L'IA a renvoyé une réponse vide.");
    return content.trim();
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
    return this.respond(messages, options);
  }
}
