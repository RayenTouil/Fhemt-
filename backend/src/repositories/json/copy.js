// Les repositories JSON renvoient des COPIES : modifier un objet reçu ne modifie jamais la base.
export const copy = (value) => (value == null ? null : structuredClone(value));
