import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { ApiService, errorMessage, fieldErrors } from '../../core/api';
import { AuthService } from '../../core/auth';
import { fieldError } from '../../core/forms';
import { AuthSession } from '../../core/models';
import { UiModeService } from '../../core/ui-mode';
import { EMAIL_PATTERN, LIMITS } from '../../core/validation';
import { environment } from '../../../environments/environment';
import { FieldControl, FormField } from '../../shared/form-field/form-field';

type Mode = 'login' | 'register';

// Connexion par e-mail et mot de passe, ou création d'un compte (toujours étudiant : le
// serveur décide du rôle). Le serveur renvoie un jeton signé que l'application garde.

// Mot de passe des comptes de démonstration créés par le seed (backend/data/seed).
const DEMO_PASSWORD = 'fhemt-demo';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, FormField, FieldControl],
  templateUrl: './login.html',
})
export class Login {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly ui = inject(UiModeService);

  readonly mode = signal<Mode>('login');
  readonly limits = LIMITS;
  readonly demoPassword = DEMO_PASSWORD;
  // Les comptes de démonstration et leur mot de passe public : seulement en mode démo.
  readonly showDemoAccounts = environment.showDemoAccounts;

  // Le formulaire réactif : un FormControl par champ, avec ses règles.
  readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN)]],
    password: ['', [Validators.required, Validators.maxLength(LIMITS.password.max)]],
    name: ['', [Validators.maxLength(LIMITS.name.max)]],
  });
  readonly submitted = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly serverErrors = signal<Record<string, string>>({});
  readonly fieldError = fieldError;

  // Comptes de démonstration créés par le seed (backend/data/seed/users.json), tous avec le
  // même mot de passe : pratique pour essayer chaque rôle pendant une présentation.
  readonly demo = [
    { email: 'amira@fhemt.tn', name: 'Amira', hint: 'étudiante · à l’aise en échantillonnage' },
    { email: 'youssef@fhemt.tn', name: 'Youssef', hint: 'étudiant · prérequis fragiles' },
    {
      email: 'teacher@fhemt.tn',
      name: 'Dr. Sami Ben Salah',
      hint: 'enseignant · carte de chaleur',
    },
  ];

  // Le nom et la longueur minimale du mot de passe ne comptent que pour un nouveau compte.
  setMode(mode: Mode) {
    this.mode.set(mode);
    this.submitted.set(false);
    this.error.set('');
    this.serverErrors.set({});
    const { name, password } = this.form.controls;
    const register = mode === 'register';
    name.setValidators(
      register
        ? [
            Validators.required,
            Validators.minLength(LIMITS.name.min),
            Validators.maxLength(LIMITS.name.max),
          ]
        : [Validators.maxLength(LIMITS.name.max)],
    );
    password.setValidators([
      Validators.required,
      Validators.maxLength(LIMITS.password.max),
      ...(register ? [Validators.minLength(LIMITS.password.min)] : []),
    ]);
    name.updateValueAndValidity();
    password.updateValueAndValidity();
  }

  fill(account: { email: string }) {
    this.setMode('login');
    this.form.setValue({ email: account.email, password: DEMO_PASSWORD, name: '' });
  }

  submit() {
    this.submitted.set(true);
    this.error.set('');
    this.serverErrors.set({});
    if (this.form.invalid) return; // les messages s'affichent sous les champs
    this.loading.set(true);
    const { email, password, name } = this.form.getRawValue();
    const request: Observable<AuthSession> =
      this.mode() === 'register'
        ? this.api.register({ email, password, name })
        : this.api.login(email, password);
    request.subscribe({
      next: (session) => {
        this.auth.signIn(session);
        this.ui.applyPreferences(session.user.preferences); // habillage et animations du profil
        this.router.navigateByUrl(session.user.role === 'student' ? '/dashboard' : '/teacher');
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.serverErrors.set(fieldErrors(err));
        this.loading.set(false);
      },
    });
  }
}
