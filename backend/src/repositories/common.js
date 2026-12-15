// Petits outils communs aux implémentations des repositories (JSON et MongoDB).

// Un identifiant court et unique : préfixe + date + hasard (ex. « m-mi3k2x-4f1a »).
export const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

// La date du moment, au format ISO (comme dans les fichiers seed).
export const now = () => new Date().toISOString();
