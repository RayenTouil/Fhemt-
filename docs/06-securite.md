# 06 · La sécurité

## 1. Les en-têtes HTTP (helmet)

`helmet` ajoute des en-têtes qui disent au navigateur comment se protéger.
Réglages dans `backend/src/app.js` (`SECURITY_HEADERS`) :

| En-tête | Valeur | Ce qu'il empêche |
|---|---|---|
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'` | une réponse de l'API ouverte dans un onglet ne peut rien charger ni exécuter, ni être mise dans un cadre |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | le navigateur n'utilise plus que HTTPS pendant un an |
| `X-Content-Type-Options` | `nosniff` | le navigateur ne « devine » pas le type d'un fichier |
| `X-Frame-Options` | `DENY` | l'API ne s'affiche jamais dans un cadre (anti-clickjacking) |
| `Referrer-Policy` | `no-referrer` | l'adresse de la page n'est pas transmise aux autres sites |
| `Cross-Origin-Resource-Policy` | `same-site` | seules fhemt.me et api.fhemt.me partagent les réponses |

L'API n'annonce pas sa technologie (`x-powered-by` désactivé) et refuse un corps JSON de plus de 50 ko.

## 2. La CSP du site (frontend)

Le site a sa propre CSP, dans une balise `<meta>` de `index.html`.
Elle est calculée à la publication (`security.autoCsp` d'Angular + `frontend/scripts/csp.mjs`) :
seuls les scripts du site, identifiés par leur empreinte, peuvent s'exécuter.
Limite connue : une CSP en balise `<meta>` ignore `frame-ancestors`.

## 3. CORS

CORS dit au navigateur **quels sites** ont le droit d'appeler l'API.
En production, seule l'adresse de `CORS_ORIGINS` (ou à défaut `APP_URL`) est autorisée : `https://fhemt.me`.
Jamais `*` en production. En développement, toute origine est permise.

## 4. Les mots de passe

- **Empreinte scrypt** (`security/PasswordHasher.js`) : un sel aléatoire par compte, puis `scrypt`.
  On stocke `scrypt:sel:empreinte`, jamais le mot de passe.
  scrypt est volontairement lent : deviner un mot de passe coûte cher.
- **Comparaison en temps constant** (`timingSafeEqual`) : la durée ne révèle rien.
- **Même réponse** pour « compte inconnu » et « mauvais mot de passe ».
- **Limite de tentatives** : 10 connexions par (adresse IP, e-mail) et par 15 minutes ; au-delà, `429`.

## 5. Les sessions

- Jeton signé en **HMAC-SHA256** avec `FHEMT_TOKEN_SECRET` (32 caractères minimum), valable 12 h.
- Sans ce secret en production, l'API refuse de démarrer.
- Le rôle est relu dans la base à chaque requête.
- Changer son mot de passe déconnecte toutes les anciennes sessions.

## 6. Mot de passe oublié

Lien à usage unique, valable 30 minutes ; seule l'empreinte SHA-256 du jeton est stockée ;
réponse identique que le compte existe ou non ; 10 demandes par IP et 3 par e-mail, par 15 minutes.

## 7. Les droits d'accès

- `requireUser` : il faut être connecté (sinon `401`).
- `requireRole` : il faut le bon rôle (sinon `403`).
- `CourseAccessPolicy` : voir, étudier ou modifier **ce** cours.
- Une ressource qu'on n'a pas le droit de voir répond `404`, comme si elle n'existait pas.
- Le quiz est envoyé **sans les réponses** ; la correction se fait sur le serveur.

## 8. Les secrets

- Aucun secret dans git. Les clés vivent dans `backend/.env` (ignoré par git) et dans Render.
- `backend/.env.example` liste les noms, sans valeur.
- `render.yaml` déclare chaque secret avec `sync: false` : Render le demande, le fichier ne le contient pas.
- Seul `config.js` lit `process.env`.
- L'API n'affiche jamais l'adresse complète de la base ni une clé, même dans ses messages d'erreur.
- Dans la documentation : `<utilisateur>`, `<mot_de_passe>`, `<cluster>`.

## 9. Les limites de débit

| Action | Limite |
|---|---|
| Connexion / inscription | 10 par (IP, e-mail) et par 15 min |
| Mot de passe oublié | 10 par IP et 3 par e-mail, par 15 min ; 10 essais de lien par IP |
| Messagerie | 30 messages par personne et par 10 min |
| IA | 30 demandes par utilisateur et par heure |

Les compteurs vivent dans la mémoire du serveur : ils repartent de zéro à chaque redémarrage.
