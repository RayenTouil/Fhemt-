// Tests de « mot de passe oublié », de bout en bout par l'API : la demande (même réponse que le
// compte existe ou non), le lien reçu par e-mail, le lien valable, expiré, déjà utilisé ou faux,
// et la déconnexion des anciennes sessions.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createContainer } from '../src/container.js';
import { InMemoryEmailSender } from '../src/notifications/EmailSender.js';
import { RESET_REQUESTED } from '../src/services/PasswordResetService.js';

const defaults = loadConfig({});
const config = {
  ...defaults,
  dbFile: path.join(os.tmpdir(), `fhemt-reset-${process.pid}.json`),
  appUrl: 'https://fhemt.me',
  aiProvider: 'none',
  // Tous les tests viennent de la même IP : la limite par IP est relevée, celle par adresse reste.
  resetLimits: { ...defaults.resetLimits, perIp: 100, attemptsPerIp: 100 },
};
const email = new InMemoryEmailSender();
let server;
let base;
let container;

before(async () => {
  fs.rmSync(config.dbFile, { force: true });
  container = await createContainer(config, { email });
  server = createApp(container).listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(() => {
  server.close();
  fs.rmSync(config.dbFile, { force: true });
});

async function call(method, url, body, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

// Demande un lien pour cette adresse et renvoie le jeton lu dans l'e-mail reçu.
async function requestLink(address) {
  email.sent.length = 0;
  const res = await call('POST', '/auth/forgot-password', { email: address });
  await container.services.passwordReset.idle();
  const link = email.sent[0]?.text.match(/https:\/\/fhemt\.me\/reset-password\?token=([\w-]+)/);
  return { res, token: link?.[1] ?? null };
}

describe('POST /api/auth/forgot-password', () => {
  test('compte inconnu : la même réponse, et aucun e-mail', async () => {
    const { res, token } = await requestLink('personne@fhemt.tn');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, message: RESET_REQUESTED });
    assert.equal(token, null);
    assert.equal(email.sent.length, 0);
  });

  test('compte connu : la même réponse, et un e-mail avec un lien vers le site', async () => {
    const { res, token } = await requestLink('Youssef@Fhemt.tn');
    assert.deepEqual(res.body, { ok: true, message: RESET_REQUESTED });
    assert.equal(email.sent.length, 1);
    assert.equal(email.sent[0].to, 'youssef@fhemt.tn');
    assert.ok(token && token.length >= 40); // 32 octets aléatoires en base64url
    assert.ok(email.sent[0].html.includes(`https://fhemt.me/reset-password?token=${token}`));
    // Seule l'empreinte est enregistrée, jamais le jeton.
    const stored = await container.repositories.passwordResets.findByTokenHash(createHash('sha256').update(token).digest('hex'));
    assert.ok(stored);
    assert.ok(!JSON.stringify(stored).includes(token));
  });

  test('une adresse mal écrite est refusée (400)', async () => {
    const res = await call('POST', '/auth/forgot-password', { email: 'pas-une-adresse' });
    assert.equal(res.status, 400);
    assert.ok(res.body.fields.email);
  });

  test('plus de 3 demandes pour la même adresse en 15 min : 429', async () => {
    const statuses = [];
    for (let i = 0; i < 4; i += 1) statuses.push((await call('POST', '/auth/forgot-password', { email: 'yasmine@fhemt.tn' })).status);
    await container.services.passwordReset.idle();
    assert.deepEqual(statuses, [200, 200, 200, 429]);
  });
});

describe('POST /api/auth/reset-password', () => {
  test('lien valable : nouveau mot de passe, anciennes sessions refusées', async () => {
    const oldSession = (await call('POST', '/auth/login', { email: 'amira@fhemt.tn', password: 'fhemt-demo' })).body.token;
    assert.equal((await call('GET', '/courses', null, oldSession)).status, 200);

    const { token } = await requestLink('amira@fhemt.tn');
    const res = await call('POST', '/auth/reset-password', { token, password: 'nouveau-mot-de-passe' });
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);

    assert.equal((await call('GET', '/courses', null, oldSession)).status, 401); // déconnectée
    assert.equal((await call('POST', '/auth/login', { email: 'amira@fhemt.tn', password: 'fhemt-demo' })).status, 401);
    const fresh = await call('POST', '/auth/login', { email: 'amira@fhemt.tn', password: 'nouveau-mot-de-passe' });
    assert.equal(fresh.status, 200);
    assert.equal((await call('GET', '/courses', null, fresh.body.token)).status, 200);

    // Le même lien une deuxième fois : refusé.
    const again = await call('POST', '/auth/reset-password', { token, password: 'encore-un-autre' });
    assert.equal(again.status, 400);
    assert.equal(again.body.code, 'used');
  });

  test('un nouveau lien rend les liens précédents inutilisables', async () => {
    const first = (await requestLink('teacher@fhemt.tn')).token;
    const second = (await requestLink('teacher@fhemt.tn')).token;
    assert.equal((await call('POST', '/auth/reset-password', { token: second, password: 'prof-nouveau-1' })).status, 200);
    const old = await call('POST', '/auth/reset-password', { token: first, password: 'prof-nouveau-2' });
    assert.equal(old.body.code, 'used');
  });

  test('lien expiré (plus de 30 min) : refusé avec un message clair', async () => {
    const token = 'jeton-expire-de-test-0123456789';
    const user = await container.repositories.users.findByEmail('leila@fhemt.tn');
    await container.repositories.passwordResets.create({
      userId: user.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const res = await call('POST', '/auth/reset-password', { token, password: 'nouveau-mot-de-passe' });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'expired');
    assert.match(res.body.error, /expiré/);
  });

  test('faux lien ou lien vide : refusé', async () => {
    assert.equal((await call('POST', '/auth/reset-password', { token: 'n-importe-quoi', password: 'nouveau-mot-de-passe' })).body.code, 'invalid');
    assert.equal((await call('POST', '/auth/reset-password', { password: 'nouveau-mot-de-passe' })).body.code, 'invalid');
  });

  test('mot de passe trop court : refusé, et le lien reste valable', async () => {
    const { token } = await requestLink('youssef@fhemt.tn');
    const short = await call('POST', '/auth/reset-password', { token, password: 'court' });
    assert.equal(short.status, 400);
    assert.equal(short.body.fields.password, 'Au moins 8 caractères.');
    assert.equal((await call('POST', '/auth/reset-password', { token, password: 'assez-long-maintenant' })).status, 200);
  });
});
