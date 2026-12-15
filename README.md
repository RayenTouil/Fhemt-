<div align="center">

<img src="assets/banner.svg" width="100%" alt="Fhemt ? (فهمت؟) — plateforme d'apprentissage adaptatif. Sache enfin quoi réviser.">

[![Site en ligne](https://img.shields.io/badge/en%20ligne-fhemt.me-0e5fa8)](https://fhemt.me)
[![CI](https://github.com/RayenTouil/Fhemt-/actions/workflows/ci.yml/badge.svg)](https://github.com/RayenTouil/Fhemt-/actions/workflows/ci.yml)
![Angular](https://img.shields.io/badge/Angular-22-dd0031)
![Express](https://img.shields.io/badge/Express-5-000000)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47a248)

# Fhemt ? · فهمت؟

**Sache enfin quoi réviser.** Fhemt ? mesure ta maîtrise de chaque chapitre et te dit quoi réviser ensuite.

**[▶ Essayer le site : fhemt.me](https://fhemt.me)**

</div>

## Le site en images

Mode **Sidi Bou Saïd** (par défaut). Ordinateur à gauche, téléphone à droite.

| | Ordinateur (1280 px) | Téléphone (360 px) |
|---|---|---|
| **Accueil** | <img src="docs/assets/captures/accueil-1280.png" width="520" alt="Accueil : « Sache enfin quoi réviser. », un bouton Commencer"> | <img src="docs/assets/captures/accueil-360.png" width="160" alt="Accueil sur téléphone"> |
| **Catalogue des cours** | <img src="docs/assets/captures/catalogue-1280.png" width="520" alt="Catalogue : les cours, chacun avec Commencer le cours"> | <img src="docs/assets/captures/catalogue-360.png" width="160" alt="Catalogue sur téléphone"> |
| **Une leçon** | <img src="docs/assets/captures/lecon-1280.png" width="520" alt="Leçon Critère de Nyquist et repliement"> | <img src="docs/assets/captures/lecon-360.png" width="160" alt="Leçon sur téléphone"> |
| **L'assistant IA** | <img src="docs/assets/captures/assistant-1280.png" width="520" alt="L'assistant répond à une question sur Nyquist et cite deux sections de la leçon"> | <img src="docs/assets/captures/assistant-360.png" width="160" alt="L'assistant sur téléphone"> |
| **La messagerie** | <img src="docs/assets/captures/messagerie-1280.png" width="520" alt="Une conversation entre Amira et son enseignant"> | <img src="docs/assets/captures/messagerie-360.png" width="160" alt="La messagerie sur téléphone"> |

## Ce que tu peux faire

- **Faire un quiz** : trois questions par chapitre, corrigées tout de suite.
- **Voir ton niveau** : une maîtrise de 0 à 100 % par chapitre, maîtrisé à partir de 70 %.
- **Suivre ton parcours** : la prochaine étape, avec sa raison.
- **Poser une question** à l'assistant IA, qui répond à partir du cours et cite ses sources.
- **Écrire à ton enseignant** dans la messagerie.
- **Enseignant ?** Crée tes cours et vois où ta classe bloque (carte de chaleur).

## Les cours

| Domaine | Cours |
|---|---|
| **Transmission** | Communications numériques · Transmission numérique · Propagation multitrajets et diversité · Composants et systèmes de communications optiques |
| **Réseaux** | Réseaux et protocoles · Réseaux cellulaires : fondements et architectures |
| **Autres matières** | Ingénierie des données · Inférence statistique · Finance d'entreprise · Culture entrepreneuriale |

10 cours, 58 chapitres, 353 questions et 8 examens blancs.

## L'architecture en un coup d'œil

<img src="docs/assets/architecture-backend.gif" width="100%" alt="Animation : une requête de connexion puis une question à l'assistant traversent l'API Express, jusqu'à MongoDB et Groq">

1. Le **site** (Angular) est publié sur GitHub Pages, à l'adresse fhemt.me.
2. Il appelle l'**API** (Express) sur Render, à l'adresse api.fhemt.me, en HTTPS et en JSON.
3. L'API vérifie la sécurité, puis passe par des **middlewares**, des **routes** et des **services**.
4. Les services parlent à des **contrats** : MongoDB en production, un fichier JSON pour les tests.
5. **Resend** envoie les e-mails ; **Groq** fait répondre l'assistant, en streaming.

Le détail : [docs/03-backend.md](docs/03-backend.md).

## La stack

<img src="assets/stack.svg" width="100%" alt="Langages : HTML, CSS, TypeScript, JavaScript, JSON. Frontend et backend : Angular 22, Node.js, Express 5, RxJS. Qualité et mise en ligne : Vitest, node:test, GitHub Actions, GitHub Pages, Namecheap. Données et services : MongoDB Atlas, Render, Resend, Groq.">

## Lancer le projet en 4 commandes

Il faut [Node.js](https://nodejs.org) (version 24 conseillée). Aucune base ni clé n'est nécessaire.

```bash
git clone https://github.com/RayenTouil/Fhemt-.git
cd Fhemt-
npm --prefix backend install  && npm --prefix backend start     # l'API : http://localhost:3000
npm --prefix frontend install && npm --prefix frontend start    # 2e terminal, le site : http://localhost:4200
```

Connecte-toi avec `amira@fhemt.tn` (étudiante) ou `teacher@fhemt.tn` (enseignant), mot de passe `fhemt-demo`.

Sans configuration, l'API utilise un fichier JSON, écrit les e-mails dans le terminal et coupe l'IA.
Pour MongoDB, Resend et Groq : copie `backend/.env.example` en `backend/.env` et remplis-le
(voir [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md)).

## Les tests

```bash
npm --prefix backend test                                   # 196 tests
cd frontend && npm run lint && npx ng test --watch=false    # lint + 61 tests
```

La CI de GitHub les relance à chaque envoi de code. Le détail : [docs/07-tests.md](docs/07-tests.md).

## La documentation

| Document | Contenu |
|---|---|
| [docs/README.md](docs/README.md) | le sommaire : par où commencer |
| [01 · Vue d'ensemble](docs/01-vue-ensemble.md) | à quoi sert Fhemt, pour qui |
| [02 · Architecture](docs/02-architecture.md) | les blocs et le trajet d'une requête |
| [03 · Backend](docs/03-backend.md) | le serveur expliqué pas à pas |
| [04 · API](docs/04-api.md) | toutes les routes |
| [05 · Données](docs/05-donnees.md) | les collections MongoDB |
| [06 · Sécurité](docs/06-securite.md) | en-têtes, CORS, mots de passe, secrets |
| [07 · Tests](docs/07-tests.md) | ce qui est testé, et comment |
| [Déploiement](docs/DEPLOIEMENT.md) | la mise en ligne pas à pas |
| [Glossaire](docs/glossaire.md) | les mots techniques, expliqués |

## L'équipe

Projet de **Sup'Com**, réalisé par **Rayen Touil** et **Wajdi Zentani**,
encadré par **Dr. Maroua Nouioua**.
