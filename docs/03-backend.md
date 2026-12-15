# 03 · Le backend, expliqué pas à pas

Le backend est une **API** : un programme qui reçoit des requêtes HTTP et répond en JSON.
Il est écrit en JavaScript (Node.js), avec **Express 5**.
Il ne dépend que de 4 paquets : `express`, `cors`, `helmet` et `mongodb`.

## 1. L'arborescence, fichier par fichier

```
backend/
├── package.json          les commandes (npm start, npm test…) et les 4 dépendances
├── .env.example          la liste des variables d'environnement, sans valeur
├── data/
│   ├── seed/             le contenu de départ : cours, chapitres, leçons, questions, examens
│   ├── packs/            un fichier par vrai cours ; npm run seed:build les vérifie et les copie dans seed/
│   └── db.json           la base de développement (créée au premier lancement, jamais publiée)
├── scripts/
│   ├── db-seed.mjs       npm run db:seed : remplit MongoDB (cours + compte admin + compte enseignant)
│   ├── db-check.mjs      npm run db:check : vérifie la connexion à MongoDB
│   ├── build-seed.mjs    npm run seed:build : packs → fichiers seed
│   └── smoke.sh          un test rapide de l'API en ligne
├── eval/ai-eval.js       npm run eval:ai : note l'assistant avec le vrai modèle Groq
├── test/                 les tests automatiques (voir 07-tests.md)
└── src/
    ├── server.js         DÉMARRE l'API : lit la config, construit le container, écoute le port
    ├── app.js            CONSTRUIT l'application Express : sécurité, CORS, routes, erreurs
    ├── config.js         lit les variables d'environnement, UNE seule fois
    ├── container.js      crée tous les objets et les relie (injection de dépendances)
    ├── reset.js          npm run reset : remet db.json à l'état des seeds
    ├── routes/           une route = une adresse de l'API (13 fichiers, voir 04-api.md)
    ├── middleware/
    │   ├── auth.js       requireUser, optionalUser, requireRole : qui est connecté, avec quel rôle
    │   ├── rate-limit.js limite le nombre de tentatives sur une route
    │   └── errors.js     transforme toute erreur en réponse JSON propre
    ├── services/         les RÈGLES du métier (aucun code Express, aucun code MongoDB)
    │   ├── AuthService.js            inscription, connexion, vérification du jeton
    │   ├── PasswordResetService.js   mot de passe oublié
    │   ├── CourseAccessPolicy.js     qui peut voir, étudier, modifier un cours
    │   ├── CourseService.js          cours, chapitres, leçons
    │   ├── LearningService.js        quiz, maîtrise, parcours
    │   ├── ExamService.js            examens blancs et leur correction
    │   ├── TeacherService.js         carte de chaleur, questions de l'enseignant
    │   ├── ProfileService.js         nom et préférences d'affichage
    │   ├── ContactService.js         formulaire de contact
    │   └── InboxService.js           messagerie
    ├── repositories/     le STOCKAGE
    │   ├── contracts.js  les contrats : la liste des méthodes de chaque « dépôt »
    │   ├── common.js     petits outils partagés (identifiants, dates)
    │   ├── json/         implémentation « fichier JSON » (développement, tests)
    │   └── mongo/        implémentation « MongoDB » (production) + seed.js
    ├── notifications/
    │   ├── EmailSender.js        le contrat + ConsoleEmailSender + InMemoryEmailSender (tests)
    │   ├── ResendEmailSender.js  l'implémentation réelle, par l'API de Resend
    │   └── templates.js          le texte des e-mails
    ├── security/
    │   ├── PasswordHasher.js     empreinte des mots de passe (scrypt)
    │   ├── TokenService.js       jetons de session signés (HMAC-SHA256)
    │   └── RateLimiter.js        compteur de tentatives par fenêtre de temps
    ├── domain/errors.js  les erreurs de l'application, chacune avec son statut HTTP
    ├── content/packs.js  lecture et vérification des packs de cours
    └── ai/               l'assistant IA
        ├── LlmClient.js          le contrat + GroqClient + DisabledLlmClient + FakeLlmClient (tests)
        ├── AssistantService.js   l'assistant du panneau : mémoire, droits, quota
        ├── AssistantAgent.js     l'agent : contexte, recherche, outils, réponse
        ├── AiService.js          les fonctions IA ciblées (tuteur, explication, bilan…)
        ├── knowledge/CourseIndex.js   recherche dans le cours (BM25)
        ├── guards/AnswerGuard.js      ne jamais donner la réponse d'un quiz en cours
        ├── tools/                     les outils que l'agent peut appeler (lecture seule)
        └── interactions/              les consignes (prompts) de chaque fonction IA
```

Le dossier `shared/`, à la racine, est utilisé par le backend ET le frontend :
règles de maîtrise, validation des formulaires, types de questions, règles d'accès.

## 2. Le patron « contrat + implémentations »

### L'idée

Un **contrat** dit *ce qu'on peut faire*, sans dire *comment*.
Exemple : « trouver un utilisateur par son e-mail ».

Une **implémentation** dit *comment* : avec un fichier JSON, ou avec MongoDB.

```mermaid
flowchart TB
  S["AuthService<br/>(les règles)"] --> C["UserRepository<br/>contracts.js"]
  C --> J["version JSON<br/>repositories/json/"]
  C --> M["version MongoDB<br/>repositories/mongo/"]
```

Le service ne parle qu'au contrat. Il ne sait pas où sont les données.

### Les contrats du projet

| Contrat (`repositories/contracts.js`) | Données |
|---|---|
| `UserRepository`, `CredentialRepository` | comptes et empreintes de mot de passe |
| `CourseRepository`, `EnrollmentRepository` | cours et inscriptions |
| `ConceptRepository`, `LessonRepository`, `QuestionRepository` | chapitres, leçons, questions |
| `MasteryRepository`, `AnswerRepository` | niveaux de maîtrise et historique des réponses |
| `ExamRepository`, `ExamAttemptRepository` | examens blancs et copies |
| `ConversationRepository` | conversations avec l'assistant |
| `InboxRepository`, `DirectMessageRepository` | fils et messages de la messagerie |
| `PasswordResetRepository` | demandes « mot de passe oublié » |
| `ContactMessageRepository` | messages du formulaire de contact |

Chaque contrat est une classe dont les méthodes lèvent « non implémenté ».
Les versions JSON et MongoDB les remplacent toutes.

Les **services externes** suivent le même patron :

| Contrat | Production | Développement | Tests |
|---|---|---|---|
| `EmailSender` | `ResendEmailSender` | `ConsoleEmailSender` (écrit dans le terminal) | `InMemoryEmailSender` |
| `LlmClient` | `GroqClient` | `DisabledLlmClient` (IA coupée) | `FakeLlmClient` (réponses écrites d'avance) |

### Pourquoi ce choix

1. **Tester sans Internet.** Les tests utilisent un fichier JSON temporaire, de faux e-mails et une fausse IA.
   Ils sont rapides et donnent toujours le même résultat.
2. **Changer de base sans toucher aux routes.** Le passage du JSON à MongoDB n'a modifié aucune route ni aucun service.
3. **Garantir que les deux versions se comportent pareil.** Le fichier `test/contracts/repositories.js`
   contient une seule suite de tests, lancée sur la version JSON ET sur la version MongoDB.

### Qui choisit l'implémentation ?

`container.js`, au démarrage :

- `MONGODB_URI` présente → MongoDB ; sinon → fichier JSON ;
- `RESEND_API_KEY` présente → Resend ; sinon → console ;
- `GROQ_API_KEY` présente → Groq ; sinon → IA désactivée.

Les tests passent leurs propres objets à `createContainer(config, { llm, email })`.

## 3. `config.js` et les variables d'environnement

Une **variable d'environnement** est un réglage donné au programme de l'extérieur.
En local, elles sont dans `backend/.env` (jamais publié). Sur Render, dans le tableau de bord.
**Seul `config.js` lit `process.env`.** Les autres fichiers reçoivent un objet `config`.

| Variable | Rôle | Par défaut |
|---|---|---|
| `NODE_ENV` | `production` active les contrôles stricts | — |
| `PORT` | le port d'écoute | `3000` |
| `MONGODB_URI` | l'adresse de MongoDB Atlas (`mongodb+srv://<utilisateur>:<mot_de_passe>@<cluster>/…`) | absente = fichier JSON |
| `MONGODB_DB` | le nom de la base | `fhemt` |
| `FHEMT_DB_FILE` | le fichier JSON de développement | `backend/data/db.json` |
| `FHEMT_TOKEN_SECRET` | la clé qui signe les jetons (32 caractères minimum) | **obligatoire** en production |
| `FHEMT_TOKEN_TTL` | durée d'une session, en secondes | 12 h |
| `FHEMT_LOGIN_ATTEMPTS` | tentatives de connexion par 15 min | `10` |
| `APP_URL` | l'adresse du site (liens des e-mails) | `http://localhost:4200` |
| `CORS_ORIGINS` | les sites autorisés à appeler l'API | `APP_URL` en production |
| `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO` | e-mails : clé, expéditeur, destinataire du contact | absente = console |
| `AI_PROVIDER` | `groq` ou `none` | `groq` s'il y a une clé |
| `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_FALLBACK_MODEL` | IA : clé, modèle principal, modèle(s) de secours | `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` |
| `FHEMT_AI_REQUESTS_PER_HOUR` | demandes IA par utilisateur et par heure | `30` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_TEACHER_EMAIL`, `SEED_TEACHER_PASSWORD` | les deux comptes créés par `npm run db:seed` | — |

En production, sans `FHEMT_TOKEN_SECRET` valide, l'API **refuse de démarrer** :
sinon, n'importe qui pourrait fabriquer un jeton.

## 4. Le parcours complet d'une requête : la connexion

```mermaid
sequenceDiagram
  participant N as Navigateur
  participant A as app.js
  participant L as rate-limit
  participant R as routes/auth.js
  participant S as AuthService
  participant U as UserRepository
  participant H as PasswordHasher
  participant T as TokenService
  participant DB as MongoDB
  N->>A: POST /api/auth/login {email, password}
  A->>A: helmet + CORS + JSON (50 ko max)
  A->>L: tentatives pour (IP, e-mail) ?
  L->>R: OK (sinon 429)
  R->>S: login(corps)
  S->>S: validation (shared/validation.js)
  S->>U: findByEmail(email)
  U->>DB: users.findOne({ email })
  S->>H: verify(mot de passe, empreinte)
  S->>T: sign(userId)
  S-->>R: { user, token }
  R-->>N: 200 { user, token }
```

1. **app.js** applique helmet (en-têtes de sécurité), CORS et lit le JSON (50 ko maximum).
2. **rate-limit** compte les tentatives pour le couple (adresse IP, e-mail) : 10 par 15 minutes.
   Au-delà : `429` avec l'en-tête `Retry-After`.
3. **La route** (`routes/auth.js`) appelle `auth.login(req.body)`. Elle ne fait rien d'autre.
4. **AuthService** valide le formulaire, cherche l'utilisateur par le **contrat** `UserRepository`,
   puis vérifie le mot de passe avec `PasswordHasher`.
5. Si le compte n'existe pas, le service fait quand même une vérification sur une fausse empreinte.
   Ainsi, la durée de la réponse ne révèle pas quelles adresses ont un compte.
6. Mauvais e-mail ou mauvais mot de passe : le même message, statut `401`.
7. Sinon, `TokenService` signe un **jeton** et l'API renvoie `{ user, token }`.

## 5. Authentification et sessions

- **Le jeton** a la forme d'un JWT : `en-tête.contenu.signature`.
  Le contenu indique l'utilisateur (`sub`), l'heure d'émission (`iat`) et l'expiration (`exp`, 12 h).
  La signature est un **HMAC-SHA256** calculé avec `FHEMT_TOKEN_SECRET`.
  Un jeton modifié a une signature fausse : il est refusé.
- **Le navigateur** envoie le jeton dans l'en-tête `Authorization: Bearer <jeton>`.
- **`requireUser`** (middleware) vérifie le jeton et **relit l'utilisateur dans la base** à chaque requête.
  Un changement de rôle s'applique donc tout de suite.
- **`requireRole('teacher', 'admin')`** protège les routes `/api/teacher/*` : sinon `403`.
- **`optionalUser`** sert au formulaire de contact : ouvert à tous, mais il retient l'utilisateur s'il est connecté.

### Mot de passe oublié

1. `POST /api/auth/forgot-password` répond **toujours le même message**, que le compte existe ou non.
2. S'il existe : 32 octets aléatoires forment le jeton du lien. Seule son **empreinte SHA-256** est enregistrée.
   Une copie de la base ne suffit donc pas à utiliser un lien.
3. L'e-mail part par Resend. Le lien est valable **30 minutes** et ne sert **qu'une fois**.
   MongoDB supprime lui-même les demandes expirées (index TTL sur `expiresAt`).
4. `POST /api/auth/reset-password` enregistre le nouveau mot de passe et la date `passwordChangedAt`.
5. Tout jeton de session émis **avant** cette date est refusé : les anciennes sessions sont déconnectées.

Limites : 10 demandes par IP et 3 par adresse e-mail, par 15 minutes.

## 6. La messagerie (`InboxService`)

- Un **fil** relie deux personnes à propos d'un cours (collection `inboxThreads`).
- **Qui peut commencer un fil** (règle `canMessage` de `shared/access-rules.js`) :
  un étudiant écrit aux enseignants de ses cours, un enseignant aux étudiants de ses cours,
  l'administrateur à tout le monde.
- Ensuite, les deux participants se répondent. Un non-participant reçoit `404`, comme si le fil n'existait pas.
- Chaque fil garde un compteur de **non-lus** par participant. Ouvrir le fil le remet à zéro.
  La barre de navigation lit le total avec `GET /api/inbox/unread`.
- Un fil est unique pour une paire de personnes et un cours (index unique `pairKey` + `courseId`).
- Limite : 30 messages par personne et par 10 minutes.

## 7. L'assistant IA

```mermaid
flowchart LR
  Q["Question de l'étudiant"] --> AS["AssistantService<br/>droits + quota + mémoire"]
  AS --> AG["AssistantAgent"]
  AG --> IX["CourseIndex<br/>recherche BM25"]
  AG --> T["outils<br/>(lecture seule)"]
  AG --> L["LlmClient → Groq"]
  L --> GU["AnswerGuard<br/>(pendant un quiz)"]
  GU --> REP["Réponse + sources"]
```

- **Recherche dans le cours (BM25).** Avant de répondre, l'agent cherche les passages de cours
  qui contiennent les mots de la question. BM25 est une formule classique de moteur de recherche :
  un mot rare et répété dans un passage court compte beaucoup (`k1 = 1,2`, `b = 0,75`).
  Les passages trouvés sont donnés au modèle et renvoyés au site comme **sources**.
- **Streaming NDJSON.** `POST /api/assistant/stream` envoie la réponse **morceau par morceau**.
  Chaque ligne est un objet JSON (format `application/x-ndjson`) :
  `{"type":"status",…}` pendant la recherche, `{"type":"delta",…}` pour chaque bout de texte,
  puis `{"type":"done",…}` avec la réponse complète et ses sources, ou `{"type":"error",…}`.
  Le premier mot s'affiche en moins d'une seconde.
- **Modèle de secours.** Si Groq répond `429` (quota atteint) pour le modèle principal,
  `GroqClient` réessaie avec le modèle de secours (`GROQ_FALLBACK_MODEL`).
- **429 → AiBusyError (503).** Si tous les modèles sont saturés, l'API lève `AiBusyError` :
  statut `503`, code `ai_busy`, message « L'assistant est très demandé, réessaie dans une minute. ».
- **Garde-fou du quiz.** Pendant un quiz, `AnswerGuard` vérifie la réponse du modèle **dans le code**
  et la remplace si elle contient la solution.
- **Mémoire.** Une conversation par utilisateur et par fil (un chapitre, un cours, ou « général »).
- **Quota.** 30 demandes IA par utilisateur et par heure.

Le détail (outils, règles, évaluation) est dans [annexes/AGENT.md](annexes/AGENT.md).

## 8. La gestion des erreurs

Toutes les erreurs « attendues » héritent de `AppError` (`domain/errors.js`) et connaissent leur statut :

| Erreur | Statut | Quand |
|---|---|---|
| `BadRequestError` | 400 | requête mal formée |
| `ValidationError` | 400 | formulaire invalide ; renvoie `{ error, fields }` champ par champ |
| `UnauthorizedError` | 401 | pas connecté, ou mauvais identifiants |
| `ForbiddenError` | 403 | connecté, mais pas le bon rôle |
| `NotFoundError` | 404 | la ressource n'existe pas (ou on n'a pas le droit de la voir) |
| `ResetLinkError` | 400 | lien de réinitialisation invalide, expiré ou déjà utilisé |
| `ConflictError` | 409 | doublon (ex. e-mail déjà utilisé) |
| `TooManyRequestsError` | 429 | trop de tentatives ; en-tête `Retry-After` |
| `ServiceUnavailableError` | 503 | service indisponible (ex. IA non configurée) |
| `AiBusyError` | 503 | quota de l'IA atteint |
| `BadGatewayError` | 502 | le fournisseur d'IA a mal répondu |

Express 5 envoie automatiquement les erreurs des fonctions `async` au middleware `errors.js` :
pas besoin de `try/catch` dans les routes.
Une erreur inattendue est **journalisée** côté serveur et le client reçoit seulement `500 { "error": "Erreur du serveur." }`.
Une adresse inconnue sous `/api` donne `404` en JSON.
