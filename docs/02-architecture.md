# 02 · Architecture

## Les 4 blocs

```mermaid
flowchart LR
  N["Navigateur<br/>Angular 22<br/>fhemt.me (GitHub Pages)"]
  A["API Express 5<br/>api.fhemt.me (Render, Francfort)"]
  M[("MongoDB Atlas<br/>base « fhemt » (Paris)")]
  R["Resend<br/>e-mails"]
  G["Groq<br/>modèle de langue"]
  N -- "HTTPS + JSON" --> A
  A -- "driver mongodb" --> M
  A -- "API HTTPS" --> R
  A -- "API HTTPS" --> G
```

| Bloc | Rôle | Où |
|---|---|---|
| **Frontend** | les pages que l'on voit ; aucune donnée stockée sur un serveur | `frontend/`, publié sur GitHub Pages |
| **API** | reçoit les requêtes, vérifie les droits, applique les règles | `backend/`, sur Render |
| **Base de données** | garde les comptes, les cours, la progression, les messages | MongoDB Atlas |
| **Services externes** | envoyer des e-mails (Resend), faire répondre l'assistant (Groq) | sur Internet |

Le dossier `shared/` contient le code commun au frontend et au backend :
les règles de maîtrise (`learning-rules.js`), la validation (`validation.js`) et les types de questions (`question-types.js`).
Ainsi, une règle n'est écrite qu'une seule fois.

## Le trajet d'une requête

Exemple : l'étudiant répond à une question de quiz.

```mermaid
sequenceDiagram
  participant N as Navigateur
  participant E as Express (app.js)
  participant MW as requireUser
  participant R as routes/quiz.js
  participant S as LearningService
  participant C as Contrats (repositories)
  participant DB as MongoDB
  N->>E: POST /api/quiz/answer + jeton
  E->>E: helmet, CORS, lecture du JSON
  E->>MW: qui est connecté ?
  MW->>C: lire l'utilisateur
  C->>DB: users.findOne
  MW-->>R: req.user
  R->>S: answer(user, corps)
  S->>C: question, maîtrise
  C->>DB: lecture et mise à jour
  S-->>R: { isCorrect, score, explanation, mastery }
  R-->>N: 200 + JSON
```

1. Le navigateur envoie la requête en **HTTPS**, avec le **jeton** de connexion dans l'en-tête `Authorization`.
2. Express ajoute les **en-têtes de sécurité** (helmet) et vérifie l'**origine** (CORS).
3. Le **middleware** `requireUser` retrouve l'utilisateur à partir du jeton. Sans jeton valide : `401`.
4. La **route** passe la main au **service**. La route ne contient aucune règle.
5. Le **service** applique les règles, puis lit et écrit par les **contrats** de stockage.
6. Le contrat est réalisé par **MongoDB** en production, ou par un **fichier JSON** en développement et dans les tests.
7. La réponse repart en **JSON**. En cas d'erreur, un middleware central la transforme en `{ error }` avec le bon statut.

## Les deux modes du backend

| Situation | Base | E-mails | IA |
|---|---|---|---|
| Production (Render) | MongoDB Atlas | Resend | Groq |
| Développement sans configuration | fichier `backend/data/db.json` | écrits dans la console | désactivée |
| Tests automatiques | fichier temporaire | gardés en mémoire | réponses simulées |

Le choix se fait au démarrage, dans `backend/src/container.js`, selon les variables d'environnement.
Les routes et les services ne changent pas : c'est le but du patron « contrat + implémentations »
(voir [03 · Backend](03-backend.md)).

## Hébergement et réveil

- Render (offre gratuite) endort l'API après 15 minutes sans visite.
- Le premier appel peut alors prendre jusqu'à une minute. Le site affiche
  « Le serveur se réveille… » après 4 secondes d'attente.
- Le workflow `.github/workflows/keep-awake.yml` appelle `/api/health` toutes les 14 minutes.
