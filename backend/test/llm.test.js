// Tests des clients d'IA, sans réseau : `fetchImpl` simule le serveur Ollama.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createLlmClient, DisabledLlmClient, GroqClient, OllamaClient } from '../src/ai/LlmClient.js';

const json = (status, body) => ({ status, ok: status < 400, json: async () => body, text: async () => JSON.stringify(body) });

test('Ollama : envoie le modèle, les messages et le mode JSON à /api/chat', async () => {
  const calls = [];
  const client = new OllamaClient({
    model: 'llama3.1:8b',
    fetchImpl: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return json(200, { message: { role: 'assistant', content: ' {"ok": true} ' } });
    },
  });
  const result = await client.completeJson([{ role: 'user', content: 'Bonjour' }], { maxTokens: 50 });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls[0].url, 'http://localhost:11434/api/chat');
  assert.equal(calls[0].body.model, 'llama3.1:8b');
  assert.equal(calls[0].body.stream, false);
  assert.equal(calls[0].body.format, 'json');
  assert.equal(calls[0].body.options.num_predict, 50);
  assert.equal(calls[0].body.keep_alive, '30m'); // le modèle reste chargé entre deux demandes
});

test('Ollama : warmUp() charge le modèle sans rien générer, et ne lève jamais d’erreur', async () => {
  let body;
  const client = new OllamaClient({ model: 'm', keepAlive: '1h', fetchImpl: async (url, init) => ((body = JSON.parse(init.body)), json(200, {})) });
  assert.equal(await client.warmUp(), true);
  // num_ctx identique aux vraies demandes : sinon Ollama rechargerait le modèle au premier appel
  assert.deepEqual(body, { model: 'm', messages: [], keep_alive: '1h', options: { num_ctx: 8192 } });
  const down = new OllamaClient({ model: 'm', fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  assert.equal(await down.warmUp(), false);
});

test('Ollama arrêté : 503 avec la commande à lancer', async () => {
  const client = new OllamaClient({ model: 'm', fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(client.complete([]), (err) => err.status === 503 && /ollama serve/.test(err.message));
});

test('modèle non téléchargé : 503 avec « ollama pull »', async () => {
  const client = new OllamaClient({ model: 'qwen2.5:7b', fetchImpl: async () => json(404, { error: 'model not found' }) });
  await assert.rejects(client.complete([]), (err) => err.status === 503 && /ollama pull qwen2.5:7b/.test(err.message));
});

test('ready() : vrai seulement si Ollama répond ET que le modèle est installé (résultat gardé 30 s)', async () => {
  let now = 0;
  let models = [{ name: 'mistral:latest' }];
  const client = new OllamaClient({ model: 'llama3.1:8b', now: () => now, fetchImpl: async () => json(200, { models }) });
  assert.equal(await client.ready(), false); // autre modèle seulement
  models = [{ name: 'llama3.1:8b' }];
  assert.equal(await client.ready(), false); // encore le résultat gardé
  now = 31_000;
  assert.equal(await client.ready(), true);
  const down = new OllamaClient({ model: 'm', fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  assert.equal(await down.ready(), false);
});

test('fabrique : AI_PROVIDER choisit le fournisseur', () => {
  assert.ok(createLlmClient(loadConfig({ AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'qwen2.5:7b' })) instanceof OllamaClient);
  assert.ok(createLlmClient(loadConfig({ AI_PROVIDER: 'groq', GROQ_API_KEY: 'k' })) instanceof GroqClient);
  assert.ok(createLlmClient(loadConfig({ AI_PROVIDER: 'groq' })) instanceof DisabledLlmClient); // sans clé
  assert.ok(createLlmClient(loadConfig({})) instanceof DisabledLlmClient);
  assert.equal(loadConfig({ AI_PROVIDER: 'ollama' }).ollamaModel, 'llama3.1:8b');
});
