// L'ENVOI D'E-MAILS, derrière un contrat (comme les repositories et le client d'IA).
//
// Les services ne connaissent que EmailSender.send() ; container.js choisit l'implémentation :
//  - ResendEmailSender : l'API HTTP de Resend (production). Pas de SMTP : l'offre gratuite de
//    Render bloque les ports SMTP.
//  - ConsoleEmailSender : écrit l'e-mail dans les logs (développement, sans clé).
//  - InMemoryEmailSender : garde les e-mails dans un tableau (tests).

export class EmailError extends Error {}

export class EmailSender {
  constructor() {
    if (new.target === EmailSender) throw new TypeError('EmailSender est abstraite : utilise une implémentation.');
  }

  /**
   * @param {{ to: string, subject: string, text: string, html: string, replyTo?: string }} email
   * @returns {Promise<{ id: string }>} l'identifiant donné par le service d'envoi
   */
  send(email) {
    return Promise.reject(new Error(`${this.constructor.name}.send() n'est pas implémentée.`));
  }
}

// Développement : l'e-mail est affiché dans le terminal de l'API (le lien « mot de passe
// oublié » s'y lit, par exemple). En production sans clé, seulement le destinataire et le sujet.
export class ConsoleEmailSender extends EmailSender {
  #count = 0;
  constructor({ showBody = true, log = console.log } = {}) {
    super();
    this.showBody = showBody;
    this.log = log;
  }
  async send({ to, subject, text, replyTo }) {
    this.#count += 1;
    const reply = replyTo ? ` · Répondre à : ${replyTo}` : '';
    this.log(`[e-mail non envoyé, pas de RESEND_API_KEY] À : ${to}${reply} · Sujet : ${subject}`);
    if (this.showBody) this.log(text.replace(/^/gm, '    '));
    return { id: `console-${this.#count}` };
  }
}

// Tests : les e-mails « envoyés » sont rangés dans `sent`. `fail` simule une panne d'envoi.
export class InMemoryEmailSender extends EmailSender {
  constructor() {
    super();
    this.sent = [];
    this.fail = false;
  }
  async send(email) {
    if (this.fail) throw new EmailError('envoi simulé en échec');
    this.sent.push(structuredClone(email));
    return { id: `test-${this.sent.length}` };
  }
}
