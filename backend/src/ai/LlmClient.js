// L'accès à un modèle de langage (LLM), derrière un CONTRAT.
//
// AiService ne connaît que LlmClient : il lui envoie des messages et reçoit du texte (ou du
// JSON). Implémentations :
//   - GroqClient        : l'API de Groq (compatible OpenAI), avec la clé GROQ_API_KEY. La
//                         question et les passages du cours utiles sont envoyés à Groq ;
//   - DisabledLlmClient : aucune clé configurée -> les fonctions IA répondent « non configurée »,
//                         et tout le reste de la plateforme fonctionne normalement ;
//   - FakeLlmClient     : pour les tests (réponses écrites à l'avance, aucun appel réseau).
// Le fournisseur est choisi par createLlmClient() (en bas de ce fichier) d'après AI_PROVIDER.
// Ajouter un fournisseur (Anthropic, OpenAI, Gemini…) = une sous-classe de plus et un cas de plus.
import { AiBusyError, BadGatewayError, ServiceUnavailableError } from '../domain/errors.js';

export class LlmClient {
  constructor() {
    if (new.target === LlmClient) throw new TypeError('LlmClient est abstraite.');
  }

  get enabled() {
    return true;
  }

  // Le fournisseur répond-il en ce moment ? (GET /api/ai/status : le site cache les boutons IA
  // sinon.) Configuré = prêt.
  async ready() {
    return this.enabled;
  }

  /**
   * @param {{ role: 'system'|'user'|'assistant', content: string }[]} messages
   * @param {{ json?: boolean, schema?: object, maxTokens?: number, temperature?: number }} options
   *   schema : la forme JSON attendue ; avec Groq, la réponse est demandée en mode JSON et
   *   l'appelant vérifie ensuite qu'elle respecte cette forme.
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
   *   options.onDelta(text) : si fourni, la réponse est STREAMÉE (le texte arrive morceau par
   *   morceau, comme dans ChatGPT) ; le résultat final est le même.
   * @returns {Promise<{ content: string, toolCalls: { id: string, name: string, arguments: object }[] }>}
   * Par défaut (fournisseur sans outils) : une réponse texte, sans appel d'outil.
   */
  async chat(messages, options = {}) {
    const plain = messages
      .filter((m) => m.role !== 'tool' && !(m.toolCalls?.length && !m.content))
      .map(({ role, content }) => ({ role, content }));
    const content = await this.complete(plain, options);
    options.onDelta?.(content);
    return { content, toolCalls: [] };
  }

  // Demande du JSON et le décode ; une réponse illisible devient une erreur 502.
  async completeJson(messages, options = {}) {
    const raw = await this.complete(messages, { ...options, json: true });
    try {
      return JSON.parse(stripFences(raw));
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
  async chat(messages, { tools = [], maxTokens = 1024, temperature = 0.3, onDelta } = {}) {
    const body = {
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
    };
    const message = onDelta ? await this.#stream(body, onDelta) : (await this.#post(body))?.choices?.[0]?.message ?? {};
    return {
      content: (message.content ?? '').trim(),
      toolCalls: (message.tool_calls ?? []).map((c) => ({
        id: c.id,
        name: c.function?.name,
        arguments: safeJson(c.function?.arguments),
      })),
    };
  }

  // fallbackModels : modèles essayés, dans l'ordre, quand le précédent répond 429. Sur l'offre
  // gratuite de Groq, chaque modèle a son propre quota (requêtes par jour, jetons par minute) :
  // un modèle de secours double la capacité.
  constructor({ apiKey, model, fallbackModels = [], baseUrl = 'https://api.groq.com/openai/v1', timeoutMs = 30_000, fetchImpl = fetch }) {
    super();
    this.#apiKey = apiKey;
    this.model = model;
    this.fallbackModels = fallbackModels.filter((m) => m && m !== model);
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

  // Streaming (Server-Sent Events) : le texte arrive par morceaux ; les appels d'outils aussi,
  // en fragments à recoller (par index).
  async #stream(body, onDelta) {
    const res = await this.#post({ ...body, stream: true }, { raw: true });
    let content = '';
    const calls = [];
    for await (const line of lines(res.body)) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') break;
      const delta = safeJson(data)?.choices?.[0]?.delta ?? {};
      if (delta.content) {
        content += delta.content;
        onDelta(delta.content);
      }
      for (const c of delta.tool_calls ?? []) {
        const call = (calls[c.index ?? 0] ??= { id: '', function: { name: '', arguments: '' } });
        if (c.id) call.id = c.id;
        if (c.function?.name) call.function.name += c.function.name;
        if (c.function?.arguments) call.function.arguments += c.function.arguments;
      }
    }
    return { content, tool_calls: calls.filter(Boolean) };
  }

  async #post(body, { raw = false } = {}) {
    const models = [this.model, ...this.fallbackModels];
    let res;
    for (const [i, model] of models.entries()) {
      try {
        res = await this.fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${this.#apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ ...body, model }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        const timeout = err?.name === 'TimeoutError';
        throw new ServiceUnavailableError(timeout ? "L'IA met trop de temps à répondre. Réessaie." : "L'IA est injoignable.");
      }
      // Quota du modèle atteint : le modèle de secours, s'il y en a un.
      if (res.status !== 429 || i === models.length - 1) break;
      await res.body?.cancel?.().catch(() => {});
    }
    // Trop de demandes chez Groq (limite du compte gratuit) : un message clair, pas une erreur 500.
    if (res.status === 429) throw new AiBusyError();
    if (res.status === 401 || res.status === 403) {
      console.error('Groq : clé refusée (vérifie GROQ_API_KEY).');
      throw new ServiceUnavailableError("L'IA n'est pas disponible (clé refusée par le fournisseur).");
    }
    if (!res.ok) {
      console.error(`Groq : réponse ${res.status}`, (await res.text()).slice(0, 300));
      throw new BadGatewayError("L'IA a renvoyé une erreur. Réessaie.");
    }
    return raw ? res : res.json();
  }
}

// Fabrique : le seul endroit qui choisit le fournisseur, d'après la configuration
// (AI_PROVIDER = groq | none ; par défaut groq s'il y a une clé, sinon aucun).
export function createLlmClient(config) {
  if (config.aiProvider === 'groq' && config.groqApiKey) {
    return new GroqClient({ apiKey: config.groqApiKey, model: config.groqModel, fallbackModels: config.groqFallbackModels });
  }
  return new DisabledLlmClient();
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
    const result = typeof out === 'string' ? { content: out, toolCalls: [] } : { content: out?.content ?? '', toolCalls: out?.toolCalls ?? [] };
    // Streaming simulé : le texte arrive mot par mot.
    if (options.onDelta && result.content) for (const piece of result.content.match(/\S+\s*/g) ?? []) options.onDelta(piece);
    return result;
  }
}

// Les lignes d'un flux HTTP (Server-Sent Events de Groq), au fur et à mesure.
async function* lines(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true });
    let at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (line) yield line;
    }
  }
  if (buffer.trim()) yield buffer.trim();
}

// Certains modèles entourent le JSON de ```json … ``` malgré la consigne.
function stripFences(text) {
  return String(text ?? '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
}

function safeJson(text) {
  try {
    const value = JSON.parse(text ?? '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}
