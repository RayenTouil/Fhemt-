// Tests de la messagerie, par l'API : qui peut écrire à qui (shared/access-rules.js), les fils
// (repris au lieu d'être doublés), les non-lus, la confidentialité (404 pour un non-participant,
// aucun e-mail affiché) et la limite d'envoi.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createContainer } from '../src/container.js';
import { canMessage } from '../../shared/access-rules.js';
import { PasswordHasher } from '../src/security/PasswordHasher.js';

const DEMO_PASSWORD = 'fhemt-demo';
const servers = [];

async function start(overrides = {}) {
  const config = { ...loadConfig({}), dbFile: path.join(os.tmpdir(), `fhemt-inbox-${process.pid}-${servers.length}.json`), aiProvider: 'none', ...overrides };
  fs.rmSync(config.dbFile, { force: true });
  const container = await createContainer(config);
  const server = createApp(container).listen(0);
  await once(server, 'listening');
  servers.push({ server, file: config.dbFile });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, url, { as, body } = {}) => {
    const headers = { 'content-type': 'application/json' };
    if (as) headers.authorization = `Bearer ${as}`;
    const res = await fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const login = async (email, password = DEMO_PASSWORD) => (await call('POST', '/auth/login', { body: { email, password } })).body.token;
  return { container, call, login };
}

after(() => {
  for (const { server, file } of servers) {
    server.close();
    fs.rmSync(file, { force: true });
  }
});

test('la règle : qui peut commencer une conversation avec qui', () => {
  const amira = { id: 'u-amira', role: 'student' };
  const youssef = { id: 'u-youssef', role: 'student' };
  const sami = { id: 'u-teacher', role: 'teacher' };
  const leila = { id: 'u-teacher2', role: 'teacher' };
  const admin = { id: 'u-admin', role: 'admin' };
  const comnum = { ownerId: 'u-teacher', published: true };
  const enrolled = ['u-amira', 'u-youssef'];
  assert.equal(canMessage(amira, sami, comnum, enrolled), true); // étudiant -> son enseignant
  assert.equal(canMessage(sami, amira, comnum, enrolled), true); // enseignant -> son étudiant
  assert.equal(canMessage(amira, youssef, comnum, enrolled), false); // deux étudiants : non
  assert.equal(canMessage(amira, leila, comnum, enrolled), false); // pas l'enseignante de ce cours
  assert.equal(canMessage(amira, sami, comnum, []), false); // pas inscrite
  assert.equal(canMessage(leila, amira, comnum, enrolled), false); // pas son cours
  assert.equal(canMessage(amira, sami, null, enrolled), false); // un étudiant précise le cours
  assert.equal(canMessage(admin, youssef, null, []), true); // l'admin écrit à tout le monde
  assert.equal(canMessage(amira, admin, comnum, enrolled), false);
  assert.equal(canMessage(amira, amira, comnum, enrolled), false);
});

describe('/api/inbox', () => {
  let api;
  const t = {};
  before(async () => {
    api = await start();
    t.amira = await api.login('amira@fhemt.tn');
    t.youssef = await api.login('youssef@fhemt.tn');
    t.sami = await api.login('teacher@fhemt.tn');
    t.leila = await api.login('leila@fhemt.tn');
  });

  test('sans connexion : 401', async () => {
    assert.equal((await api.call('GET', '/inbox')).status, 401);
  });

  test('un étudiant écrit à l’enseignant de son cours ; l’enseignant lit et répond', async () => {
    const prep = await api.call('GET', '/inbox/new?to=u-teacher&courseId=c-comnum', { as: t.amira });
    assert.equal(prep.status, 200);
    assert.deepEqual(prep.body.recipient, { id: 'u-teacher', name: 'Dr. Sami Ben Salah', role: 'teacher' });
    assert.equal(prep.body.course.id, 'c-comnum');
    assert.equal(prep.body.threadId, null);

    const sent = await api.call('POST', '/inbox', { as: t.amira, body: { recipientId: 'u-teacher', courseId: 'c-comnum', text: '  Bonjour, une question sur Nyquist ?  ' } });
    assert.equal(sent.status, 201);
    assert.equal(sent.body.message.text, 'Bonjour, une question sur Nyquist ?');
    const threadId = sent.body.threadId;

    assert.deepEqual((await api.call('GET', '/inbox/unread', { as: t.sami })).body, { unread: 1 });
    const list = await api.call('GET', '/inbox', { as: t.sami });
    assert.equal(list.body.unread, 1);
    const [thread] = list.body.threads;
    assert.equal(thread.id, threadId);
    assert.deepEqual(thread.other, { id: 'u-amira', name: 'Amira', role: 'student' });
    assert.equal(thread.course.id, 'c-comnum');
    assert.equal(thread.lastMessage.preview, 'Bonjour, une question sur Nyquist ?');
    assert.ok(!JSON.stringify(list.body).includes('@')); // aucun e-mail n'est montré

    const opened = await api.call('GET', `/inbox/${threadId}`, { as: t.sami });
    assert.equal(opened.status, 200);
    assert.deepEqual(opened.body.messages.map((m) => m.senderId), ['u-amira']);
    assert.equal(opened.body.thread.unread, 0);
    assert.deepEqual((await api.call('GET', '/inbox/unread', { as: t.sami })).body, { unread: 0 }); // lu

    const reply = await api.call('POST', `/inbox/${threadId}`, { as: t.sami, body: { text: 'Oui, demande !' } });
    assert.equal(reply.status, 201);
    assert.deepEqual((await api.call('GET', '/inbox/unread', { as: t.amira })).body, { unread: 1 });

    // Écrire de nouveau pour le même cours : le même fil est repris.
    const again = await api.call('POST', '/inbox', { as: t.amira, body: { recipientId: 'u-teacher', courseId: 'c-comnum', text: 'Merci !' } });
    assert.equal(again.body.threadId, threadId);
    assert.equal((await api.call('GET', '/inbox/new?to=u-teacher&courseId=c-comnum', { as: t.amira })).body.threadId, threadId);
    const all = (await api.call('GET', `/inbox/${threadId}`, { as: t.amira })).body.messages.map((m) => m.text);
    assert.deepEqual(all, ['Bonjour, une question sur Nyquist ?', 'Oui, demande !', 'Merci !']);
  });

  test('un enseignant écrit à un étudiant de son cours, pas d’un autre cours', async () => {
    const ok = await api.call('POST', '/inbox', { as: t.sami, body: { recipientId: 'u-youssef', courseId: 'c-comnum', text: 'Pense à revoir le chapitre 2.' } });
    assert.equal(ok.status, 201);
    const refused = await api.call('POST', '/inbox', { as: t.leila, body: { recipientId: 'u-youssef', courseId: 'c-comnum', text: 'Bonjour' } });
    assert.equal(refused.status, 403);
  });

  test('refusé : deux étudiants, un enseignant d’un autre cours, un cours où l’étudiant n’est pas inscrit', async () => {
    for (const body of [
      { recipientId: 'u-youssef', courseId: 'c-comnum', text: 'Salut' },
      { recipientId: 'u-teacher2', courseId: 'c-comnum', text: 'Bonjour' },
      { recipientId: 'u-teacher2', courseId: 'c-reseaux', text: 'Bonjour' },
      { recipientId: 'u-teacher', courseId: null, text: 'Bonjour' },
    ]) {
      assert.equal((await api.call('POST', '/inbox', { as: t.amira, body })).status, 403, JSON.stringify(body));
    }
    assert.equal((await api.call('GET', '/inbox/new?to=u-youssef&courseId=c-comnum', { as: t.amira })).status, 403);
    assert.equal((await api.call('POST', '/inbox', { as: t.amira, body: { recipientId: 'u-inconnu', courseId: 'c-comnum', text: 'x' } })).status, 404);
  });

  test('un non-participant reçoit 404 (lecture et réponse)', async () => {
    const { threadId } = (await api.call('POST', '/inbox', { as: t.youssef, body: { recipientId: 'u-teacher', courseId: 'c-comnum', text: 'Question privée' } })).body;
    assert.equal((await api.call('GET', `/inbox/${threadId}`, { as: t.amira })).status, 404);
    assert.equal((await api.call('POST', `/inbox/${threadId}`, { as: t.leila, body: { text: 'Je m’invite' } })).status, 404);
    assert.equal((await api.call('GET', '/inbox/th-inconnu', { as: t.amira })).status, 404);
  });

  test('texte de 1 à 2 000 caractères', async () => {
    const empty = await api.call('POST', '/inbox', { as: t.amira, body: { recipientId: 'u-teacher', courseId: 'c-comnum', text: '   ' } });
    assert.equal(empty.status, 400);
    assert.ok(empty.body.fields.text);
    const long = await api.call('POST', '/inbox', { as: t.amira, body: { recipientId: 'u-teacher', courseId: 'c-comnum', text: 'x'.repeat(2001) } });
    assert.equal(long.status, 400);
  });

  test('l’administrateur écrit à tout le monde, même sans cours', async () => {
    const hasher = new PasswordHasher();
    const admin = await api.container.repositories.users.create({ email: 'admin@fhemt.tn', name: 'Admin', role: 'admin' });
    await api.container.repositories.credentials.save(admin.id, await hasher.hash('admin-mot-de-passe'));
    const token = await api.login('admin@fhemt.tn', 'admin-mot-de-passe');
    const res = await api.call('POST', '/inbox', { as: token, body: { recipientId: 'u-yasmine', text: 'Bienvenue sur Fhemt ?' } });
    assert.equal(res.status, 201);
    const yasmine = await api.login('yasmine@fhemt.tn');
    const [thread] = (await api.call('GET', '/inbox', { as: yasmine })).body.threads;
    assert.equal(thread.course, null);
    assert.equal(thread.other.role, 'admin');
    // Une fois le fil ouvert, Yasmine peut répondre.
    assert.equal((await api.call('POST', `/inbox/${thread.id}`, { as: yasmine, body: { text: 'Merci !' } })).status, 201);
  });
});

test('limite : au-delà de 30 messages en 10 minutes, 429', async () => {
  const api = await start({ messageLimits: { max: 3, windowMs: 10 * 60 * 1000 } });
  const token = await api.login('amira@fhemt.tn');
  const statuses = [];
  for (let i = 0; i < 4; i += 1) {
    statuses.push((await api.call('POST', '/inbox', { as: token, body: { recipientId: 'u-teacher', courseId: 'c-comnum', text: `Message ${i}` } })).status);
  }
  assert.deepEqual(statuses, [201, 201, 201, 429]);
});
