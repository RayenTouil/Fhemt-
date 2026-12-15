# 4. Backlog du MVP

Format : *En tant que … je veux … afin de …*, puis les critères d'acceptation (vérifiables).
État : ✅ existe (à vérifier et ranger) · ⚠️ existe en partie · ❌ à construire.
Chaque histoire devient une carte du tableau GitHub Projects et une branche `feat/<id>-…`.

## Épopée 0 : Fondations (sprint 0)

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-FND-1 | En tant que développeur, je veux un seul nom, `Chapter`, pour un chapitre (D6) | plus aucun `concept`/`conceptId` dans le code, l'API, les seeds et l'interface (sauf la future V3) ; script de migration des données ; tous les tests verts ; **une seule branche, fusionnée avant tout autre travail** | ✅ |
| MVP-FND-7 | En tant que développeur, je veux un seul backend (D4) | `demo-api.ts`, `demo-exams.ts`, `public/demo/`, le test de synchronisation et le bandeau « mode démo » supprimés ; tests frontend réécrits avec `HttpTestingController` ; fhemt.me inchangé (version déjà publiée) | ✅ |
| MVP-FND-2 | En tant que développeur, je veux une base MongoDB en local et en ligne | `docker compose up mongo` démarre ; Atlas M0 créé (bases `fhemt-staging` et `fhemt`) ; `MONGODB_URI` dans `.env.example` ; index uniques de §3.1.1 créés ; `/api/health` indique la base | ⚠️ local et CI ✅ ; Atlas à créer (compte) |
| MVP-FND-8 | En tant qu'équipe, je veux une préproduction en ligne | Render déploie l'API et le site à chaque fusion dans `main` ; la page d'accueil gère le réveil du serveur | ❌ |
| MVP-FND-3 | En tant que développeur, je veux la structure `modules/` et `features/` | dossiers créés, un module témoin migré (`users`), CI verte | ✅ |
| MVP-FND-4 | En tant que développeur, je veux des données de démonstration dans Mongo | `npm run seed` charge cours, chapitres, leçons, questions, examens, comptes | ✅ (base vide remplie au démarrage ; `npm run reset`) |
| MVP-FND-5 | En tant qu'équipe, je veux geler les fonctions IA hors MVP | `AI_PROVIDER=none` par défaut, aucun bouton IA visible, tests verts | ✅ |
| MVP-FND-6 | En tant qu'équipe, je veux un tableau de suivi | GitHub Projects avec toutes les histoires de ce fichier | ⛔ bloqué : il faut la CLI `gh` ou un jeton GitHub |

## Épopée 1 : Authentification et rôles

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-AUTH-1 | En tant que visiteur, je veux créer un compte | nom, e-mail unique, mot de passe ≥ 8 ; rôle `student` imposé par le serveur ; 409 si l'e-mail existe | ✅ |
| MVP-AUTH-2 | En tant qu'utilisateur, je veux me connecter et me déconnecter | jeton valable 12 h ; déconnexion efface la session ; redirection selon le rôle (étudiant → tableau de bord, enseignant → espace enseignant) | ⚠️ (vérifier la déconnexion ; la limite ne compte plus que les échecs ✅) |
| MVP-AUTH-3 | En tant qu'utilisateur, je veux des pages claires quand l'accès est refusé | page 401 (« connecte-toi ») avec retour à la page demandée ; page 403 (« réservé aux enseignants ») ; page 404 | ⚠️ (404 seulement) |
| MVP-AUTH-4 | En tant qu'admin, je veux changer le rôle d'un compte | `PATCH /api/admin/users/:id/role` ; refusé (403) à tout autre rôle | ❌ |
| MVP-AUTH-5 | En tant qu'utilisateur, je veux modifier mon profil | nom et préférences ; jamais l'e-mail ni le rôle | ✅ |

## Épopée 2 : Cours et catalogue

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-CRS-1 | En tant que visiteur, je veux parcourir le catalogue | cartes des cours publiés ; filtres **niveau** et **matière** ; recherche par titre ; état vide utile | ⚠️ (pas de filtres ni de recherche) |
| MVP-CRS-2 | En tant que visiteur, je veux voir la fiche d'un cours | description, enseignant, liste des chapitres, bouton « S'inscrire » | ✅ |
| MVP-CRS-3 | En tant qu'enseignant, je veux créer et modifier un cours | code, titre, description, niveau, matière ; brouillon par défaut | ⚠️ (niveau, matière) |
| MVP-CRS-4 | En tant qu'enseignant, je veux publier ou dépublier mon cours | un brouillon est invisible des autres (404) ; un autre enseignant reçoit 403 | ✅ |
| MVP-CRS-5 | En tant qu'enseignant, je veux gérer les chapitres | ajouter, renommer, ordonner ; prérequis sans boucle | ⚠️ (vérifier l'ordre) |

## Épopée 3 : Leçons

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-LES-1 | En tant qu'étudiant inscrit, je veux lire la leçon d'un chapitre | sections, formules, exemple résolu ; fil d'Ariane Cours › Chapitre ; boutons « Quiz » et « Chapitre suivant » | ⚠️ (fil d'Ariane) |
| MVP-LES-2 | En tant qu'enseignant, je veux écrire la leçon | éditeur de sections ; aperçu ; validation | ✅ |
| MVP-LES-3 | En tant qu'enseignant, je veux ajouter une vidéo à une leçon | lien YouTube validé, lecteur intégré, titre accessible | ❌ |

## Épopée 4 : Inscription et progression

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-PRG-1 | En tant qu'étudiant, je veux m'inscrire à un cours | 201 ; 409 si déjà inscrit ; impossible sur un brouillon | ✅ |
| MVP-PRG-2 | En tant qu'étudiant, je veux voir « Mes cours » | liste des cours suivis avec leur progression en % et « Reprendre » | ❌ |
| MVP-PRG-3 | En tant qu'étudiant, je veux que la lecture d'une leçon compte | leçon marquée lue (bouton ou lecture jusqu'à la fin) ; idempotent | ❌ |
| MVP-PRG-4 | En tant qu'étudiant, je veux voir ma progression dans un cours | % calculé par `shared/progress-rules.js` ; détail : leçons lues, chapitres maîtrisés, meilleur examen | ❌ |
| MVP-PRG-5 | En tant qu'étudiant, je veux un tableau de bord | 3 chiffres clés (progression, chapitres maîtrisés, quiz de la semaine), maîtrise par chapitre (les plus faibles d'abord), prochaine action | ⚠️ |

## Épopée 5 : Quiz

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-QUZ-1 | En tant qu'étudiant, je veux répondre au quiz d'un chapitre | une question par écran, barre d'avancement ; correction faite **par le serveur** ; explication | ✅ |
| MVP-QUZ-2 | En tant qu'étudiant, je veux un écran de résultat | score, maîtrise avant → après, liste juste / faux, « Revoir la leçon » et « Quiz suivant » | ❌ |
| MVP-QUZ-3 | En tant qu'enseignant, je veux créer et modifier les questions | les 5 types ; validation partagée ; visible tout de suite dans le quiz | ✅ |

## Épopée 6 : Examens

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-EXM-1 | En tant qu'étudiant, je veux passer un examen blanc | chronomètre, alertes à 10 et 1 min, brouillon repris après rechargement, envoi automatique à la fin | ✅ |
| MVP-EXM-2 | En tant qu'étudiant, je veux ma note et le corrigé | note /20 avec mention, points par partie, corrigé de chaque item ; historique des tentatives | ⚠️ (historique) |
| MVP-EXM-3 | En tant qu'enseignant, je veux voir les notes d'examen de mes étudiants | tableau étudiant × tentative, moyenne | ❌ |

## Épopée 7 : Espace enseignant

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-TCH-1 | En tant qu'enseignant, je veux la liste des inscrits d'un cours | nom, date d'inscription, progression, dernière activité, meilleure note | ❌ |
| MVP-TCH-2 | En tant qu'enseignant, je veux voir les chapitres où la classe bloque | carte de chaleur étudiants × chapitres, chapitre bloquant | ✅ |

## Épopée 8 : Qualité et mise en ligne (en continu)

| ID | Histoire | Critères d'acceptation | État |
|---|---|---|---|
| MVP-QLT-1 | Règle des 3 clics | chaque tâche clé de l'objectif 2 §3 atteinte en ≤ 3 clics après connexion (tableau vérifié) | ⚠️ |
| MVP-QLT-2 | Responsive et accessible | 0 erreur axe, 360 / 768 / 1280 px, sans débordement horizontal (bugs actuels du sélecteur de cours : 60 px de trop à 360 px, et il affiche le premier cours au lieu du cours choisi) | ⚠️ |
| MVP-QLT-3 | Performance | Lighthouse ≥ 90 dans les 4 catégories sur les pages publiques | ✅ |
| MVP-QLT-4 | Parcours e2e | le scénario de démo (`01` §1.5) automatisé dans Chrome, Edge, Firefox | ⚠️ |
| MVP-QLT-5 | Mise en production | à la porte de validation : fhemt.me publié avec l'adresse de l'API de production, base `fhemt` remplie par le seed | ❌ |
| MVP-QLT-6 | Documentation | README court (lancer, comptes de démo, architecture), `docs/api.md` à jour | ⚠️ |

## Plan des sprints (proposition)

| Sprint | Contenu | Démo de fin de sprint |
|---|---|---|
| 0 | Épopée 0, dans cet ordre : FND-6 (tableau) → FND-7 (fin du mode démo, ce qui retire 944 lignes à renommer) → FND-1 (renommage) → FND-2 (Mongo) → FND-3 (structure) → FND-4 (seed) → FND-5 → FND-8 | la préproduction en ligne lit et écrit dans MongoDB ; plus de `concept` ni de `DemoApi` dans le code ; le module `users` est migré |
| 1 | AUTH-2 à 4, CRS-1, CRS-3, CRS-5 + migration `auth`, `courses`, `chapters` | catalogue filtrable, pages 401 / 403, rôle changé par l'admin |
| 2 | LES-1, LES-3, PRG-2 à 5 + migration `lessons`, `enrollments`, `progress` | une leçon lue fait monter la progression de « Mes cours » |
| 3 | QUZ-2, EXM-2, EXM-3, TCH-1 + migration `quizzes`, `exams` ; QLT-1 à 6 | **scénario de démo du MVP, en ligne** → porte de validation |

Les histoires ✅ ne sont pas refaites : elles sont **vérifiées** contre leurs critères et
déplacées dans leur module pendant le sprint du domaine.
