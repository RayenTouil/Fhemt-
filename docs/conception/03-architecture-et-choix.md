# 3. Choix techniques et structure du dépôt

## 3.1 Décisions d'architecture (ADR)

Chaque choix répond à un besoin d'une phase. Format : décision, raison, alternative écartée.
Statut : ✅ décidé · 🟡 à valider par l'équipe · ⏳ à décider au début de la phase indiquée.

| # | Sujet | Décision | Pourquoi | Écarté |
|---|---|---|---|---|
| D1 | Frontend | ✅ **Angular 22** (standalone, signals, router, guards) | framework du cours ; déjà construit et testé | React, Vue |
| D2 | Backend | ✅ **Node.js + Express 5**, en couches, **un module par domaine** | même langage que le frontend ; règles partagées dans `shared/` | Django, Laravel |
| D3 | Base de données | ✅ **MongoDB + Mongoose**, avec des règles de modélisation strictes (§3.1.1) ; Atlas M0 en ligne, Docker en local | contenu de forme variable (leçons, 5 types d'exercices, examens en parties) : un document par objet, sans table par type ; annoncé et justifié dans l'objectif 2 ; les contrats de repositories existent déjà | **PostgreSQL** : honnêtement meilleur pour les données relationnelles (inscriptions, notes, forum) grâce aux clés étrangères et aux jointures ; écarté parce que nos volumes restent petits, que les index uniques de Mongo couvrent nos contraintes, et que changer après l'objectif 2 coûterait une justification de plus sans gain visible. **Garder le fichier JSON** : une seule instance, pas de requêtes, pas d'hébergement possible (disque de Render effacé) |
| D4 | Mise en ligne | ✅ **Supprimer le mode démo (`DemoApi`) dès le sprint 0** ; API sur Render + base Atlas, déployées dès le sprint 0 en **préproduction** ; fhemt.me garde la version actuelle jusqu'à la validation du MVP, puis bascule sur l'API | `DemoApi` fait 944 lignes (`demo-api.ts` + `demo-exams.ts`), presque trois fois le vrai client (344), et `implements ApiContract` l'oblige à suivre **chaque** changement de l'API : on ne peut pas le « geler », il ralentirait toutes les histoires. Le site publié est une copie compilée dans un autre dépôt : le supprimer du code ne casse pas fhemt.me | **Garder le mode démo** : site sans serveur toujours disponible, mais un second backend à maintenir. **Le supprimer seulement au sprint 3** : chaque sprint paierait sa mise à jour pour rien |
| D5 | Authentification | ✅ **e-mail + mot de passe** (scrypt, jeton signé) gardés ; ⏳ connexion Google en option en V2 (Google Identity Services, jeton vérifié par l'API) | déjà sûr et testé (limite de tentatives, jetons falsifiés refusés) ; le rôle reste dans **notre** base dans tous les cas | Firebase Auth (un service de plus, alors que le rôle et la propriété des cours sont chez nous) |
| D6 | Nommage | ✅ **`Concept` devient `Chapter`** dans le code, l'API et la base, **en une seule fois** au sprint 0 (une histoire dédiée, renommage mécanique, tests verts), avant d'écrire les schémas Mongo. En V3, si la maîtrise par chapitre est trop grossière, on ajoutera un vrai `Concept` (notion fine, rattachée aux questions) | aujourd'hui 1 « concept » = 1 chapitre (58 dans les données, chacun avec sa leçon et son ordre) : c'est une unité de **contenu**. Deux noms pour une chose, c'est le contraire de la clarté. `conceptId` apparaît 278 fois dans 43 fichiers : un renommage progressif ferait coexister les deux noms pendant des semaines | **Garder `Concept`** : moins de travail, mais le mot sera faux le jour où un chapitre contiendra plusieurs notions. **Renommer au fil de la migration** : deux noms en même temps |
| D7 | Validation | ✅ règles dans `shared/validation.js`, utilisées par l'API **et** par les formulaires | un seul endroit, mêmes messages des deux côtés | zod (bon outil, mais validation dupliquée côté Angular) |
| D8 | Fichiers (devoirs V2, bibliothèque V3) | ⏳ V2 : **GridFS** (dans MongoDB) ou **Cloudinary** | le disque de Render est effacé à chaque redémarrage : les fichiers doivent vivre ailleurs | disque du serveur |
| D9 | IA (V3) | ✅ **Groq** (et non Grok de xAI) derrière le contrat `LlmClient` (le `GroqClient` existe déjà) ; modèle choisi par `GROQ_MODEL`, à revoir au début de la V3 avec `npm run eval:ai` ; Ollama seulement en développement local | offre gratuite suffisante pour un projet étudiant, modèles ouverts, API compatible OpenAI, déjà annoncé dans les objectifs 1 et 2. Limites connues : quotas par minute et par jour (d'où la limite par utilisateur déjà codée), **pas de modèle d'embeddings** (la recherche dans le cours reste lexicale, ou des embeddings locaux), et les questions des étudiants partent chez un tiers (on n'envoie ni nom ni e-mail) | **Grok (xAI)** : payant, un seul modèle propriétaire, aucun avantage ici. **Ollama seul** : gratuit et privé, mais impossible à héberger gratuitement en ligne |
| D10 | Briques non retenues | ✅ **pas de Redis, RabbitMQ, FastAPI, Qdrant, Mailjet** pour l'instant | conseil de l'objectif 2 : « ne tombez pas dans la surenchère technologique » ; aucun besoin mesuré dans le MVP ni la V2 | — |
| D11 | Fonctions IA déjà codées | ✅ **gelées jusqu'à la V3** (`AI_PROVIDER=none` par défaut, boutons cachés) | elles ne font pas partie du MVP ; on ne les supprime pas | les supprimer |

### 3.1.1 Règles de modélisation MongoDB (D3)

Le risque de MongoDB, c'est de tout imbriquer puis de ne plus pouvoir interroger. Nos règles :

| Règle | Exemple |
|---|---|
| **Imbriquer** ce qui n'existe qu'à l'intérieur de son parent et se lit avec lui | sections d'une leçon, choix d'une question, parties d'un examen, critères d'un barème |
| **Référencer** (par identifiant) tout ce qui relie un utilisateur à un contenu, ou grandit sans limite | `Enrollment`, `Answer`, `Mastery`, `LessonProgress`, `ExamAttempt`, `Submission`, `Post` : une collection chacune |
| **Index unique** pour chaque règle « un seul » | `users.email` ; `enrollments (userId, courseId)` ; `mastery (userId, chapterId)` ; `lessonProgress (userId, chapterId)` |
| **Index** pour chaque liste affichée | `chapters (courseId, order)` ; `questions (chapterId)` ; `answers (userId, answeredAt)` |
| **Schéma Mongoose** avec types, `required` et énumérations ; la validation métier reste dans `shared/validation.js` | `role: { enum: ['student','teacher','admin'] }` |
| Pas de transaction dans le MVP : chaque écriture touche un seul document ; le reste est recalculé | la progression d'un cours est calculée, jamais stockée |

**Le fichier JSON reste la seconde implémentation** des mêmes contrats : aucun service ne change, les tests
tournent sans rien installer, et `test/repositories.contract.test.js` vérifie que les deux renvoient exactement les
mêmes données (lectures sur tout le seed, écritures, accès simultanés). Il est **refusé en production**.
La maîtrise est mise à jour par « comparer puis échanger » (on n'écrit que si personne n'a changé le niveau depuis
la lecture, sinon on recommence) : deux réponses simultanées sont toutes les deux comptées, sans transaction.

### 3.1.2 Environnements (D4)

| Environnement | Frontend | API | Base | Mis à jour |
|---|---|---|---|---|
| Local | `npm start` (:4200) | `npm run dev` (:3000) | Docker `mongo` | à chaque modification |
| Préproduction | Render (site statique) | Render | Atlas `fhemt-staging` | à chaque fusion dans `main` |
| Production | fhemt.me (GitHub Pages) | Render | Atlas `fhemt` | à chaque **porte de validation** de phase |

Le service gratuit de Render s'endort après 15 min sans visite (environ une minute pour se
réveiller) : la page d'accueil affiche « le serveur démarre… » au lieu d'une erreur, et on ouvre
le site deux minutes avant chaque présentation.

**Quand revenir sur D10 :** Redis si une page met plus de 300 ms à cause de calculs répétés ;
une file de messages si un traitement long (indexation de PDF, e-mails en masse) bloque une
requête ; Python seulement si un modèle de maîtrise statistique l'exige (V3). Chaque retour se
fait par une nouvelle décision dans ce tableau.

**Écart avec l'objectif 2 à expliquer à l'oral :** l'objectif 2 prévoyait une architecture
événementielle (RabbitMQ, FastAPI, Redis, Firebase). En appliquant le conseil « priorités
d'abord, pas de surenchère », nous avons construit d'abord une API unique et propre, prête à
accueillir ces briques (contrats de repositories, contrat `LlmClient`) quand un besoin réel
apparaîtra.

## 3.2 Structure cible du dépôt

Aujourd'hui le backend est rangé **par couche technique** (`routes/`, `services/`,
`repositories/`) : pour comprendre « les examens », il faut ouvrir trois dossiers. La cible
range le code **par domaine** : un dossier = une fonctionnalité du sitemap = un bloc de l'UML.

```
Fhemt/
├── docs/
│   ├── conception/          ce dossier : la référence
│   └── api.md               contrat de l'API (routes, corps, codes)
├── shared/                  règles pures, partagées backend ↔ frontend
│   ├── access-rules.js      voir / étudier / modifier un cours
│   ├── progress-rules.js    progression d'un cours (nouveau)
│   ├── mastery-rules.js     niveau de maîtrise
│   ├── exam-rules.js        notation d'un examen
│   ├── question-types.js    les 5 types d'exercices
│   └── validation.js
├── backend/
│   ├── src/
│   │   ├── app.js           middlewares + montage des modules
│   │   ├── server.js        démarrage
│   │   ├── config.js        variables d'environnement (seul lecteur de process.env)
│   │   ├── container.js     assemble les modules (seul endroit qui connaît Mongo)
│   │   ├── common/          errors, middleware (auth, rôles, erreurs), security
│   │   ├── database/        connexion Mongo, seed
│   │   └── modules/
│   │       ├── auth/        auth.routes.js · auth.service.js · credential.repository.js
│   │       ├── users/       user.model.js · user.repository.js · user.service.js · user.routes.js
│   │       ├── courses/     course.* + course-access.policy.js
│   │       ├── chapters/    chapter.* (ex-concepts)
│   │       ├── lessons/     lesson.*
│   │       ├── enrollments/ enrollment.*
│   │       ├── progress/    lesson-progress.* + mastery.*
│   │       ├── quizzes/     question.* + answer.*
│   │       ├── exams/       exam.* + exam-attempt.*
│   │       ├── assignments/ V2
│   │       ├── grading/     V2 (carnet de notes)
│   │       └── tutor/ … library/ … forum/ … analytics/   V3
│   └── test/                même découpage que modules/
└── frontend/src/app/
    ├── core/                auth, intercepteur HTTP, guards, mise en page (navbar, footer)
    ├── shared/ui/           composants réutilisables (page-header, form-field, skeleton…)
    └── features/
        ├── home/  about/  contact/
        ├── auth/            login, register, 401, 403
        ├── catalog/         catalogue, fiche du cours
        ├── learning/        leçon, quiz, résultat du quiz
        ├── exams/
        ├── dashboard/       tableau de bord, mes cours
        ├── teaching/        espace enseignant
        └── profile/
```

Dans chaque module backend, les fichiers ont toujours les mêmes rôles :

| Fichier | Rôle | Dépend de |
|---|---|---|
| `x.routes.js` | lit la requête, appelle le service, renvoie le code HTTP | service |
| `x.service.js` | cas d'utilisation, droits d'accès | repository, `shared/` |
| `x.repository.js` | contrat abstrait (méthodes asynchrones) | — |
| `x.mongo.js` | implémentation MongoDB du contrat (schéma Mongoose) | mongoose |
| `x.memory.js` | implémentation en mémoire, pour les tests | — |

### Migration sans tout casser

On **ne réécrit pas tout d'un coup**. Chaque histoire du MVP qui touche un domaine déplace ce
domaine dans `modules/` (patron *strangler*) : les tests doivent rester verts à chaque fusion.
L'ordre suit le backlog : `auth/users` → `courses/chapters/lessons` → `enrollments/progress` →
`quizzes` → `exams`.

## 3.3 Conventions

- **Langue :** le code (noms de variables, fonctions, classes) est en anglais ; les commentaires, les messages d'interface et la documentation sont en français.
- **Fichiers :** `kebab-case`, suffixe de rôle (`course.service.js`, `course-list.page.ts`).
- **API REST :** noms au pluriel (`/api/courses/:id/chapters`) ; codes 200, 201, 204, 400 (`{ error, fields }`), 401 (non connecté), 403 (connecté mais pas le droit), 404 (introuvable ou brouillon d'un autre), 409 (conflit, ex. déjà inscrit).
- **Une règle métier = une fonction pure dans `shared/`**, testée seule.
- **Commentaire en tête de chaque fichier :** à quoi il sert, en une ou deux lignes.
