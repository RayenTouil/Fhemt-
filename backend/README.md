# Fhemt ? · backend (Node.js + Express 5)

L'API REST du MVP. Le produit et les pages sont décrits dans le [README principal](../README.md) ;
l'architecture (diagrammes UML, choix justifiés) dans [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).

## Commandes

```bash
npm install
npm run dev        # http://localhost:3000, redémarre à chaque modification (node --watch)
npm start          # pareil, sans redémarrage automatique
npm test           # 148 tests : règles, types d'exercices, droits, sécurité, stockage, IA simulée, examens, contenu, routes
npm run seed:build # vérifie les cours de data/packs/ et régénère data/seed/ et ../frontend/public/demo/
npm run reset      # reconstruit data/db.json à partir de data/seed
npm run eval:ai    # évalue l'IA avec le VRAI modèle : 12 scénarios × 3 (voir docs/AGENT.md, § 13)
```

`GET http://localhost:3000/api/health` indique si l'API tourne.

Comptes de démonstration (`data/seed/users.json`) : `amira@fhemt.tn`, `youssef@fhemt.tn`,
`yasmine@fhemt.tn`, `teacher@fhemt.tn` (cours COM-NUM), `leila@fhemt.tn` (cours RES-PROT), tous avec le
mot de passe **`fhemt-demo`**.

### Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `3000` | port d'écoute |
| `NODE_ENV` | — | `production` : le secret devient obligatoire |
| `FHEMT_TOKEN_SECRET` | secret de développement | signe les jetons de session ; **obligatoire en production** (32 caractères minimum) |
| `FHEMT_TOKEN_TTL` | `43200` (12 h) | durée de validité d'un jeton, en secondes |
| `CORS_ORIGINS` | `*` | origines autorisées, séparées par des virgules (ex. `https://fhemt.me`) |
| `FHEMT_LOGIN_ATTEMPTS` | `10` | tentatives de connexion par (IP, e-mail) et par 15 min |
| `FHEMT_DB_FILE` | `data/db.json` | fichier de la base (les tests utilisent un fichier temporaire) |
| `AI_PROVIDER` | `groq` s'il y a une clé, sinon `none` | `ollama` (modèle local), `groq` (API en ligne) ou `none` |
| `OLLAMA_MODEL` | `llama3.1:8b` (notre `.env.example` : `qwen2.5:3b`) | modèle Ollama, à télécharger avec `ollama pull <modèle>` |
| `OLLAMA_URL` | `http://localhost:11434` | adresse du serveur Ollama |
| `OLLAMA_TIMEOUT_MS` | `120000` | délai maximal d'une réponse du modèle local |
| `OLLAMA_KEEP_ALIVE` | `30m` | durée pendant laquelle le modèle reste en mémoire (il est aussi chargé au démarrage) |
| `OLLAMA_EMBED_MODEL` | — (notre `.env.example` : `qwen3-embedding:0.6b`) | recherche dans le cours **par le sens** ; vide = par les mots seulement |
| `OLLAMA_NUM_CTX` | `8192` | taille du contexte (jetons) : Ollama coupe le début d'un prompt trop long |
| `OLLAMA_THINK` | — | `false` pour les modèles qui « réfléchissent » (qwen3, deepseek-r1) : réponse directe |
| `GROQ_API_KEY` | — | clé Groq (si `AI_PROVIDER=groq`) |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | modèle Groq ([liste](https://console.groq.com/docs/models)) |
| `FHEMT_AI_REQUESTS_PER_HOUR` | `30` | demandes IA par utilisateur et par heure |

Les variables peuvent être mises dans `backend/.env` (voir `.env.example`), lu par `npm start` et `npm run dev`. Ce fichier est ignoré par git.

## Routes

| Méthode | Route | Pour qui | Quoi |
|---|---|---|---|
| POST | `/api/auth/register` | tout le monde | `{ email, name, password }` → 201 `{ user, token }` (toujours étudiant) |
| POST | `/api/auth/login` | tout le monde | `{ email, password }` → `{ user, token }` |
| GET | `/api/courses` | connecté | le catalogue : cours publiés (+ mes brouillons), inscription, droits |
| POST | `/api/courses` | enseignant | `{ title, code, description, published }` → 201 |
| GET / PUT | `/api/courses/:id` | voir / propriétaire | le cours et ses chapitres / le modifier |
| POST | `/api/courses/:id/enroll` | connecté | s'inscrire (cours publié) |
| POST | `/api/courses/:id/concepts` | propriétaire | ajouter un chapitre `{ title, short, summary, prerequisites }` |
| PUT | `/api/concepts/:id` | propriétaire | modifier un chapitre (prérequis sans boucle) |
| GET / PUT | `/api/concepts/:id/lesson` | voir / propriétaire | la leçon `{ intro, sections, formulas, example }` |
| GET | `/api/mastery/me?courseId=` | inscrit | niveau et statut par chapitre, niveau global, compteurs |
| GET | `/api/path/me?courseId=` | inscrit | les prochaines étapes avec leur raison |
| GET | `/api/quiz/:conceptId` | inscrit | les exercices du chapitre, **sans** les réponses |
| POST | `/api/quiz/answer` | inscrit | `{ questionId, response }` → score (0 à 1), bonne réponse, corrigé, maîtrise |
| PATCH | `/api/users/me` | connecté | `{ name?, preferences? }` → le profil (jamais l'e-mail ni le rôle) |
| POST | `/api/contact` | tout le monde | `{ name, email, subject, message }` → 201 |
| GET | `/api/teacher/heatmap?courseId=` | propriétaire | inscrits × chapitres, moyennes, chapitre bloquant |
| GET | `/api/teacher/questions?conceptId=` | propriétaire | les exercices **avec** les réponses |
| POST / PUT | `/api/teacher/questions[/:id]` | propriétaire | créer / modifier un exercice (5 types, voir `shared/question-types.js`) |
| GET | `/api/ai/status` | connecté | `{ enabled, search }` (`search` : `semantic` ou `lexical`) |
| POST | `/api/ai/tutor` | inscrit | `{ conceptId, message, history? }` → `{ reply }` |
| POST | `/api/ai/explain` | inscrit | `{ questionId, response }` → `{ reply, score }` |
| POST | `/api/ai/feedback` | inscrit | `{ courseId }` → `{ summary, priorities }` |
| POST | `/api/ai/insights` | propriétaire | `{ courseId }` → `{ summary, actions }` |
| POST | `/api/ai/generate` | propriétaire | `{ conceptId, type, difficulty, count }` → `{ drafts, rejected }` (réponses numériques recalculées : `verified`, `checks`) |
| POST | `/api/assistant/message` | connecté | `{ message, place, courseId?, conceptId?, questionId? }` → `{ id, reply, actions, sources, toolsUsed }` |
| POST | `/api/assistant/stream` | connecté | même corps, réponse en direct (`application/x-ndjson`) : `status`, `delta`, puis `done` |
| POST | `/api/assistant/feedback` | connecté | `{ messageId, rating, courseId?, conceptId? }` : 👍 / 👎 sur une réponse |
| GET / DELETE | `/api/assistant/conversation?courseId=&conceptId=` | connecté | lire / effacer son fil de conversation |
| GET | `/api/assistant/student-questions?courseId=` | propriétaire | questions des étudiants et 👎 par chapitre, anonymes |
| GET | `/api/exams?courseId=` | inscrit ou propriétaire | les examens blancs du cours : durée, points, items, tentatives et meilleure note |
| GET | `/api/exams/:id` | inscrit ou propriétaire | le sujet **sans** réponses, indices ni corrigés, et les tentatives |
| POST | `/api/exams/:id/submit` | inscrit ou propriétaire | `{ responses: { itemId: response }, startedAt }` → note sur 20, mention, points par partie et par chapitre, corrigé ; met à jour la maîtrise d'un étudiant inscrit |

Format de `response` selon le type : `{ choiceIndex }`, `{ choiceIndexes }`, `{ value }`,
`{ order }` (positions affichées dans l'ordre choisi), `{ parts: [ … ] }`.

« Connecté » signifie que la requête porte l'en-tête `Authorization: Bearer <jeton>`, avec le jeton
signé reçu à la connexion (ajouté par l'intercepteur Angular). Un jeton modifié ou expiré est refusé ;
le rôle est relu dans la base à chaque requête. Les vérifications sont dans `src/middleware/auth.js`.
Codes d'erreur : 400 (données invalides), 401 (pas connecté, ou identifiants incorrects),
403 (rôle insuffisant), 404 (introuvable), 409 (adresse déjà utilisée), 429 (trop de tentatives).

Quand un formulaire est refusé (400), la réponse détaille l'erreur champ par champ, et le site
l'affiche sous le bon champ :

```json
{ "error": "Le formulaire contient des erreurs : corrige les champs indiqués.",
  "fields": { "email": "Saisis une adresse e-mail valide (ex. : toi@supcom.tn)." } }
```

## Fichiers

| Chemin | Rôle |
|---|---|
| `src/server.js` | point d'entrée : lit la configuration, assemble l'application, écoute |
| `src/config.js` | toutes les variables d'environnement, lues à un seul endroit |
| `src/container.js` | **racine de composition** : le seul fichier qui choisit les implémentations (JSON aujourd'hui, MongoDB demain) |
| `src/app.js` | crée l'application Express à partir du container : middlewares, routes, erreurs JSON |
| `src/routes/*.js` | un fichier par fonctionnalité ; chaque route ne fait qu'appeler un service |
| `src/middleware/` | authentification par jeton et rôles (`auth.js`), limite de tentatives, gestion des erreurs |
| `src/services/*Service.js` | les cas d'utilisation (connexion, quiz, espace enseignant, profil, contact), sans Express |
| `src/domain/errors.js` | les erreurs métier (`ValidationError`, `NotFoundError`…), une classe par statut HTTP |
| `src/repositories/contracts.js` | les contrats d'accès aux données (classes abstraites, méthodes asynchrones) |
| `src/repositories/json/` | leur implémentation dans un fichier JSON : écritures en file, écriture atomique |
| `src/security/` | empreintes de mots de passe (scrypt), jetons signés (JWT HS256), limite de tentatives |
| `../shared/` | les règles métier et la validation, **partagées avec le mode démo du frontend** |
| `data/packs/*.json` | un fichier par cours complet (chapitres, leçons, exercices, examens) ; chaque réponse chiffrée porte son `calcul`, refait par `npm run seed:build` |
| `scripts/build-seed.mjs`, `src/content/packs.js` | vérification des packs (`checkPack`) et composition du seed ; rien n'est écrit si un pack a une erreur |
| `data/seed/*.json` | données de démonstration (copiées dans `frontend/public/demo/`, **sauf** `credentials.json`) ; une base existante reçoit au démarrage les enregistrements nouveaux du seed, sans toucher aux autres (`shared/seed-merge.js`) |
| `data/db.json` | données d'exécution, créées à partir du seed, ignorées par git |
| `test/rules.test.js` | maîtrise, parcours, carte de chaleur |
| `test/validation.test.js` | les règles des formulaires |
| `test/security.test.js` | mots de passe, jetons falsifiés ou expirés, limite de tentatives, configuration |
| `test/database.test.js` | migration, 50 écritures simultanées, fichier corrompu, copies, contrats abstraits |
| `test/api.test.js` | les routes par de vraies requêtes HTTP (dont l'usurpation d'identité, refusée) |
| `test/seed-sync.test.js` | `data/seed/` et `frontend/public/demo/` sont identiques ; les empreintes ne sont jamais publiées |
| `test/content.test.js` | chaque pack est valide (calculs refaits), identifiants uniques, seeds à jour, sujets publics sans réponse |
| `test/exams.test.js` | routes des examens, notation étape par étape, mentions, chronométrage, base existante complétée |

## Hébergement (optionnel)

`../render.yaml` décrit un service web gratuit sur Render pour ce dossier (avec un secret de jetons
généré par Render). L'offre gratuite se met en veille
quand personne ne l'utilise et remet `data/db.json` à zéro à chaque redémarrage, ce qui convient pour une démo.
