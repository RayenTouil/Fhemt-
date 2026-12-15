<div align="center">

<img src="assets/banner.svg" width="100%" alt="Fhemt ? (فهمت؟) — plateforme web d'apprentissage adaptatif. Sache ce que tu maîtrises. Sache quoi réviser ensuite.">

<img src="assets/stack.svg" width="100%" alt="Langages : HTML, CSS, TypeScript, JavaScript, JSON. Frontend et backend : Angular 22, Node.js, Express 5, RxJS. Qualité et mise en ligne : Vitest, node:test, GitHub Actions, GitHub Pages, Namecheap. IA : Ollama (modèle local) et Groq (en ligne). Prochaines étapes : MongoDB, Firebase Auth, Render (l'API en ligne).">

[![Site en ligne](https://img.shields.io/badge/en%20ligne-fhemt.me-c8102e)](https://fhemt.me)
[![CI](https://github.com/RayenTouil/Fhemt-/actions/workflows/ci.yml/badge.svg)](https://github.com/RayenTouil/Fhemt-/actions/workflows/ci.yml)
![Statut](https://img.shields.io/badge/statut-version%20finale%20·%20assistant%20IA-brightgreen)
![Angular](https://img.shields.io/badge/Angular-22-dd0031)
![Express](https://img.shields.io/badge/Express-5-000000)

**[▶ Essayer le site : fhemt.me](https://fhemt.me)**

</div>

## Sommaire

1. [Le projet en bref](#le-projet-en-bref)
2. [Ce que fait Fhemt ?](#ce-que-fait-fhemt-)
3. [Essayer le site](#essayer-le-site)
4. [Captures d'écran](#captures-décran)
5. [Comment ça marche](#comment-ça-marche)
6. [Technologies](#technologies)
7. [Lancer le projet sur son ordinateur](#lancer-le-projet-sur-son-ordinateur)
8. [Tests](#tests)
9. [Organisation du code](#organisation-du-code)
10. [Avancement](#avancement)
11. [Documentation](#documentation)
12. [Équipe](#équipe)

---

## Le projet en bref

**« Fhemt ? »** (فهمت؟) veut dire *« as-tu compris ? »* en arabe tunisien.

C'est une **plateforme web de révision** pour les étudiants ingénieurs. Pour chaque chapitre d'un cours, elle montre **ce que l'étudiant maîtrise**, **ce qu'il doit réviser en premier**, et **pourquoi**. Un **assistant IA** l'aide en répondant à partir des leçons du cours.

### Le problème

Une note ne dit pas *quoi* réviser. Deux étudiants peuvent avoir la même note avec des lacunes opposées :

| Chapitre        | Amira · 12/20 | Youssef · 12/20 |
|-----------------|:-------------:|:---------------:|
| Échantillonnage | ✅ solide     | ⚠️ faible       |
| Nyquist         | ✅ solide     | ⚠️ faible       |
| Modulation      | ⚠️ faible     | ✅ solide       |

Résultat : les étudiants révisent ce qu'ils savent déjà, et les enseignants voient des notes, pas les chapitres où la classe bloque.

### La solution

Fhemt ? mesure la maîtrise **chapitre par chapitre**, tient compte des **prérequis** (on ne comprend pas Nyquist sans l'échantillonnage) et propose à chaque étudiant un **parcours de révision** où chaque étape a sa raison.

## Ce que fait Fhemt ?

### 🎓 Pour l'étudiant

| Fonction | Ce qu'elle fait |
|---|---|
| **Cours et leçons** | 10 cours (dont les 8 cours d'INDP2 à Sup'Com), une leçon par chapitre. |
| **Quiz** | 353 exercices de 5 types (choix unique, plusieurs réponses, réponse numérique, remise en ordre, exercice en plusieurs étapes), avec des indices et un corrigé détaillé. |
| **Ma maîtrise** | Un niveau de 0 à 100 % par chapitre, mis à jour après chaque réponse. |
| **Mon parcours** | Les prochaines étapes, chacune avec sa raison : *« Échantillonnage est un prérequis de Nyquist et ton niveau y est de 20 % : consolide-le d'abord. »* |
| **Examens blancs** | Un par cours d'INDP2 : chronométré, noté sur 20, avec le corrigé à la fin. |

### 👩‍🏫 Pour l'enseignant

| Fonction | Ce qu'elle fait |
|---|---|
| **Ma classe** | Une carte de chaleur étudiants × chapitres et le chapitre où la classe bloque. |
| **Créer son cours** | Cours, chapitres, leçons et exercices. Une fois le cours publié, les étudiants peuvent s'y inscrire ; un nouvel exercice apparaît tout de suite dans le quiz. |

### 🤖 L'assistant IA

Un bouton **« Assistant »** est présent sur toutes les pages (sauf pendant un examen blanc). L'assistant :

- **répond à partir des leçons du cours** et **cite ses sources** ;
- pendant un quiz, **donne une piste, jamais la réponse** ;
- **explique une erreur** (bouton « Pourquoi ? »), fait un **bilan personnalisé** pour l'étudiant ;
- pour l'enseignant, **analyse la classe** (sans les noms des étudiants) et **propose des exercices**, que l'enseignant relit avant de les publier.

Il utilise un modèle de langue installé sur l'ordinateur (**Ollama**) ou en ligne (**Groq**). Son fonctionnement est décrit dans [`docs/AGENT.md`](docs/AGENT.md).

## Essayer le site

### En ligne, sans rien installer : [fhemt.me](https://fhemt.me)

fhemt.me montre la version de l'objectif 4, qui tournait entièrement dans le navigateur (*mode démo*). Ce mode a été retiré du code au début du MVP ([décision D4](docs/conception/03-architecture-et-choix.md)) : à la validation du MVP, fhemt.me sera relié à la vraie API hébergée sur Render. En attendant, la version complète se lance sur son ordinateur (voir [Lancer le projet](#lancer-le-projet-sur-son-ordinateur)).

Sur la page de connexion, il suffit de cliquer sur un compte de démonstration :

| Compte | Rôle | Ce qu'on y voit |
|---|---|---|
| `amira@fhemt.tn` | étudiante | à l'aise en échantillonnage, faible en modulation |
| `youssef@fhemt.tn` | étudiant | prérequis fragiles : le parcours le renvoie vers les bases |
| `teacher@fhemt.tn` | enseignant | la classe du cours COM-NUM, les exercices |
| `leila@fhemt.tn` | enseignante | le cours RES-PROT, que `teacher@` ne peut pas modifier |

Mot de passe de tous ces comptes : **`fhemt-demo`**.

## Captures d'écran

<table>
<tr>
<td width="50%"><img src="assets/screenshots/courses.webp" width="640" height="400" loading="lazy" alt="Le catalogue des cours : Communications numériques et les cours d'INDP2"><br><sub>Le catalogue des cours</sub></td>
<td width="50%"><img src="assets/screenshots/lesson.webp" width="640" height="400" loading="lazy" alt="La leçon « Critère de Nyquist et repliement », avec ses sections"><br><sub>Une leçon</sub></td>
</tr>
<tr>
<td><img src="assets/screenshots/dashboard.webp" width="640" height="400" loading="lazy" alt="Tableau de maîtrise d'Amira : 38 % de maîtrise globale, la prochaine étape et une barre par chapitre"><br><sub>Ma maîtrise</sub></td>
<td><img src="assets/screenshots/path.webp" width="640" height="400" loading="lazy" alt="Parcours de Youssef : trois étapes, chacune avec sa raison, en commençant par un prérequis faible"><br><sub>Mon parcours : chaque étape a sa raison</sub></td>
</tr>
<tr>
<td><img src="assets/screenshots/concept-map.webp" width="640" height="400" loading="lazy" alt="Carte des chapitres : les chapitres et leurs prérequis, colorés selon la maîtrise, Nyquist sélectionné"><br><sub>La carte des chapitres et de leurs prérequis</sub></td>
<td><img src="assets/screenshots/exam.webp" width="640" height="400" loading="lazy" alt="Couverture de l'examen blanc de Transmission numérique : 1 h 30, 20 points, 22 questions"><br><sub>Un examen blanc</sub></td>
</tr>
<tr>
<td><img src="assets/screenshots/teacher.webp" width="640" height="400" loading="lazy" alt="Carte de chaleur de la classe pour l'enseignant, avec le chapitre bloquant : Quantification et MIC"><br><sub>Enseignant : où la classe bloque</sub></td>
<td><img src="assets/screenshots/questions.webp" width="640" height="400" loading="lazy" alt="Page enseignant de création et de modification des exercices"><br><sub>Enseignant : les exercices</sub></td>
</tr>
</table>

<p align="center">
<img src="assets/screenshots/mobile-quiz.webp" width="240" height="493" loading="lazy" alt="Sur téléphone : une question du quiz, la bonne réponse en vert et la maîtrise qui passe de 0 à 20 %">
&nbsp;
<img src="assets/screenshots/mobile-menu.webp" width="240" height="493" loading="lazy" alt="Sur téléphone : le menu ouvert">
&nbsp;
<img src="assets/screenshots/dashboard-fiche.webp" width="320" height="200" loading="lazy" alt="Le tableau de maîtrise en mode fiche de révision : papier à carreaux et écriture au stylo">
<br><sub>Sur téléphone, et le second habillage « fiche de révision »</sub>
</p>

## Comment ça marche

Le projet a trois parties : le **site** (ce que l'on voit), l'**API** (le serveur, qui fait les calculs et vérifie les droits) et la **base de données** (où tout est enregistré).

```mermaid
flowchart LR
    N["Navigateur<br/>site Angular"] -->|"requête HTTP<br/>+ jeton de connexion"| A["API Node.js / Express<br/>vérifie qui tu es et tes droits"]
    A --> R["Règles<br/>maîtrise, parcours, notes"]
    A --> D[("Base de données<br/>fichier JSON")]
    A --> I["Assistant IA"]
    I -->|"cherche dans les leçons"| D
    I --> M["Modèle de langue<br/>Ollama ou Groq"]
```

**Exemple : Amira répond à une question du quiz.**

1. Le site envoie sa réponse à l'API (`POST /api/quiz/answer`), avec son jeton de connexion.
2. L'API vérifie qui elle est et qu'elle est bien inscrite au cours.
3. La règle de maîtrise calcule son nouveau niveau : **+20 points** si c'est juste (plus pour un exercice difficile), **−10** si c'est faux.
4. Le nouveau niveau est enregistré dans la base de données.
5. Le site affiche aussitôt la correction et le nouveau niveau.

**Deux remarques :**

- **La base de données** est un fichier JSON (`backend/data/db.json`), créé au premier démarrage : il n'y a rien à installer. Le code y accède par une couche séparée (les *repositories*) : passer à MongoDB ne changerait que cette couche.
- **En ligne**, le site (GitHub Pages) appelle l'API hébergée sur Render, reliée à MongoDB Atlas (en cours de mise en place pendant le MVP, voir [la conception](docs/conception/README.md)).

Pour aller plus loin : [l'architecture en détail](docs/DETAILS.md#6-larchitecture) et [les diagrammes UML](docs/ARCHITECTURE.md).

## Technologies

| Partie | Outils | Rôle |
|---|---|---|
| Site (frontend) | **Angular 22**, TypeScript, HTML, CSS | les pages et l'interface |
| Serveur (backend) | **Node.js**, **Express 5** | l'API : connexion, cours, quiz, maîtrise, droits |
| Données | fichier JSON | comptes, cours, exercices, progression, conversations |
| Intelligence artificielle | **Ollama** (modèle local) ou **Groq** (en ligne) | le modèle de langue de l'assistant |
| Qualité | Vitest, node:test, ESLint, Prettier, **GitHub Actions** | tests et vérifications automatiques à chaque envoi de code |
| Mise en ligne | **GitHub Pages**, Namecheap | le site public sur fhemt.me |

## Lancer le projet sur son ordinateur

C'est la **version complète**, avec le serveur et (si on le souhaite) l'assistant IA.

**Prérequis :** [Node.js](https://nodejs.org) 20 ou plus récent. Rien d'autre : pas de base de données à installer, pas de Docker.

**1. Récupérer le code et lancer l'API** (dans un premier terminal) :

```bash
git clone https://github.com/RayenTouil/Fhemt-.git
cd Fhemt-/backend
npm install
npm run dev        # l'API tourne sur http://localhost:3000
```

**2. Lancer le site** (dans un second terminal) :

```bash
cd Fhemt-/frontend
npm install
npm start          # le site s'ouvre sur http://localhost:4200
```

**3. Ouvrir http://localhost:4200** et se connecter avec un [compte de démonstration](#essayer-le-site) (mot de passe `fhemt-demo`).

Pour remettre les données de démonstration à zéro : `npm run reset` dans `backend/`.

### Activer l'assistant IA (facultatif)

L'IA est **désactivée par défaut jusqu'à la V3** du projet ([décision D11](docs/conception/03-architecture-et-choix.md)) : le MVP se concentre sur les cours, les leçons, les quiz et les examens. Sans IA, tout fonctionne : les boutons de l'assistant sont simplement cachés. Pour l'activer en développement, choisir **une** des deux options :

| | Option A · Ollama | Option B · Groq |
|---|---|---|
| Où tourne le modèle | sur l'ordinateur (rien ne sort de la machine) | sur les serveurs de Groq |
| Ce qu'il faut | [installer Ollama](https://ollama.com/download), puis environ 2,6 Go de modèles | une clé, à créer sur [console.groq.com](https://console.groq.com/keys) |

**Option A · Ollama :**

```bash
ollama pull qwen2.5:3b              # le modèle qui répond (environ 2 Go)
ollama pull qwen3-embedding:0.6b    # le modèle qui cherche dans les leçons par le sens (640 Mo)
cd Fhemt-/backend
cp .env.example .env                # puis remplacer AI_PROVIDER=none par AI_PROVIDER=ollama
npm run dev
```

**Option B · Groq :** copier `backend/.env.example` en `backend/.env`. Dans ce nouveau fichier, remplacer la ligne `AI_PROVIDER=none` par `AI_PROVIDER=groq`, puis ajouter la clé :

```bash
AI_PROVIDER=groq
GROQ_API_KEY=ta_clé_groq
```

Relancer ensuite l'API (`npm run dev` dans `backend/`).

Au redémarrage de l'API, la console affiche `IA : ollama (…)` ou `IA : groq (…)`, et le bouton « Assistant » apparaît sur le site.

## Tests

| Commande | Dossier | Ce qu'elle vérifie |
|---|---|---|
| `npm test` | `backend/` | 148 tests : règles, sécurité, routes de l'API, examens, assistant IA (avec un modèle simulé) |
| `npx ng test --watch=false` | `frontend/` | 38 tests : composants, services, client de l'API |
| `npm run e2e` | `frontend/` | un parcours complet joué dans de vrais navigateurs (Chrome, Edge), sur téléphone et sur ordinateur, contre l'API locale |

À chaque envoi de code sur GitHub, la **CI** (GitHub Actions) relance automatiquement les tests, la vérification du code et la compilation : le badge **CI** en haut de cette page est vert quand tout passe. Toutes les commandes : [docs/DETAILS.md](docs/DETAILS.md#9-toutes-les-commandes-de-test).

## Organisation du code

```
Fhemt-/
├── frontend/   le site Angular : pages, composants réutilisables
├── backend/    l'API Express : routes, services, assistant IA, données de démonstration, tests
├── shared/     les règles métier pures (maîtrise, parcours, examens, validation), utilisées par le serveur et les formulaires
├── docs/       la documentation technique
└── assets/     les images de ce README
```

La structure complète, dossier par dossier, est dans [docs/DETAILS.md](docs/DETAILS.md#10-la-structure-complète-du-projet).

## Avancement

- [x] **Objectif 1 :** définition du projet et de ses fonctionnalités
- [x] **Objectif 2 :** découverte produit (personas, matrice MVP, SWOT, concurrents)
- [x] **Objectif 3 :** MVP — quiz, maîtrise, parcours, carte de chaleur, site en ligne sur fhemt.me
- [x] **Objectif 4 :** site finalisé — toutes les pages, accessibilité, performance, tests
- [x] **Version finale :** 10 cours, leçons, 5 types d'exercices, examens blancs et assistant IA

**Prochaines étapes :** une vraie base MongoDB, la connexion avec un compte Google (Firebase), et l'hébergement de l'API en ligne (Render) pour avoir l'assistant IA sur fhemt.me.

## Documentation

| Document | Contenu |
|---|---|
| [`docs/DETAILS.md`](docs/DETAILS.md) | tous les détails : plan du site, routes de l'API, droits, accessibilité, performance, tests |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | l'architecture du backend, avec les diagrammes UML |
| [`docs/AGENT.md`](docs/AGENT.md) | l'assistant IA : outils, règles, mémoire, évaluation |
| [`backend/README.md`](backend/README.md) | l'API : commandes, variables d'environnement, routes |
| [`frontend/README.md`](frontend/README.md) | le site : commandes, mise en ligne |

## Équipe

Projet web de Sup'Com 2025/2026, encadré par **Dr. Maroua Nouioua**.

| Membre | Rôle | Contributions |
|---|---|---|
| **Rayen Touil** | Frontend et mise en ligne | site Angular (pages, composants, design, mode fiche), responsive et accessibilité, performance, hébergement sur fhemt.me |
| **Wajdi Zentani** | Backend, IA et qualité | API Express et architecture en couches, plateforme multi-cours, cours d'INDP2 et examens blancs, assistant IA, mode démo, tests et intégration continue |

Ensemble : le cadrage du projet (objectifs 1 et 2), les choix d'architecture, les revues de code et la préparation des soutenances.

---

<div align="center">

**Fini de réviser à l'aveugle :** chaque étudiant sait ce qu'il maîtrise, ce qui lui manque et quoi faire ensuite, et chaque enseignant voit où la classe a besoin de lui.

</div>
