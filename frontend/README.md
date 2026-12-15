# Fhemt ? · frontend (Angular 22)

Le client web de Fhemt ? : 12 pages chargées à la demande, des composants réutilisables, signals et `rxResource`, router avec guards, `HttpClient` avec un intercepteur, formulaires réactifs.
Le produit, les fonctionnalités et l'API sont décrits dans le [README principal](../README.md).

## Commandes

```bash
npm install
npm start          # http://localhost:4200, attend l'API sur http://localhost:3000 (voir ../backend)
npm run build      # compilation de production dans dist/fhemt/browser (appelle l'API de Render)
npm run build:local # même compilation, mais le site appelle l'API locale (Lighthouse, parcours e2e)
npm test           # tests unitaires (Vitest)
npm run lint       # ESLint (TypeScript, Angular, accessibilité des templates)
npm run format     # met le code en forme avec Prettier (format:check vérifie seulement)
npm run serve:dist # sert le site compilé sur http://localhost:4300 (Lighthouse, parcours e2e)
npm run e2e        # parcours complet dans Chrome, Edge et Firefox (une fois : npm i --no-save puppeteer-core)
npm run deploy     # vérifie l'API de production, compile et publie le site sur https://fhemt.me
```

## Où se trouve quoi

| Chemin                                                        | Rôle                                                                                                                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/app/app.routes.ts`                                       | le plan du site : une route par page (lazy loading), guards « connecté » et « enseignant »                                                                         |
| `src/app/app.config.ts`                                       | providers : router (défilement, transitions, préchargement), HttpClient + intercepteur                                                                             |
| `src/app/pages/*`                                             | une page par route : home, about, contact, login, dashboard, path, chapter-map, quiz, teacher, question-editor, not-found                                          |
| `src/app/features/*`                                          | un dossier par domaine (page, composants et services du domaine) : profile ; les autres pages y migrent au fil du MVP                                              |
| `src/app/shared/*`                                            | composants réutilisables : navbar, footer, page-header, mastery-bar, status-badge, mastery-legend, form-field, skeleton, empty-state, error-state                  |
| `src/app/core/api.ts`                                         | `ApiService` : une méthode par route du backend ; `authInterceptor` ajoute le jeton `Authorization: Bearer` et déconnecte si la session expire ; messages d'erreur |
| `src/app/core/validation.ts`                                  | règles des formulaires, identiques à `backend/src/services/validation.js`                                                                                          |
| `src/app/core/forms.ts`                                       | transforme une erreur de formulaire en phrase française                                                                                                            |
| `src/app/core/ui-mode.ts`                                     | préférences d'affichage : habillage fiche, animations réduites                                                                                                     |
| `src/app/core/preloading.ts`                                  | préchargement des pages 2 s après l'arrivée                                                                                                                        |
| `src/app/core/auth.ts`, `guards.ts`, `models.ts`, `levels.ts` | utilisateur connecté, guards, interfaces des données, seuils et libellés                                                                                           |
| `src/styles.css`                                              | le design system : variables (couleurs, espacements, rayons, ombres), composants, animations                                                                       |
| `src/ui-fiche.css`                                            | le second habillage, « fiche de révision »                                                                                                                         |
| `src/environments/`                                           | `apiUrl` en développement (localhost) et en production (API sur Render) ; la configuration `local` garde l'adresse locale                                          |
| `public/`                                                     | favicon (SVG et `.ico`), `og-image.png` (aperçu de partage), `robots.txt`                                                                                          |
| `e2e/parcours.mjs`                                            | le parcours complet dans de vrais navigateurs                                                                                                                      |
| `scripts/`                                                    | `deploy.mjs` (publication sur fhemt.me), `routes.mjs` (les pages du site), `make-images.mjs` (`npm run images`), `serve-dist.mjs` (serveur local du site compilé)  |

## Adresse de l'API

Le site parle toujours à la vraie API Express : `http://localhost:3000/api` en développement et avec
`npm run build:local`, l'API hébergée sur Render en production (`src/environments/environment.prod.ts`, voir
`../render.yaml`). L'ancien mode démo, qui refaisait l'API dans le navigateur, a été retiré
([décision D4](../docs/conception/03-architecture-et-choix.md)).

## Publier sur fhemt.me

```bash
npm run deploy
```

Le script vérifie d'abord que l'API de production répond (sinon il s'arrête, sauf avec `--dry-run`), puis compile le site, le copie dans le dépôt `RayenTouil.github.io` (celui que GitHub Pages sert sur
fhemt.me), puis fait un commit et un push. GitHub Pages ne connaît pas les routes Angular : le script écrit donc
une page par route sans paramètre de `scripts/routes.mjs` (`about.html`, `teacher/questions.html`…), chacune avec
son titre, sa description, son adresse canonique et ses balises de partage ; GitHub Pages sert `/about` avec
`about.html` et répond 200. Les routes avec paramètre (`/quiz/…`, `/courses/…`) sont servies par `404.html`, une
copie d'`index.html` (non indexée). Le script génère aussi `sitemap.xml` (pages publiques), ajoute `CNAME` et
`.nojekyll`, et s'arrête sans rien publier si une route n'a pas son fichier.

`npm run deploy -- --dry-run` prépare le même site dans `dist/site` sans rien publier.
`npm run images` refait `public/og-image.png` et `public/favicon.ico` à partir des SVG (avec Chrome ou Edge).
