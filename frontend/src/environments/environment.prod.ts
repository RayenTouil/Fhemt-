// Réglages de production (npm run build, site publié sur https://fhemt.me via GitHub Pages).
// Les pages parlent à l'API Express hébergée sur Render, à l'adresse api.fhemt.me (voir
// render.yaml et docs/DEPLOIEMENT.md). Ce build ne contient ni le mode démo ni ses données.
export const environment = {
  production: true,
  apiUrl: 'https://api.fhemt.me/api',
};
