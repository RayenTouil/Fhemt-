// Limite le nombre de tentatives par clé (ici : adresse IP + e-mail) sur une fenêtre de temps.
// Sans cela, un script pourrait essayer des milliers de mots de passe sur un compte.
//
// La clé contient l'e-mail : une classe entière derrière le même Wi-Fi (même IP) peut se
// connecter, mais chaque compte est protégé.
// Limite assumée : le compteur vit dans la mémoire du processus. Avec plusieurs instances de
// l'API, il faudra le ranger dans Redis (prévu dans l'architecture cible).
export class RateLimiter {
  #hits = new Map(); // clé -> { count, resetAt }
  #max;
  #windowMs;
  #now;

  constructor({ max, windowMs, now = () => Date.now() }) {
    this.#max = max;
    this.#windowMs = windowMs;
    this.#now = now;
  }

  // Compte une tentative. Renvoie 0 si elle est permise, sinon le nombre de secondes à attendre.
  hit(key) {
    const now = this.#now();
    if (this.#hits.size > 10_000) this.#sweep(now); // la mémoire ne grossit pas sans fin
    const entry = this.#hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.#hits.set(key, { count: 1, resetAt: now + this.#windowMs });
      return 0;
    }
    entry.count += 1;
    return entry.count > this.#max ? Math.ceil((entry.resetAt - now) / 1000) : 0;
  }

  #sweep(now) {
    for (const [key, entry] of this.#hits) if (entry.resetAt <= now) this.#hits.delete(key);
  }
}
