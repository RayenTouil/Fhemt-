// L'envoi d'e-mails par l'API HTTP de Resend (https://resend.com/docs/api-reference/emails/send-email).
// Une requête HTTPS par e-mail ; la clé (RESEND_API_KEY) n'apparaît jamais dans une erreur.
import { EmailError, EmailSender } from './EmailSender.js';

const ENDPOINT = 'https://api.resend.com/emails';

export class ResendEmailSender extends EmailSender {
  #apiKey;
  constructor({ apiKey, from, timeoutMs = 10_000, fetch = globalThis.fetch }) {
    super();
    if (!apiKey) throw new Error('ResendEmailSender : RESEND_API_KEY manquante.');
    this.#apiKey = apiKey;
    this.from = from;
    this.timeoutMs = timeoutMs;
    this.fetch = fetch;
  }

  async send({ to, subject, text, html, replyTo }) {
    const body = { from: this.from, to: [to], subject, text, html };
    if (replyTo) body.reply_to = replyTo;
    let res;
    try {
      res = await this.fetch(ENDPOINT, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.#apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new EmailError(err?.name === 'TimeoutError' ? 'Resend ne répond pas (délai dépassé)' : 'Resend injoignable (réseau)');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // Ex. 403 « validation_error » quand le domaine d'envoi n'est pas encore vérifié.
      throw new EmailError(`Resend a refusé l'e-mail (HTTP ${res.status}${data?.name ? `, ${data.name}` : ''})`);
    }
    return { id: data?.id ?? '' };
  }
}
