// Réglages de production (ng build) : le site publié appelle l'API Express hébergée sur Render
// (voir render.yaml à la racine du dépôt). Pour compiler le site contre l'API locale, par
// exemple pour le parcours e2e : npm run build:local.
export const environment = {
  production: true,
  apiUrl: 'https://fhemt-api.onrender.com/api',
};
