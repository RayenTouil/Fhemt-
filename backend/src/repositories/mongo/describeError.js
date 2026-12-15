// Une erreur de connexion MongoDB, en mots simples et SANS rien recopier de son texte : les
// messages du pilote peuvent contenir l'adresse du cluster ou l'utilisateur. On s'en sert
// seulement pour reconnaître le type d'erreur (serveur, npm run db:check, npm run db:seed).
export function describeMongoError(err) {
  const text = [err?.name, err?.code, err?.codeName, err?.message, err?.cause?.message].join(' ');
  if (/MongoParseError|Invalid scheme|Invalid connection string|URI must/i.test(text)) {
    return 'format : MONGODB_URI est mal écrite';
  }
  if (/Authentication failed|AuthenticationFailed|bad auth/i.test(text)) {
    return 'authentification : utilisateur ou mot de passe refusé';
  }
  if (/querySrv|ENOTFOUND|EAI_AGAIN|ESERVFAIL|getaddrinfo/i.test(text)) {
    return 'DNS : adresse du cluster introuvable (nom du cluster ou DNS du réseau)';
  }
  if (/not authorized|Unauthorized/i.test(text)) {
    return "droits : l'utilisateur n'a pas accès à cette base";
  }
  if (/ServerSelection|ETIMEDOUT|ECONNRESET|ECONNREFUSED|timed out|SSL|TLS|certificate/i.test(text)) {
    return "réseau : cluster injoignable (liste d'accès IP d'Atlas, pare-feu, antivirus ou Wi-Fi)";
  }
  return `autre erreur (${err?.name ?? 'inconnue'})`;
}
