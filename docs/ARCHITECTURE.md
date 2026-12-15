# Architecture du backend : modèle UML et justification

Ce document décrit l'architecture du backend après la revue de code de décembre 2026, et
justifie chaque choix par un problème constaté dans le MVP. Les diagrammes sont en
[Mermaid](https://mermaid.js.org/) : GitHub les affiche directement.

## 1. Les problèmes constatés dans le MVP

| # | Problème | Risque | Correction |
|---|----------|--------|------------|
| M1 | Le serveur identifiait l'utilisateur par l'en-tête `x-user-id`, avec des identifiants devinables (`u-teacher`). La connexion ne demandait qu'un e-mail. | **Critique.** N'importe qui pouvait se faire passer pour n'importe qui, y compris pour l'enseignant. | Mots de passe (empreintes scrypt), jetons signés (JWT HS256), limite de tentatives. |
| M2 | Les routes appelaient directement les fonctions de `store.js`, qui renvoyaient les données de façon **synchrone**. | Le passage à MongoDB (asynchrone) aurait obligé à réécrire toutes les routes, contrairement à ce qu'annonçait le README. | Contrats de repositories **asynchrones** (classes abstraites) et injection de dépendances. |
| M3 | Base JSON réécrite sans précaution ; un fichier illisible était silencieusement remplacé par les seeds. | Écritures perdues lors de requêtes simultanées ; perte totale des données sur un fichier corrompu. | Écritures en file, lecture-écriture atomique de la maîtrise, écriture atomique (fichier temporaire + renommage), arrêt sur fichier corrompu. |
| M4 | Les règles métier (maîtrise, parcours, carte de chaleur, validation) étaient écrites **deux fois** : backend et mode démo. | Les deux copies pouvaient diverger sans que personne ne le voie. | Un module `shared/` unique, importé par le backend et par le frontend. |

## 2. Architecture en couches

Chaque couche ne dépend que de la couche en dessous, et seulement de ses **contrats** :

```mermaid
flowchart TB
  HTTP["Couche HTTP<br/>routes/*, middleware/*<br/><i>traduit HTTP ⇄ appels de services</i>"]
  SVC["Couche services<br/>AuthService, LearningService, TeacherService…<br/><i>cas d'utilisation, sans Express</i>"]
  RULES["shared/<br/>learning-rules.js, validation.js<br/><i>règles pures, partagées avec le frontend</i>"]
  CONTRACTS["Contrats<br/>repositories/contracts.js<br/><i>classes abstraites</i>"]
  JSON["Implémentation JSON<br/>repositories/json/*<br/><i>développement hors ligne, tests</i>"]
  MONGO["Implémentation MongoDB<br/>repositories/mongo/*<br/><i>production (Atlas)</i>"]
  ROOT["container.js<br/><i>racine de composition</i>"]

  HTTP --> SVC
  SVC --> RULES
  SVC --> CONTRACTS
  JSON -. implémente .-> CONTRACTS
  MONGO -. implémente .-> CONTRACTS
  ROOT -. assemble .-> HTTP
  ROOT -. choisit .-> JSON
  ROOT -. choisit .-> MONGO
```

`container.js` est le **seul** fichier qui connaît les classes concrètes. Il choisit MongoDB si
`MONGODB_URI` est définie, sinon le fichier JSON : aucun service ni aucune route ne voit la
différence. Les mêmes tests de contrat (`backend/test/contracts/`) tournent sur les deux
implémentations (MongoDB dans la CI, avec un service `mongo:8`).

Même principe pour les services externes : l'envoi d'e-mails (`EmailSender`, implémenté par
`ResendEmailSender`, `ConsoleEmailSender` et `InMemoryEmailSender` pour les tests) et le modèle
de langage (`LlmClient`).

## 3. Diagramme de classes

```mermaid
classDiagram
  direction TB

  %% ---------- Contrats (abstraits) ----------
  class UserRepository {
    <<abstract>>
    +findById(id) Promise~User~
    +findByEmail(email) Promise~User~
    +findByRole(role) Promise~User[]~
    +create(data) Promise~User~
    +update(id, changes) Promise~User~
  }
  class CredentialRepository {
    <<abstract>>
    +findHashByUserId(userId) Promise~string~
    +save(userId, passwordHash) Promise~void~
  }
  class ConceptRepository {
    <<abstract>>
    +findAll() Promise~Concept[]~
    +findById(id) Promise~Concept~
  }
  class QuestionRepository {
    <<abstract>>
    +findById(id) Promise~Question~
    +findByConcept(conceptId) Promise~Question[]~
    +countByConcept() Promise~Map~
    +create(data) Promise~Question~
    +update(id, changes) Promise~Question~
  }
  class MasteryRepository {
    <<abstract>>
    +levelsForUser(userId) Promise~Levels~
    +levelsForUsers(userIds) Promise~Map~
    +update(userId, conceptId, computeNext) Promise~before_after~
  }
  class AnswerRepository {
    <<abstract>>
    +record(entry) Promise~void~
  }
  class ContactMessageRepository {
    <<abstract>>
    +create(data) Promise~Message~
    +findAll() Promise~Message[]~
  }
  class InboxRepository {
    <<abstract>>
    +findForUser(userId) Promise~Thread[]~
    +findOrCreate(participants, courseId) Promise~Thread~
    +recordMessage(threadId, recipientId, last) Promise~void~
    +markRead(threadId, userId) Promise~void~
    +unreadTotal(userId) Promise~number~
  }
  class DirectMessageRepository {
    <<abstract>>
    +create(data) Promise~DirectMessage~
    +findByThread(threadId, limit) Promise~DirectMessage[]~
  }

  %% ---------- Implémentation JSON ----------
  class JsonFileDatabase {
    -file
    -queue
    +open() Promise
    +reset() Promise
    +collection(name) array
    +transaction(mutate) Promise
  }
  class JsonUserRepository
  class JsonCredentialRepository
  class JsonConceptRepository
  class JsonQuestionRepository
  class JsonMasteryRepository
  class JsonAnswerRepository
  class JsonContactMessageRepository

  %% ---------- Implémentation MongoDB (mêmes contrats) ----------
  class MongoDatabase {
    -client
    +open() Promise
    +ping() Promise
    +close() Promise
    +collection(name) Collection
  }
  class MongoUserRepository
  class MongoMasteryRepository

  UserRepository <|-- JsonUserRepository
  CredentialRepository <|-- JsonCredentialRepository
  ConceptRepository <|-- JsonConceptRepository
  QuestionRepository <|-- JsonQuestionRepository
  MasteryRepository <|-- JsonMasteryRepository
  AnswerRepository <|-- JsonAnswerRepository
  ContactMessageRepository <|-- JsonContactMessageRepository
  JsonUserRepository --> JsonFileDatabase
  JsonMasteryRepository --> JsonFileDatabase
  UserRepository <|-- MongoUserRepository
  MasteryRepository <|-- MongoMasteryRepository
  MongoUserRepository --> MongoDatabase
  MongoMasteryRepository --> MongoDatabase

  %% ---------- Sécurité ----------
  class PasswordHasher {
    +hash(password) Promise~string~
    +verify(password, stored) Promise~bool~
  }
  class TokenService {
    -secret
    +issue(userId) string
    +verify(token) string
  }
  class RateLimiter {
    +hit(key) number
  }

  %% ---------- Services ----------
  class AuthService {
    +register(input) Promise~Session~
    +login(input) Promise~Session~
    +authenticate(token) Promise~User~
  }
  class LearningService {
    +listConcepts()
    +dashboard(userId)
    +path(userId)
    +quiz(userId, conceptId)
    +answer(userId, input)
  }
  class TeacherService {
    +heatmap()
    +listQuestions(conceptId)
    +createQuestion(input, authorId)
    +updateQuestion(id, input, authorId)
  }
  class ProfileService {
    +update(userId, input)
  }
  class ContactService {
    +send(input, userId)
  }
  class InboxService {
    +list(user)
    +open(user, threadId)
    +start(user, input)
    +reply(user, threadId, input)
  }
  class EmailSender {
    <<abstract>>
    +send(email) Promise~id~
  }

  AuthService --> UserRepository
  AuthService --> CredentialRepository
  AuthService --> PasswordHasher
  AuthService --> TokenService
  LearningService --> ConceptRepository
  LearningService --> QuestionRepository
  LearningService --> MasteryRepository
  LearningService --> AnswerRepository
  TeacherService --> ConceptRepository
  TeacherService --> QuestionRepository
  TeacherService --> UserRepository
  TeacherService --> MasteryRepository
  ProfileService --> UserRepository
  ContactService --> ContactMessageRepository
  ContactService --> EmailSender
  InboxService --> InboxRepository
  InboxService --> DirectMessageRepository

  %% ---------- Erreurs ----------
  class AppError {
    +status
    +toJSON()
  }
  class ValidationError {
    +fields
    +toJSON()
  }
  AppError <|-- ValidationError
  AppError <|-- BadRequestError
  AppError <|-- UnauthorizedError
  AppError <|-- ForbiddenError
  AppError <|-- NotFoundError
  AppError <|-- ConflictError
  AppError <|-- TooManyRequestsError
```

### Où est le polymorphisme, et pourquoi

1. **Repositories.** Les services manipulent un `UserRepository`, jamais un `JsonUserRepository`.
   N'importe quelle sous-classe peut être substituée (principe de Liskov) : MongoDB en
   production, le fichier JSON en développement et dans les tests. Un contrat ne peut pas être instancié
   directement (`new UserRepository()` lève une erreur), et une méthode oubliée dans une
   implémentation échoue clairement (« n'est pas implémentée »).
2. **Erreurs.** Le gestionnaire d'erreurs ne connaît que `AppError` : il demande son `status` et
   son `toJSON()`. `ValidationError` redéfinit `toJSON()` pour ajouter le détail champ par champ.
   Ajouter une nouvelle erreur ne demande aucune modification du gestionnaire (ouvert/fermé).
3. **Frontend.** `DemoApi implements ApiContract` : Angular injecte `DemoApi` à la place de
   `ApiService` sur GitHub Pages ; les pages ne voient pas la différence.

### Pourquoi les rôles ne sont PAS des sous-classes de `User`

Étudiant, enseignant et administrateur ont les mêmes données ; seuls leurs **droits** changent.
Un rôle est donc un attribut (`role`) vérifié par `requireRole()`, et non une hiérarchie
`Student extends User`. Une hiérarchie obligerait à changer la classe d'un objet pour promouvoir
un utilisateur, et à dupliquer la logique d'accès dans chaque sous-classe. Quand un rôle aura un
comportement propre (par exemple, un enseignant propriétaire de ses cours), il s'exprimera par une
association (`Teacher 1 — * Course`), pas par l'héritage.

## 4. Modèle du domaine

```mermaid
classDiagram
  direction LR
  class User {
    id
    email
    name
    role : Role
    preferences
  }
  class Credential {
    userId
    passwordHash
  }
  class Concept {
    id
    title
    prerequisites : Concept[]
  }
  class Question {
    id
    text
    choices : string[]
    correctIndex
    explanation
    createdBy
  }
  class Mastery {
    userId
    conceptId
    level : int
  }
  class Answer {
    userId
    questionId
    isCorrect
    at
  }
  class Message {
    name
    email
    subject
    message
  }

  User "1" -- "0..1" Credential : s'authentifie avec
  Concept "*" --> "*" Concept : prérequis
  Concept "1" -- "*" Question
  User "1" -- "*" Mastery
  Concept "1" -- "*" Mastery
  User "1" -- "*" Answer
  Question "1" -- "*" Answer
  User "0..1" -- "*" Message : envoie
```

`Role` vaut `student`, `teacher` ou `admin` ; une question a de 2 à 4 choix ; un niveau va de 0 à 100.
`Credential` est séparé de `User` exprès : un objet `User` renvoyé par l'API ne peut pas contenir
d'empreinte de mot de passe, même par erreur.

## 5. Séquences

### Connexion

```mermaid
sequenceDiagram
  actor E as Étudiant
  participant A as Angular (Login)
  participant R as routes/auth
  participant L as RateLimiter
  participant S as AuthService
  participant U as UserRepository
  participant C as CredentialRepository
  participant H as PasswordHasher
  participant T as TokenService

  E->>A: e-mail + mot de passe
  A->>R: POST /api/auth/login
  R->>L: hit(ip|email)
  alt trop de tentatives
    L-->>R: secondes à attendre
    R-->>A: 429 + Retry-After
  else permis
    R->>S: login(input)
    S->>U: findByEmail(email)
    S->>C: findHashByUserId(id)
    S->>H: verify(password, hash)
    Note over S,H: même durée que le compte existe ou non
    S->>T: issue(userId)
    T-->>S: jeton signé (exp : 12 h)
    S-->>R: { user, token }
    R-->>A: 200 { user, token }
    A->>A: AuthService.signIn() → localStorage
  end
```

### Réponse à un quiz (requête authentifiée)

```mermaid
sequenceDiagram
  participant A as Angular
  participant M as requireUser
  participant S as LearningService
  participant Q as QuestionRepository
  participant MR as MasteryRepository
  participant DB as JsonFileDatabase

  A->>M: POST /api/quiz/answer<br/>Authorization: Bearer jeton
  M->>M: TokenService.verify(jeton) → userId
  M->>S: answer(userId, { questionId, choiceIndex })
  S->>Q: findById(questionId)
  S->>MR: update(userId, conceptId, nextLevel)
  MR->>DB: transaction(lire + écrire)
  Note over DB: une seule transaction à la fois :<br/>deux réponses simultanées sont toutes deux comptées
  DB->>DB: fichier .tmp puis renommage (atomique)
  MR-->>S: { before, after }
  S-->>A: correction + nouveau niveau
```

## 6. Limites connues et prochaines étapes

| Limite actuelle | Pourquoi c'est acceptable pour le MVP | Étape suivante |
|-----------------|---------------------------------------|----------------|
| La base JSON vit dans **un** processus. | Un seul serveur, peu d'utilisateurs. | `repositories/mongo/*`, qui étendent les mêmes contrats. |
| Le compteur de tentatives de connexion est en mémoire. | Un seul serveur. | Le ranger dans Redis (prévu dans l'architecture cible). |
| Le jeton est gardé dans le `localStorage`. | Pas de contenu tiers sur le site ; l'en-tête `Authorization` évite les attaques CSRF. | Cookie `HttpOnly` ou Firebase Auth. |
| Pas de déconnexion côté serveur (un jeton reste valable jusqu'à son expiration, 12 h). | Durée courte. | Liste de révocation, ou jetons courts + jeton de rafraîchissement. |
| Le mode démo (GitHub Pages) ne protège rien. | Chaque visiteur n'a que son propre bac à sable dans son navigateur. | Héberger l'API (Render, voir `render.yaml`). |

## 7. Plateforme multi-cours, exercices et IA (décembre 2026, 2e étape)

Retour de l'équipe : le contenu se limitait à 24 QCM faciles, sans leçon, pour un seul cours.
Objectif : une vraie plateforme d'apprentissage, construite par les enseignants, avec une IA
ancrée dans le cours.

| Besoin | Réponse dans le modèle |
|--------|------------------------|
| Plusieurs cours, chacun avec son enseignant | `Course` (propriétaire `ownerId`), `Enrollment` (étudiant ↔ cours) |
| Des leçons, pas seulement des quiz | `Lesson` (sections, formules, exemple résolu), une par chapitre |
| De vrais exercices | 5 types de questions polymorphes, 3 niveaux de difficulté, indices, corrigé détaillé |
| « Est-ce ton cours ? » | `CourseAccessPolicy` : voir / étudier / éditer, règles dans `shared/access-rules.js` |
| Une plateforme intelligente | `AiService` derrière le contrat `LlmClient` (Ollama en local, ou Groq) |

### Modèle du domaine (complété)

```mermaid
classDiagram
  direction LR
  class User { id; email; name; role : Role }
  class Course { id; code; title; description; published }
  class Enrollment { userId; courseId; enrolledAt }
  class Concept { id; courseId; title; prerequisites }
  class Lesson { conceptId; intro; sections; formulas; example }
  class Question { id; conceptId; type; difficulty; hints; explanation }
  class Mastery { userId; conceptId; level }

  User "1" -- "*" Course : enseigne (ownerId)
  User "1" -- "*" Enrollment
  Course "1" -- "*" Enrollment
  Course "1" *-- "*" Concept : chapitres
  Concept "*" --> "*" Concept : prérequis (même cours, sans boucle)
  Concept "1" *-- "0..1" Lesson
  Concept "1" *-- "*" Question
  User "1" -- "*" Mastery
  Concept "1" -- "*" Mastery
```

### Types de questions : patron de méthode + composite

```mermaid
classDiagram
  direction TB
  class QuestionType {
    <<abstract>>
    +id
    +label
    +validate(body, options) value_errors
    +toPublic(question) object
    #validateSpecific(body, errors)*
    #publicSpecific(question)*
    +checkResponse(question, response)* string
    +grade(question, response)* score_answer
  }
  class SingleChoiceType
  class MultipleAnswerType { score partiel }
  class NumericType { tolérance relative }
  class OrderingType { mélange déterministe }
  class MultiPartType { parts : QuestionType[] }

  QuestionType <|-- SingleChoiceType
  QuestionType <|-- MultipleAnswerType
  QuestionType <|-- NumericType
  QuestionType <|-- OrderingType
  QuestionType <|-- MultiPartType
  MultiPartType o-- QuestionType : délègue à chaque partie
```

- **Patron de méthode** : `validate()` vérifie les champs communs (énoncé, difficulté, indices,
  corrigé) puis appelle `validateSpecific()`, propre au type ; `toPublic()` de même avec
  `publicSpecific()`.
- **Composite** : un exercice en plusieurs étapes est une question faite de questions ; il
  délègue la validation, l'affichage et la correction à chaque partie et moyenne les scores.
- **Ouvert/fermé** : ajouter un type = une sous-classe enregistrée dans `QUESTION_TYPES`. Les
  services (`LearningService`, `TeacherService`) et le mode démo n'ont aucun `if (type === …)`.
- Le module est dans `shared/` : le backend et le mode démo corrigent avec le même code, et le
  formulaire de l'enseignant affiche les mêmes erreurs que le serveur.
- La maîtrise tient compte du score partiel et de la difficulté :
  `delta = score × 20 × poids(difficulté) + (1 − score) × (−10)`, poids 1 / 1,5 / 2.

### Droits d'accès

| Action | Règle |
|--------|-------|
| voir un cours, lire ses leçons | publié, ou éditeur du cours |
| faire les quiz, voir sa maîtrise, utiliser le tuteur | (publié **et** inscrit) ou éditeur |
| modifier cours, chapitres, leçons, exercices ; carte de chaleur ; génération et analyse IA | propriétaire du cours ou admin |

Un brouillon est **invisible** pour les autres (404, pas 403). Les règles pures sont dans
`shared/access-rules.js` ; `CourseAccessPolicy` y ajoute la lecture des inscriptions et les
erreurs HTTP.

### IA : un contrat, plusieurs fournisseurs

> L'interaction avec l'agent (panneau commun, outils, règles, mémoire, fiabilité avec un petit
> modèle) est spécifiée dans [`AGENT.md`](AGENT.md).

```mermaid
classDiagram
  direction LR
  class LlmClient {
    <<abstract>>
    +enabled bool
    +complete(messages, options) Promise~string~
    +completeJson(messages, options) Promise~object~
  }
  class OllamaClient { baseUrl; model; timeout; +ready() }
  class GroqClient { -apiKey; model; timeout }
  class DisabledLlmClient { enabled = false }
  class FakeLlmClient { calls }
  class AiService {
    +tutor(user, input)
    +explain(user, input)
    +feedback(user, courseId)
    +insights(user, courseId)
    +generate(user, input)
  }
  LlmClient <|-- OllamaClient
  LlmClient <|-- GroqClient
  LlmClient <|-- DisabledLlmClient
  LlmClient <|-- FakeLlmClient
  AiService --> LlmClient
  AiService --> CourseAccessPolicy
  AiService --> RateLimiter : quota par utilisateur
  AiService ..> QuestionType : valide les brouillons générés
```

- **Choix du fournisseur** : la fabrique `createLlmClient(config)` lit `AI_PROVIDER`
  (`ollama`, `groq`, `none`) ; c'est le seul endroit qui connaît les classes concrètes.
  Passer de Groq à Ollama n'a demandé qu'une sous-classe et un cas de plus : aucune ligne
  d'`AiService` n'a changé (principe ouvert/fermé).
- **Ollama (local)** : aucune clé, et les données ne quittent pas le serveur. `ready()`
  vérifie qu'Ollama répond et que le modèle est téléchargé : sinon le site cache les boutons IA.
- **Ancrage dans le cours** : chaque demande contient la leçon (tuteur, générateur), le corrigé
  (explication d'une erreur) ou les résultats (bilan, analyse de classe).
- **Le modèle ne décide de rien seul** : les exercices générés passent par `validateQuestion`
  (les invalides sont écartés), restent des brouillons, et l'enseignant les relit. Les priorités
  et actions renvoyées sont filtrées sur les chapitres réels du cours.
- **Vie privée** : l'analyse de classe envoie « Étudiant 1, 2… », jamais les noms.
- **Sans clé** : `DisabledLlmClient` répond 503, `GET /api/ai/status` renvoie
  `{ enabled: false }`, et le site cache les boutons IA ; tout le reste fonctionne.
- **Coût** : `RateLimiter` limite chaque utilisateur (30 demandes par heure par défaut).
- **Tests** : `FakeLlmClient` remplace Groq : aucun appel réseau, aucune clé.

### Séquence : le tuteur d'un chapitre

```mermaid
sequenceDiagram
  actor E as Étudiant
  participant P as Page Leçon
  participant R as routes/ai
  participant A as AiService
  participant C as CourseAccessPolicy
  participant L as LessonRepository
  participant G as LlmClient (Ollama ou Groq)

  E->>P: « Pourquoi fe ≥ 2B ? »
  P->>R: POST /api/ai/tutor { conceptId, message, history }
  R->>A: tutor(user, input)
  A->>C: assertStudy(user, course)
  A->>A: quota (RateLimiter)
  A->>L: findByConcept(conceptId)
  A->>G: complete([système + leçon, historique, question])
  G-->>A: réponse
  A-->>P: { reply }
```

## 8. Cours réels et examens blancs (décembre 2026, 3e étape)

Retour de l'équipe : il faut les **vrais cours** du semestre (INDP2, période 2), des exercices au
niveau de l'examen, et un **examen blanc** chronométré. Huit cours complets ont été ajoutés
(48 chapitres, 48 leçons, 301 exercices, 8 examens de 13 à 22 items).

| Besoin | Réponse dans le modèle |
|--------|------------------------|
| Un sujet d'examen en parties, sur 20 points | `Exam` → `ExamSection` → `ExamItem` (une question des 5 types, ses points, son chapitre) |
| Noter comme un correcteur | `gradeItem` : un exercice en plusieurs étapes rapporte des points étape par étape ; une étape vide vaut 0 |
| Garder les copies | `ExamAttempt` : réponses, note, minutes, retard ; données d'exécution, jamais dans le seed |
| Que l'examen compte dans la maîtrise | `masteryAfterExam` : une mise à jour par chapitre, au niveau de difficulté 3, avec la part des points obtenus |
| Ne jamais envoyer les réponses au navigateur | `publicExam` retire réponses, indices, corrigés et calculs ; vérifié par un test sur les clés JSON |
| Écrire beaucoup de contenu sans erreur de calcul | un **pack** par cours : chaque réponse chiffrée porte son `calcul`, que `checkPack` refait avec la calculatrice de l'assistant |
| Livrer le contenu sans écraser les bases existantes | `mergeNewSeed` : au démarrage (API) ou au chargement (mode démo), seuls les enregistrements absents sont ajoutés |

```mermaid
classDiagram
  direction LR
  class Course { id; code; title }
  class Exam { id; courseId; title; durationMinutes; documents; instructions }
  class ExamSection { title; context }
  class ExamItem { id; points; conceptId; question }
  class ExamAttempt { id; userId; examId; courseId; startedAt; submittedAt; minutes; late; score; total; mention; responses }
  class Concept { id; courseId; title }

  Course "1" *-- "*" Exam
  Exam "1" *-- "1..*" ExamSection
  ExamSection "1" *-- "1..*" ExamItem
  ExamItem "*" --> "1" Concept : chapitre évalué
  Exam "1" -- "*" ExamAttempt
```

Les règles sont dans `shared/exam-rules.js`, partagé par l'API (`ExamService`, routes `/api/exams`)
et par le mode démo (`frontend/src/app/core/demo-exams.ts`, chargé seulement quand on ouvre un
examen pour ne pas alourdir la première page).

```mermaid
flowchart LR
  P["data/packs/*.json<br/>(un fichier par cours)"] --> B["npm run seed:build<br/>checkPack : calculs refaits,<br/>minimums par chapitre, examen sur 20"]
  B -- "une erreur : rien n'est écrit" --> X["liste des problèmes"]
  B --> S["data/seed/*.json"]
  B --> D["frontend/public/demo/*.json"]
  S -- "mergeNewSeed au démarrage" --> DB["data/db.json"]
  D -- "mergeNewSeed au chargement" --> LS["localStorage (mode démo)"]
```
