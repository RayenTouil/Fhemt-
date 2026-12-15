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
    this.record(key);
    const entry = this.#hits.get(key);
    return entry.count > this.#max ? this.#secondsLeft(entry) : 0;
  }

  // Le nombre de secondes à attendre si la clé a déjà épuisé ses tentatives, sinon 0.
  // Ne compte rien : utile quand seuls les ÉCHECS comptent (la connexion).
  retryAfter(key) {
    const entry = this.#live(key);
    return entry && entry.count >= this.#max ? this.#secondsLeft(entry) : 0;
  }

  // Compte une tentative, sans rien vérifier.
  record(key) {
    const now = this.#now();
    if (this.#hits.size > 10_000) this.#sweep(now); // la mémoire ne grossit pas sans fin
    const entry = this.#live(key);
    if (entry) entry.count += 1;
    else this.#hits.set(key, { count: 1, resetAt: now + this.#windowMs });
  }

  // Oublie la clé (après une connexion réussie, par exemple).
  reset(key) {
    this.#hits.delete(key);
  }

  #live(key) {
    const entry = this.#hits.get(key);
    return entry && entry.resetAt > this.#now() ? entry : null;
  }

  #secondsLeft(entry) {
    return Math.ceil((entry.resetAt - this.#now()) / 1000);
  }

  #sweep(now) {
    for (const [key, entry] of this.#hits) if (entry.resetAt <= now) this.#hits.delete(key);
  }
}
