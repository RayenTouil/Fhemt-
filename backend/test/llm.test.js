// Tests du client d'IA (Groq), sans réseau : `fetchImpl` simule l'API de Groq.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GROQ_FALLBACK, DEFAULT_GROQ_MODEL, loadConfig } from '../src/config.js';
import { createLlmClient, DisabledLlmClient, GroqClient } from '../src/ai/LlmClient.js';

const json = (status, body) => ({ status, ok: status < 400, json: async () => body, text: async () => JSON.stringify(body) });
const groq = (fetchImpl) => new GroqClient({ apiKey: 'cle-secrete-de-test', model: 'modele-test', fetchImpl });

test('Groq : envoie le modèle, les messages et le mode JSON, avec la clé en en-tête', async () => {
  const calls = [];
  const client = groq(async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return json(200, { choices: [{ message: { role: 'assistant', content: ' {"ok": true} ' } }] });
  });
  assert.deepEqual(await client.completeJson([{ role: 'user', content: 'Bonjour' }], { maxTokens: 50 }), { ok: true });
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls[0].headers.authorization, 'Bearer cle-secrete-de-test');
  assert.equal(calls[0].body.model, 'modele-test');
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
  assert.equal(loadConfig({}).groqModel, DEFAULT_GROQ_MODEL);
  assert.deepEqual(loadConfig({}).groqFallbackModels, [DEFAULT_GROQ_FALLBACK]);
  assert.deepEqual(loadConfig({ GROQ_FALLBACK_MODEL: 'none' }).groqFallbackModels, []);
  assert.deepEqual(loadConfig({ GROQ_FALLBACK_MODEL: 'a, b' }).groqFallbackModels, ['a', 'b']);
});

test('quota d’un modèle atteint (429) : le modèle de secours répond ; tous saturés : message clair', async () => {
  const asked = [];
  const answer = (busy) => async (url, init) => {
    const { model } = JSON.parse(init.body);
    asked.push(model);
    return busy.includes(model) ? json(429, {}) : json(200, { choices: [{ message: { content: `réponse de ${model}` } }] });
  };
  const client = new GroqClient({ apiKey: 'k', model: 'principal', fallbackModels: ['secours'], fetchImpl: answer(['principal']) });
  assert.equal(await client.complete([{ role: 'user', content: 'x' }]), 'réponse de secours');
  assert.deepEqual(asked, ['principal', 'secours']);
  const saturated = new GroqClient({ apiKey: 'k', model: 'principal', fallbackModels: ['secours'], fetchImpl: answer(['principal', 'secours']) });
  await assert.rejects(saturated.complete([]), (err) => err.code === 'ai_busy');
});

test('AI_PROVIDER n’accepte que groq ou none', () => {
  assert.throws(() => loadConfig({ AI_PROVIDER: 'local' }), /AI_PROVIDER doit valoir groq ou none/);
  assert.equal(loadConfig({ AI_PROVIDER: ' Groq ' }).aiProvider, 'groq');
});
