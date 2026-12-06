// Empreinte des mots de passe avec scrypt (inclus dans Node, aucune dépendance).
//
// On ne stocke JAMAIS un mot de passe : seulement « scrypt:sel:empreinte ». scrypt est lent
// exprès (et gourmand en mémoire), ce qui rend très coûteux d'essayer des millions de mots de
// passe si la base fuit. Le sel, différent pour chaque compte, empêche de comparer les
// empreintes entre elles.
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

export class PasswordHasher {
  async hash(password) {
    const salt = randomBytes(16).toString('hex');
    const key = await scrypt(password, salt, KEY_LENGTH);
    return `scrypt:${salt}:${key.toString('hex')}`;
  }

  async verify(password, stored) {
    const [algo, salt, hex] = String(stored ?? '').split(':');
    if (algo !== 'scrypt' || !salt || !hex) return false;
    const expected = Buffer.from(hex, 'hex');
    const actual = await scrypt(password, salt, expected.length);
    return timingSafeEqual(actual, expected); // comparaison en temps constant
  }
}
