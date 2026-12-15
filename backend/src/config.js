// La configuration de l'API, lue UNE fois dans les variables d'environnement.
// Aucun autre fichier ne lit process.env : tout passe par cet objet, ce qui rend chaque
// réglage visible ici et facile à remplacer dans les tests.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const DEV_SECRET = 'fhemt-dev-secret-ne-pas-utiliser-en-production';

const AI_PROVIDERS = ['groq', 'none'];
// Modèles Groq par défaut (choisis avec npm run eval:ai, voir docs/annexes/AGENT.md § 13).
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
export const DEFAULT_GROQ_FALLBACK = 'qwen/qwen3.8-27b';

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const tokenSecret = env.FHEMT_TOKEN_SECRET || (production ? '' : DEV_SECRET);
  if (!tokenSecret || tokenSecret.length < 32) {
    // Sans secret, n'importe qui pourrait fabriquer un jeton valide : on refuse de démarrer.
    throw new Error('FHEMT_TOKEN_SECRET (32 caractères minimum) est obligatoire en production.');
  }
  const aiProvider = (env.AI_PROVIDER || (env.GROQ_API_KEY ? 'groq' : 'none')).trim().toLowerCase();
  if (!AI_PROVIDERS.includes(aiProvider)) {
    throw new Error(`AI_PROVIDER doit valoir ${AI_PROVIDERS.join(' ou ')} (reçu : « ${aiProvider} »).`);
  }
  const appUrl = (env.APP_URL || 'http://localhost:4200').replace(/\/+$/, '');
  return {
    port: Number(env.PORT) || 3000,
    production,
    // Base de données : MongoDB si MONGODB_URI est définie (production, Atlas), sinon le
    // fichier JSON (développement sans réseau et tests). Le choix se fait dans container.js.
    mongoUri: env.MONGODB_URI || '',
    mongoDb: env.MONGODB_DB || 'fhemt',
    dbFile: env.FHEMT_DB_FILE || path.join(DATA_DIR, 'db.json'),
    seedDir: path.join(DATA_DIR, 'seed'),
    // Les deux comptes créés par « npm run db:seed » en production (aucun compte de démonstration).
    seedAccounts: {
      admin: { email: env.SEED_ADMIN_EMAIL || '', password: env.SEED_ADMIN_PASSWORD || '' },
      teacher: { email: env.SEED_TEACHER_EMAIL || '', password: env.SEED_TEACHER_PASSWORD || '' },
    },
    // E-mails : par l'API de Resend si RESEND_API_KEY existe, sinon écrits dans les logs.
    resendApiKey: env.RESEND_API_KEY || '',
    mailFrom: env.MAIL_FROM || 'Fhemt ? <noreply@fhemt.me>',
    // La boîte de l'équipe, qui reçoit les messages du formulaire de contact.
    contactTo: env.CONTACT_TO || '',
    // L'adresse du site (les liens des e-mails, ex. « mot de passe oublié »), sans « / » final.
    appUrl,
    tokenSecret,
    tokenTtlSeconds: Number(env.FHEMT_TOKEN_TTL) || 12 * 60 * 60, // 12 h
    // Origines autorisées à appeler l'API depuis un navigateur (séparées par des virgules).
    // Les sites qui peuvent appeler l'API depuis un navigateur. En production, jamais « * » :
    // CORS_ORIGINS, ou à défaut l'adresse du site (APP_URL).
    corsOrigins: env.CORS_ORIGINS
      ? env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
      : production
        ? [appUrl]
        : '*',
    // Tentatives de connexion permises par (adresse IP, e-mail) et par fenêtre de 15 min.
    loginAttempts: Number(env.FHEMT_LOGIN_ATTEMPTS) || 10,
    loginWindowMs: 15 * 60 * 1000,
    // « Mot de passe oublié », par fenêtre de 15 min : demandes par IP et par adresse (pas
    // d'envoi d'e-mails en masse), essais de lien par IP.
    resetLimits: { perIp: 10, perEmail: 3, attemptsPerIp: 10, windowMs: 15 * 60 * 1000 },
    // Messagerie : messages envoyés par personne et par fenêtre de 10 min.
    messageLimits: { max: 30, windowMs: 10 * 60 * 1000 },
    // IA : AI_PROVIDER = groq (API en ligne) ou none. Par défaut : groq s'il y a une clé,
    // sinon aucune IA (le reste de la plateforme fonctionne normalement).
    aiProvider,
    groqApiKey: env.GROQ_API_KEY || '',
    groqModel: env.GROQ_MODEL || DEFAULT_GROQ_MODEL,
    // Modèle(s) de secours quand le premier atteint son quota (séparés par des virgules ;
    // « none » = aucun).
    groqFallbackModels: (env.GROQ_FALLBACK_MODEL ?? DEFAULT_GROQ_FALLBACK)
      .split(',')
      .map((m) => m.trim())
      .filter((m) => m && m !== 'none'),
    // Demandes IA permises par utilisateur et par heure (protège le quota de la clé).
    aiRequestsPerHour: Number(env.FHEMT_AI_REQUESTS_PER_HOUR) || 30,
  };
}
