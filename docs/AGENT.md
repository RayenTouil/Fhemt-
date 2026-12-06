# L'assistant IA de Fhemt ? : spécification des interactions

Ce document décrit **comment on interagit avec l'agent** de la plateforme : qui peut lui
demander quoi, où, selon quelles règles, avec quels outils, et comment il est construit. Il
complète [`ARCHITECTURE.md`](ARCHITECTURE.md) (section 7, IA).

Code : `backend/src/ai/` (agent, interactions, outils), `frontend/src/app/core/assistant.ts` et
`frontend/src/app/shared/assistant-panel/` (le panneau).

## 1. Principes

| Principe | Ce que cela veut dire concrètement |
|----------|------------------------------------|
| **Ancré dans le cours** | L'agent répond à partir des leçons et des données réelles de la plateforme ; il dit quand une question sort du cours. |
| **Il guide, il ne fait pas à la place** | Face à un exercice, il donne une piste et la démarche, pas la réponse. |
| **Il lit et propose, il ne modifie rien** | Ses outils lisent des données ou proposent un **bouton** (ouvrir une leçon, un quiz…). Aucune écriture. |
| **Il n'en sait pas plus que l'utilisateur** | Chaque outil passe par `CourseAccessPolicy` : l'agent a exactement les droits de la personne qui lui parle. |
| **Confidentialité** | Données de classe anonymes (« Étudiant 1, 2… ») ; avec Ollama, rien ne quitte le serveur. |
| **Une seule porte d'entrée** | Un panneau « Assistant » sur toutes les pages, qui sait où se trouve l'utilisateur. |

## 2. Acteurs et cas d'utilisation

```mermaid
flowchart LR
  E((Étudiant))
  T((Enseignant))
  subgraph Assistant
    U1[Poser une question sur une leçon]
    U2[Demander quoi réviser]
    U3[Obtenir une piste sur un exercice]
    U4[Comprendre une erreur après correction]
    U5[Retrouver ou effacer sa conversation]
    U6[Savoir où la classe bloque]
    U7[Voir les questions des étudiants, anonymes]
    U8[Générer des brouillons d'exercices]
    U9[Ouvrir une page proposée par un bouton]
  end
  E --- U1 & U2 & U3 & U4 & U5 & U9
  T --- U1 & U5 & U6 & U7 & U8 & U9
```

## 3. Points d'entrée

| Où | Qui | Comment | Interaction utilisée |
|----|-----|---------|----------------------|
| **Panneau « Assistant »** (toutes les pages) | tous | conversation libre + suggestions selon la page | `AssistantInteraction` + outils |
| Bouton « Pourquoi ? » après une mauvaise réponse | étudiant | un clic | `ExplainMistakeInteraction` |
| « Mon bilan personnalisé » (Ma maîtrise) | étudiant | un clic | `ProgressReviewInteraction` |
| « Analyser ma classe » (Ma classe) | enseignant | un clic | `ClassInsightsInteraction` |
| « Générer des exercices » (Exercices) | enseignant | type, difficulté, nombre | `ExerciseGeneratorInteraction` |
| Bloc « Ce que vos étudiants demandent » (Ma classe) | enseignant | lecture | (aucun appel au modèle) |

Les boutons « un clic » restent des **interactions ciblées** : leur format de sortie est fixe
(JSON vérifié), ce qui les rend fiables même avec un petit modèle. Le panneau sert aux
questions ouvertes.

### Suggestions du panneau selon la page

| Page | Étudiant | Enseignant |
|------|----------|------------|
| Leçon | « Explique-moi cette leçon simplement », « Donne-moi un exemple chiffré », « Interroge-moi » | « Cette leçon est-elle claire ? », « Quelles erreurs font les étudiants ici ? » |
| Quiz | « Rappelle-moi la notion utile », « Donne-moi une piste sans la réponse » | « Ces exercices couvrent-ils le chapitre ? » |
| Ma maîtrise | « Que dois-je réviser en priorité ? », « Résume ma progression » | |
| Mon parcours | « Pourquoi cette étape d'abord ? » | |
| Ma classe | | « Où ma classe bloque-t-elle ? », « Quelles questions posent mes étudiants ? » |
| Éditeur | | « Quels chapitres manquent d'exercices ? » |

## 4. Règles de l'agent (`interactions/policy.js`)

Toutes les interactions composent leur message système à partir des mêmes blocs :

| Bloc | Règle |
|------|-------|
| `STYLE` | Français, clair, ton d'assistant de TD ; formules en texte simple ; réponses courtes. |
| `GROUNDING` | Le cours fait foi ; signaler une question hors cours ; ne jamais inventer une formule ou une valeur. |
| `GUIDANCE` (étudiant) | Guider pas à pas au lieu de donner la réponse d'un exercice. |
| `PRIVACY` (enseignant) | Ne jamais parler d'un autre étudiant ni chercher à identifier quelqu'un. |
| `TOOL_USE` (agent) | Appeler l'outil d'abord quand la question porte sur la progression, le parcours, les chapitres, une leçon ou la classe ; proposer les pages avec `suggest_action` ; ne rien modifier. |

## 5. Les outils

| Outil | Rôles | Ce qu'il fait | Droit vérifié |
|-------|-------|---------------|---------------|
| `list_chapters` | tous | chapitres du cours, prérequis, leçon écrite ou non | voir le cours |
| `get_my_progress` | tous | maîtrise de l'utilisateur par chapitre | étudier (inscrit) |
| `get_learning_path` | tous | prochaines étapes et leur raison | étudier (inscrit) |
| `get_lesson` | tous | texte d'une leçon | voir le cours |
| `get_class_overview` | enseignant, admin | moyennes par chapitre, chapitre bloquant (**anonyme**) | éditer (propriétaire) |
| `get_student_questions` | enseignant, admin | questions posées par les étudiants (**anonyme**) | éditer (propriétaire) |
| `suggest_action` | tous | propose un bouton : `open_lesson`, `start_quiz`, `open_path`, `open_dashboard`, `open_class`, `edit_lesson`, `edit_exercises` | le droit d'ouvrir la page visée |

- Un outil non permis pour le rôle **n'est jamais proposé** au modèle, et s'il est quand même
  demandé, il **n'est pas exécuté** (réponse « indisponible »).
- `suggest_action` ne propose un bouton que si l'utilisateur peut vraiment ouvrir la page
  (ex. pas de « S'entraîner » sur un cours où l'étudiant n'est pas inscrit).
- Résultats d'outils limités à 4 000 caractères ; au plus 4 tours d'outils par question.

## 6. Mémoire

| | |
|---|---|
| Granularité | **un fil par utilisateur et par chapitre** (`k:<chapitre>`), un par cours pour les pages générales (`c:<cours>`), un fil général |
| Conservation | 50 derniers messages par fil ; les 10 derniers sont renvoyés au modèle |
| Ce qui n'est pas gardé | les réponses ratées (outil annoncé jamais appelé) : elles serviraient de mauvais exemple |
| Contrôle de l'étudiant | bouton « Effacer » : supprime le fil courant (`DELETE /api/assistant/conversation`) |
| Ce que voit l'enseignant | les questions des **étudiants** de **ses** cours, par chapitre, sans nom ni identifiant |
| Stockage | `ConversationRepository` (contrat) ; implémentation JSON aujourd'hui, MongoDB demain |

## 7. Fiabilité avec un petit modèle local

Le modèle par défaut est `qwen2.5:3b` (Ollama, 4 Go de mémoire vidéo). Chaque mesure
ci-dessous répond à un problème **mesuré** sur la plateforme :

| Problème constaté | Mesure | Correction |
|-------------------|--------|------------|
| Consigne vague « utilise tes outils » ignorée | 0 appel d'outil sur 3 | Règle `TOOL_USE` explicite, placée **en dernier** dans le message système : 3 sur 3 |
| Le modèle **inventait** une progression au lieu de la lire | chapitres inexistants dans la réponse | **Contexte d'abord** : selon la page, la plateforme lit elle-même les données (mêmes outils, mêmes droits) et les met dans le prompt ; réponse exacte 3 fois sur 3 |
| Il annonçait un outil sans l'appeler | « Je vais utiliser get_learning_path… » | Une **relance** unique (« Appelle maintenant l'outil ») ; si rien ne vient, réponse « reformule » et rien n'est mémorisé |
| Il appelle rarement `suggest_action` | pas de bouton | **Boutons déduits** : le premier chapitre cité devient un bouton, via `suggest_action` (droits vérifiés) |
| Noms techniques dans la réponse | « …avec suggest_action » | Les phrases qui citent un outil sont retirées |
| Premier appel très lent (chargement du modèle) | plus de 120 s | Modèle chargé au démarrage et gardé 30 min (`keep_alive`) ; ensuite 2 à 4 s |
| Calculs faux dans les exercices générés | 2 brouillons sur 2 faux | Validation des brouillons + relecture obligatoire par l'enseignant ; un modèle plus grand ou Groq est conseillé pour le générateur |

Données lues d'office (« contexte d'abord ») :

| Page | Étudiant | Enseignant |
|------|----------|------------|
| Ma maîtrise | progression + parcours | |
| Mon parcours | parcours + progression | |
| Cours, leçon, quiz | progression | aperçu de la classe (page du cours) |
| Ma classe | | aperçu anonyme de la classe |
| Éditeur | | liste des chapitres |

## 8. Modèle de classes

```mermaid
classDiagram
  direction TB
  class Interaction {
    <<abstract>>
    +id
    +audience
    +output : text | json
    +run(llm, input)
    +buildMessages(input)
    #system(input)*
    #conversation(input)*
    #parse(raw, input)
  }
  class TutorInteraction
  class ExplainMistakeInteraction
  class ProgressReviewInteraction
  class ClassInsightsInteraction
  class ExerciseGeneratorInteraction
  class AssistantInteraction

  Interaction <|-- TutorInteraction
  Interaction <|-- ExplainMistakeInteraction
  Interaction <|-- ProgressReviewInteraction
  Interaction <|-- ClassInsightsInteraction
  Interaction <|-- ExerciseGeneratorInteraction
  Interaction <|-- AssistantInteraction

  class Tool {
    <<abstract>>
    +name
    +description
    +parameters
    +roles
    +availableTo(user) bool
    +spec()
    +run(args, ctx)*
  }
  Tool <|-- ListChaptersTool
  Tool <|-- GetMyProgressTool
  Tool <|-- GetLearningPathTool
  Tool <|-- GetLessonTool
  Tool <|-- GetClassOverviewTool
  Tool <|-- GetStudentQuestionsTool
  Tool <|-- SuggestActionTool

  class AssistantAgent {
    +MAX_STEPS = 4
    +respond(input)
    -prefetch(input)
    -execute(call)
    -inferActions(reply)
  }
  class AssistantService {
    +message(user, body)
    +conversation(user, ctx)
    +clear(user, ctx)
    +studentQuestions(user, courseId)
  }
  class AiService {
    +explain()
    +feedback()
    +insights()
    +generate()
  }
  class LlmClient {
    <<abstract>>
    +complete(messages)
    +chat(messages, tools)
    +ready()
  }

  AssistantAgent --> AssistantInteraction
  AssistantAgent o-- Tool : outils permis
  AssistantAgent --> LlmClient
  AssistantService --> AssistantAgent
  AssistantService --> ConversationRepository : mémoire
  AssistantService --> CourseAccessPolicy
  AssistantService --> RateLimiter : quota partagé
  AiService --> Interaction : une par fonction
  AiService --> LlmClient
  Tool ..> CourseAccessPolicy : via les services
```

- **Patron de méthode** : `Interaction.run()` est commun, chaque interaction fournit son
  message système, sa conversation et sa vérification de sortie.
- **Stratégie / polymorphisme** : `AssistantAgent` manipule des `Tool` sans connaître leur
  classe ; ajouter un outil = une sous-classe enregistrée dans `createTools()`.
- **Séparation des responsabilités** : l'agent ne connaît ni HTTP ni la base ;
  `AssistantService` gère droits, quota et mémoire ; les outils passent par les services.

## 9. Séquence : une question dans le panneau

```mermaid
sequenceDiagram
  actor E as Étudiant
  participant P as Panneau (Angular)
  participant S as AssistantService
  participant C as CourseAccessPolicy
  participant M as ConversationRepository
  participant A as AssistantAgent
  participant T as Outils
  participant L as LlmClient (Ollama)

  E->>P: « Que dois-je réviser ? » (sur Ma maîtrise)
  P->>S: POST /api/assistant/message { message, place: dashboard, courseId }
  S->>C: assertSee(cours)
  S->>S: quota (RateLimiter)
  S->>M: find(fil c:cours) → 10 derniers messages
  S->>A: respond(contexte, historique, question)
  A->>T: contexte d'abord : get_my_progress, get_learning_path
  T-->>A: données réelles (droits vérifiés)
  A->>L: chat(système + données + historique + question, outils permis)
  alt le modèle appelle un outil
    L-->>A: toolCalls
    A->>T: exécuter (si permis)
    T-->>A: résultat
    A->>L: chat(… + résultat)
  end
  L-->>A: réponse
  A->>A: boutons déduits, noms d'outils retirés
  A-->>S: { reply, actions }
  S->>M: append(question, réponse)
  S-->>P: { reply, actions }
  P-->>E: réponse + bouton « S'entraîner sur … »
```

## 10. États du panneau

```mermaid
stateDiagram-v2
  [*] --> Caché : IA indisponible ou déconnecté
  [*] --> Fermé : IA disponible
  Caché --> Fermé : Ollama répond (vérifié toutes les 30 s côté serveur)
  Fermé --> Chargement : ouvrir
  Chargement --> Prêt : conversation du fil chargée
  Prêt --> Envoi : question
  Envoi --> Prêt : réponse (+ boutons)
  Envoi --> Erreur : quota, IA injoignable, délai
  Erreur --> Prêt : nouvelle question
  Prêt --> Chargement : changement de page (nouveau fil)
  Prêt --> Prêt : effacer
  Prêt --> Fermé : fermer
```

## 11. API

| Méthode | Route | Qui | Rôle |
|---------|-------|-----|------|
| GET | `/api/ai/status` | connecté | `{ enabled }` : le panneau est caché sinon |
| GET | `/api/assistant/conversation?courseId=&conceptId=` | connecté | le fil du contexte |
| POST | `/api/assistant/message` | connecté | `{ message, place, courseId?, conceptId? }` → `{ reply, actions, toolsUsed }` |
| DELETE | `/api/assistant/conversation?courseId=&conceptId=` | connecté | effacer son fil |
| GET | `/api/assistant/student-questions?courseId=` | enseignant du cours | questions des étudiants, anonymes |

Le quota (30 demandes par heure et par utilisateur par défaut) est partagé entre l'assistant
et les interactions ciblées.

## 12. Tests

`backend/test/assistant.test.js` (modèle simulé, aucun réseau) vérifie notamment : outils
filtrés par rôle, outil interdit jamais exécuté, aucun nom envoyé au modèle, boutons refusés
sans droit, boucle bornée, mémoire par chapitre et isolée par utilisateur, effacement,
questions anonymes réservées à l'enseignant du cours, relance d'un outil annoncé, réponse
ratée non mémorisée, contexte d'abord, boutons déduits, noms d'outils retirés.
`frontend/src/app/core/assistant.spec.ts` vérifie le choix du fil selon la page.
