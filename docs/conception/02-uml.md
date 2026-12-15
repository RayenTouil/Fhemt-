# 2. Modèle UML, couche par couche

On conçoit de l'extérieur vers l'intérieur : **qui** utilise le site (acteurs, cas
d'utilisation) → **quoi** (modèle du domaine) → **comment c'est rangé** (couches, modules)
→ **où ça tourne** (déploiement) → **comment ça se passe** (séquences).
Les noms de ce document sont ceux du code et de l'interface.

## 2.1 Acteurs et cas d'utilisation

| Acteur | Description |
|---|---|
| **Visiteur** | non connecté : découvre le site, le catalogue, s'inscrit |
| **Étudiant** | suit des cours, lit, s'entraîne, passe des examens, rend des devoirs |
| **Enseignant** | crée et publie ses cours, suit ses étudiants, corrige |
| **Admin** | gère les comptes et les rôles, modère |
| **Groq** (système externe, V3) | rédige les réponses du tuteur |

Mermaid n'a pas de diagramme de cas d'utilisation : on le dessine avec un graphe (acteur → cas).
`[V2]` et `[V3]` marquent les phases suivantes ; le reste est le MVP.

```mermaid
flowchart LR
  V((Visiteur))
  S((Étudiant))
  T((Enseignant))
  A((Admin))

  subgraph Fhemt ["Fhemt ?"]
    UC1([Parcourir le catalogue])
    UC2([Créer un compte / se connecter])
    UC3([S'inscrire à un cours])
    UC4([Lire une leçon])
    UC5([Faire un quiz])
    UC6([Passer un examen blanc])
    UC7([Voir sa progression])
    UC8([Créer, modifier, publier un cours])
    UC9([Écrire les leçons et les questions])
    UC10([Suivre les inscrits et leurs résultats])
    UC11([Gérer les comptes et les rôles])
    UC12([Rendre un devoir V2])
    UC13([Noter un devoir V2])
    UC14([Consulter son carnet de notes V2])
    UC15([Demander au tuteur IA V3])
    UC16([Suivre son parcours personnalisé V3])
    UC17([Partager un document V3])
    UC18([Discuter sur le forum V3])
  end

  V --> UC1 & UC2
  S --> UC1 & UC3 & UC4 & UC5 & UC6 & UC7 & UC12 & UC14 & UC15 & UC16 & UC17 & UC18
  T --> UC8 & UC9 & UC10 & UC13 & UC17 & UC18
  A --> UC11
```

Un enseignant est aussi un utilisateur connecté : il peut lire ses propres cours comme un étudiant.

## 2.2 Modèle du domaine

### MVP

```mermaid
classDiagram
  direction LR
  class User {
    id
    email
    name
    role : student | teacher | admin
    createdAt
  }
  class Credential {
    userId
    passwordHash
  }
  class Course {
    id
    code
    title
    description
    level
    subject
    ownerId
    published : bool
  }
  class Chapter {
    id
    courseId
    order
    title
    prerequisites : Chapter[]
  }
  class Lesson {
    chapterId
    intro
    sections
    formulas
    example
    videoUrl ?
  }
  class Enrollment {
    userId
    courseId
    enrolledAt
  }
  class LessonProgress {
    userId
    chapterId
    completedAt
  }
  class Question {
    id
    chapterId
    type
    difficulty : 1..3
    statement
    explanation
  }
  class Answer {
    userId
    questionId
    score : 0..1
    answeredAt
  }
  class Mastery {
    userId
    chapterId
    level : 0..100
  }
  class Exam {
    id
    courseId
    title
    durationMinutes
    parts
  }
  class ExamAttempt {
    id
    userId
    examId
    startedAt
    submittedAt
    score : 0..20
  }

  User "1" -- "0..1" Credential
  User "1" -- "*" Course : enseigne
  User "1" -- "*" Enrollment
  Course "1" -- "*" Enrollment
  Course "1" *-- "*" Chapter
  Chapter "*" --> "*" Chapter : prérequis
  Chapter "1" *-- "0..1" Lesson
  Chapter "1" *-- "*" Question
  User "1" -- "*" LessonProgress
  Chapter "1" -- "*" LessonProgress
  User "1" -- "*" Answer
  Question "1" -- "*" Answer
  User "1" -- "*" Mastery
  Chapter "1" -- "*" Mastery
  Course "1" *-- "*" Exam
  Exam "1" -- "*" ExamAttempt
  User "1" -- "*" ExamAttempt
```

Règles du MVP :
- **Progression d'un cours** = moyenne de trois parts : leçons lues, chapitres maîtrisés (≥ 70 %), meilleur examen. La formule exacte est une règle pure dans `shared/` (décision au sprint 2).
- Un cours non publié est invisible pour les autres (404) ; seuls le propriétaire et l'admin le modifient (403 sinon).
- `LessonProgress` est **nouveau**. `Chapter` s'appelait `Concept` dans le code jusqu'au sprint 0 (décision D6, histoire MVP-FND-1).

### V2 : ajouts

```mermaid
classDiagram
  direction LR
  class Assignment {
    id
    courseId
    title
    instructions
    dueAt
    maxPoints
    rubric : Criterion[]
  }
  class Criterion {
    label
    points
  }
  class Submission {
    id
    assignmentId
    userId
    text ?
    fileId ?
    submittedAt
    late : bool
  }
  class Grade {
    submissionId
    points
    criterionScores
    feedback
    gradedBy
    gradedAt
  }
  class StoredFile {
    id
    name
    mimeType
    size
    ownerId
  }
  Course "1" *-- "*" Assignment
  Assignment "1" *-- "*" Criterion
  Assignment "1" -- "*" Submission
  User "1" -- "*" Submission
  Submission "1" -- "0..1" Grade
  Submission "*" --> "0..1" StoredFile
```

Le **carnet de notes** n'est pas stocké : c'est une vue calculée à partir de `Answer`,
`ExamAttempt` et `Grade`. Les exercices interactifs utilisent la hiérarchie de types existante
(patron de méthode `QuestionType` et ses 5 sous-classes, voir `shared/question-types.js`).

### V3 : ajouts (esquisse, détaillée au début de la V3)

```mermaid
classDiagram
  direction LR
  class Recommendation {
    userId
    chapterId
    action
    reason
  }
  class TutorConversation {
    userId
    chapterId
    messages
  }
  class LibraryResource {
    id
    courseId
    uploaderId
    title
    fileId
    tags
  }
  class Thread {
    id
    courseId
    chapterId ?
    authorId
    title
    body
    acceptedPostId ?
  }
  class Post {
    id
    threadId
    authorId
    body
    fileIds
  }
  User "1" -- "*" Recommendation
  User "1" -- "*" TutorConversation
  Course "1" -- "*" LibraryResource
  Course "1" -- "*" Thread
  Thread "1" *-- "*" Post
  User "1" -- "*" Post
```

`Recommendation` est calculée (non stockée) à partir de `Mastery` et des prérequis.

## 2.3 Couches logicielles

Chaque couche ne connaît que celle du dessous. La logique métier pure est écrite **une fois**
dans `shared/`.

```mermaid
flowchart TB
  subgraph FE ["Frontend Angular"]
    P["features/*/pages<br/>une page par route"]
    C["shared/ui<br/>composants réutilisables"]
    FS["features/*/services<br/>appels HTTP"]
    CORE["core/<br/>auth, intercepteur, guards"]
  end
  subgraph BE ["Backend Express"]
    R["modules/*/routes<br/>HTTP ⇄ service, validation"]
    MW["common/middleware<br/>auth, rôles, erreurs"]
    S["modules/*/service<br/>cas d'utilisation"]
    REP["modules/*/repository<br/>contrat + implémentation Mongo"]
  end
  SH["shared/<br/>règles pures : maîtrise, progression, notation, validation"]
  DB[("MongoDB")]

  P --> C
  P --> FS
  FS --> CORE
  CORE -- "HTTPS + jeton" --> MW
  MW --> R --> S
  S --> SH
  S --> REP --> DB
  P -. validation des formulaires .-> SH
```

## 2.4 Déploiement

```mermaid
flowchart LR
  B["Navigateur<br/>(étudiant, enseignant)"]
  subgraph GH ["GitHub Pages · fhemt.me"]
    FE["Site Angular compilé"]
  end
  subgraph RD ["Render (gratuit)"]
    API["API Node.js + Express"]
  end
  subgraph AT ["MongoDB Atlas M0 (gratuit)"]
    DB[("base fhemt")]
  end
  G["Groq API (V3)"]
  B -- HTTPS --> FE
  B -- "HTTPS /api" --> API
  API --> DB
  API -. V3 .-> G
```

En local : `docker compose up mongo` (ou Atlas), `npm run dev` (API), `npm start` (Angular).

## 2.5 Séquences clés

### Connexion (MVP)

```mermaid
sequenceDiagram
  actor U as Utilisateur
  participant FE as Angular
  participant API as auth.routes
  participant S as AuthService
  participant DB as UserRepository / CredentialRepository
  U->>FE: e-mail + mot de passe
  FE->>API: POST /api/auth/login
  API->>S: login(email, password)
  S->>DB: findByEmail, findHashByUserId
  S->>S: vérifier l'empreinte (scrypt)
  S-->>API: { user, token }
  API-->>FE: 200 { user, token }
  FE->>FE: garde le jeton, redirige selon le rôle
```

### Lire une leçon et progresser (MVP, nouveau)

```mermaid
sequenceDiagram
  actor E as Étudiant
  participant FE as Page Leçon
  participant API as progress.routes
  participant S as ProgressService
  participant Pol as CourseAccessPolicy
  participant DB as LessonProgressRepository
  E->>FE: ouvre la leçon, la lit jusqu'en bas
  FE->>API: POST /api/progress/lessons/:chapterId
  API->>S: completeLesson(user, chapterId)
  S->>Pol: assertCanStudy(user, course)
  Pol-->>S: ok (inscrit, ou 403)
  S->>DB: upsert(userId, chapterId)
  S-->>API: progression du cours
  API-->>FE: 200 { courseProgress }
```

### Répondre à un quiz (MVP)

```mermaid
sequenceDiagram
  actor E as Étudiant
  participant FE as Page Quiz
  participant API as quiz.routes
  participant S as LearningService
  participant T as QuestionType (shared)
  participant DB as Answer / Mastery repositories
  E->>FE: choisit une réponse
  FE->>API: POST /api/quiz/answer
  API->>S: answer(user, body)
  S->>T: grade(question, response)
  T-->>S: score
  S->>DB: enregistre la réponse, met à jour la maîtrise
  S-->>FE: correction + explication + nouveau niveau
```

### Rendre et noter un devoir (V2)

```mermaid
sequenceDiagram
  actor E as Étudiant
  actor T as Enseignant
  participant API as assignments.routes
  participant S as AssignmentService
  participant DB as Submission / Grade repositories
  E->>API: POST /api/assignments/:id/submissions (texte ou fichier)
  API->>S: submit(user, id, body)
  S->>DB: Submission (late = now > dueAt)
  T->>API: PUT /api/submissions/:id/grade (points par critère, commentaire)
  API->>S: grade(teacher, submissionId, body)
  S->>S: propriétaire du cours ? points ≤ barème ?
  S->>DB: Grade
  E->>API: GET /api/courses/:id/gradebook
```

### Demander au tuteur (V3)

```mermaid
sequenceDiagram
  actor E as Étudiant
  participant API as tutor.routes
  participant S as TutorService
  participant K as CourseIndex
  participant G as Groq
  E->>API: POST /api/tutor/messages { chapterId, message }
  API->>S: ask(user, chapterId, message)
  S->>K: passages de la leçon les plus proches
  S->>G: prompt système + passages + question
  G-->>S: réponse
  S->>S: garde-fous (sources citées, pas de réponse de quiz en cours)
  S-->>E: réponse + sources (liens vers la leçon)
```
