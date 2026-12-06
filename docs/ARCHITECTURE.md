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
  JSON["Implémentation JSON (MVP)<br/>repositories/json/*"]
  MONGO["Implémentation MongoDB<br/>(prévue)"]
  ROOT["container.js<br/><i>racine de composition</i>"]

  HTTP --> SVC
  SVC --> RULES
  SVC --> CONTRACTS
  JSON -. implémente .-> CONTRACTS
  MONGO -. implémente .-> CONTRACTS
  ROOT -. assemble .-> HTTP
  ROOT -. choisit .-> JSON
```

`container.js` est le **seul** fichier qui connaît les classes concrètes. Passer à MongoDB, c'est
écrire `repositories/mongo/*` (qui étendent les mêmes contrats) et changer deux lignes dans
`container.js` : aucun service ni aucune route ne change.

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
  class MessageRepository {
    <<abstract>>
    +create(data) Promise~Message~
    +findAll() Promise~Message[]~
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
  class JsonMessageRepository

  UserRepository <|-- JsonUserRepository
  CredentialRepository <|-- JsonCredentialRepository
  ConceptRepository <|-- JsonConceptRepository
  QuestionRepository <|-- JsonQuestionRepository
  MasteryRepository <|-- JsonMasteryRepository
  AnswerRepository <|-- JsonAnswerRepository
  MessageRepository <|-- JsonMessageRepository
  JsonUserRepository --> JsonFileDatabase
  JsonMasteryRepository --> JsonFileDatabase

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
  ContactService --> MessageRepository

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
   N'importe quelle sous-classe peut être substituée (principe de Liskov) : JSON aujourd'hui,
   MongoDB demain, une base en mémoire pour des tests. Un contrat ne peut pas être instancié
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
