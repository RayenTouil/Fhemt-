// Options de requête communes aux repositories MongoDB.

// On ne montre jamais l'_id interne de MongoDB : chaque enregistrement a son propre `id`.
export const HIDDEN = { _id: 0 };
// findOneAndUpdate : renvoyer l'objet APRÈS la modification, en objet JavaScript simple.
export const AFTER = { returnDocument: 'after', projection: HIDDEN, lean: true };
// Code d'erreur MongoDB quand un index unique refuse une écriture (doublon).
export const isDuplicate = (err) => err?.code === 11000;
export const escapeRegExp = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
