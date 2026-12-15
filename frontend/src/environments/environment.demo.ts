// Réglages du build de DÉMONSTRATION (npm run build:demo) : le site sans serveur.
// Avec un apiUrl vide, l'application passe en MODE DÉMO : les mêmes données et les mêmes
// règles s'exécutent dans le navigateur (voir src/app/core/demo-api.ts), à partir des fichiers
// public/demo/*.json, et la progression est gardée dans le localStorage.
// Sert au développement sans backend et aux tests de bout en bout (npm run e2e). Le site publié
// (build de production) utilise la vraie API et ne contient PAS public/demo/*.json : les
// bonnes réponses des exercices et des examens y sont lisibles.
export const environment = {
  production: true,
  apiUrl: '',
};
