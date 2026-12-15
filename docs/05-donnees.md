# 05 · Les données (MongoDB)

La base s'appelle `fhemt`. Elle contient **16 collections**.
Une **collection** est l'équivalent d'une table ; un **document** est l'équivalent d'une ligne, au format JSON.
Les index sont créés au démarrage par `backend/src/repositories/mongo/MongoDatabase.js` (objet `INDEXES`).

## Le schéma

```mermaid
erDiagram
  users ||--|| credentials : "userId"
  users ||--o{ enrollments : "userId"
  courses ||--o{ enrollments : "courseId"
  users ||--o{ courses : "ownerId"
  courses ||--o{ concepts : "courseId"
  concepts ||--o| lessons : "conceptId"
  concepts ||--o{ questions : "conceptId"
  courses ||--o{ exams : "courseId"
  users ||--o{ mastery : "userId"
  concepts ||--o{ mastery : "conceptId"
  users ||--o{ answers : "userId"
  questions ||--o{ answers : "questionId"
  users ||--o{ examAttempts : "userId"
  exams ||--o{ examAttempts : "examId"
  users ||--o{ conversations : "userId"
  inboxThreads ||--o{ directMessages : "threadId"
  users ||--o{ passwordResets : "userId"
```

## Les collections

### Comptes

| Collection | Champs principaux | Index |
|---|---|---|
| `users` | `id`, `email`, `name`, `role` (`student` / `teacher` / `admin`), `createdAt`, `preferences`, `passwordChangedAt` | `email` **unique** ; `role` |
| `credentials` | `userId`, `passwordHash` (`scrypt:sel:empreinte`), `updatedAt` | `userId` unique |
| `passwordResets` | `userId`, `tokenHash` (SHA-256), `expiresAt`, `usedAt` | `tokenHash` unique ; **TTL** sur `expiresAt` (suppression automatique) |

Le mot de passe n'est **jamais** stocké : seulement son empreinte, dans une collection à part.

### Contenu des cours

| Collection | Champs principaux | Index |
|---|---|---|
| `courses` | `id`, `code`, `title`, `description`, `ownerId`, `published`, `createdAt` | ordre d'insertion |
| `concepts` (chapitres) | `id`, `courseId`, `title`, `short`, `summary`, `prerequisites` (liste d'`id` de chapitres) | `courseId` |
| `lessons` | `conceptId`, `intro`, `sections`, `formulas`, `example`, `updatedAt`, `updatedBy` | `conceptId` unique |
| `questions` | `id`, `conceptId`, `type`, `text`, `difficulty`, `explanation`, `hints`, et selon le type : `choices`, `correctIndex`, `correctIndexes`, `answer`, `tolerance`, `unit`, `items`, `parts` ; `createdBy` | `conceptId` |
| `exams` | `id`, `courseId`, `title`, `session`, `durationMinutes`, `instructions`, `documents`, `sections` | `courseId` |

### Progression

| Collection | Champs principaux | Index |
|---|---|---|
| `enrollments` | `userId`, `courseId`, `enrolledAt` | (`userId`, `courseId`) unique |
| `mastery` | `userId`, `conceptId`, `level` (0 à 100), `updatedAt` | (`userId`, `conceptId`) unique |
| `answers` | `userId`, `questionId`, `conceptId`, `response`, `score`, `isCorrect`, `at` | par utilisateur et par chapitre, du plus récent au plus ancien |
| `examAttempts` | `userId`, `examId`, `courseId`, `startedAt`, `minutes`, `late`, `responses`, `score`, `total`, `mention`, `sections`, `concepts` | (`userId`, `examId`) |

### Échanges

| Collection | Champs principaux | Index |
|---|---|---|
| `conversations` (assistant) | `userId`, `threadKey`, `courseId`, `conceptId`, `messages` (`role`, `content`, `sources`, `rating`…), `createdAt`, `updatedAt` | (`userId`, `threadKey`) unique |
| `inboxThreads` | `participants`, `pairKey`, `courseId`, `lastMessage`, `lastMessageAt`, `unread` (un compteur par participant), `createdAt` | (`pairKey`, `courseId`) unique ; `participants` |
| `directMessages` | `threadId`, `senderId`, `text`, `at` | (`threadId`, `at`) |
| `contactMessages` | `name`, `email`, `subject`, `message`, `userId`, `createdAt` | `createdAt` |

## Remplir la base

- `npm run db:seed` (dans `backend/`) importe les cours, chapitres, leçons, questions et examens,
  puis crée un compte administrateur et un compte enseignant à partir des variables `SEED_*`.
  Il n'ajoute que ce qui manque : on peut le relancer sans risque.
- Les comptes de démonstration (`--demo`) sont **refusés** sur Atlas : leurs mots de passe sont publics.
- Contenu actuel après le seed : 10 cours, 58 chapitres, 58 leçons, 353 questions, 8 examens blancs.
