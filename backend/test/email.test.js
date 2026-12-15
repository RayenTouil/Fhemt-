// Tests de l'envoi d'e-mails : l'appel à l'API de Resend (simulé, aucun réseau), les erreurs
// sans la clé, l'écriture dans les logs et l'échappement du contenu des utilisateurs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConsoleEmailSender, EmailError, EmailSender } from '../src/notifications/EmailSender.js';
import { ResendEmailSender } from '../src/notifications/ResendEmailSender.js';
import { contactEmail, escapeHtml } from '../src/notifications/templates.js';

const KEY = 're_cle_secrete_de_test';
const email = { to: 'equipe@fhemt.me', subject: 'Sujet', text: 'Texte', html: '<p>Texte</p>', replyTo: 'eleve@fhemt.tn' };

function fakeFetch(status, body, calls = []) {
  return async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
}

test('Resend : une requête POST avec la clé, l’expéditeur et « Répondre à »', async () => {
  const calls = [];
  const sender = new ResendEmailSender({ apiKey: KEY, from: 'Fhemt ? <noreply@fhemt.me>', fetch: fakeFetch(200, { id: 'abc' }, calls) });
  assert.ok(sender instanceof EmailSender);
  assert.deepEqual(await sender.send(email), { id: 'abc' });
  const [{ url, init }] = calls;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(JSON.parse(init.body), {
    from: 'Fhemt ? <noreply@fhemt.me>',
    to: ['equipe@fhemt.me'],
    subject: 'Sujet',
    text: 'Texte',
    html: '<p>Texte</p>',
    reply_to: 'eleve@fhemt.tn',
  });
});

test('Resend : un refus devient une EmailError claire, sans la clé', async () => {
  const sender = new ResendEmailSender({ apiKey: KEY, from: 'x@fhemt.me', fetch: fakeFetch(403, { name: 'validation_error', message: 'domain not verified' }) });
  const err = await sender.send(email).catch((e) => e);
  assert.ok(err instanceof EmailError);
  assert.match(err.message, /HTTP 403, validation_error/);
  assert.ok(!err.message.includes(KEY));
});

test('Resend : une panne réseau devient une EmailError', async () => {
  const sender = new ResendEmailSender({
    apiKey: KEY,
    from: 'x@fhemt.me',
    fetch: async () => {
      throw new TypeError(`fetch failed (Bearer ${KEY})`);
    },
  });
  const err = await sender.send(email).catch((e) => e);
  assert.ok(err instanceof EmailError);
  assert.match(err.message, /injoignable/);
  assert.ok(!err.message.includes(KEY));
});

test('Console : en production, seulement le destinataire et le sujet (pas le contenu)', async () => {
  const lines = [];
  await new ConsoleEmailSender({ showBody: false, log: (l) => lines.push(l) }).send({ ...email, text: 'lien secret' });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /equipe@fhemt\.me.*Sujet/);
  assert.ok(!lines.join('').includes('lien secret'));
});

test('le contenu des utilisateurs est échappé dans la version HTML', () => {
  assert.equal(escapeHtml(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  const mail = contactEmail({ id: 'm-1', name: 'Ali\nBcc: x', email: 'a@a.tn', subject: 'Autre', message: '<script>x</script>', userId: null, createdAt: 'now' });
  assert.ok(!mail.html.includes('<script>'));
  assert.ok(mail.text.includes('<script>x</script>')); // la version texte reste lisible telle quelle
  assert.ok(!/[\r\n]/.test(mail.subject)); // un sujet tient sur une ligne
});
