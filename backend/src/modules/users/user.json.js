// Les comptes dans le fichier JSON (repositories/json/JsonFileDatabase.js).
import { newId, now } from '../../repositories/ids.js';
import { copy } from '../../repositories/json/copy.js';
import { UserRepository } from './user.repository.js';

export class JsonUserRepository extends UserRepository {
  constructor(db) {
    super();
    this.db = db;
  }
  async findById(id) {
    return copy(this.db.collection('users').find((u) => u.id === id));
  }
  async findByEmail(email) {
    const wanted = String(email).toLowerCase();
    return copy(this.db.collection('users').find((u) => u.email.toLowerCase() === wanted));
  }
  async findByRole(role) {
    return copy(this.db.collection('users').filter((u) => u.role === role));
  }
  create({ email, name, role }) {
    return this.db.transaction((d) => {
      const user = { id: newId('u'), email: email.toLowerCase(), name, role, createdAt: now() };
      d.users.push(user);
      return copy(user);
    });
  }
  update(id, { name, preferences }) {
    return this.db.transaction((d) => {
      const user = d.users.find((u) => u.id === id);
      if (!user) return null;
      if (name !== undefined) user.name = name;
      if (preferences !== undefined) user.preferences = { ...user.preferences, ...preferences };
      user.updatedAt = now();
      return copy(user);
    });
  }
}
