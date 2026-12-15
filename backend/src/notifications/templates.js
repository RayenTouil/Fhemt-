// Le contenu des e-mails : une version texte et une version HTML simple pour chacun.
// Tout ce qui vient d'un utilisateur est ÉCHAPPÉ dans la version HTML : un nom comme
// « <script>… » s'affiche tel quel, il n'est jamais interprété.

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);
// Un sujet d'e-mail tient sur une ligne.
const oneLine = (value) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim();

function layout(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="fr">
<body style="margin:0;padding:24px;background:#f6f7f9;font-family:Arial,Helvetica,sans-serif;color:#1d2433">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;padding:24px">
    <p style="margin:0 0 16px;font-size:18px;font-weight:bold">Fhemt ?</p>
    <h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(title)}</h1>
    ${bodyHtml}
  </div>
</body>
</html>`;
}

/** Le message du formulaire de contact, envoyé à l'équipe (« Répondre à » = la personne). */
export function contactEmail({ id, name, email, subject, message, userId, createdAt }) {
  const from = userId ? `compte ${userId}` : 'visiteur non connecté';
  const text = [
    'Nouveau message depuis le formulaire de contact de Fhemt ?',
    '',
    `De : ${name} <${email}> (${from})`,
    `Sujet : ${subject}`,
    `Reçu le : ${createdAt}`,
    '',
    message,
    '',
    `Réponds directement à cet e-mail pour écrire à ${name}. (Référence : ${id})`,
  ].join('\n');
  const html = layout(
    'Nouveau message de contact',
    `<p style="margin:0 0 8px"><strong>De :</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt; (${escapeHtml(from)})</p>
    <p style="margin:0 0 8px"><strong>Sujet :</strong> ${escapeHtml(subject)}</p>
    <p style="margin:0 0 16px;color:#5b6475"><strong>Reçu le :</strong> ${escapeHtml(createdAt)}</p>
    <div style="white-space:pre-wrap;border-left:4px solid #d7dbe3;padding:8px 12px;margin:0 0 16px">${escapeHtml(message)}</div>
    <p style="margin:0;color:#5b6475;font-size:13px">Réponds directement à cet e-mail pour écrire à ${escapeHtml(name)}. Référence : ${escapeHtml(id)}</p>`,
  );
  return { subject: oneLine(`[Contact] ${subject} · ${name}`), text, html };
}

/** Le lien « mot de passe oublié », envoyé à la personne qui l'a demandé. */
export function passwordResetEmail({ name, link, minutes }) {
  const text = [
    `Bonjour ${name},`,
    '',
    'Tu as demandé à changer ton mot de passe sur Fhemt ?. Ouvre ce lien pour en choisir un nouveau :',
    link,
    '',
    `Ce lien est valable ${minutes} minutes et ne sert qu'une fois.`,
    "Si tu n'as rien demandé, ignore cet e-mail : ton mot de passe ne change pas.",
  ].join('\n');
  const html = layout(
    'Choisis un nouveau mot de passe',
    `<p style="margin:0 0 16px">Bonjour ${escapeHtml(name)},</p>
    <p style="margin:0 0 16px">Tu as demandé à changer ton mot de passe sur Fhemt ?.</p>
    <p style="margin:0 0 16px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#1f5fd1;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px">Choisir un nouveau mot de passe</a></p>
    <p style="margin:0 0 8px;color:#5b6475;font-size:13px">Ce lien est valable ${minutes} minutes et ne sert qu'une fois. Si le bouton ne marche pas, copie cette adresse : ${escapeHtml(link)}</p>
    <p style="margin:0;color:#5b6475;font-size:13px">Si tu n'as rien demandé, ignore cet e-mail : ton mot de passe ne change pas.</p>`,
  );
  return { subject: 'Ton lien pour changer de mot de passe', text, html };
}
