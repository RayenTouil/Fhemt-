# 01 · Vue d'ensemble

## Le problème

Avant un examen, un étudiant se demande : « par où commencer ? ».
Une note de 12/20 ne répond pas. Deux étudiants à 12/20 peuvent avoir des lacunes opposées.

## La réponse de Fhemt ?

Fhemt ? mesure la **maîtrise de chaque chapitre**, de 0 à 100 %.
Il en déduit la prochaine chose à réviser, et dit pourquoi.

## Pour qui ?

| Rôle | Ce qu'il fait |
|---|---|
| **Étudiant** | s'inscrit à un cours, lit les leçons, fait des quiz et des examens blancs, suit son parcours, pose des questions à l'assistant, écrit à son enseignant |
| **Enseignant** | crée ses cours, chapitres, leçons et questions ; voit la carte de chaleur de sa classe ; répond aux messages |
| **Administrateur** | a les droits de l'enseignant sur tous les cours |

Un nouveau compte est toujours un compte **étudiant**.
Les comptes enseignant et administrateur sont créés par `npm run db:seed` (voir [03 · Backend](03-backend.md)).

## Les fonctionnalités

| Fonctionnalité | En une phrase |
|---|---|
| Catalogue de cours | 10 cours, chacun avec ses chapitres et leurs prérequis |
| Leçons | un texte par chapitre : introduction, sections, formules, exemple résolu |
| Quiz | 5 types de questions (choix unique, choix multiples, valeur numérique, remise en ordre, question en plusieurs parties), avec indices |
| Maîtrise | un niveau de 0 à 100 % par chapitre ; maîtrisé à partir de 70 % |
| Parcours | la liste des prochaines étapes ; un prérequis faible passe toujours en premier |
| Carte des concepts | les chapitres en graphe, colorés selon ta maîtrise |
| Examens blancs | des sujets minutés, corrigés automatiquement, avec une mention |
| Assistant IA | répond à partir du cours, cite ses sources, ne donne pas la réponse pendant un quiz |
| Messagerie | des conversations étudiant ↔ enseignant, avec le nombre de non-lus |
| Contact | un formulaire qui envoie un e-mail à l'équipe |
| Mot de passe oublié | un lien valable 30 minutes, envoyé par e-mail |
| Carte de chaleur | pour l'enseignant : le chapitre où sa classe bloque |
| Deux habillages | **Sidi Bou Saïd** (par défaut) et **fiche de révision** |

## Les cours

| Domaine | Cours |
|---|---|
| Transmission | Communications numériques · Transmission numérique · Propagation multitrajets et diversité · Composants et systèmes de communications optiques |
| Réseaux | Réseaux et protocoles · Réseaux cellulaires : fondements et architectures |
| Autres matières | Ingénierie des données · Inférence statistique · Finance d'entreprise · Culture entrepreneuriale |

## L'équipe

Projet Sup'Com de **Rayen Touil** et **Wajdi Zentani**, encadré par **Dr. Maroua Nouioua**.
