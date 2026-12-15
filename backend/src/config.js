// La configuration de l'API, lue UNE fois dans les variables d'environnement.
// Aucun autre fichier ne lit process.env : tout passe par cet objet, ce qui rend chaque
// réglage visible ici et facile à remplacer dans les tests.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const DEV_SECRET = 'fhemt-dev-secret-ne-pas-utiliser-en-production';

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const tokenSecret = env.FHEMT_TOKEN_SECRET || (production ? '' : DEV_SECRET);
  if (!tokenSecret || tokenSecret.length < 32) {
    // Sans secret, n'importe qui pourrait fabriquer un jeton valide : on refuse de démarrer.
    throw new Error('FHEMT_TOKEN_SECRET (32 caractères minimum) est obligatoire en production.');
  }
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
    appUrl: (env.APP_URL || 'http://localhost:4200').replace(/\/+$/, ''),
    tokenSecret,
    tokenTtlSeconds: Number(env.FHEMT_TOKEN_TTL) || 12 * 60 * 60, // 12 h
    // Origines autorisées à appeler l'API depuis un navigateur (séparées par des virgules).
    corsOrigins: env.CORS_ORIGINS ? env.CORS_ORIGINS.split(',').map((o) => o.trim()) : '*',
    // Tentatives de connexion permises par (adresse IP, e-mail) et par fenêtre de 15 min.
    loginAttempts: Number(env.FHEMT_LOGIN_ATTEMPTS) || 10,
    loginWindowMs: 15 * 60 * 1000,
    // « Mot de passe oublié », par fenêtre de 15 min : demandes par IP et par adresse (pas
    // d'envoi d'e-mails en masse), essais de lien par IP.
    resetLimits: { perIp: 10, perEmail: 3, attemptsPerIp: 10, windowMs: 15 * 60 * 1000 },
    // Messagerie : messages envoyés par personne et par fenêtre de 10 min.
    messageLimits: { max: 30, windowMs: 10 * 60 * 1000 },
    // IA : AI_PROVIDER = ollama (modèle local), groq (API en ligne) ou none.
    // Par défaut : groq s'il y a une clé, sinon aucune IA (le reste fonctionne normalement).
    aiProvider: (env.AI_PROVIDER || (env.GROQ_API_KEY ? 'groq' : 'none')).toLowerCase(),
    ollamaUrl: env.OLLAMA_URL || 'http://localhost:11434',
    ollamaModel: env.OLLAMA_MODEL || 'llama3.1:8b',
    ollamaTimeoutMs: Number(env.OLLAMA_TIMEOUT_MS) || 120_000,
    ollamaKeepAlive: env.OLLAMA_KEEP_ALIVE || '30m',
    ollamaNumCtx: Number(env.OLLAMA_NUM_CTX) || 8192,
    // Modèles qui « réfléchissent » (qwen3…) : OLLAMA_THINK=false pour des réponses directes.
    ollamaThink: env.OLLAMA_THINK === undefined || env.OLLAMA_THINK === '' ? undefined : env.OLLAMA_THINK !== 'false',
    // Recherche dans le cours par le sens (embeddings, avec Ollama) ; vide = recherche lexicale seule.
    ollamaEmbedModel: env.OLLAMA_EMBED_MODEL || '',
    groqApiKey: env.GROQ_API_KEY || '',
    groqModel: env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    // Demandes IA permises par utilisateur et par heure (protège le quota de la clé).
    aiRequestsPerHour: Number(env.FHEMT_AI_REQUESTS_PER_HOUR) || 30,
  };
}
