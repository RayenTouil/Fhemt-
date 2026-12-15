# 07 · Les tests

Un **test automatique** est un petit programme qui vérifie que le code fait ce qu'on attend.
On les relance après chaque changement : si quelque chose casse, on le sait tout de suite.

## Lancer les tests

```bash
cd backend
npm test                          # 196 tests, environ 3 secondes

cd ../frontend
npm run build                     # la compilation de production
npm run lint                      # la vérification du code (ESLint)
npx prettier --check .            # la mise en forme
npx ng test --watch=false         # 61 tests (Vitest)
```

Chiffres relevés le 15 décembre 2026 : **196 tests backend** (35 suites) et **61 tests frontend** (13 fichiers), tous verts.

## Le backend (`node --test`)

Les tests utilisent un fichier JSON temporaire, de faux e-mails (`InMemoryEmailSender`)
et une fausse IA (`FakeLlmClient`) : aucun accès à Internet, aucune clé.

| Fichier `backend/test/` | Ce qu'il vérifie |
|---|---|
| `api.test.js` | l'API de bout en bout : comptes, cours, quiz, maîtrise, parcours, droits, erreurs (49 tests) |
| `assistant.test.js` | l'assistant : fils, mémoire, droits, streaming NDJSON, notes (32 tests) |
| `ai-grounding.test.js` | la recherche dans le cours (BM25) et les sources (19 tests) |
| `contracts/repositories.js` | **une seule suite** de tests pour les contrats de stockage, lancée sur JSON et sur MongoDB |
| `repositories-json.test.js` / `repositories-mongo.test.js` | lancent cette suite sur chaque implémentation |
| `rules.test.js` | les règles de maîtrise et de parcours (`shared/learning-rules.js`) |
| `inbox.test.js` | la messagerie : qui peut écrire, non-lus, 404 pour un non-participant |
| `password-reset.test.js` | lien unique, expiration, déconnexion des anciennes sessions |
| `exams.test.js` | correction des examens blancs |
| `llm.test.js` | le client Groq : modèle de secours, 429 → `AiBusyError` |
| `email.test.js` | l'envoi d'e-mails et le contrat `EmailSender` |
| `security.test.js` | empreintes de mot de passe, jetons signés |
| `validation.test.js` | la validation des formulaires (`shared/validation.js`) |
| `database.test.js` | ouverture et migration du fichier JSON |
| `content.test.js`, `seed-sync.test.js` | les packs de cours sont valides et à jour dans les seeds |

**Les tests MongoDB** demandent un vrai serveur MongoDB de test (`MONGODB_TEST_URI`).
Sans cette variable, ils sont sautés. Dans la CI, ils tournent sur un MongoDB 8 jetable.
Ils refusent de s'exécuter si l'adresse pointe vers Atlas.

## Le frontend (Vitest)

| Fichier | Ce qu'il vérifie |
|---|---|
| `core/ui-mode.spec.ts` | habillages : stockage vide → Sidi Bou Saïd ; fiche ; animations réduites |
| `core/validation.spec.ts` | les messages d'erreur des formulaires |
| `core/levels.spec.ts` | les niveaux de maîtrise |
| `core/assistant.spec.ts`, `core/assistant-stream.spec.ts` | l'assistant et la lecture du flux NDJSON |
| `core/server-wake.spec.ts` | le message « le serveur se réveille » après 4 s |
| `core/demo-api.spec.ts` | le mode démo (sans serveur) |
| `pages/messages/messages.spec.ts` | la messagerie |
| `pages/concept-map/concept-graph.spec.ts` | la carte des concepts, au clavier |
| `shared/navbar/navbar.spec.ts`, `shared/shared.spec.ts` | les composants partagés |
| `app.spec.ts`, `site-pages.spec.ts` | le démarrage et les pages du site |

## Le parcours de bout en bout (e2e)

`frontend/e2e/parcours.mjs` joue un parcours complet dans de vrais navigateurs (Chrome, Edge, Firefox),
à 360 et 1280 px : accueil → connexion → tableau de bord → quiz → profil → déconnexion
→ connexion enseignant → carte de chaleur → création d'une question.

```bash
cd frontend
npm i --no-save puppeteer-core    # une seule fois
npm run build:demo
npm run serve:dist                # dans un autre terminal
npm run e2e
```

## L'intégration continue (CI)

À chaque envoi sur GitHub, `.github/workflows/ci.yml` lance :

- **Frontend** : `npm ci`, lint, mise en forme, build, tests ;
- **Backend** : `npm ci`, `npm test` avec MongoDB 8, puis l'API démarre et répond,
  d'abord sur le fichier JSON, ensuite sur MongoDB (`scripts/smoke.sh`).

## Évaluer l'assistant avec le vrai modèle

`npm run eval:ai` (dans `backend/`, avec `GROQ_API_KEY`) joue 12 scénarios trois fois et note les réponses.
Résultat du 15 décembre 2026 : 25/26 pour `openai/gpt-oss-120b`, 21/26 pour `qwen/qwen3.8-27b`.
Détails : [annexes/AGENT.md § 13](annexes/AGENT.md).
