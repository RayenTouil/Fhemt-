// Jetons de session signés, au format JWT standard (HS256), sans dépendance externe.
//
// AVANT : le navigateur envoyait « x-user-id: u-teacher » et le serveur le croyait. N'importe
// qui pouvait donc se faire passer pour n'importe qui en changeant cet en-tête.
// MAINTENANT : à la connexion, le serveur signe { sub: id de l'utilisateur, exp } avec un
// secret qu'il est seul à connaître. Modifier le jeton casse la signature ; un jeton expiré
// est refusé.
//
// Le format JWT permet de remplacer cette classe par une autre (Firebase Auth, une
// bibliothèque comme jsonwebtoken) sans changer le reste de l'application.
import { createHmac, timingSafeEqual } from 'node:crypto';

const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const HEADER = encode({ alg: 'HS256', typ: 'JWT' });

export class TokenService {
  #secret;
  #ttlSeconds;
  #now;

  constructor({ secret, ttlSeconds, now = () => Date.now() }) {
    this.#secret = secret;
    this.#ttlSeconds = ttlSeconds;
    this.#now = now;
  }

  issue(userId) {
    const iat = Math.floor(this.#now() / 1000);
    const body = `${HEADER}.${encode({ sub: userId, iat, exp: iat + this.#ttlSeconds })}`;
    return `${body}.${this.#sign(body)}`;
  }

  // Renvoie l'identifiant de l'utilisateur, ou null si le jeton est faux, modifié ou expiré.
  verify(token) {
    const parts = typeof token === 'string' ? token.split('.') : [];
    if (parts.length !== 3 || parts[0] !== HEADER) return null;
    const expected = Buffer.from(this.#sign(`${parts[0]}.${parts[1]}`));
    const actual = Buffer.from(parts[2]);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number') return null;
      return payload.exp > this.#now() / 1000 ? payload.sub : null;
    } catch {
      return null;
    }
  }

  #sign(data) {
    return createHmac('sha256', this.#secret).update(data).digest('base64url');
  }
}
