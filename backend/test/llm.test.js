// Tests du client d'IA (Groq), sans réseau : `fetchImpl` simule l'API de Groq.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createLlmClient, DisabledLlmClient, GroqClient } from '../src/ai/LlmClient.js';

const json = (status, body) => ({ status, ok: status < 400, json: async () => body, text: async () => JSON.stringify(body) });
const groq = (fetchImpl) => new GroqClient({ apiKey: 'cle-secrete-de-test', model: 'llama-3.3-70b-versatile', fetchImpl });

test('Groq : envoie le modèle, les messages et le mode JSON, avec la clé en en-tête', async () => {
  const calls = [];
  const client = groq(async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return json(200, { choices: [{ message: { role: 'assistant', content: ' {"ok": true} ' } }] });
  });
  assert.deepEqual(await client.completeJson([{ role: 'user', content: 'Bonjour' }], { maxTokens: 50 }), { ok: true });
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls[0].headers.authorization, 'Bearer cle-secrete-de-test');
  assert.equal(calls[0].body.model, 'llama-3.3-70b-versatile');
  assert.deepEqual(calls[0].body.response_format, { type: 'json_object' });
  assert.equal(calls[0].body.max_tokens, 50);
});

test('Groq très demandé (429) : un message clair et un code, pas une erreur 500', async () => {
  const client = groq(async () => json(429, { error: { message: 'Rate limit reached' } }));
  await assert.rejects(client.complete([{ role: 'user', content: 'x' }]), (err) => {
    assert.equal(err.status, 503);
    assert.equal(err.message, "L'assistant est très demandé, réessaie dans une minute.");
    assert.deepEqual(err.toJSON(), { error: err.message, code: 'ai_busy' });
    return true;
  });
  // Pareil en streaming (l'assistant).
  await assert.rejects(client.chat([{ role: 'user', content: 'x' }], { onDelta: () => {} }), (err) => err.code === 'ai_busy');
});

test('Groq : clé refusée ou serveur injoignable -> 503, sans jamais afficher la clé', async () => {
  const refused = groq(async () => json(401, { error: 'invalid key' }));
  await assert.rejects(refused.complete([]), (err) => err.status === 503 && !err.message.includes('cle-secrete'));
  const down = groq(async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(down.complete([]), (err) => err.status === 503 && /injoignable/.test(err.message));
});

test('fabrique : Groq si la clé existe, sinon l’IA est désactivée', () => {
  assert.ok(createLlmClient(loadConfig({ AI_PROVIDER: 'groq', GROQ_API_KEY: 'k' })) instanceof GroqClient);
  assert.ok(createLlmClient(loadConfig({ GROQ_API_KEY: 'k' })) instanceof GroqClient); // groq par défaut avec une clé
  assert.ok(createLlmClient(loadConfig({ AI_PROVIDER: 'groq' })) instanceof DisabledLlmClient); // sans clé
  assert.ok(createLlmClient(loadConfig({ AI_PROVIDER: 'none', GROQ_API_KEY: 'k' })) instanceof DisabledLlmClient);
  assert.ok(createLlmClient(loadConfig({})) instanceof DisabledLlmClient);
  assert.equal(loadConfig({}).aiProvider, 'none');
  assert.equal(loadConfig({}).groqModel, 'llama-3.3-70b-versatile');
});

test('AI_PROVIDER n’accepte que groq ou none', () => {
  assert.throws(() => loadConfig({ AI_PROVIDER: 'local' }), /AI_PROVIDER doit valoir groq ou none/);
  assert.equal(loadConfig({ AI_PROVIDER: ' Groq ' }).aiProvider, 'groq');
});
