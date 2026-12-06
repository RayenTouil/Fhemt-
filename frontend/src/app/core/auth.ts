import { Injectable, computed, signal } from '@angular/core';
import { AuthSession, User } from './models';

const STORAGE_KEY = 'fhemt.session';
const LEGACY_KEY = 'fhemt.user'; // ancienne version : l'utilisateur sans jeton

// Garde « qui est connecté » pour toute l'application : l'utilisateur et son jeton de session
// signé par le serveur. Un signal est une valeur qui prévient les templates quand elle change.
//
// Le rôle gardé ici sert seulement à l'AFFICHAGE (menus, guards) : le serveur relit le vrai
// rôle à chaque requête à partir du jeton. Modifier le localStorage ne donne aucun droit.
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly session = signal<AuthSession | null>(readStoredSession());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);
  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly isTeacher = computed(() => {
    const role = this.user()?.role;
    return role === 'teacher' || role === 'admin';
  });

  // Après la connexion ou l'inscription.
  signIn(session: AuthSession) {
    this.store({ user: session.user, token: session.token });
  }

  // Après une mise à jour du profil : le même jeton, l'utilisateur à jour.
  setUser(user: User) {
    this.store({ user, token: this.token() ?? '' });
  }

  logout() {
    this.session.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* rien à faire */
    }
  }

  private store(session: AuthSession) {
    this.session.set(session);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); // survit à un rechargement
    } catch {
      /* navigation privée : la session ne sera simplement pas conservée */
    }
  }
}

function readStoredSession(): AuthSession | null {
  try {
    localStorage.removeItem(LEGACY_KEY); // une session sans jeton ne vaut plus rien : on reconnecte
    const raw = localStorage.getItem(STORAGE_KEY);
    const session = raw ? (JSON.parse(raw) as Partial<AuthSession>) : null;
    return session?.user && typeof session.token === 'string' ? (session as AuthSession) : null;
  } catch {
    return null;
  }
}
