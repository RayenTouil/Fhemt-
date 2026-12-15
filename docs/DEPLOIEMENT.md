# Mise en ligne de Fhemt ?

Ce guide met Fhemt ? en ligne de zéro, dans l'ordre. Il faut environ une heure.

```text
navigateur ──► fhemt.me (GitHub Pages : le site Angular, fichiers statiques)
     │
     └──────► api.fhemt.me (Render, Francfort : l'API Express)
                  ├──► MongoDB Atlas (Paris) : les données
                  ├──► Resend : les e-mails (contact, mot de passe oublié)
                  └──► Groq : le modèle de langue de l'assistant
```

**Règle d'or : aucun secret dans git.** Les mots de passe, la chaîne de connexion et les clés
vont dans `backend/.env` (ignoré par git) sur ton ordinateur, et dans l'onglet *Environment* de
Render en ligne. Dans ce guide, `<utilisateur>`, `<mot_de_passe>` et `<cluster>` sont des
marqueurs : remplace-les par tes valeurs, **jamais dans un fichier du dépôt**.

Prérequis : Node.js 20 ou plus, le dépôt cloné, `npm install` dans `backend/` et `frontend/`.

## Sommaire

1. [MongoDB Atlas : la base de données](#1-mongodb-atlas--la-base-de-données)
2. [Resend : les e-mails](#2-resend--les-e-mails)
3. [Groq : l'assistant IA](#3-groq--lassistant-ia)
4. [Remplir la base (une seule fois)](#4-remplir-la-base-une-seule-fois)
5. [Render : l'API en ligne](#5-render--lapi-en-ligne)
6. [GitHub Pages : le site](#6-github-pages--le-site)
7. [Vérifications finales](#7-vérifications-finales)
8. [Limites des offres gratuites](#8-limites-des-offres-gratuites)
9. [Sécurité : ce qui est en place, et ses limites](#9-sécurité--ce-qui-est-en-place-et-ses-limites)

## 1. MongoDB Atlas : la base de données

1. Crée un compte sur [cloud.mongodb.com](https://cloud.mongodb.com), puis un cluster gratuit
   **M0** chez AWS, région **Paris (eu-west-3)**.
2. **Un utilisateur pour l'application** : *Database Access → Add New Database User*.
   - Méthode : mot de passe ; nom par exemple `fhemt-app` ; mot de passe généré par Atlas
     (bouton *Autogenerate*), copié aussitôt dans ton gestionnaire de mots de passe.
   - Rôle : *Specific privileges* → `readWrite` sur la base **`fhemt`** seulement (pas
     `atlasAdmin`, pas « toutes les bases ») ; *Restrict access* → ton cluster.
3. **Liste d'accès** : *Network Access → Add IP Address → Allow access from anywhere*
   (`0.0.0.0/0`). C'est nécessaire : Render n'a pas d'adresse IP fixe sur l'offre gratuite. La
   protection vient du mot de passe de l'utilisateur, long et unique.
4. **Supprime les bases d'exemple** si tu les as chargées : *Browse Collections*, survole
   chaque base `sample_*` (`sample_mflix`, `sample_airbnb`…) → icône corbeille. Elles prennent la
   place des 512 Mo gratuits.
5. **La chaîne de connexion** : *Connect → Drivers → Node.js*. Elle a cette forme :

   ```text
   mongodb+srv://<utilisateur>:<mot_de_passe>@<cluster>.mongodb.net/fhemt?retryWrites=true&w=majority&appName=Rayen
   ```

   Si le mot de passe contient `@`, `:`, `/` ou `%`, encode-le (par exemple `@` devient `%40`).
6. Dans `backend/.env` (copie de `backend/.env.example`) :

   ```dotenv
   MONGODB_URI=mongodb+srv://<utilisateur>:<mot_de_passe>@<cluster>.mongodb.net/fhemt?retryWrites=true&w=majority&appName=Rayen
   MONGODB_DB=fhemt
   ```

7. Vérifie : `npm run db:check` dans `backend/`. Il affiche le nom de la base et le nombre de
   documents, jamais la chaîne de connexion.

> Avec `MONGODB_URI` dans `.env`, `npm run dev` travaille sur la **vraie** base. Pour développer
> hors ligne, mets un `#` devant la ligne : l'API reprend le fichier `backend/data/db.json`.

## 2. Resend : les e-mails

Resend envoie le message du formulaire de contact à l'équipe et le lien « mot de passe oublié ».

1. Crée un compte sur [resend.com](https://resend.com).
2. **Vérifie le domaine** : *Domains → Add Domain* → `fhemt.me`, région *Ireland (eu-west-1)*.
   Resend affiche des enregistrements DNS (un `TXT` pour SPF, un `TXT` `resend._domainkey` pour
   DKIM, un `MX` pour `send`).
3. Dans **Namecheap** : *Domain List → fhemt.me → Manage → Advanced DNS → Add New Record*, et
   recopie chaque enregistrement (type, hôte, valeur). Pour l'hôte, Namecheap ajoute lui-même
   `.fhemt.me` : écris `send`, pas `send.fhemt.me`. Ne touche pas aux enregistrements de GitHub
   Pages (`A` et `CNAME www`).
4. Retour dans Resend : *Verify DNS Records*. La vérification prend de quelques minutes à
   quelques heures ; le domaine doit passer à **Verified**.
5. *API Keys → Create API Key* : permission **Sending access**, domaine `fhemt.me`. Copie la clé
   (elle commence par `re_`, elle n'est affichée qu'une fois).
6. Ces valeurs iront dans Render (étape 5), et dans `backend/.env` si tu veux tester en local :

   | Variable | Valeur |
   |---|---|
   | `RESEND_API_KEY` | la clé `re_…` |
   | `MAIL_FROM` | `Fhemt ? <noreply@fhemt.me>` |
   | `CONTACT_TO` | la boîte de l'équipe qui reçoit les messages du formulaire |

Sans `RESEND_API_KEY`, aucun e-mail ne part : l'API les écrit dans son terminal (pratique en
développement pour lire le lien « mot de passe oublié »).

## 3. Groq : l'assistant IA

1. Crée un compte sur [console.groq.com](https://console.groq.com).
2. *API Keys → Create API Key*. Copie la clé (elle commence par `gsk_`).
3. Dans `backend/.env` : `GROQ_API_KEY=` suivi de la clé. Elle ira aussi dans Render.
4. Vérifie la qualité des réponses : `npm run eval:ai` dans `backend/` (scénarios et résultats :
   [`docs/annexes/AGENT.md`](annexes/AGENT.md)). L'évaluation travaille sur une copie temporaire des données,
   jamais sur Atlas.

Les modèles par défaut sont dans `backend/src/config.js` ; `GROQ_MODEL` et
`GROQ_FALLBACK_MODEL` les remplacent. Groq retire parfois des modèles : la liste à jour est sur
[console.groq.com/docs/models](https://console.groq.com/docs/models).

## 4. Remplir la base (une seule fois)

1. Dans `backend/.env`, ajoute les deux comptes de départ (8 caractères minimum, mots de passe
   neufs, gardés dans ton gestionnaire de mots de passe) :

   ```dotenv
   SEED_ADMIN_EMAIL=<adresse de l'administrateur>
   SEED_ADMIN_PASSWORD=<mot_de_passe>
   SEED_TEACHER_EMAIL=<adresse de l'enseignant>
   SEED_TEACHER_PASSWORD=<mot_de_passe>
   ```

2. Dans `backend/` : `npm run db:seed`. Il importe les 10 cours (chapitres, leçons, exercices,
   examens), crée les index et les deux comptes. **Aucun compte de démonstration** n'est créé en
   ligne : leurs mots de passe sont publics. Le relancer n'ajoute que ce qui manque et ne change
   jamais un compte existant.
3. Vérifie dans Atlas : *Browse Collections → fhemt*. Tu dois voir `courses`, `concepts`,
   `lessons`, `questions`, `exams`, `users` (2 documents)…

## 5. Render : l'API en ligne

1. Crée un compte sur [render.com](https://render.com) avec GitHub, et autorise l'accès au dépôt
   `RayenTouil/Fhemt-`.
2. *New → Blueprint* → choisis le dépôt. Render lit `render.yaml` : un service web `fhemt-api`,
   offre gratuite, région **Frankfurt**, `NODE_ENV=production`, `MONGODB_DB=fhemt`,
   `CORS_ORIGINS` et `APP_URL` à `https://fhemt.me`, et `FHEMT_TOKEN_SECRET` généré au hasard.
3. Render demande les variables **secrètes** (`sync: false`) : colle `MONGODB_URI`,
   `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO`, `GROQ_API_KEY`, et les quatre `SEED_*` de
   l'étape 4. *Apply*. Plus tard, elles se changent dans *fhemt-api → Environment*.
4. Le premier déploiement prend quelques minutes. Dans *Logs*, tu dois lire
   `IA : groq (…)` et l'adresse de l'API. Teste `https://fhemt-api.onrender.com/api/health`.
5. **Le domaine `api.fhemt.me`** :
   - Render : *fhemt-api → Settings → Custom Domains → Add* → `api.fhemt.me` ;
   - Namecheap : *Advanced DNS → Add New Record* → type **CNAME**, hôte `api`, valeur
     `fhemt-api.onrender.com` (l'adresse que Render affiche), TTL *Automatic* ;
   - Render : *Verify*. Il crée lui-même le certificat HTTPS (quelques minutes).
6. Teste `https://api.fhemt.me/api/health` : la réponse contient `"ok": true`.
7. **Le réveil** : l'offre gratuite endort l'API après 15 minutes sans visite. Le workflow
   [`keep-awake.yml`](../.github/workflows/keep-awake.yml) l'appelle toutes les 14 minutes ;
   vérifie dans l'onglet *Actions* du dépôt qu'il passe au vert (bouton *Run workflow* pour le
   lancer à la main). Si l'API dort quand même, le site affiche « Le serveur se réveille, cela
   peut prendre jusqu'à une minute… ».

## 6. GitHub Pages : le site

Le site est servi par GitHub Pages depuis le dépôt `RayenTouil/RayenTouil.github.io`, sur le
domaine `fhemt.me` acheté chez Namecheap (enregistrements `A` vers GitHub, `CNAME www`).

1. Le build de production parle à `https://api.fhemt.me/api`
   (`frontend/src/environments/environment.prod.ts`) et ne contient ni le mode démo ni
   `demo/*.json`.
2. Dans `frontend/` : `npm run deploy`. Il compile le site (avec la CSP), écrit une page par
   route, `404.html`, `sitemap.xml` et `CNAME`, puis pousse sur `RayenTouil.github.io`. GitHub
   Pages met le site à jour en une minute environ. (`npm run deploy -- --dry-run` prépare tout
   dans `frontend/dist/site` sans rien publier.)
3. Dans `RayenTouil.github.io` → *Settings → Pages* : domaine `fhemt.me` et case
   **« Enforce HTTPS »** cochée (voir [§ 9](#9-sécurité--ce-qui-est-en-place-et-ses-limites)).

## 7. Vérifications finales

- [ ] `https://fhemt.me` s'ouvre sans bandeau « Mode démo », et la console du navigateur (F12)
      n'affiche aucune erreur, CSP comprise.
- [ ] Créer un compte, se connecter, répondre à un quiz ; redémarrer le service sur Render
      (*Manual Deploy → Restart service*) : la progression est toujours là (elle est dans Atlas).
- [ ] Le formulaire de contact envoie un e-mail à `CONTACT_TO`.
- [ ] « Mot de passe oublié » : l'e-mail arrive, le lien change le mot de passe, et les autres
      sessions ouvertes sont déconnectées.
- [ ] `/messages` : un étudiant écrit à son enseignant ; le badge des non-lus apparaît dans la
      barre de navigation de l'enseignant.
- [ ] L'assistant répond, mot à mot.
- [ ] `https://fhemt.me/demo/courses.json` répond 404.
- [ ] **Partage** : colle `https://fhemt.me` dans le
      [Post Inspector de LinkedIn](https://www.linkedin.com/post-inspector/). Le titre, la
      description et l'image (`og:image`) doivent s'afficher ; *Inspect* à nouveau après un
      déploiement pour vider le cache de LinkedIn.

## 8. Limites des offres gratuites

| Service | Limite | Ce qu'on voit |
|---|---|---|
| Render | s'endort après 15 min sans visite ; 750 h par mois | « Le serveur se réveille… » jusqu'à une minute ; le workflow de réveil le limite |
| GitHub Actions | un workflow planifié est **désactivé après 60 jours** sans activité dans le dépôt ; l'heure n'est pas garantie | le réveil s'arrête : onglet *Actions* → *Enable workflow* |
| Groq | par modèle : environ 100 requêtes par jour et 8 000 jetons par minute (selon le compte, voir *Settings → Limits*) | au-delà, le modèle de secours prend le relais, puis « L'assistant est très demandé, réessaie dans une minute » |
| MongoDB Atlas M0 | 512 Mo, connexions partagées | largement assez pour le projet |
| Resend | 100 e-mails par jour, 3 000 par mois | au-delà, les e-mails ne partent plus jusqu'au lendemain |

## 9. Sécurité : ce qui est en place, et ses limites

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
