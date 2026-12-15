// Les comptes dans MongoDB : le schéma (collection « users ») et son repository.
import mongoose from 'mongoose';
import { newId, now } from '../../repositories/ids.js';
import { AFTER, HIDDEN } from '../../repositories/mongo/queries.js';
import { UserRepository } from './user.repository.js';

const { Schema } = mongoose;

export const userSchema = new Schema(
  {
    id: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true },
    role: { type: String, required: true, enum: ['student', 'teacher', 'admin'] },
    preferences: Schema.Types.Mixed,
    createdAt: String,
    updatedAt: String,
  },
  { versionKey: false, id: false, strict: true },
);
userSchema.index({ id: 1 }, { unique: true });
userSchema.index({ email: 1 }, { unique: true }); // un compte par adresse
userSchema.index({ role: 1 });

export class MongoUserRepository extends UserRepository {
  constructor(db) {
    super();
    this.model = db.model('users');
  }
  findById(id) {
    return this.model.findOne({ id }, HIDDEN).lean();
  }
  findByEmail(email) {
    return this.model.findOne({ email: String(email).toLowerCase() }, HIDDEN).lean();
  }
  findByRole(role) {
    return this.model.find({ role }, HIDDEN).sort({ _id: 1 }).lean();
  }
  async create({ email, name, role }) {
    const user = { id: newId('u'), email: email.toLowerCase(), name, role, createdAt: now() };
    await this.model.create(user);
    return user;
  }
  // Seuls le nom et les préférences changent ; les préférences reçues complètent les anciennes.
  update(id, { name, preferences }) {
    const set = { updatedAt: now() };
    if (name !== undefined) set.name = name;
    for (const [key, value] of Object.entries(preferences ?? {})) set[`preferences.${key}`] = value;
    return this.model.findOneAndUpdate({ id }, { $set: set }, AFTER);
  }
}
