# `src/modules/` : un dossier par domaine

Chaque dossier correspond à un bloc du modèle UML et à une fonctionnalité du sitemap
(voir `docs/conception/02-uml.md` et `03-architecture-et-choix.md` §3.2). Pour comprendre un
domaine, on ouvre **un seul dossier**.

| Fichier | Rôle | Dépend de |
|---|---|---|
| `x.routes.js` | lit la requête HTTP, appelle le service, renvoie le code HTTP | le service |
| `x.service.js` (ou `cas.service.js`) | le cas d'utilisation et les droits d'accès | le contrat, `shared/` |
| `x.repository.js` | le **contrat** : la liste des méthodes d'accès aux données (classe abstraite) | — |
| `x.json.js` | implémentation dans le fichier JSON (tests, essai sans installation) | `repositories/json/` |
| `x.mongo.js` | le schéma MongoDB et son implémentation | `mongoose`, `repositories/mongo/` |

Domaines migrés : **users**. Les autres sont encore rangés par couche (`routes/`, `services/`,
`repositories/`) et rejoignent `modules/` pendant le sprint de leur domaine
(`docs/conception/04-backlog-mvp.md`). En attendant, `repositories/contracts.js` ré-exporte les
contrats déjà migrés : le reste du code n'a pas besoin de savoir où ils vivent.
