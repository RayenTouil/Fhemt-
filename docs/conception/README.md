# Conception de Fhemt ? : méthode, phases et décisions

Ce dossier est la **référence de conception** du projet. Le code suit ce dossier, et non
l'inverse : une fonctionnalité est d'abord décrite ici (histoire utilisateur, UML), puis
codée, puis validée. `docs/ARCHITECTURE.md` décrit l'état du code existant (rétro-documenté) ;
il sera remplacé, module par module, par les diagrammes de ce dossier.

| Fichier | Contenu |
|---|---|
| [01-vision-et-phases.md](01-vision-et-phases.md) | Ce que demandent les 4 objectifs, l'inspiration (TakiAcademy), le périmètre MVP / V2 / V3, l'écart avec le code actuel |
| [02-uml.md](02-uml.md) | Acteurs et cas d'utilisation, modèle du domaine par phase, couches, déploiement, séquences clés |
| [03-architecture-et-choix.md](03-architecture-et-choix.md) | Choix techniques justifiés (ADR), structure cible du dépôt, conventions |
| [04-backlog-mvp.md](04-backlog-mvp.md) | Histoires utilisateur du MVP, critères d'acceptation, état actuel, plan des sprints |

## La méthode (agile, une phase à la fois)

```mermaid
flowchart LR
  A["1. Concevoir<br/>histoires + UML<br/>(ce dossier)"] --> B["2. Valider la conception<br/>Rayen + Wajdi"]
  B --> C["3. Implémenter<br/>une branche par histoire"]
  C --> D["4. Vérifier<br/>tests, CI, revue"]
  D --> E{"Toutes les histoires<br/>de la phase « Terminées » ?"}
  E -- non --> C
  E -- oui --> F["5. Démo de fin de phase<br/>= porte de validation"]
  F --> G["Phase suivante"]
```

**Règle d'or :** on ne commence la phase suivante que lorsque la démo de fin de phase est
validée par les deux membres. Les phases suivantes ne sont détaillées (histoires, UML fin)
qu'au moment de les commencer : on évite de concevoir ce qui changera.

### Définition de « Terminé » (pour chaque histoire)

1. Les critères d'acceptation de l'histoire sont vérifiés.
2. Le code est dans le bon module (voir la structure cible) et respecte les conventions.
3. Des tests couvrent la règle métier (backend) et le composant ou la page (frontend).
4. La CI passe : ESLint, Prettier, compilation, tests backend et frontend.
5. La page fonctionne à 360, 768 et 1280 px, sans erreur d'accessibilité (axe).
6. Le diagramme UML concerné est à jour.
7. La branche est relue par l'autre membre, puis fusionnée dans `main` (« Fusion de … »).

### Organisation du travail

- **Tableau :** GitHub Projects, colonnes *À faire → En cours → En revue → Terminé*. Une carte = une histoire (`MVP-AUTH-1`…).
- **Branches :** `feat/<id>-<sujet>` (ex. `feat/mvp-auth-3-pages-401-403`), `fix/…`, `docs/…`. Jamais de travail directement sur `main`.
- **Commits :** clairs et au présent, préfixés (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`), en français.
- **Sprints :** une semaine. Début : on choisit les histoires. Fin : démo et rétrospective courte (ce qui a marché, ce qu'on change).
- **Répartition :** chaque histoire a un responsable ; l'autre fait la revue. On alterne frontend et backend pour que chacun connaisse tout le projet (conseil de l'objectif 1 : « répartissez les rôles »).
