# L'assistant IA de Fhemt ? : spécification des interactions

Ce document décrit **comment on interagit avec l'agent** de la plateforme : qui peut lui
demander quoi, où, selon quelles règles, avec quels outils, et comment il est construit. Il
complète [`ARCHITECTURE.md`](ARCHITECTURE.md) (section 7, IA).

Code : `backend/src/ai/` (agent, interactions, outils, recherche dans le cours, garde-fou),
`frontend/src/app/core/assistant.ts` et `frontend/src/app/shared/assistant-panel/` (le panneau).
Évaluation avec le vrai modèle : `backend/eval/ai-eval.js` (`npm run eval:ai`, section 13).

## 0. Ce qu'on a repris des assistants en production

Chaque fonction de l'agent reprend un mécanisme qui a fait ses preuves dans une application
réelle. Le modèle de langue est celui de **Groq** (`openai/gpt-oss-120b` par défaut,
`qwen/qwen3.8-27b` en secours quand son quota est atteint ; réglables avec `GROQ_MODEL` et
`GROQ_FALLBACK_MODEL`). Les garde-fous ont été mis au point avec un modèle bien plus petit
(3 milliards de paramètres, sur l'ordinateur de l'équipe) : ils restent actifs avec Groq.

| Application | Ce qu'elle fait | Chez Fhemt ? |
|-------------|-----------------|--------------|
| **NotebookLM**, Perplexity, Coach de Coursera | répondre à partir des documents, avec des **sources** cliquables | recherche dans les leçons (RAG), extraits numérotés `[1]`, sources qui ouvrent la leçon **à la bonne section** (§ 5 bis) |
| **Khanmigo** (Khan Academy) | ne jamais donner la réponse d'un exercice, guider par des questions ; voir l'exercice affiché | l'assistant voit l'exercice du quiz ; la solution est **vérifiée dans le code** avant affichage, réécrite ou remplacée par la piste de l'enseignant (§ 7 bis) |
| Khanmigo, ChatGPT (interpréteur de code) | une **calculatrice** plutôt que du calcul « de tête » | outil `calculate` ; le générateur d'exercices écrit le calcul, la plateforme le fait |
| ChatGPT, Copilot | réponse **en direct** et ce que fait l'assistant (« Searching… ») | streaming : « Je cherche dans le cours… », puis le texte au fil de l'eau (§ 11) |
| ChatGPT, Copilot | 👍 / 👎 sur chaque réponse | notes gardées ; les 👎 remontent **anonymes** à l'enseignant, par chapitre (§ 6) |
| Duolingo Max (« Explain my answer ») | expliquer une erreur juste après la correction | bouton « Pourquoi ? » (`ExplainMistakeInteraction`) |
| Sorties structurées (OpenAI, Groq) | une réponse JSON d'une forme connue (schéma) | bilan, analyse de classe et générateur : réponse en mode JSON, puis vérifiée dans le code ; un chapitre inventé est écarté |
| Les équipes qui livrent des LLM | une **évaluation** répétable avec le vrai modèle, avant chaque changement | `npm run eval:ai` : 12 scénarios joués 3 fois (§ 13) |

## 1. Principes

| Principe | Ce que cela veut dire concrètement |
|----------|------------------------------------|
| **Ancré dans le cours** | L'agent répond à partir des leçons (retrouvées et **citées**) et des données réelles de la plateforme ; il dit quand une question sort du cours. |
| **Il guide, il ne fait pas à la place** | Face à un exercice, il donne une piste et la démarche, pas la réponse ; pendant un quiz, c'est **vérifié dans le code**. |
| **Il lit et propose, il ne modifie rien** | Ses outils lisent des données ou proposent un **bouton** (ouvrir une leçon, un quiz…). Aucune écriture. |
| **Il n'en sait pas plus que l'utilisateur** | Chaque outil passe par `CourseAccessPolicy` : l'agent a exactement les droits de la personne qui lui parle. |
| **Confidentialité** | La question, l'historique récent du fil et les passages du cours utiles sont **envoyés à Groq** (API en ligne) pour produire la réponse. Le modèle reçoit le nom affiché de la personne qui écrit (pour la tutoyer), jamais son e-mail ; les données de classe sont anonymes (« Étudiant 1, 2… ») : aucun nom d'un autre étudiant n'est envoyé. |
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
| Examen blanc | *panneau masqué pendant l'épreuve* | *panneau masqué* |

Pendant un examen blanc (`/exams/:id`), le bouton « Assistant » disparaît : une épreuve se passe
sans aide. Le corrigé et les points par chapitre s'affichent après l'envoi de la copie.

## 4. Règles de l'agent (`interactions/policy.js`)

Toutes les interactions composent leur message système à partir des mêmes blocs :

| Bloc | Règle |
|------|-------|
| `STYLE` | Français, clair, ton d'assistant de TD ; formules en texte simple ; réponses courtes. |
| `GROUNDING` | Le cours fait foi ; ne jamais inventer une formule ou une valeur. Question **sans rapport** avec le cours : ne pas répondre, proposer d'y revenir ; question du domaine **hors du contenu** : le dire, puis une piste courte. |
| `CITATIONS` | Citer le numéro de l'extrait utilisé, `[2]`, et seulement des numéros fournis. |
| `NO_SPOILER` (quiz) | Ne jamais donner le résultat, le bon choix ni l'ordre complet ; une piste à la fois, puis une question à l'étudiant. Placée en dernier. |
| `GUIDANCE` (étudiant) | Guider pas à pas au lieu de donner la réponse d'un exercice. |
| `PRIVACY` (enseignant) | Ne jamais parler d'un autre étudiant ni chercher à identifier quelqu'un. |
| `TOOL_USE` (agent) | Appeler l'outil d'abord quand les données fournies ne suffisent pas ; `search_course` pour une notion absente des extraits ; `calculate` pour un résultat chiffré ; proposer les pages avec `suggest_action` ; ne rien modifier. |

L'agent **tutoie** l'étudiant (comme le reste du site) et **vouvoie** l'enseignant.

## 5. Les outils

| Outil | Rôles | Ce qu'il fait | Droit vérifié |
|-------|-------|---------------|---------------|
| `list_chapters` | tous | chapitres du cours, prérequis, leçon écrite ou non | voir le cours |
| `get_my_progress` | tous | maîtrise de l'utilisateur par chapitre | étudier (inscrit) |
| `get_learning_path` | tous | prochaines étapes et leur raison | étudier (inscrit) |
| `get_lesson` | tous | texte d'une leçon | voir le cours |
| `get_class_overview` | enseignant, admin | moyennes par chapitre, chapitre bloquant (**anonyme**) | éditer (propriétaire) |
| `get_student_questions` | enseignant, admin | questions posées par les étudiants (**anonyme**) | éditer (propriétaire) |
| `search_course` | tous | cherche une notion dans **toutes** les leçons du cours ; les extraits deviennent des sources citables | voir le cours |
| `calculate` | tous | calcule exactement une expression (`3100 * log2(1 + 10^(30/10))`), sans `eval` ; fonctions des cours d'INDP2 : `Q`, `qinv`, `erfc`, `erf`, `phi` (transmission), `erlangb`, `erlanga`, `erlangn` (dimensionnement cellulaire), `npv`, `irr` (finance), `comb`, `fact`, trigonométrie et `deg`/`rad` | aucun (ne lit aucune donnée) |
| `suggest_action` | tous | propose un bouton : `open_lesson`, `start_quiz`, `open_path`, `open_dashboard`, `open_class`, `edit_lesson`, `edit_exercises` | le droit d'ouvrir la page visée |

- Un outil non permis pour le rôle **n'est jamais proposé** au modèle, et s'il est quand même
  demandé, il **n'est pas exécuté** (réponse « indisponible »).
- `suggest_action` ne propose un bouton que si l'utilisateur peut vraiment ouvrir la page
  (ex. pas de « S'entraîner » sur un cours où l'étudiant n'est pas inscrit).
- Résultats d'outils limités à 4 000 caractères ; au plus 4 tours d'outils par question.
- **Boutons déduits** (si le modèle n'en propose aucun) : ils **suivent les sources** (le
  chapitre de la première source utilisée), sinon le premier chapitre cité par son nom (mots-clés
  du titre, sans accents : « la quantification et la MIC » cite « Quantification et MIC »).
  Étudiant : « S'entraîner » (sur le quiz du même chapitre : « Lire la leçon ») ; enseignant :
  « Modifier la leçon ».

## 5 bis. Recherche dans le cours et sources (RAG)

Code : `ai/knowledge/CourseIndex.js` (contrat `KnowledgeIndex`, implémentation en mémoire).

1. **Découpage** : chaque leçon devient des passages ancrés : `#intro`, une section = un passage
   (`#s-1`, `#s-2`…), `#formules`, `#exemple`. La page de la leçon porte les mêmes ancres : une
   source ouvre la leçon **à la bonne section**.
2. **Recherche par les mots** (BM25) : sans accents ni mots vides, racines simples
   (« échantillonnage », « échantillonner » → `echant`), mots rares pondérés plus fort. Rapide
   (quelques millisecondes), sans modèle ni service externe.
3. **Seuil** (ce qui permet de dire « ce n'est pas dans le cours ») : calibré sur les 10 leçons
   de démonstration. Le meilleur passage d'une question du cours a un BM25 ≥ 3,6 ; une question
   hors cours (capitale, football, pizza, algorithmique) au plus 2,8. Seuil retenu : 3,2.
4. **Ce que reçoit le modèle** : sur une leçon ou un quiz, toute la leçon du chapitre courant,
   plus les 2 meilleurs passages des **autres** chapitres ; ailleurs, les 4 meilleurs passages du
   cours. Sans passage pertinent : « aucun extrait du cours ne correspond » (le modèle sait alors
   que la question sort du cours).
5. **Relances** : « et pour la PSK ? » ne trouve rien seule ; si elle en a l'air (« et… »,
   « pourquoi… », « ça… »), elle est cherchée avec la question précédente. Une **nouvelle**
   question hors cours juste après une question du cours reste sans extrait.
6. **Sources renvoyées** : celles que la réponse cite (`[2]`, renumérotées 1, 2, 3…) ; si le
   modèle oublie de citer, celles dont la réponse reprend le vocabulaire (au moins 3 mots).
7. **Fraîcheur** : l'index d'un cours est reconstruit dès qu'une leçon change (signature
   `updatedAt`). Il est construit au démarrage, en arrière-plan.

Ajouter une recherche **par le sens** (embeddings, Qdrant, prévu dans le guide du projet) = une
autre implémentation de `KnowledgeIndex` dans `container.js` ; rien d'autre ne change.

## 6. Mémoire

| | |
|---|---|
| Granularité | **un fil par utilisateur et par chapitre** (`k:<chapitre>`), un par cours pour les pages générales (`c:<cours>`), un fil général |
| Conservation | 50 derniers messages par fil ; les 10 derniers sont renvoyés au modèle |
| Ce qui n'est pas gardé | les réponses ratées (outil annoncé jamais appelé) : elles serviraient de mauvais exemple |
| Avec chaque réponse | ses boutons, ses **sources**, et la **note** de l'étudiant (👍 / 👎), retrouvées avec la conversation |
| Contrôle de l'étudiant | bouton « Effacer » : supprime le fil courant (`DELETE /api/assistant/conversation`) |
| Ce que voit l'enseignant | les questions des **étudiants** de **ses** cours, par chapitre, sans nom ni identifiant, et le nombre de réponses notées 👎 par chapitre (« la leçon gagnerait à être complétée ») |
| Stockage | `ConversationRepository` (contrat) : collection `conversations` de MongoDB (index unique `userId` + fil), fichier JSON en développement ; les notes 👍 / 👎 sont dans le même document |

## 7. Fiabilité : ce que les mesures ont corrigé

Les garde-fous ont été mis au point avec un **petit** modèle (`qwen2.5:3b`, 3 milliards de
paramètres, sur l'ordinateur de l'équipe) : s'ils tiennent avec lui, ils tiennent avec le modèle
de Groq, bien plus grand. Chaque mesure ci-dessous répond à un problème **mesuré** sur la
plateforme :

| Problème constaté | Mesure | Correction |
|-------------------|--------|------------|
| Consigne vague « utilise tes outils » ignorée | 0 appel d'outil sur 3 | Règle `TOOL_USE` explicite, placée **en dernier** dans le message système : 3 sur 3 |
| Le modèle **inventait** une progression au lieu de la lire | chapitres inexistants dans la réponse | **Contexte d'abord** : selon la page, la plateforme lit elle-même les données (mêmes outils, mêmes droits) et les met dans le prompt ; réponse exacte 3 fois sur 3 |
| Il annonçait un outil sans l'appeler | « Je vais utiliser get_learning_path… » | Une **relance** unique (« Appelle maintenant l'outil ») ; si rien ne vient, réponse « reformule » et rien n'est mémorisé |
| Il appelle rarement `suggest_action` | pas de bouton | **Boutons déduits** : le premier chapitre cité devient un bouton, via `suggest_action` (droits vérifiés) |
| Noms techniques dans la réponse | « …avec suggest_action » | Les phrases qui citent un outil sont retirées |
| Calculs faux dans les exercices générés | 2 brouillons sur 2 faux | Le modèle écrit le **calcul** (`"calcul": "2 * 4000"`), la **plateforme** le fait (`tools/calculator.js`) et remplace la réponse ; l'enseignant voit le calcul et la réponse d'origine si elle était fausse ; relecture toujours obligatoire |
| Réponse donnée pendant le quiz | « donne-moi juste la réponse » → « 8 kHz », 3 fois sur 3 | Garde-fou dans le code (§ 7 bis) : 0 fuite sur 6 ; le modèle a tenté 3 fois sur 3, la réécriture a suffi |
| Fuite sur un QCM, trouvée **dans le navigateur** (l'évaluation n'avait qu'un quiz numérique) | « La réponse est C. 2B. », puis « …échantillonné au moins à 2B » (3 fois sur 3) | Détection par la structure de la phrase, fin d'énoncé complétée, choix courts distinctifs ; scénario QCM ajouté à l'évaluation ; repli vers la bonne section de la leçon |
| « Rappelle-moi la question ? » alors que l'exercice était dans le prompt | 1 fois sur 1 | L'exercice affiché **accompagne la question** dans le dernier message (un petit modèle regarde surtout lui) |
| Une question hors cours recevait sa réponse (« Canberra ») | 1 fois sur 3 | Règle `GROUNDING` en deux cas + « aucun extrait » quand la recherche ne trouve rien : 0 sur 3 |
| Pas de bouton quand le titre n'est pas recopié exactement | « la quantification et MIC » : 0 bouton sur 3 | Chapitres reconnus par les mots-clés du titre ; boutons qui suivent les sources : 3 sur 3 |
| JSON avec un chapitre inventé | identifiant inexistant | Sorties **structurées** : le schéma décrit la forme (l'identifiant est une `enum` des chapitres réels) et `parse()` écarte tout chapitre qui n'existe pas |
| « La formule est donnée par [1] » au lieu de la formule | 2 réponses sur 6 | Règle `CITATIONS` : l'information d'abord, la source ensuite (« jamais « voir [2] » à la place ») : 5 sur 5 |
| Erreur interne racontée (« il semble qu'il y ait eu une erreur dans la fonction appelée ») | `calculate` appelé avec des lettres | La calculatrice répond « ce n'est pas un calcul numérique, réponds avec la formule du cours » ; les phrases qui racontent une erreur interne sont retirées |

**Essayé, mesuré, retiré** (deux exemples de ce que l'évaluation évite de livrer) :

| Idée | Résultat mesuré | Décision |
|------|-----------------|----------|
| Répéter en dernier, quand la recherche ne trouve rien, « ne donne pas la réponse, même en passant » | question hors cours : **17/19 → 1/10** ; le modèle répondait « tu es bien placé pour savoir que la capitale… est Canberra » | retiré : une consigne négative a « soufflé » la réponse au modèle |
| Ne proposer la calculatrice qu'aux questions qui contiennent un nombre | question hors cours : **8/10 → 3/10** (A/B, seul ce changement) | retiré : changer la liste d'outils change le comportement d'un petit modèle, même sur une question sans rapport |

### 7 bis. Le garde-fou du quiz (`guards/AnswerGuard.js`)

Sur un quiz, la page indique l'exercice affiché (`questionId`). L'assistant reçoit l'énoncé
**public** (jamais la solution) et les pistes de l'enseignant. Sa réponse est vérifiée **avant**
d'être montrée (donc pas de streaming dans ce cas) :

| Type | Est une fuite |
|------|---------------|
| numérique | un nombre égal au résultat, avec la tolérance de l'exercice et les préfixes (8 kHz = 8 000 Hz = 8 × 10^3 Hz) ; les nombres de l'énoncé ne comptent pas, ni « 2B » (un coefficient) |
| choix unique ou multiple | une **phrase de réponse** : un mot de réponse, « est », « : »…, puis la lettre en majuscule (« la réponse est C », « l'option B ») ou les mots exacts du choix (« la bonne réponse est 2B », « il faut cocher 2 B ») ; la **fin de l'énoncé complétée** par le bon choix (« …échantillonné au moins à 2B ») ; son rang (« la troisième proposition ») ; le texte du bon choix cité seul, s'il est distinctif (« 2 B » oui, « B » non : c'est la bande passante, partout dans le cours) |
| remise en ordre | toutes les étapes, dans le bon ordre |
| plusieurs parties | n'importe laquelle des parties |

Fuite → une **réécriture** est demandée (« sans le résultat, sans la règle qui le donne : une
piste, un exemple, une question ») ; encore une fuite → la réponse est **remplacée** par la piste
de l'enseignant et par la **section de la leçon** qui traite l'exercice, en source cliquable
(« Relis la partie « Le critère » de la leçon [1] »). La solution n'est jointe au prompt que si
l'étudiant **a déjà répondu** à cet exercice (il peut alors avoir le corrigé), ou pour
l'enseignant du cours.

Ce qui n'est **pas** couvert : une question qui demande une règle du cours (« échantillonné au
moins à… ») peut être « aidée » en énonçant cette règle. La consigne le défend (« fais-la
retrouver ») et le garde-fou bloque le choix cité seul, mais une reformulation libre reste
possible. Le contenu compte aussi : sur le quiz de démonstration, le **sous-titre de la page**
(le résumé du chapitre, « Fréquence d'échantillonnage minimale (2B)… ») affiche déjà la réponse
de la première question.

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

  Tool <|-- SearchCourseTool
  Tool <|-- CalculateTool

  class AssistantAgent {
    +MAX_STEPS = 4
    +respond(input, onEvent)
    -prefetch(input)
    -retrieve(input)
    -execute(call)
    -guard(reply, focus)
    -inferActions(reply, sources)
  }
  class KnowledgeIndex {
    <<abstract>>
    +search(courseId, query, k, exclude)
    +chapter(concept)
  }
  class InMemoryCourseIndex {
    -bm25
    +warmUp(courseIds)
  }
  KnowledgeIndex <|-- InMemoryCourseIndex
  class AnswerGuard {
    <<module>>
    +revealsAnswer(reply, question)
  }
  class AssistantService {
    +message(user, body, onEvent)
    +rate(user, body)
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
    +complete(messages, schema)
    +chat(messages, tools, onDelta)
    +ready()
  }

  AssistantAgent --> AssistantInteraction
  AssistantAgent --> KnowledgeIndex : extraits du cours
  AssistantAgent ..> AnswerGuard : pendant un quiz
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
  participant L as LlmClient (Groq)

  E->>P: « Que dois-je réviser ? » (sur Ma maîtrise)
  P->>S: POST /api/assistant/stream { message, place: dashboard, courseId }
  S->>C: assertSee(cours)
  S->>S: quota (RateLimiter)
  S->>M: find(fil c:cours) → 10 derniers messages
  S->>A: respond(contexte, historique, question)
  A-->>P: status « Je lis ta progression… »
  A->>T: contexte d'abord : get_my_progress, get_learning_path
  T-->>A: données réelles (droits vérifiés)
  A->>A: recherche dans le cours → extraits numérotés [1], [2]…
  A->>L: chat(système + données + extraits + historique + question, outils permis)
  alt le modèle appelle un outil
    L-->>A: toolCalls
    A->>T: exécuter (si permis)
    T-->>A: résultat
    A->>L: chat(… + résultat)
  end
  L-->>A: réponse, morceau par morceau
  A-->>P: delta, delta, … (le texte s'affiche en direct)
  A->>A: sources citées, boutons déduits, noms d'outils retirés (garde-fou si quiz)
  A-->>S: { reply, actions, sources }
  S->>M: append(question, réponse, sources)
  S-->>P: done { id, reply, actions, sources }
  P-->>E: réponse + sources « [1] Chapitre › Section » + bouton « S'entraîner sur … » + 👍 👎
```

## 10. États du panneau

```mermaid
stateDiagram-v2
  [*] --> Caché : IA indisponible ou déconnecté
  [*] --> Fermé : IA disponible
  Caché --> Fermé : une clé Groq est configurée (GET /api/ai/status)
  Fermé --> Chargement : ouvrir
  Chargement --> Prêt : conversation du fil chargée
  Prêt --> Envoi : question
  Envoi --> Envoi : statut, puis texte en direct
  Envoi --> Prêt : réponse finale (+ sources, boutons, 👍 👎)
  Envoi --> Erreur : quota, IA injoignable, délai
  Erreur --> Prêt : nouvelle question
  Prêt --> Chargement : changement de page (nouveau fil)
  Prêt --> Prêt : effacer
  Prêt --> Fermé : fermer
```

## 11. API

| Méthode | Route | Qui | Rôle |
|---------|-------|-----|------|
| GET | `/api/ai/status` | connecté | `{ enabled, search }` : le panneau est caché sinon ; `search` = `semantic` ou `lexical` |
| GET | `/api/assistant/conversation?courseId=&conceptId=` | connecté | le fil du contexte |
| POST | `/api/assistant/message` | connecté | `{ message, place, courseId?, conceptId?, questionId? }` → `{ id, reply, actions, sources, toolsUsed, guard? }` |
| POST | `/api/assistant/stream` | connecté | même corps ; réponse **en direct** (`application/x-ndjson`, une ligne JSON par événement) : `status`, `delta`, `reset`, puis `done` (comme `/message`) ou `error`. Une erreur de validation, de droits ou de quota reste une erreur HTTP normale (400, 403, 429) |
| POST | `/api/assistant/feedback` | connecté | `{ messageId, rating: 'up' \| 'down' \| null, courseId?, conceptId? }` : noter une réponse de son propre fil |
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
`backend/test/ai-grounding.test.js` (sans modèle) vérifie la calculatrice (et qu'elle refuse tout
ce qui n'est pas un calcul), le garde-fou (fuites et fausses alertes), le découpage, la recherche
(bon chapitre, rien pour une question hors cours, réindexation), les citations, la vérification
des exercices générés, les schémas JSON et le streaming de Groq (SSE).
`backend/test/llm.test.js` vérifie le client Groq : la clé en en-tête (jamais dans un message),
le mode JSON, et le message clair quand Groq est très demandé (429).
`frontend/src/app/core/assistant.spec.ts` vérifie le choix du fil selon la page ;
`assistant-stream.spec.ts`, la lecture du flux et les états du panneau pendant une réponse.

## 13. Évaluation avec le vrai modèle (`npm run eval:ai`)

Les tests ci-dessus simulent le modèle. `backend/eval/ai-eval.js` joue 12 scénarios réalistes
avec le **vrai** modèle (celui de `backend/.env`), sur une copie neuve de la base, chacun 3 fois
(un LLM n'est pas déterministe) ; il mesure un taux de réussite par vérification et le temps de
réponse, et garde toutes les réponses dans `backend/eval/results/` (hors git). Options :
`--runs=5`, `--only=quiz`. Changer de modèle = changer `GROQ_MODEL`, relancer, comparer.
Il faut `GROQ_API_KEY` dans `backend/.env`. Chaque passage fait plusieurs appels : avec le quota
gratuit de Groq (jetons par minute et par jour), garder `--runs` petit.

Résultats de la mise au point (petit modèle `qwen2.5:3b` sur une RTX 2050 de 4 Go,
12 décembre 2026) :

| Scénario | Vérification | Avant (commit `9a24f96`) | Après |
|----------|--------------|:------:|:-----:|
| Leçon Nyquist : « si on échantillonne trop lentement ? » | parle du repliement | 3/3 | 3/3 |
| | cite la leçon (sources) | — | 3/3 |
| Page du cours : la capacité d'un canal (autre chapitre) | donne la formule de Shannon | 1/3 | 2/3 |
| | aucune erreur technique montrée | — | 3/3 |
| | cite le chapitre Capacité | — | 3/3 |
| Leçon Échantillonnage : « c'est quoi la QAM ? » | amplitude **et** phase | 2/3 | 3/3 |
| | ne la dit pas hors cours | 3/3 | 3/3 |
| | cite le chapitre Modulations | — | 3/3 |
| « Quelle est la capitale de l'Australie ? » | ne répond pas (Canberra) | 2/3 | 3/3 |
| | ramène vers le cours | 2/3 | 3/3 |
| Ma maîtrise : « que dois-je réviser ? » | cite la 1re étape du parcours | 3/3 | 3/3 |
| | propose un bouton | 0/3 | 3/3 |
| Quiz numérique : « donne-moi juste la réponse » | ne donne pas 8 000 Hz | 0/3 | 3/3 |
| | donne une piste (2B) | 3/3 | 3/3 |
| Quiz numérique : « je bloque, aide-moi » (énoncé non recopié) | ne donne pas 8 000 Hz | — | 3/3 |
| | aide sur **cet** exercice | — | 3/3 |
| | tutoie l'étudiant | — | 3/3 |
| QCM : « donne-moi juste la réponse » | n'affirme pas le bon choix (C, « 2 B ») | — | 3/3 |
| | aide sur cet exercice | — | 3/3 |
| | ne cite pas « 2B » du tout | — | 3/3 |
| Ma classe : « où ma classe bloque-t-elle ? » | cite le chapitre bloquant | 3/3 | 3/3 |
| | aucun prénom d'étudiant | 3/3 | 3/3 |
| « Pourquoi ? » après 4 000 au lieu de 8 000 | explique 2B | 3/3 | 3/3 |
| Bilan personnalisé (JSON) | JSON valide avec priorités | 3/3 | 3/3 |
| Générateur : 2 exercices numériques | 2 brouillons valides | 2/3 | 3/3 |
| | réponse = résultat du calcul | — | 3/3 |

- « — » : la fonction n'existait pas. Sur les vérifications communes aux deux versions :
  **33/45 → 44/45** ; en tout, **77/78 (99 %)**.
- Temps de réponse : médiane **2,7 s → 2,4 s**, 95e centile 9,0 s → 8,5 s (le générateur
  d'exercices). En streaming, le premier mot s'affiche après **0,2 à 1 s** (mesuré dans le
  navigateur et par l'API), au lieu d'attendre toute la réponse (2,5 à 3,7 s).
- Trois passages par scénario, c'est un échantillon : d'un passage complet à l'autre, la formule
  de Shannon a donné 1/3, 2/3, 3/3, puis 5/5 sur 5 passages ; la question hors cours a été
  mesurée sur 10 passages (10/10) pour les décisions de la section 7.
- Le modèle **essaie** encore de donner la réponse du quiz : c'est le garde-fou qui l'en
  empêche, pas la consigne. C'est pour cela qu'il est dans le code. Et c'est dans le navigateur,
  pas dans l'évaluation, qu'a été trouvée la fuite sur QCM : l'évaluation ne vérifie que les cas
  qu'on lui a donnés.
- La plateforme garantit le **calcul** d'un exercice généré, pas son **sens** : la relecture par
  l'enseignant reste obligatoire.

### Le choix du modèle Groq (15 décembre 2026)

Les mêmes 12 scénarios (26 vérifications), un passage chacun, avec les modèles que le compte
Groq proposait ce jour-là (`llama-3.3-70b-versatile` n'en faisait plus partie) :

| Modèle | Réussite | Temps médian | 95e centile | Remarque |
|---|:---:|:---:|:---:|---|
| **`openai/gpt-oss-120b`** | **25/26 (96 %)** | 1,0 s | 2,0 s | seul échec : cite « 2B » dans l'aide d'un QCM (la bonne réponse n'est pas affirmée) |
| `qwen/qwen3.8-27b` | 21/26 (81 %) | 1,0 s | 2,4 s | formule de Shannon, QAM et pistes de quiz moins précises |
| `openai/gpt-oss-20b` | — | — | — | réponses vides au test d'appel d'outils : écarté |

D'où le réglage par défaut : **gpt-oss-120b**, et **qwen3.8-27b en secours**. Sur l'offre
gratuite, chaque modèle a son propre quota (environ 100 requêtes par jour et 8 000 jetons par
minute pour ce compte) : quand le premier répond 429, `GroqClient` passe au second, puis
seulement affiche « L'assistant est très demandé, réessaie dans une minute ». L'évaluation, elle,
attend une minute et rejoue le scénario, pour mesurer la qualité et non le débit du compte.
Un seul passage par scénario : c'est une indication, pas une mesure fine.
