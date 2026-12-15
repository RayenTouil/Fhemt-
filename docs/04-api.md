# 04 · L'API, route par route

- Adresse en ligne : `https://api.fhemt.me/api` · en local : `http://localhost:3000/api`.
- Tout est en **JSON**. Les erreurs ont la forme `{ "error": "message" }` (voir [03 · Backend § 8](03-backend.md#8-la-gestion-des-erreurs)).
- **Connexion requise** = envoyer l'en-tête `Authorization: Bearer <jeton>` (reçu à la connexion).
- 44 routes en tout, réparties dans 13 fichiers de `backend/src/routes/`, plus `/api/health` dans `app.js`.

Légende de la colonne « Accès » : **public** · **connecté** · **enseignant** (enseignant ou administrateur) · **éditeur** (l'enseignant du cours ou l'administrateur ; vérifié par `CourseAccessPolicy`).

## Santé

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| GET | `/api/health` | public | — | `200 { ok: true, service: "fhemt-backend", database: "ok", time }` ou `503` si la base ne répond pas |

## Comptes — `routes/auth.js`, `routes/users.js`

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| POST | `/api/auth/register` | public | `{ email, name, password }` | `201 { user, token }` |
| POST | `/api/auth/login` | public | `{ email, password }` | `200 { user, token }` · `401` · `429` |
| POST | `/api/auth/forgot-password` | public | `{ email }` | `200 { ok, message }` (toujours le même) |
| POST | `/api/auth/reset-password` | public | `{ token, password }` | `200 { ok, message }` · `400` lien invalide |
| PATCH | `/api/users/me` | connecté | `{ name?, preferences?: { uiMode?, reduceMotion? } }` | `200` l'utilisateur à jour |

Exemple :

```http
POST /api/auth/login
Content-Type: application/json

{ "email": "amira@fhemt.tn", "password": "<mot_de_passe>" }
```

```json
{ "user": { "id": "u-…", "email": "amira@fhemt.tn", "name": "Amira", "role": "student", "createdAt": "…" },
  "token": "<jeton>" }
```

## Cours et chapitres — `routes/courses.js`, `routes/concepts.js`

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| GET | `/api/courses` | connecté | — | `{ courses }` : cours publiés + mes cours si je suis enseignant |
| POST | `/api/courses` | enseignant | `{ code, title, description, … }` | `201 { course }` · `409` code déjà pris |
| GET | `/api/courses/:id` | connecté | — | le cours et ses chapitres |
| PUT | `/api/courses/:id` | éditeur | les champs du cours | `{ course }` |
| POST | `/api/courses/:id/enroll` | connecté | — | le cours, avec l'inscription |
| POST | `/api/courses/:id/concepts` | éditeur | `{ title, summary, prerequisites }` | `201 { concept }` |
| PUT | `/api/concepts/:id` | éditeur | `{ title?, summary?, prerequisites? }` | le chapitre modifié |
| GET | `/api/concepts/:id/lesson` | connecté (qui voit le cours) | — | la leçon |
| PUT | `/api/concepts/:id/lesson` | éditeur | `{ intro, sections, formulas, example }` | la leçon enregistrée |

## Apprentissage — `routes/quiz.js`, `routes/mastery.js`, `routes/path.js`

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| GET | `/api/quiz/:conceptId` | connecté (inscrit) | — | les questions **sans les réponses** |
| POST | `/api/quiz/answer` | connecté (inscrit) | `{ questionId, response }` | `{ isCorrect, score, answer, explanation, mastery: { before, after, status } }` |
| GET | `/api/mastery/me?courseId=` | connecté | — | le tableau de bord : niveau par chapitre, totaux |
| GET | `/api/path/me?courseId=` | connecté | — | les prochaines étapes, chacune avec sa raison |

Exemple :

```http
POST /api/quiz/answer
Authorization: Bearer <jeton>

{ "questionId": "q-…", "response": 2 }
```

```json
{ "isCorrect": true, "score": 1, "explanation": "…",
  "mastery": { "before": 40, "after": 60, "status": "in-progress" } }
```

## Examens blancs — `routes/exams.js`

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| GET | `/api/exams?courseId=` | connecté | — | `{ exams }` avec mes résultats |
| GET | `/api/exams/:id` | connecté | — | `{ exam, course, attempts }`, l'examen sans les réponses |
| POST | `/api/exams/:id/submit` | connecté (inscrit) | `{ responses: { [itemId]: réponse }, startedAt }` | la copie corrigée : note, mention, détail par section |

## Messagerie — `routes/inbox.js`

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| GET | `/api/inbox` | connecté | — | `{ threads, unread }` |
| GET | `/api/inbox/unread` | connecté | — | `{ unread }` |
| GET | `/api/inbox/new?to=&courseId=` | connecté | — | `{ recipient, course, threadId }` avant d'écrire |
| GET | `/api/inbox/:threadId` | participant | — | `{ thread, messages }` ; le fil est marqué comme lu |
| POST | `/api/inbox` | connecté (règle `canMessage`) | `{ recipientId, courseId, text }` | `201 { threadId, message }` |
| POST | `/api/inbox/:threadId` | participant | `{ text }` | `201 { threadId, message }` |

```json
// GET /api/inbox/unread
{ "unread": 1 }
```

## Contact — `routes/contact.js`

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| POST | `/api/contact` | public | `{ name, email, subject, message }` | `201 { ok: true, id }` |

`subject` doit être l'un de : `Question sur le cours`, `Signaler un problème`, `Suggestion`, `Autre`.

## Assistant IA — `routes/assistant.js`

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| GET | `/api/assistant/conversation?courseId=&conceptId=` | connecté | — | `{ messages }` du fil |
| POST | `/api/assistant/message` | connecté | `{ message, place, courseId?, conceptId?, questionId? }` | la réponse complète : `{ id, reply, actions, sources, toolsUsed }` |
| POST | `/api/assistant/stream` | connecté | même corps | flux **NDJSON** (une ligne JSON par événement) |
| POST | `/api/assistant/feedback` | connecté | `{ messageId, rating: "up" \| "down" \| null, courseId?, conceptId? }` | la note est enregistrée |
| DELETE | `/api/assistant/conversation?courseId=&conceptId=` | connecté | — | `{ deleted }` |
| GET | `/api/assistant/student-questions?courseId=` | enseignant du cours | — | les questions des étudiants, **anonymes** |

Exemple de flux (`Content-Type: application/x-ndjson`) :

```
{"type":"status", …}
{"type":"delta", …}
{"type":"delta", …}
{"type":"done","id":"…","reply":"…","actions":[…],"sources":[…],"toolsUsed":[]}
```

## Fonctions IA ciblées — `routes/ai.js`

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| GET | `/api/ai/status` | connecté | — | `{ enabled }` : le site cache les boutons IA si l'IA est coupée |
| POST | `/api/ai/tutor` | connecté (inscrit) | `{ conceptId, message, history? }` | `{ reply }` |
| POST | `/api/ai/explain` | connecté | `{ questionId, response }` | `{ reply, score }` : pourquoi la réponse est fausse |
| POST | `/api/ai/feedback` | connecté | `{ courseId }` | `{ summary, priorities }` : bilan personnalisé |
| POST | `/api/ai/insights` | enseignant | `{ courseId }` | `{ summary, actions }` : bilan de la classe |
| POST | `/api/ai/generate` | enseignant | `{ conceptId, type, difficulty, count }` | `{ drafts, rejected }` : brouillons de questions |

Si le quota Groq est atteint : `503 { "error": "L'assistant est très demandé, réessaie dans une minute.", "code": "ai_busy" }`.

## Espace enseignant — `routes/teacher.js`

Toutes ces routes exigent le rôle **enseignant** ou **administrateur** (`requireRole`).

| Méthode | Chemin | Accès | Requête | Réponse |
|---|---|---|---|---|
| GET | `/api/teacher/heatmap?courseId=` | enseignant | — | la carte de chaleur : niveau de chaque inscrit sur chaque chapitre |
| GET | `/api/teacher/questions?conceptId=` | enseignant | — | les questions **avec** les réponses |
| POST | `/api/teacher/questions` | enseignant (éditeur) | la question (type, texte, réponses…) | `201 { question }` |
| PUT | `/api/teacher/questions/:id` | enseignant (éditeur) | la question | la question modifiée |
