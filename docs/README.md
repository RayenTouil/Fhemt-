# Documentation de Fhemt ?

Fhemt ? (فهمت؟, « as-tu compris ? ») aide un étudiant à savoir quoi réviser.
Le site est en ligne sur **https://fhemt.me**.

## Par où commencer (5 minutes)

| Temps | À lire | Pour comprendre |
|---|---|---|
| 1 min | [01 · Vue d'ensemble](01-vue-ensemble.md) | à quoi sert Fhemt, pour qui |
| 1 min | [02 · Architecture](02-architecture.md) | les 4 blocs et le trajet d'une requête |
| 3 min | [03 · Backend](03-backend.md) | le serveur, fichier par fichier |

![L'architecture du backend, animée](assets/architecture-backend.gif)

## Pour aller plus loin

| Document | Contenu |
|---|---|
| [04 · API](04-api.md) | toutes les routes, avec un exemple chacune |
| [05 · Données](05-donnees.md) | les collections MongoDB et leurs liens |
| [06 · Sécurité](06-securite.md) | en-têtes, CORS, mots de passe, secrets |
| [07 · Tests](07-tests.md) | lancer les tests, ce qu'ils couvrent |
| [Déploiement](DEPLOIEMENT.md) | la mise en ligne pas à pas |
| [Glossaire](glossaire.md) | les mots techniques, expliqués simplement |

## Annexes (documents de conception)

| Document | Contenu |
|---|---|
| [annexes/ARCHITECTURE.md](annexes/ARCHITECTURE.md) | diagrammes UML du backend |
| [annexes/AGENT.md](annexes/AGENT.md) | l'assistant IA en détail : règles, outils, évaluation |
| [annexes/DETAILS.md](annexes/DETAILS.md) | historique du projet, plan du site, performance |

## Les règles de lecture

- Tous les chemins sont relatifs à la racine du dépôt.
- Les valeurs secrètes ne sont jamais écrites : on utilise `<utilisateur>`, `<mot_de_passe>`
  et `<cluster>`.
- Chaque route, champ et chiffre a été vérifié dans le code le 15 décembre 2026.
