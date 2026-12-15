# Glossaire

| Mot | Explication simple |
|---|---|
| **API** | Un programme qui répond à des demandes d'autres programmes. Ici : le backend, qui répond au site en JSON. |
| **Backend / frontend** | Le backend tourne sur un serveur (règles, données). Le frontend tourne dans le navigateur (les pages). |
| **Route** | Une adresse de l'API associée à une action. Ex. `POST /api/auth/login` = se connecter. |
| **Méthode HTTP** | Le verbe d'une requête : `GET` lire, `POST` créer ou envoyer, `PUT` remplacer, `PATCH` modifier un peu, `DELETE` supprimer. |
| **Statut HTTP** | Le code de la réponse : `200` OK, `201` créé, `400` requête invalide, `401` pas connecté, `403` interdit, `404` introuvable, `429` trop de tentatives, `500` erreur du serveur, `503` service indisponible. |
| **JSON** | Un format de texte pour échanger des données : `{ "nom": "Amira" }`. |
| **Express** | La bibliothèque Node.js qui reçoit les requêtes et les envoie à la bonne route. |
| **Middleware** | Une fonction qui s'exécute **avant** la route. Ex. `requireUser` vérifie qu'on est connecté. |
| **Service** | Une classe qui contient les règles du métier (ex. `AuthService`). Elle ne connaît ni Express ni MongoDB. |
| **Contrat** | La liste des méthodes qu'un objet doit offrir, sans dire comment. Ex. `UserRepository.findByEmail`. |
| **Implémentation** | Une façon concrète de respecter un contrat. Ex. la version MongoDB ou la version fichier JSON. |
| **Repository (dépôt)** | Un objet qui lit et écrit un type de données (utilisateurs, cours…). |
| **Injection de dépendances** | On **donne** à un objet ce dont il a besoin, au lieu qu'il le crée. C'est le rôle de `container.js`. |
| **Variable d'environnement** | Un réglage donné au programme de l'extérieur (ex. `MONGODB_URI`). Les secrets passent par là. |
| **MongoDB / collection / document** | Une base de données. Une collection ≈ une table ; un document ≈ une ligne, en JSON. |
| **Index** | Une aide à la recherche dans une collection. Un index **unique** interdit les doublons. |
| **Index TTL** | Un index qui fait supprimer un document à une date donnée (ex. une demande de mot de passe expirée). |
| **Seed** | Les données de départ (cours, chapitres, questions) chargées dans une base vide. |
| **Jeton (token)** | Une preuve de connexion, signée par le serveur, envoyée à chaque requête. |
| **JWT** | Un format de jeton : `en-tête.contenu.signature`. |
| **HMAC** | Une signature calculée avec une clé secrète : sans la clé, impossible de fabriquer un jeton valide. |
| **Empreinte (hash)** | Le résultat d'une fonction à sens unique. On garde l'empreinte d'un mot de passe, jamais le mot de passe. |
| **scrypt** | Une fonction d'empreinte volontairement lente, faite pour les mots de passe. |
| **Sel** | Une valeur aléatoire ajoutée avant l'empreinte : deux mots de passe identiques n'ont pas la même empreinte. |
| **Rate limiting** | Limiter le nombre de tentatives dans un temps donné, contre les attaques par force brute. |
| **CORS** | La règle qui dit au navigateur quels sites ont le droit d'appeler l'API. |
| **CSP** | Content Security Policy : la liste de ce qu'une page a le droit de charger et d'exécuter. |
| **HSTS** | Un en-tête qui oblige le navigateur à utiliser HTTPS. |
| **helmet** | Une bibliothèque Express qui ajoute les en-têtes de sécurité. |
| **NDJSON** | « Newline-delimited JSON » : un objet JSON par ligne. Sert à envoyer une réponse morceau par morceau. |
| **Streaming** | Envoyer la réponse au fur et à mesure, au lieu d'attendre qu'elle soit complète. |
| **LLM** | Grand modèle de langue : le programme d'IA qui écrit les réponses (ici, via Groq). |
| **RAG** | Chercher d'abord des passages dans le cours, puis les donner au modèle pour qu'il réponde à partir d'eux. |
| **BM25** | Une formule de moteur de recherche qui classe les passages selon les mots de la question. |
| **Modèle de secours** | Un second modèle d'IA, utilisé quand le premier a atteint son quota. |
| **Quota / 429** | Le nombre maximal de demandes permis. Au-delà, le fournisseur répond `429 Too Many Requests`. |
| **CI** | Intégration continue : GitHub relance automatiquement les tests à chaque envoi de code. |
| **E2E** | « De bout en bout » : un test qui joue un vrai parcours dans un vrai navigateur. |
| **Render** | L'hébergeur de l'API. |
| **GitHub Pages** | L'hébergeur du site (les fichiers du frontend). |
| **Resend** | Le service qui envoie les e-mails. |
| **Groq** | Le service qui fait tourner le modèle de langue de l'assistant. |
| **Atlas** | Le service qui héberge la base MongoDB. |
