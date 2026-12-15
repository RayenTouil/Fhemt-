<div align="center">

<img src="assets/banner.svg" width="100%" alt="Fhemt ? (فهمت؟) — plateforme web d'apprentissage adaptatif. Sache ce que tu maîtrises. Sache quoi réviser ensuite.">

<img src="assets/stack.svg" width="100%" alt="Langages : HTML, CSS, TypeScript, JavaScript, JSON. Frontend et backend : Angular 22, Node.js, Express 5, RxJS. Qualité et mise en ligne : Vitest, node:test, GitHub Actions, GitHub Pages, Namecheap. IA : Ollama (modèle local) et Groq (en ligne). Prochaines étapes : MongoDB, Firebase Auth, Render (l'API en ligne).">

[![Site en ligne](https://img.shields.io/badge/en%20ligne-fhemt.me-c8102e)](https://fhemt.me)
[![CI](https://github.com/RayenTouil/Fhemt-/actions/workflows/ci.yml/badge.svg)](https://github.com/RayenTouil/Fhemt-/actions/workflows/ci.yml)
![Statut](https://img.shields.io/badge/statut-version%20finale%20·%20assistant%20IA-brightgreen)
![Lighthouse](https://img.shields.io/badge/Lighthouse-100%20·%20100%20·%20100%20·%20100-2e8b57)
![Angular](https://img.shields.io/badge/Angular-22-dd0031)
![Express](https://img.shields.io/badge/Express-5-000000)

**[▶ Essayer le site : fhemt.me](https://fhemt.me)**

</div>

---

## Pourquoi ce nom ?

**« Fhemt ? »** veut dire *« as-tu compris ? »* en arabe tunisien. Chaque étudiant se pose cette question la veille d'un examen, en général sans réponse claire. Fhemt ? y répond, **concept par concept**.

## Le problème

Les étudiants révisent ce qu'ils savent déjà et sautent le prérequis fragile. Les enseignants voient des notes, pas les concepts où la classe bloque.

Même note, lacunes opposées : la note cache ce que chaque étudiant doit réviser.

| Concept         | Amira · 12/20 | Youssef · 12/20 |
|-----------------|:-------------:|:---------------:|
| Échantillonnage | ✅ solide     | ⚠️ faible       |
| Nyquist         | ✅ solide     | ⚠️ faible       |
| Modulation      | ⚠️ faible     | ✅ solide       |

## Ce qu'est Fhemt ?

Une **application web éducative et interactive** : des leçons et des quiz, un suivi de la progression, un parcours de révision personnalisé, des examens blancs et un **assistant IA** qui répond à partir du cours.
Le MVP (objectif 3) avait un seul cours, **Communications numériques** à Sup'Com ; la version finale en compte 10, dont les 8 cours d'INDP2.

**Proposition de valeur :** un parcours construit **pour chaque étudiant**, où chaque recommandation vient **avec sa raison**, et un tuteur IA qui répond **à partir du cours lui-même**.

## Public cible

| | Qui | Ce qu'ils attendent |
|---|---|---|
| 🎓 **Étudiants** (principal) | Étudiants d'écoles d'ingénieurs tunisiennes, 18–25 ans, qui étudient en français et en anglais | Savoir quoi réviser en premier, voir leur progression, avoir des réponses rapides. *« Plus que trois jours : par où je commence ? »* |
| 👩‍🏫 **Enseignants** (secondaire) | Responsables d'un cours et de ses exercices | Voir clairement où la classe bloque, de l'aide pour préparer les exercices. *« Quel prérequis dois-je reprendre en cours ? »* |

---

## Objectif 3 · Ce qui est construit (MVP)

Le périmètre du MVP vient de la priorisation des fonctionnalités de l'objectif 2 : d'abord la **boucle principale** (quiz → maîtrise → parcours → vue de la classe), les composants IA et l'infrastructure ensuite.

| Page | Route | Contenu dynamique | Pour qui |
|---|---|---|---|
| **Accueil** | `/` | Présentation, exemple, « comment ça marche » | tout le monde |
| **Connexion** | `/login` | Connexion par e-mail et mot de passe, ou création d'un compte ; les nouveaux comptes sont étudiants, le rôle est stocké côté serveur | tout le monde |
| **Ma maîtrise** | `/dashboard` | Niveau global, compteurs, prochaine étape, une barre de progression par concept | étudiant |
| **Quiz** | `/quiz/:conceptId` | 3 questions par concept, correction immédiate et explication, maîtrise mise à jour après chaque réponse | étudiant |
| **Mon parcours** | `/path` | Les prochaines étapes avec leur raison (*« Échantillonnage » est un prérequis pour « Nyquist » (10 %) et ton niveau y est de 20 %*) | étudiant |
| **Carte des concepts** | `/concepts` | Graphe SVG des 8 concepts et de leurs prérequis, coloré selon la maîtrise, cliquable | étudiant |
| **Ma classe** | `/teacher` | Carte de chaleur étudiants × concepts, moyennes de la classe, concept bloquant | enseignant uniquement |

**Les règles du MVP (faciles à expliquer, faciles à changer) :**
- Maîtrise : bonne réponse **+20**, mauvaise réponse **−10**, niveau entre 0 et 100. Depuis la version finale, le gain est multiplié par le poids de la difficulté (×1, ×1,5, ×2) et une réponse en partie juste compte au prorata ([`shared/learning-rules.js`](shared/learning-rules.js)).
- Un concept est **maîtrisé à partir de 70 %**, *en cours* à partir de 30 %, *faible* en dessous.
- Parcours : on suit l'ordre du cours ; un **prérequis faible passe toujours avant** le concept qui en dépend, et la raison le dit (même fichier, [`shared/learning-rules.js`](shared/learning-rules.js)).
- Droits d'accès : le backend identifie l'utilisateur par un **jeton signé** reçu à la connexion (`Authorization: Bearer …`) et vérifie le **rôle** (étudiant / enseignant / admin) sur les routes enseignant ; les guards Angular reproduisent ces vérifications pour la navigation.

**Contenu du cours :** 8 concepts de Communications numériques (signaux, échantillonnage, Nyquist, quantification, codes en ligne, modulation, bruit/TEB, capacité) avec leurs prérequis et 24 QCM expliqués, dans [`backend/data/seed/`](backend/data/seed/).

## Version finale · Une plateforme multi-cours avec un assistant IA

Après l'objectif 4, le MVP est devenu une plateforme complète (décembre 2026) :

- **Plusieurs cours**, chacun créé et publié par son enseignant (`/teacher/courses/new`) ; les étudiants s'inscrivent depuis le catalogue (`/courses`).
- **Des leçons** pour chaque chapitre (sections, formules clés, exemple résolu), écrites par l'enseignant (`/teacher/lessons/:id`) et lues par les étudiants (`/lessons/:id`).
- **De vrais exercices**, de cinq types : choix unique, plusieurs réponses (score partiel), réponse numérique (avec tolérance et unité), remise en ordre, exercice en plusieurs étapes. Trois niveaux de difficulté, des indices à la demande et un corrigé détaillé ; la maîtrise tient compte de la difficulté.
- **Un assistant sur toutes les pages** (bouton « Assistant ») : il sait où tu te trouves (leçon, quiz, tableau de bord, espace enseignant), lit tes données réelles avec des outils (progression, parcours, leçon, classe anonyme), propose des boutons vers les bonnes pages, et garde une conversation par chapitre (effaçable). Il ne modifie jamais rien. Spécification : [`docs/AGENT.md`](docs/AGENT.md). Inspiré des assistants en production :
  - **il cite ses sources**, comme NotebookLM : il cherche dans toutes les leçons du cours (par les mots et par le sens), et chaque source ouvre la leçon à la bonne section ;
  - **il ne donne pas la réponse du quiz**, comme Khanmigo : il voit l'exercice affiché et guide pas à pas ; sa réponse est vérifiée dans le code avant d'être montrée ;
  - **il répond en direct**, comme ChatGPT : « Je cherche dans le cours… », puis le texte au fil de l'eau ;
  - **il calcule avec une vraie calculatrice**, et les réponses des exercices générés sont recalculées par la plateforme ;
  - **👍 / 👎** sur chaque réponse : les 👎 remontent, anonymes, à l'enseignant (« la leçon de ce chapitre gagnerait à être complétée »).
- **Une IA évaluée** : `npm run eval:ai` (dans `backend`) joue 12 scénarios réalistes avec le vrai modèle, 3 fois chacun. Avec qwen2.5:3b : **77/78 (99 %)** ; sur les vérifications qui existaient avant ces ajouts, **33/45 → 44/45**. Détail, et les idées essayées puis retirées parce qu'elles faisaient pire : [`docs/AGENT.md`](docs/AGENT.md#13-évaluation-avec-le-vrai-modèle-npm-run-evalai).
- **L'IA**, ancrée dans le cours (modèle local avec **Ollama**, ou Groq en ligne) : un tuteur par chapitre, l'explication d'une erreur après une réponse, un bilan personnalisé pour l'étudiant, une analyse de classe pour l'enseignant (sans les noms des étudiants), et un générateur d'exercices relus par l'enseignant avant publication.
- **Les vrais cours d'INDP2** (Sup'Com, période 2) : Transmission numérique, Réseaux cellulaires, Inférence statistique, Communications optiques, Propagation multitrajets et diversité, Finance d'entreprise, Ingénierie des données, Culture entrepreneuriale. Pour chacun : 6 chapitres, une leçon par chapitre et 30 à 43 exercices au niveau de l'examen (301 en tout), écrits à partir des plans de cours et des sujets des années passées, sans en recopier le texte. Chaque réponse chiffrée porte son calcul (`"calcul": "npv(0.12; -40000; 15600; …)"`), que la plateforme refait avant de publier quoi que ce soit.
- **Des examens blancs chronométrés** (un par cours) : sujet en parties sur 20 points, chronomètre avec alertes à 10 et 1 minute, brouillon sauvegardé et repris après un rechargement, envoi automatique à la fin du temps, note avec mention, points par partie, corrigé de chaque item, et la note de chaque chapitre qui fait avancer la maîtrise. Un exercice en plusieurs étapes est noté étape par étape. L'assistant est masqué pendant l'épreuve. Cela marche avec l'API comme en mode démo.
- Données de démonstration : 10 cours (`COM-NUM`, `RES-PROT` et les 8 cours d'INDP2), deux enseignants, 58 leçons, 353 exercices et 8 examens blancs.

**Ajouter un cours complet :** on écrit un fichier dans `backend/data/packs/` (cours, chapitres, leçons, exercices, examens), puis `npm run seed:build` (dans `backend`) le vérifie et régénère `backend/data/seed/` et `frontend/public/demo/`. La vérification refuse tout le lot s'il y a la moindre erreur : un calcul qui ne donne pas la réponse annoncée, un chapitre de moins de 5 exercices ou sans exercice difficile, un examen qui ne fait pas 20 points, une boucle de prérequis, un identifiant en double. Une base existante reçoit les nouveaux cours au démarrage, sans perdre ce que les utilisateurs y ont modifié.

**Activer l'IA avec Ollama (local, sans clé) :**

1. Installe Ollama depuis [ollama.com/download](https://ollama.com/download), puis télécharge un modèle : `ollama pull qwen2.5:3b` (environ 2 Go ; il tient dans une carte graphique de 4 Go). Si le disque C est plein, range les modèles ailleurs avec la variable d'environnement `OLLAMA_MODELS` (par exemple `D:\ollama\models`) avant de lancer Ollama.
2. Pour que l'assistant cherche dans le cours **par le sens** (et pas seulement par les mots) : `ollama pull qwen3-embedding:0.6b` (640 Mo, multilingue).
3. Copie `backend/.env.example` en `backend/.env` (il contient déjà `AI_PROVIDER=ollama`, `OLLAMA_MODEL=qwen2.5:3b` et `OLLAMA_EMBED_MODEL=qwen3-embedding:0.6b`).
4. Redémarre le backend : la console affiche `IA : ollama (…)`, charge le modèle en mémoire pour que la première réponse soit rapide, puis `Recherche dans les cours : 10 cours indexés (par le sens et par les mots)`. Les boutons IA apparaissent dès qu'Ollama répond et que le modèle est installé.

Avec Ollama, les leçons, les réponses et les questions des étudiants ne quittent jamais la machine. Pour utiliser Groq à la place : `AI_PROVIDER=groq` et `GROQ_API_KEY=…`. Sans IA configurée, tout fonctionne sauf les boutons IA, qui sont cachés. Le mode démo de GitHub Pages n'a pas d'IA (pas de serveur).

Le modèle (diagrammes de classes, types de questions, droits, IA) est expliqué dans [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#7-plateforme-multi-cours-exercices-et-ia-décembre-2026-2e-étape).

## Objectif 4 · Le site finalisé

Le prototype de l'objectif 3 devient une version quasi finale : toutes les pages du plan du site, des composants réutilisables, la création et la mise à jour de données, une interface responsive et accessible, des performances mesurées et un code vérifié automatiquement.

> Les mesures de cette section (accessibilité, contrastes, Lighthouse, poids des fichiers) ont été faites sur la version de l'objectif 4 (12 pages, 21/11/2026). Elles n'ont pas été refaites sur la version finale ; les tests et le parcours automatisé, eux, ont été relancés le 15/12/2026.

### Plan du site

Le sujet de notre objectif 2 portait sur la découverte produit (personas, MVP, SWOT) : il ne contenait pas de plan du site. Le voici, tel qu'il est routé dans [`app.routes.ts`](frontend/src/app/app.routes.ts). Les pages publiques sont aussi déclarées aux moteurs de recherche dans [`public/sitemap.xml`](frontend/public/sitemap.xml).

Le plan ci-dessous est celui de la version finale : 18 pages, plus le panneau « Assistant » présent sur toutes les pages une fois connecté (sauf pendant un examen blanc).

| Page | Route | Accès | Ajoutée à |
|---|---|---|---|
| Accueil | `/` | tout le monde | objectif 3 |
| À propos (projet, équipe, étapes, technologies) | `/about` | tout le monde | objectif 4 |
| Contact (formulaire) | `/contact` | tout le monde | objectif 4 |
| Connexion | `/login` | tout le monde | objectif 3 |
| Les cours (catalogue, inscription) | `/courses` | connecté | version finale |
| Un cours (chapitres, examen blanc) | `/courses/:courseId` | connecté | version finale |
| Leçon d'un chapitre | `/lessons/:conceptId` | connecté | version finale |
| Ma maîtrise | `/dashboard` | connecté | objectif 3 |
| Mon parcours | `/path` | connecté | objectif 3 |
| Carte des concepts | `/concepts` | connecté | objectif 3 |
| Quiz d'un chapitre | `/quiz/:conceptId` | connecté | objectif 3 |
| Examen blanc chronométré | `/exams/:examId` | connecté | version finale |
| Mon profil (nom et préférences) | `/profile` | connecté | objectif 4 |
| Ma classe (carte de chaleur) | `/teacher` | enseignant, admin | objectif 3 |
| Exercices (créer, modifier, générer avec l'IA) | `/teacher/questions` | enseignant, admin | objectif 4 |
| Nouveau cours | `/teacher/courses/new` | enseignant, admin | version finale |
| Modifier un cours et ses chapitres | `/teacher/courses/:courseId` | l'enseignant du cours | version finale |
| Modifier une leçon | `/teacher/lessons/:conceptId` | l'enseignant du cours | version finale |
| Page introuvable (404) | toute autre adresse | tout le monde | objectif 4 |

**Routing :** chaque page est chargée à la demande (`loadComponent`, *lazy loading*), sauf l'accueil, livré avec l'application parce que c'est la page d'entrée. Le retour en haut de page et les ancres sont gérés (`withInMemoryScrolling`), un fondu accompagne chaque changement de page (`withViewTransitions`), chaque page a son titre d'onglet, le lien de la page active est marqué (`aria-current`) et les guards protègent les pages réservées.

### Composants réutilisables

Les pages ne répètent plus de HTML : elles assemblent des composants du dossier [`frontend/src/app/shared/`](frontend/src/app/shared/).

| Composant | Rôle | Utilisé par |
|---|---|---|
| `app-page-header` | étiquette, titre h1, sous-titre, zone d'actions | toutes les pages intérieures |
| `app-mastery-bar` | barre de maîtrise (jauge accessible `role="meter"`) | accueil, tableau de bord |
| `app-status-badge` | pastille « Maîtrisé / En cours / Faible » ou type d'étape | tableau de bord, parcours, carte |
| `app-mastery-legend` | légende des 4 couleurs | carte des concepts, vue enseignant |
| `app-form-field` + `appFieldControl` | libellé, champ, aide, erreur, reliés pour les lecteurs d'écran | connexion, contact, profil, questions |
| `app-skeleton` | squelette de chargement (6 formes) | toutes les pages qui chargent des données |
| `app-error-state` | message d'erreur + bouton « Réessayer » | idem |
| `app-empty-state` | état vide qui dit quoi faire ensuite | tableau de bord, parcours, vue enseignant |
| `app-navbar`, `app-footer` | navigation selon le rôle (menu burger sur mobile), pied de page | coquille de l'application |
| `app-concept-graph` | le graphe SVG, utilisable au clavier | carte des concepts |
| `app-assistant-panel` | le panneau « Assistant » : conversation en direct, sources, boutons proposés, 👍 / 👎 | toutes les pages (version finale) |
| `app-course-switcher` | choix du cours courant | tableau de bord, parcours, carte des concepts, espace enseignant |
| `app-question-view` | affiche un exercice de n'importe lequel des cinq types | quiz, examen blanc |
| `app-question-fields-editor` | formulaire d'un exercice selon son type | éditeur d'exercices |

Les **cartes** et les **boutons** restent des classes CSS du design system (`.card`, `.btn`, `.btn--primary`…) : en faire des composants Angular n'ajouterait qu'une balise autour, sans logique.

**Organisation des dossiers et correspondance avec l'énoncé** (qui cite `/components`, `/pages`, `/assets`, `/hooks`, des noms venant de React) :

| Énoncé | Fhemt ? (conventions Angular) | Contenu |
|---|---|---|
| `/pages` | `src/app/pages/` | une page par route (`home`, `login`, `dashboard`, `contact`…) |
| `/components` | `src/app/shared/` | les composants réutilisables ci-dessus |
| `/hooks` | `src/app/core/` | services, guards, modèles, règles de validation. L'équivalent d'un hook React comme `useFetch` est **`rxResource`** d'Angular : chaque page l'utilise pour obtenir `value()`, `isLoading()`, `error()` et `reload()` |
| `/assets` | `public/` | favicon, `robots.txt`, `sitemap.xml`, données du mode démo |

Le design reste celui de l'objectif 2 (bleu marine, rouge, or sur fond crème) : toutes les couleurs, rayons, ombres et espacements sont des variables CSS dans [`styles.css`](frontend/src/styles.css), avec une échelle d'espacement de 4 px comme Material Design et Tailwind. Aucune page n'écrit de couleur en dur. Tout fonctionne aussi dans le second habillage, le **mode fiche de révision** ([`ui-fiche.css`](frontend/src/ui-fiche.css)).

### Données dynamiques : affichage, création, mise à jour

Le site est branché sur la **vraie API Express**. Chaque nouvelle fonctionnalité existe aussi en **mode démo** (`DemoApi`, données dans le `localStorage`), avec les mêmes règles. Le compilateur vérifie que les deux offrent les mêmes méthodes (`DemoApi implements ApiContract`).

| Action | Page | API (Express) | Accès |
|---|---|---|---|
| **Créer** un message | `/contact` | `POST /api/contact` | tout le monde |
| **Mettre à jour** son nom et ses préférences (habillage, animations) | `/profile` | `PATCH /api/users/me` | connecté (jamais l'e-mail ni le rôle) |
| **Afficher** les questions d'un concept avec leurs réponses | `/teacher/questions` | `GET /api/teacher/questions?conceptId=` | enseignant, admin |
| **Créer** une question (elle apparaît aussitôt dans le quiz des étudiants) | `/teacher/questions` | `POST /api/teacher/questions` | enseignant, admin |
| **Modifier** une question | `/teacher/questions` | `PUT /api/teacher/questions/:id` | enseignant, admin |
| **Créer** un cours, puis ses chapitres | `/teacher/courses/new` | `POST /api/courses`, `POST /api/courses/:id/concepts` | enseignant, admin |
| **Écrire** ou modifier une leçon | `/teacher/lessons/:conceptId` | `PUT /api/concepts/:id/lesson` | l'enseignant du cours |
| **S'inscrire** à un cours | `/courses` | `POST /api/courses/:id/enroll` | connecté |
| **Rendre** sa copie d'examen blanc | `/exams/:examId` | `POST /api/exams/:id/submit` | connecté (inscrit) |
| **Poser** une question à l'assistant (réponse en direct) | panneau « Assistant » | `POST /api/assistant/stream` | connecté, si l'IA est configurée |

Les cinq dernières lignes ont été ajoutées par la version finale. La validation est faite deux fois : par le formulaire pendant la saisie (champs requis, format de l'e-mail, longueurs), puis par le serveur ([`shared/validation.js`](shared/validation.js) et [`shared/question-types.js`](shared/question-types.js)), qui renvoie `400 { error, fields }`. Le site affiche alors chaque message sous le bon champ. Les règles et les messages sont identiques côté serveur et en mode démo ([`core/validation.ts`](frontend/src/app/core/validation.ts)).

### UX/UI et accessibilité

- **États de chargement :** squelettes à la forme du contenu, `aria-busy` pendant le chargement, boutons « Envoi… » avec un indicateur, état d'erreur avec « Réessayer », états vides utiles (« Aucun concept évalué : commence par un quiz »).
- **Animations légères, en CSS seulement :** apparition des cartes, barres et anneau qui se remplissent, reflet des squelettes, fondu entre les pages. Toutes sont coupées si le système demande moins d'animations (`prefers-reduced-motion`) ou si l'utilisateur coche « Réduire les animations » dans son profil.
- **Responsive :** menu burger sous 900 px (téléphone et tablette) avec `aria-expanded`, fermeture par Échap et au changement de page. Les 12 pages ont été vérifiées à 360, 768 et 1280 px dans les deux habillages, sans débordement horizontal.
- **Accessibilité :**
  - lien « Aller au contenu », titres dans l'ordre h1 → h2 → h3, un libellé sur chaque champ ;
  - zones `aria-live` pour la correction du quiz et les confirmations, contour de focus visible partout, `lang="ar"` sur le texte arabe ;
  - carte des concepts utilisable au clavier : flèches, Début/Fin, Entrée/Espace, chaque concept annonce son niveau et ses prérequis.

  Résultat : 0 erreur axe-core (WCAG 2.1 AA) sur les 12 pages, à 360 et 1280 px, dans les deux habillages.
- **Contrastes mesurés et corrigés** (seuil AA : 4,5:1 pour le texte, 3:1 pour les graphiques). L'identité ne change pas : l'or reste la couleur des remplissages.

| Texte / fond | Avant | Après |
|---|---|---|
| texte secondaire `--muted` sur crème | 4,40 ✗ | **5,27** (#5f6672) |
| blanc sur `--green` (pastille « Maîtrisé ») | 4,25 ✗ | **5,28** (#277a4c) |
| texte sur `--gold` (« En cours », cellules) | 2,01 ✗ (blanc) | **7,62** (marine foncé) |
| or utilisé comme texte (compteur « en cours ») | 3,56 ✗ | **4,85** (`--gold-text` #8a6500) |
| « ? » des concepts non évalués | 1,59 ✗ | **9,74** (encre sur gris) |
| contour de focus des champs | 2,01 ✗ (or) | **12,1** (marine) |
| flèches de la carte des concepts | 3,06 | **4,0** |

### Performance

Mesuré sur la version compilée en mode démo, servie en local avec compression gzip comme sur GitHub Pages (`npm run build` puis `npm run serve:dist`).

**Lighthouse** (Performance / Accessibilité / Bonnes pratiques / SEO) :

| Page | Avant (objectif 3) | Après (objectif 4) |
|---|---|---|
| `/` mobile | 99 / 96 / 100 / 91 | **100 / 100 / 100 / 100** |
| `/` desktop | 100 / 96 / 100 / 91 | **100 / 100 / 100 / 100** |
| `/login` mobile | 100 / 96 / 100 / 91 | **100 / 100 / 100 / 100** |
| `/login` desktop | 100 / 96 / 100 / 91 | **100 / 100 / 100 / 100** |

Les points perdus avant venaient des contrastes et de l'absence de `robots.txt`. Les autres pages, mesurées une fois connecté, obtiennent toutes **98 à 100** dans les quatre catégories : `/dashboard`, `/path`, `/concepts`, `/quiz/sampling`, `/profile`, `/teacher`, `/teacher/questions`, `/about`, `/contact`.

<details>
<summary><strong>Mesurer une page protégée soi-même dans Chrome DevTools</strong></summary>

1. `npm run build` puis `npm run serve:dist` dans `frontend/`, et ouvre http://localhost:4300 dans Chrome.
2. Connecte-toi avec un compte de démonstration (par exemple `amira@fhemt.tn`, ou `teacher@fhemt.tn` pour les pages enseignant), mot de passe `fhemt-demo`.
3. Ouvre la page à mesurer (par exemple `/dashboard`), puis **F12** → onglet **Lighthouse**.
4. Choisis **Mobile** ou **Desktop** et les quatre catégories, puis clique sur **Analyze page load**.
5. **Important :** dans les réglages du panneau Lighthouse (roue dentée), décoche **« Clear storage »** (« Effacer l'espace de stockage »). Sinon Lighthouse vide le `localStorage` avant la mesure : tu serais déconnecté et la page mesurée serait `/login`.
6. Fais l'analyse dans une fenêtre sans extensions (navigation privée, où tu te connectes d'abord), les extensions faussent les résultats.

</details>

**Ce qui a été fait, et ce qui a été mesuré puis écarté :**
- **Lazy loading :** 11 pages sur 12 sont des fichiers séparés de 1 à 12 kB. Les formulaires d'Angular (62 kB) ne se chargent que sur les pages qui en ont. Bundle initial : 365,7 kB (96,4 kB transférés) avant, 359,2 kB (96,6 kB transférés) après. Il contient surtout Angular lui-même (environ 300 kB) ; notre code n'y pèse que 27 kB, alors que le site est passé de 7 à 12 pages.
- **Préchargement :** le code des autres pages est téléchargé 2 s après l'arrivée ([`core/preloading.ts`](frontend/src/app/core/preloading.ts)), pour des clics instantanés. Le précharger tout de suite retardait l'affichage de l'accueil sur mobile (2,7 s au lieu de 0,6 s pour `/login`).
- **Stabilité de la mise en page :** la hauteur de `<main>` est réservée. Sans cela, le pied de page sautait à l'arrivée du code des pages (CLS 0,53, ramené à 0).
- **`@defer` testé puis retiré :** sur le graphe des concepts, il ajoutait environ 10 kB au bundle initial (le code d'Angular qui gère les blocs différés) pour différer seulement 5,7 kB d'une page déjà chargée à la demande.
- **Images :** le site n'a aucune image matricielle (choix de l'objectif 2 : « SVG plutôt qu'images »), et toutes les icônes sont en SVG dans le HTML. Le favicon d'Angular (15 Ko) est remplacé par un SVG de 0,5 Ko (+ une icône PNG pour l'écran d'accueil des iPhone). Les captures de ce README sont en WebP. Les polices du mode fiche se chargent seulement quand ce mode est choisi, avec `display=swap` et `preconnect`.

### Qualité du code

- **ESLint** (`ng add angular-eslint`, avec les règles d'accessibilité des templates) et **Prettier** : aucune erreur. **TypeScript strict** et `strictTemplates` sont activés : les erreurs de types dans les templates sont détectées à la compilation.
- Imports et code morts supprimés, un commentaire en français en tête de chaque fichier.
- La CI vérifie à chaque push : ESLint, Prettier, compilation, tests du frontend et du backend, démarrage de l'API.

### Tests et navigateurs

Chiffres de la version finale (15/12/2026) :

- **50 tests Vitest :** `DemoApi` (connexion et inscription, cours, exercices de tous les types, examens blancs, refus 403, profil, contact, maîtrise), règles de validation, préférences d'affichage, composants partagés, `FormField`, menu burger, carte des concepts au clavier, coquille de l'application, service de l'assistant et lecture de sa réponse en direct.
- **148 tests `node:test` :** règles, validation, sécurité (jetons falsifiés ou expirés, mots de passe, limite de tentatives), stockage (écritures simultanées, fichier corrompu), routes par de vraies requêtes HTTP, examens blancs, contenu des cours, assistant IA avec un modèle simulé (outils, droits, sources, garde-fou du quiz), ancienne base complétée sans perte, et un test qui vérifie que `backend/data/seed/` et `frontend/public/demo/` sont identiques (pour que le mode démo ne diverge jamais).
- **Parcours complet automatisé** ([`frontend/e2e/parcours.mjs`](frontend/e2e/parcours.mjs), `npm run e2e`) : accueil → connexion démo → tableau de bord → quiz d'un chapitre entier (tous types d'exercices) → profil → déconnexion → connexion enseignant → carte de chaleur → création d'un exercice. Sur téléphone, la navigation passe par le menu burger.

| Navigateur | Téléphone (360 px) | Ordinateur (1280 px) |
|---|---|---|
| Chrome | ✅ 9 étapes (15/12) | ✅ 9 étapes (15/12) |
| Edge | ✅ 9 étapes (15/12) | ✅ 9 étapes (15/12) |
| Firefox 160 | ✅ 9 étapes (objectif 4, 21/11) | ✅ 9 étapes (objectif 4, 21/11) |

Firefox n'est pas installé sur notre poste de test : à l'objectif 4, nous avons lancé le parcours avec un Firefox portable, sans l'installer, en donnant son chemin au script avec `FIREFOX_PATH=…/firefox.exe npm run e2e`. Il n'a pas été relancé dans Firefox pour la version finale. Puppeteer pilote Chrome et Edge par leur protocole habituel, et Firefox par WebDriver BiDi, le protocole standard commun aux navigateurs.

### Captures d'écran

<table>
<tr>
<td width="50%"><img src="assets/screenshots/dashboard.webp" width="640" height="400" loading="lazy" alt="Tableau de maîtrise d'Amira : maîtrise globale de 38 %, compteurs, prochaine étape et une barre par concept"></td>
<td width="50%"><img src="assets/screenshots/concept-map.webp" width="640" height="400" loading="lazy" alt="Carte des concepts : graphe coloré selon la maîtrise, le concept Nyquist est sélectionné"></td>
</tr>
<tr>
<td><img src="assets/screenshots/path.webp" width="640" height="400" loading="lazy" alt="Parcours de Youssef : trois étapes, chacune avec sa raison, en commençant par un prérequis faible"></td>
<td><img src="assets/screenshots/teacher.webp" width="640" height="400" loading="lazy" alt="Carte de chaleur de la classe pour l'enseignant, avec le concept bloquant"></td>
</tr>
<tr>
<td><img src="assets/screenshots/questions.webp" width="640" height="400" loading="lazy" alt="Page enseignant de création et de modification des questions du quiz"></td>
<td><img src="assets/screenshots/dashboard-fiche.webp" width="640" height="400" loading="lazy" alt="Le tableau de maîtrise en mode fiche de révision : papier à carreaux, stylo bleu et surligneurs"></td>
</tr>
</table>

<p align="center">
<img src="assets/screenshots/mobile-menu.webp" width="240" height="493" loading="lazy" alt="Sur téléphone : le menu burger ouvert">
&nbsp;
<img src="assets/screenshots/mobile-quiz.webp" width="240" height="493" loading="lazy" alt="Sur téléphone : une question du quiz avec la bonne réponse surlignée en vert">
</p>

## Le site en ligne : fhemt.me

**https://fhemt.me** est la version publique, en **mode démo**. GitHub Pages n'héberge que des fichiers statiques, donc il n'y a pas de serveur Express derrière : la même logique (mêmes données, mêmes règles) tourne dans le navigateur ([`frontend/src/app/core/demo-api.ts`](frontend/src/app/core/demo-api.ts)) et la progression de chaque visiteur reste sur son appareil. Un bandeau jaune le signale.

Comment c'est relié :

1. Le domaine **fhemt.me** est acheté chez **Namecheap** ; ses enregistrements DNS pointent vers les serveurs de GitHub Pages.
2. GitHub Pages sert le dépôt **[RayenTouil.github.io](https://github.com/RayenTouil/RayenTouil.github.io)**, qui contient uniquement le site compilé et le fichier `CNAME`.
3. `npm run deploy` (dans `frontend/`) compile le site et le publie dans ce dépôt ([`frontend/scripts/deploy.mjs`](frontend/scripts/deploy.mjs)). Le site est à jour en une minute environ.

Pour brancher fhemt.me sur la vraie API, il suffit d'héberger le backend (fichier [`render.yaml`](render.yaml) prêt pour Render, gratuit) et de mettre son adresse dans `frontend/src/environments/environment.prod.ts`.

## Lancer le projet en local (version complète avec l'API)

Prérequis : [Node.js](https://nodejs.org) 20 ou plus récent (testé avec Node 24). Rien d'autre à installer : pas de serveur de base de données, pas de Docker. Pour l'assistant IA, facultatif : Ollama ou une clé Groq (voir « Activer l'IA avec Ollama » plus haut).

```bash
git clone https://github.com/RayenTouil/Fhemt-.git
cd Fhemt-

# Terminal 1 — l'API (http://localhost:3000)
cd backend
npm install
npm run dev          # crée data/db.json à partir des données seed au premier démarrage

# Terminal 2 — l'application Angular (http://localhost:4200)
cd frontend
npm install
npm start
```

Ouvre **http://localhost:4200** et connecte-toi avec un compte de démonstration :

| E-mail | Rôle | Ce que tu verras |
|---|---|---|
| `amira@fhemt.tn` | étudiante | à l'aise en échantillonnage, faible en modulation |
| `youssef@fhemt.tn` | étudiant | prérequis fragiles : le parcours le renvoie vers les signaux puis l'échantillonnage |
| `teacher@fhemt.tn` | enseignant | le cours COM-NUM : carte de chaleur, leçons, exercices, IA |
| `leila@fhemt.tn` | enseignante | le cours RES-PROT (un autre cours, que `teacher@` ne peut pas modifier) |

Mot de passe de tous les comptes de démonstration : **`fhemt-demo`**. Le bouton « Créer un compte » crée un nouveau compte étudiant. `npm run reset` dans `backend/` remet les données de démonstration.

**Routes de l'API** (toutes avec l'en-tête `Authorization: Bearer <jeton>`, sauf `health`, `auth` et `contact`) :

| Préfixe | Routes |
|---|---|
| `/api/health` | `GET` (l'API tourne) |
| `/api/auth` | `POST /register`, `POST /login` |
| `/api/courses` | `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `POST /:id/enroll`, `POST /:id/concepts` |
| `/api/concepts` | `PUT /:id`, `GET /:id/lesson`, `PUT /:id/lesson` |
| `/api/quiz` | `GET /:conceptId`, `POST /answer` |
| `/api/exams` | `GET /`, `GET /:id`, `POST /:id/submit` |
| `/api/mastery`, `/api/path` | `GET /me` |
| `/api/teacher` | `GET /heatmap`, `GET` / `POST /questions`, `PUT /questions/:id` |
| `/api/users` | `PATCH /me` |
| `/api/contact` | `POST /` |
| `/api/ai` | `GET /status`, `POST /tutor`, `POST /explain`, `POST /feedback`, `POST /insights`, `POST /generate` |
| `/api/assistant` | `GET` / `DELETE /conversation`, `POST /message`, `POST /stream`, `POST /feedback`, `GET /student-questions` |

Détails dans [`backend/README.md`](backend/README.md).

## Tests et qualité

| Commande | Où | Ce qu'elle vérifie |
|---|---|---|
| `npm test` | `backend/` | 148 tests : règles, validation, sécurité, stockage, routes de l'API, assistant (modèle simulé), examens, contenu des cours, synchronisation seed / mode démo |
| `npm run seed:build` | `backend/` | vérifie les cours de `data/packs/` (calculs refaits, minimums par chapitre, examens sur 20) et régénère les seeds |
| `npx ng test --watch=false` | `frontend/` | 50 tests Vitest : composants partagés, services, mode démo (dont les examens) |
| `npm run lint` | `frontend/` | ESLint (TypeScript, Angular, accessibilité des templates) |
| `npm run format:check` | `frontend/` | Prettier : la mise en forme est homogène (`npm run format` la corrige) |
| `npm run build` | `frontend/` | compilation de production (TypeScript strict, budgets de taille) |
| `npm run serve:dist` | `frontend/` | sert le site compilé sur http://localhost:4300 (pour Lighthouse et le parcours) |
| `npm run e2e` | `frontend/` | le parcours complet dans Chrome, Edge et Firefox, à 360 et 1280 px (prérequis : `npm i --no-save puppeteer-core`, et `serve:dist` lancé) |

À chaque push, GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) lance ESLint, Prettier, la compilation et les tests du frontend, puis les tests du backend, et vérifie que l'API démarre et répond : elle se connecte avec un compte de démonstration et lit le catalogue des cours avec le jeton reçu.

## Structure du projet

```
Fhemt/
├── frontend/                    Angular 22 (composants standalone, signals, router)
│   ├── src/app/
│   │   ├── pages/               une page par route : home, about, contact, login, courses, course,
│   │   │                        lesson, dashboard, path, concept-map (+ concept-graph), quiz, exam,
│   │   │                        profile, teacher, question-editor, course-editor, lesson-editor,
│   │   │                        not-found
│   │   ├── shared/              composants réutilisables : navbar, footer, page-header, mastery-bar,
│   │   │                        status-badge, mastery-legend, form-field, skeleton, empty-state,
│   │   │                        error-state, assistant-panel, course-switcher, question-view,
│   │   │                        question-fields-editor
│   │   ├── core/                api.ts (HttpClient + intercepteur), demo-api.ts (mode démo),
│   │   │                        demo-exams.ts, assistant.ts (le panneau et le streaming), auth.ts,
│   │   │                        course-context.ts, guards.ts, models.ts, levels.ts, validation.ts,
│   │   │                        forms.ts, ui-mode.ts (préférences), preloading.ts
│   │   ├── app.routes.ts        le plan du site (lazy loading)
│   │   └── app.config.ts        router, HttpClient, choix API réelle / mode démo
│   ├── src/styles.css           le design system (variables, composants, animations)
│   ├── src/ui-fiche.css         le second habillage : « fiche de révision »
│   ├── src/environments/        adresse de l'API (dev : localhost, prod : vide = mode démo)
│   ├── public/                  favicon, robots.txt, sitemap.xml, demo/ (copie des seeds)
│   ├── e2e/parcours.mjs         le parcours complet dans de vrais navigateurs
│   └── scripts/                 deploy.mjs (publication sur fhemt.me), serve-dist.mjs
├── backend/                     API REST Node.js + Express 5
│   ├── src/container.js         racine de composition : choisit et assemble les implémentations
│   ├── src/app.js               application : middlewares, routes, erreurs JSON
│   ├── src/routes/              auth, courses, concepts, quiz, exams, mastery, path, teacher, users,
│   │                            contact, ai, assistant (minces)
│   ├── src/services/            cas d'utilisation : AuthService, CourseService, LearningService,
│   │                            ExamService, TeacherService, CourseAccessPolicy (droits)…
│   ├── src/ai/                  l'assistant IA : agent et outils, interactions et règles, recherche
│   │                            dans le cours (RAG), garde-fou du quiz, client Ollama / Groq
│   ├── src/repositories/        contrats abstraits + implémentation JSON (prête pour MongoDB)
│   ├── src/security/            mots de passe (scrypt), jetons signés, limite de tentatives
│   ├── src/middleware/          authentification par jeton, rôles (RBAC), erreurs
│   ├── data/packs/              un fichier par cours d'INDP2 (chapitres, leçons, exercices, examen)
│   ├── data/seed/               cours, leçons, exercices, examens, comptes et inscriptions de démonstration
│   ├── eval/ai-eval.js          évaluation de l'assistant avec le vrai modèle (npm run eval:ai)
│   └── test/                    règles, validation, sécurité, stockage, routes, examens, assistant
├── shared/                      règles métier et validation, partagées par le backend et le mode démo
├── docs/ARCHITECTURE.md         diagrammes UML (classes, domaine, séquences) et choix justifiés
├── docs/AGENT.md                spécification de l'assistant IA (outils, règles, mémoire, évaluation)
├── .github/workflows/ci.yml     intégration continue
├── render.yaml                  hébergement optionnel de l'API sur Render
└── assets/                      images du README (captures en WebP)
```

## Choix techniques

- **Angular** (le framework vu en cours) : composants standalone, **signals** pour l'état des pages, **router** pour les 18 pages, chargées à la demande, avec des **guards**, `HttpClient` avec un **intercepteur** qui ajoute le jeton de session, la nouvelle syntaxe `@if` / `@for`, et l'**injection de dépendances** pour basculer entre la vraie API et le mode démo sans toucher aux pages. Pas de bibliothèque d'interface : un petit design system écrit à la main ([`frontend/src/styles.css`](frontend/src/styles.css)) et une mise en page responsive (téléphone, tablette, ordinateur).
- **Express 5** en couches : routes minces → services (cas d'utilisation) → contrats de repositories, assemblés dans une racine de composition (`container.js`). Les règles métier sont des fonctions pures dans `shared/`, utilisées à la fois par le backend et par le mode démo. Diagrammes UML et justification : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
- **Un fichier JSON comme base de données** pour le MVP : aucune installation pour le correcteur. Les services ne dépendent que de contrats **asynchrones** (`repositories/contracts.js`) : passer à MongoDB, c'est écrire de nouvelles implémentations et changer `container.js`, sans toucher aux services ni aux routes.
- **Connexion par e-mail et mot de passe** (empreintes scrypt, jetons signés HS256 valables 12 h, limite de tentatives), avec le rôle décidé côté serveur. La connexion Google via Firebase pourra remplacer `AuthService` sans toucher aux pages.
- **L'assistant IA dans l'API Node.js** ([`backend/src/ai/`](backend/src/ai/)), plutôt qu'un microservice Python séparé : un agent qui appelle des outils (lire la progression, chercher dans le cours, calculer, proposer un bouton), avec exactement les droits de l'utilisateur. La recherche dans le cours combine les mots (BM25) et le sens (embeddings d'Ollama) dans un index en mémoire, suffisant pour 10 cours ; Qdrant serait une autre implémentation du même contrat. Le modèle tourne en local avec **Ollama** (rien ne quitte la machine) ou en ligne avec **Groq**. Spécification complète : [`docs/AGENT.md`](docs/AGENT.md).

## Architecture du MVP

Ce schéma montre ce qui est **réellement construit** dans ce dépôt.

<p align="center">
  <img src="assets/architecture.svg" width="100%" alt="Architecture du MVP de Fhemt ? : l'application Angular 22 choisit selon environment.apiUrl entre ApiService, qui appelle en HTTP l'API Express 5 lancée en local (routes, contrôle d'accès, règles de maîtrise et de parcours, stockage dans un fichier JSON créé à partir des données seed), et DemoApi, qui applique les mêmes règles dans le navigateur avec le localStorage. Le code est sur GitHub, vérifié par GitHub Actions ; npm run deploy publie le site compilé dans RayenTouil.github.io, servi par GitHub Pages sur fhemt.me.">
</p>

**① En local, la version complète.** L'application Angular envoie ses requêtes à l'API Express avec son jeton de session signé. Le middleware vérifie le jeton et le rôle, la route appelle un service, qui applique la règle concernée et lit ou écrit les données par un repository (aujourd'hui le fichier `data/db.json`). Exemple quand un étudiant répond à un quiz : `POST /api/quiz/answer` → `requireUser` → `LearningService` → règle de maîtrise (+20 / −10) → `MasteryRepository` → `db.json` → la correction et le nouveau niveau reviennent tout de suite à la page.

**② En ligne, sur fhemt.me.** GitHub Pages ne sert que des fichiers statiques. La version publiée utilise donc `DemoApi` au lieu d'`ApiService` : les mêmes données et les mêmes règles tournent dans le navigateur, et la progression reste dans le `localStorage`. Le choix se fait dans `environment.apiUrl`, sans toucher aux pages.

**③ Le code et la mise en ligne.** Chaque push sur GitHub lance la CI (compilation, tests, démarrage de l'API). `npm run deploy` compile le site et le publie dans le dépôt `RayenTouil.github.io`, que GitHub Pages sert sur fhemt.me grâce au DNS de Namecheap.

**④ L'assistant IA (version finale, en local).** Le schéma ci-dessus date du MVP. Depuis, l'API contient aussi la couche IA : le panneau « Assistant » envoie la question à `POST /api/assistant/stream` ; l'agent cherche les passages utiles dans les leçons, appelle ses outils (qui passent par les mêmes services et les mêmes droits que le reste de l'API), demande la réponse au modèle (Ollama ou Groq) et la renvoie en direct, avec ses sources. La conversation est enregistrée dans la base comme le reste des données. Sur fhemt.me, sans serveur, l'IA est désactivée et ses boutons sont cachés. Diagrammes : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#7-plateforme-multi-cours-exercices-et-ia-décembre-2026-2e-étape) et [`docs/AGENT.md`](docs/AGENT.md).

## Du MVP à l'architecture cible

L'objectif 1 décrivait une architecture événementielle plus large. La priorisation de l'objectif 2 a décidé de ce dont le MVP a vraiment besoin ; le reste viendra quand une fonctionnalité le justifiera.

| Composant de l'architecture cible | Dans la version finale | Ensuite |
|---|---|---|
| Angular | ✅ 18 pages et le panneau « Assistant », mode démo | — |
| Node.js + Express | ✅ API REST en couches, contrôle des rôles et de la propriété des cours | vérification du jeton Firebase |
| **MongoDB** | ➖ remplacé par un fichier JSON (`data/db.json`), derrière des contrats de repositories | MongoDB Atlas (offre gratuite) : de nouvelles implémentations des repositories et `container.js`, sans toucher aux services ni aux routes |
| Connexion Google **Firebase** | ➖ e-mail + mot de passe, jetons signés, rôle côté serveur | à faire |
| **Tuteur IA et RAG** (prévu : FastAPI + Qdrant + Groq) | ✅ construit dans l'API Node.js : agent avec outils, recherche dans les leçons (index en mémoire au lieu de Qdrant), Ollama ou Groq | Qdrant si le nombre de cours le demande |
| **Cloudinary** (fichiers du cours) | ➖ les leçons sont écrites dans le site, pas déposées en PDF | si l'on accepte des PDF |
| Cache **Redis** / événements **RabbitMQ** | ➖ pas nécessaires à cette échelle : la mémoire de l'assistant est dans la base et ses réponses arrivent en direct (streaming) | si l'IA ralentit les autres requêtes |
| E-mails **Mailjet** | ➖ exclus | optionnel |
| Hébergement | ✅ GitHub Pages sur fhemt.me (mode démo, sans IA) | API hébergée sur Render ([`render.yaml`](render.yaml)) |

<details>
<summary><strong>Voir l'architecture cible complète (objectif 1, telle qu'imaginée au départ)</strong></summary>

<br>

Les actions rapides reçoivent une réponse tout de suite. Les tâches lentes (IA, e-mails, statistiques) passent par une **file de messages**, pour que l'étudiant n'attende jamais.

<p align="center">
  <img src="assets/architecture-cible.svg" width="100%" alt="Architecture cible de Fhemt ? : le frontend Angular (connexion Google via Firebase) appelle l'API Node.js + Express, qui utilise Redis comme cache, MongoDB et Cloudinary. Node.js et le microservice IA Python FastAPI échangent des événements via RabbitMQ : answer.submitted et material.uploaded vont vers l'IA, mastery.updated revient. Le microservice IA utilise Redis pour la mémoire du tuteur, Qdrant pour chercher dans le cours, Groq pour rédiger les réponses et Mailjet pour les e-mails.">
</p>

- **Un étudiant répond à une question** : Node.js corrige la réponse et publie `answer.submitted` ; le service IA met à jour la maîtrise et le parcours.
- **Un enseignant dépose un PDF de cours** : stocké sur Cloudinary, découpé et indexé dans Qdrant pour le tuteur.
- **Un étudiant interroge le tuteur** : le tuteur retrouve les bons passages du cours (Qdrant), Groq rédige la réponse et cite la page.

</details>

## Droits d'accès (RBAC)

- **Trois rôles :** étudiant, enseignant, admin. Le rôle est stocké sur le serveur ; les nouveaux comptes sont étudiants, et un compte enseignant est attribué à la main dans les données.
- **Vérification du rôle (codée) :** `requireRole('teacher', 'admin')` protège toutes les routes enseignant (carte de chaleur, liste, création et modification des questions) ; un étudiant reçoit une erreur 403, et le guard Angular le renvoie vers son tableau de bord. Le profil (`PATCH /api/users/me`) ne modifie jamais l'e-mail ni le rôle, même si le client les envoie.
- **Vérification de la propriété (codée depuis la version finale) :** chaque cours a son enseignant, et `CourseAccessPolicy` vérifie *« est-ce **ton** cours ? »* avant toute modification : `teacher@fhemt.tn` ne peut pas modifier le cours RES-PROT de `leila@fhemt.tn` (403). Un étudiant non inscrit voit le cours mais pas ses quiz. L'assistant IA passe par les mêmes vérifications : il n'a jamais plus de droits que la personne qui lui parle.

## Comment mesurer le succès

- Gain de maîtrise entre le premier quiz et la fin
- Un parcours adaptatif comparé à un parcours fixe sur un petit groupe d'étudiants
- Part des exercices terminés
- Étudiants actifs par semaine et questions posées au tuteur

## Avancement

- [x] **Objectif 1 :** définition du projet et périmètre fonctionnel
- [x] **Objectif 2 :** découverte produit assistée par l'IA (personas, matrice MVP, SWOT, concurrents)
- [x] **Objectif 3 :** MVP fonctionnel — 7 pages dynamiques, API Express, tests, site en ligne sur fhemt.me
- [x] **Objectif 4 :** site finalisé — 12 pages, composants réutilisables, création et mise à jour (API + mode démo), UX et accessibilité, Lighthouse 100, ESLint/Prettier, 61 tests
- [x] **Version finale :** plateforme multi-cours (10 cours, dont les 8 cours d'INDP2), leçons, 5 types d'exercices, examens blancs chronométrés, assistant IA (agent avec outils, sources citées, garde-fou du quiz, évaluation avec le vrai modèle), 148 tests backend et 50 tests frontend
- [ ] Ensuite : MongoDB Atlas, connexion Google Firebase, API hébergée en ligne (pour avoir l'IA sur fhemt.me)

## Inspirations visuelles

[Khan Academy](https://www.khanacademy.org) · [Duolingo](https://www.duolingo.com) · [ALEKS](https://www.aleks.com) · [NotebookLM](https://notebooklm.google)

## Équipe et répartition des rôles

Projet web Sup'Com 2025/2026, encadré par Dr. Maroua Nouioua, réalisé par :

| Membre | Rôle principal | Contributions |
|---|---|---|
| **Rayen Touil** | Frontend et mise en ligne | application Angular (pages, routing, composants partagés), design system et mode fiche, responsive et accessibilité, performance (Lighthouse), hébergement sur fhemt.me |
| **Wajdi Zentani** | Backend, IA et qualité | API Express (routes, validation, contrôle des rôles), architecture en couches, plateforme multi-cours, cours d'INDP2 et examens blancs, assistant IA (agent, outils, recherche dans le cours, évaluation), mode démo, tests (node:test, Vitest, parcours e2e) et intégration continue |

Ensemble : le cadrage du projet (objectifs 1 et 2 : personas, MVP, SWOT), les choix d'architecture, les revues de code avant chaque fusion et la préparation des soutenances.

---

<div align="center">

**Fini de réviser à l'aveugle :** chaque étudiant sait ce qu'il maîtrise, ce qui lui manque et quoi faire ensuite, et chaque enseignant voit où la classe a besoin de lui.

</div>
