// Tests des outils de sécurité : empreintes, jetons signés, limite de tentatives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { PasswordHasher } from '../src/security/PasswordHasher.js';
import { RateLimiter } from '../src/security/RateLimiter.js';
import { TokenService } from '../src/security/TokenService.js';

const SECRET = 'x'.repeat(32);

test('mot de passe : empreinte salée, vérifiable, jamais en clair', async () => {
  const hasher = new PasswordHasher();
  const a = await hasher.hash('fhemt-demo');
  const b = await hasher.hash('fhemt-demo');
  assert.notEqual(a, b); // sel différent à chaque fois
  assert.ok(!a.includes('fhemt-demo'));
  assert.equal(await hasher.verify('fhemt-demo', a), true);
  assert.equal(await hasher.verify('mauvais', a), false);
  assert.equal(await hasher.verify('fhemt-demo', 'n-importe-quoi'), false);
});

test('jeton : valide, puis refusé s’il est modifié, signé avec un autre secret ou expiré', () => {
  let now = Date.now();
  const tokens = new TokenService({ secret: SECRET, ttlSeconds: 60, now: () => now });
  const token = tokens.issue('u-amira');
  assert.equal(tokens.verify(token), 'u-amira');

  const [h, , s] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'u-teacher', exp: 9e9 })).toString('base64url');
  assert.equal(tokens.verify(`${h}.${forged}.${s}`), null); // se faire passer pour l'enseignant
  assert.equal(new TokenService({ secret: 'y'.repeat(32), ttlSeconds: 60 }).verify(token), null);
  assert.equal(tokens.verify('u-teacher'), null); // l'ancien en-tête x-user-id ne marche plus

  now += 61_000;
  assert.equal(tokens.verify(token), null); // expiré
});

test('limite par échecs : retryAfter ne compte rien, reset oublie la clé', () => {
  let now = 0;
  const limiter = new RateLimiter({ max: 2, windowMs: 60_000, now: () => now });
  assert.equal(limiter.retryAfter('k'), 0);
  limiter.record('k');
  assert.equal(limiter.retryAfter('k'), 0); // 1 échec sur 2 permis
  limiter.record('k');
  assert.equal(limiter.retryAfter('k'), 60); // 2 échecs : il faut attendre
  assert.equal(limiter.retryAfter('k'), 60); // regarder ne compte pas
  limiter.reset('k');
  assert.equal(limiter.retryAfter('k'), 0);
  limiter.record('k');
  limiter.record('k');
  now = 60_000; // la fenêtre se rouvre
  assert.equal(limiter.retryAfter('k'), 0);
});

test('limite : 3 tentatives permises, la 4e attend, puis la fenêtre se rouvre', () => {
  let now = 0;
  const limiter = new RateLimiter({ max: 3, windowMs: 60_000, now: () => now });
  assert.deepEqual([1, 2, 3].map(() => limiter.hit('k')), [0, 0, 0]);
  assert.equal(limiter.hit('k'), 60);
  assert.equal(limiter.hit('autre'), 0); // une autre clé n'est pas touchée
  now = 60_000;
  assert.equal(limiter.hit('k'), 0);
});

test('configuration : la production refuse de démarrer sans secret', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /FHEMT_TOKEN_SECRET/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', FHEMT_TOKEN_SECRET: 'court' }), /32 caractères/);
  const mongo = 'mongodb://127.0.0.1:27017/fhemt';
  assert.equal(loadConfig({ NODE_ENV: 'production', FHEMT_TOKEN_SECRET: SECRET, MONGODB_URI: mongo }).tokenSecret, SECRET);
});

test('configuration : la production refuse de démarrer sans MongoDB (le disque serait effacé)', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production', FHEMT_TOKEN_SECRET: SECRET }), /MONGODB_URI/);
  assert.equal(loadConfig({}).mongoUri, ''); // en développement : le fichier JSON suffit
});
