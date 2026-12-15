// Identifiants et dates des enregistrements, communs aux deux implémentations du stockage.

// Un identifiant court, lisible et unique : préfixe + date + hasard (ex. « u-mi3k2x-4f1a »).
// Il reste le même quelle que soit la base : on ne montre jamais l'_id interne de MongoDB.
export const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

// Les dates sont rangées en texte ISO 8601 (« 2026-12-15T17:44:56.465Z ») : triables telles quelles.
export const now = () => new Date().toISOString();
