# 1. Vision, exigences et phases

## 1.1 Ce que demandent les 4 objectifs (et leurs conseils)

| Objectif | Exigences | Conseils de l'enseignante que nous appliquons |
|---|---|---|
| **1. Cadrage** | problème, besoins, proposition de valeur, public cible, fonctionnalités, mesure du succès | « réaliste et orienté utilisateur » ; « une histoire cohérente : pourquoi, pour qui, pour quoi faire » |
| **2. Conception** | sitemap hiérarchique, prototypes (basse puis haute fidélité), charte graphique, choix techniques justifiés | **« règle des 3 clics »** ; **« ne tombez pas dans la surenchère technologique »** ; « des prototypes faciles à convertir en code » |
| **3. Développement** | 3 à 5 pages dynamiques minimum, framework, backend minimal, README | **« implémentez d'abord les fonctionnalités prioritaires »** ; **« une branche par fonctionnalité »** ; « testez chaque composant » ; « documentez vos choix » ; outil de suivi (Trello, Notion, GitHub Projects) |
| **4. Finalisation** | toutes les pages du sitemap, composants réutilisables, routing complet, affichage / création / mise à jour de données, UX (chargement, animations), responsive, accessibilité, Lighthouse, lazy loading, ESLint / Prettier | « la qualité du code compte autant que le rendu » ; « maintenable, performant et compréhensible » ; tester plusieurs navigateurs et tailles d'écran |

Ce qui en découle pour notre conception :

1. **Priorités d'abord** : le MVP est la boucle *s'inscrire → apprendre → s'entraîner → être évalué → voir sa progression*. Tout le reste attend.
2. **Pas de brique sans besoin mesuré** : chaque technologie doit répondre à un besoin d'une phase (voir `03-architecture-et-choix.md`).
3. **Clarté** : un module par domaine, les mêmes noms partout (UML = code = interface), une règle métier écrite une seule fois.

## 1.2 Inspiration : les plateformes éducatives professionnelles

Observé sur **takiacademy.com** (plateforme tunisienne de soutien scolaire), complété par Khan Academy, Duolingo et Moodle :

| Ce que fait une vraie plateforme | Ce que nous en reprenons | Phase |
|---|---|---|
| Contenu rangé par **niveau → matière → chapitre → leçon** | Catalogue filtrable par niveau (année, filière) et matière ; cours → chapitres → leçon | MVP |
| Un **espace par rôle** (élève, parent, établissement) | Espace étudiant et espace enseignant séparés, menu selon le rôle | MVP |
| Inscription gratuite, parcours en 4 étapes, FAQ | Inscription simple, page « Comment ça marche », FAQ | MVP |
| **Vidéos d'explication** + leçons + **exercices avec correction** | Leçon texte + vidéo intégrée facultative (lien) ; exercices corrigés | MVP / V2 |
| **Examens d'évaluation** | Examens blancs chronométrés, notés sur 20 | MVP |
| Devoirs suivis par l'enseignant | Devoirs (assignments) à rendre, notés avec un barème | V2 |
| **Forum**, **bibliothèque** | Forum par cours, bibliothèque de documents partagés | V3 |
| Suivi de l'activité (espace parent) | Analytique pour l'enseignant et l'étudiant | V3 |
| Abonnements payants, sessions en direct, application mobile | **Non repris** (hors périmètre d'un projet web de cours) | — |

Ce qui nous **distingue** (objectif 1) : la maîtrise **concept par concept** et un parcours où chaque recommandation **donne sa raison**.

## 1.3 Les trois phases

### MVP : la plateforme d'apprentissage minimale, complète et propre

| Domaine | Fonctionnalités |
|---|---|
| Authentification | inscription, connexion, déconnexion, profil ; rôles étudiant / enseignant / admin ; pages 401, 403, 404 |
| Cours | catalogue (niveau, matière, recherche), fiche du cours, création et publication par l'enseignant |
| Leçons | chapitres et leçons (texte, formules, exemple résolu, vidéo facultative), édition par l'enseignant |
| Inscription et progression | s'inscrire à un cours, « Mes cours », progression (leçons lues, quiz réussis, examens) |
| Quiz | quiz par chapitre, correction immédiate, écran de résultat |
| Examens | examen blanc chronométré, envoi automatique, note et corrigé |
| Enseignant | liste des inscrits et de leurs résultats par cours |
| Plateforme | MongoDB, API déployée, CI, données de démonstration |

**Porte de validation du MVP :** le scénario de démo (§1.5) passe de bout en bout, en ligne, et toutes les histoires de `04-backlog-mvp.md` sont « Terminées ».

### V2 : s'exercer et être noté

- **Exercices interactifs** : les 5 types existants (choix unique, réponses multiples, numérique, remise en ordre, en plusieurs étapes), indices, corrigé détaillé, niveaux de difficulté. *À sharpen et à tester, pas à réécrire.*
- **Devoirs (assignments)** : l'enseignant publie un devoir (consigne, date limite, barème) ; l'étudiant rend un texte ou un fichier ; retard signalé.
- **Notation** : l'enseignant note avec le barème et commente ; notes automatiques des quiz et examens ; **carnet de notes** par cours (étudiant et enseignant).

### V3 : apprentissage adaptatif, IA et communauté

- **Apprentissage adaptatif** : modèle de maîtrise par concept, parcours personnalisé avec la raison de chaque étape (règles existantes à améliorer).
- **Tuteur IA avec Groq** : répond à partir du cours, cite la leçon, ne donne pas la réponse d'un quiz en cours.
- **Analytique** : enseignant (concepts bloquants, étudiants à aider), étudiant (progression dans le temps).
- **Bibliothèque partagée** : documents déposés par les enseignants et les étudiants, par cours.
- **Forum de discussion** : questions et réponses par cours ou par chapitre, pièces jointes, réponse acceptée, modération par l'enseignant.

## 1.4 Écart entre le code actuel et le MVP

Nous ne repartons **pas de zéro** : le code existant couvre déjà l'essentiel. Il faut l'aiguiser et le réorganiser.

| Domaine du MVP | État actuel | À faire |
|---|---|---|
| Authentification et rôles | ✅ e-mail + mot de passe (scrypt), jetons signés, rôles, limite de tentatives | pages 401 / 403 ; déconnexion |
| Cours (catalogue, création, publication) | ✅ | filtres niveau / matière, recherche |
| Leçons | ✅ texte, formules, exemple résolu | vidéo facultative |
| Inscription | ✅ | « Mes cours » |
| Progression | ⚠️ seulement la maîtrise des quiz | suivi des leçons lues ; progression par cours |
| Quiz | ✅ correction immédiate | écran de résultat (avant → après) |
| Examens | ✅ chronométrés, brouillon, envoi auto, note, corrigé | rien d'essentiel |
| Vue enseignant | ✅ carte de chaleur | liste des inscrits et de leurs résultats |
| Persistance | ⚠️ un fichier JSON | **MongoDB** (D3 ; les contrats de repositories existent déjà) |
| Mise en ligne | ⚠️ site statique en mode démo (`DemoApi`, un second backend dans le navigateur) | supprimer le mode démo, préproduction en ligne dès le sprint 0, production à la validation (D4) |
| Nommage | ⚠️ « concept » dans le code, « chapitre » à l'écran | un seul nom, `Chapter` (D6) |
| Structure du dépôt | ⚠️ par couche technique | **par domaine** (voir `03`) |
| Déjà construit mais **hors MVP** | assistant IA (Ollama/Groq), analyses IA, générateur d'exercices, mode « fiche » | à geler derrière un interrupteur, puis à reprendre en V3 |

## 1.5 Scénario de démo du MVP (le test de validation)

1. Un visiteur s'inscrit, cherche « Transmission numérique » dans le catalogue et s'inscrit au cours.
2. Il lit la leçon du chapitre 1 : la progression du cours augmente.
3. Il fait le quiz du chapitre 1 et voit son résultat (score, avant → après).
4. Il passe l'examen blanc, voit sa note sur 20 et le corrigé.
5. « Mes cours » et le tableau de bord montrent sa progression.
6. L'enseignant du cours se connecte et voit cet étudiant dans la liste des inscrits, avec ses résultats.
7. Un étudiant qui ouvre une page enseignant voit la page 403 ; un visiteur non connecté voit la page de connexion.
