# Fhemt ? · backend (Node.js + Express 5)

L'API REST du MVP. Le produit et les pages sont décrits dans le [README principal](../README.md) ;
l'architecture (diagrammes UML, choix justifiés) dans [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).

## Commandes

```bash
npm install
npm run dev        # http://localhost:3000, redémarre à chaque modification (node --watch)
npm start          # pareil, sans redémarrage automatique
npm test           # 53 tests : règles, validation, sécurité, stockage, routes de l'API, seeds
npm run reset      # reconstruit data/db.json à partir de data/seed
```

`GET http://localhost:3000/api/health` indique si l'API tourne.

Comptes de démonstration (`data/seed/users.json`) : `amira@fhemt.tn`, `youssef@fhemt.tn`,
`yasmine@fhemt.tn`, `teacher@fhemt.tn`, tous avec le mot de passe **`fhemt-demo`**.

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

## Routes

| Méthode | Route | Pour qui | Quoi |
|---|---|---|---|
| POST | `/api/auth/register` | tout le monde | `{ email, name, password }` → 201 `{ user, token }` (toujours un compte étudiant) |
| POST | `/api/auth/login` | tout le monde | `{ email, password }` → `{ user, token }` |
| GET | `/api/concepts` | tout le monde | les 8 concepts avec leurs prérequis |
| GET | `/api/mastery/me` | connecté | niveau et statut par concept, niveau global, compteurs |
| GET | `/api/path/me` | connecté | les prochaines étapes avec leur raison |
| GET | `/api/quiz/:conceptId` | connecté | les questions (sans les réponses) |
| POST | `/api/quiz/answer` | connecté | `{ questionId, choiceIndex }` → correct ?, explication, maîtrise avant/après |
| PATCH | `/api/users/me` | connecté | `{ name?, preferences?: { uiMode, reduceMotion } }` → le profil mis à jour (jamais l'e-mail ni le rôle) |
| POST | `/api/contact` | tout le monde | `{ name, email, subject, message }` → 201, message enregistré dans `messages` |
| GET | `/api/teacher/heatmap` | enseignant, admin | étudiants × concepts, moyennes de la classe, concept bloquant |
| GET | `/api/teacher/questions?conceptId=` | enseignant, admin | les questions d'un concept, **avec** les réponses |
| POST | `/api/teacher/questions` | enseignant, admin | `{ conceptId, text, choices, correctIndex, explanation }` → 201, la question créée |
| PUT | `/api/teacher/questions/:id` | enseignant, admin | mêmes champs → la question modifiée |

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
| `data/seed/*.json` | données de démonstration (copiées dans `frontend/public/demo/`, **sauf** `credentials.json`) |
| `data/db.json` | données d'exécution, créées à partir du seed, ignorées par git |
| `test/rules.test.js` | maîtrise, parcours, carte de chaleur |
| `test/validation.test.js` | les règles des formulaires |
| `test/security.test.js` | mots de passe, jetons falsifiés ou expirés, limite de tentatives, configuration |
| `test/database.test.js` | migration, 50 écritures simultanées, fichier corrompu, copies, contrats abstraits |
| `test/api.test.js` | les routes par de vraies requêtes HTTP (dont l'usurpation d'identité, refusée) |
| `test/seed-sync.test.js` | `data/seed/` et `frontend/public/demo/` sont identiques ; les empreintes ne sont jamais publiées |

## Hébergement (optionnel)

`../render.yaml` décrit un service web gratuit sur Render pour ce dossier (avec un secret de jetons
généré par Render). L'offre gratuite se met en veille
quand personne ne l'utilise et remet `data/db.json` à zéro à chaque redémarrage, ce qui convient pour une démo.
