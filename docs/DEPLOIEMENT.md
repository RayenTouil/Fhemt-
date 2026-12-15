# Mise en ligne de Fhemt ?

> Ce guide sera complété pas à pas (Atlas, Resend, Groq, Render, GitHub Pages) à l'étape 9.

## Sécurité : ce qui est en place, et ses limites

### L'API (api.fhemt.me, sur Render)

`backend/src/app.js` envoie, avec [`helmet`](https://helmetjs.github.io/), ces en-têtes sur
chaque réponse :

| En-tête | Valeur | Pourquoi |
|---|---|---|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | le navigateur n'utilise plus que HTTPS pendant un an |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'` | une réponse JSON ouverte dans un onglet ne peut rien charger ni être mise dans un cadre |
| `X-Content-Type-Options` | `nosniff` | le navigateur ne devine pas le type d'un fichier |
| `X-Frame-Options` | `DENY` | jamais dans un cadre (anciens navigateurs) |
| `Referrer-Policy` | `no-referrer` | aucune adresse de page n'est transmise |

**CORS** : seul `CORS_ORIGINS` (`https://fhemt.me` dans `render.yaml`) peut lire les réponses
depuis un navigateur. En production, sans `CORS_ORIGINS`, c'est `APP_URL` : jamais `*`.

### Le site (fhemt.me, sur GitHub Pages)

GitHub Pages ne permet pas de choisir les en-têtes HTTP. La politique de sécurité du contenu
(CSP) est donc une balise `<meta http-equiv="Content-Security-Policy">` dans `index.html` :

1. Angular (`security.autoCsp` dans `angular.json`) calcule l'empreinte (sha256) de chaque
   script inline ;
2. `frontend/scripts/csp.mjs` (lancé par `npm run build`) complète cette balise : le site ne
   charge que ses propres fichiers, ne parle qu'à `https://api.fhemt.me` et ne télécharge que les
   polices Google du mode fiche. Il vérifie aussi que chaque script inline a son empreinte.

Limites d'une CSP en balise `<meta>` et de GitHub Pages :

- **`frame-ancestors` est ignoré dans une balise `<meta>`** : on ne peut pas interdire, depuis le
  site, qu'une autre page l'affiche dans un cadre. (L'API, elle, l'interdit par en-tête.)
- **Pas de HSTS sur GitHub Pages** : impossible d'envoyer `Strict-Transport-Security`. Ce qui le
  remplace : la case **« Enforce HTTPS »**, à cocher dans le dépôt `RayenTouil.github.io`,
  *Settings → Pages* ; toute visite en `http://` est alors redirigée vers `https://`.
