import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService, errorCode, errorMessage, fieldErrors } from '../../core/api';
import { AuthService } from '../../core/auth';
import { fieldError } from '../../core/forms';
import { LIMITS } from '../../core/validation';
import { FieldControl, FormField } from '../../shared/form-field/form-field';

// Les deux saisies du nouveau mot de passe doivent être identiques.
function samePasswords(group: AbstractControl): ValidationErrors | null {
  const { password, confirm } = group.value as { password: string; confirm: string };
  return confirm && password !== confirm ? { mismatch: true } : null;
}

// Le lien reçu par e-mail ouvre cette page : /reset-password?token=…
// Jeton absent, faux, expiré ou déjà utilisé : un message clair et un lien pour en redemander un.
// Après le changement, toutes les sessions ouvertes avec l'ancien mot de passe sont fermées
// par le serveur ; on déconnecte aussi celle de ce navigateur.
@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, FieldControl, FormField],
  templateUrl: './reset-password.html',
})
export class ResetPassword {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token') ?? '';
  readonly limits = LIMITS;
  readonly form = inject(NonNullableFormBuilder).group(
    {
      password: [
        '',
        [
          Validators.required,
          Validators.minLength(LIMITS.password.min),
          Validators.maxLength(LIMITS.password.max),
        ],
      ],
      confirm: ['', [Validators.required]],
    },
    { validators: samePasswords },
  );
  readonly submitted = signal(false);
  readonly sending = signal(false);
  readonly done = signal(''); // le message du serveur après le changement
  readonly linkProblem = signal(''); // lien faux, expiré ou déjà utilisé
  readonly error = signal('');
  readonly serverErrors = signal<Record<string, string>>({});

  passwordError(): string {
    return (
      this.serverErrors()['password'] || fieldError(this.form.controls.password, this.submitted())
    );
  }

  confirmError(): string {
    const control = this.form.controls.confirm;
    const own = fieldError(control, this.submitted());
    if (own) return own;
    const shown = control.touched || this.submitted();
    return shown && this.form.hasError('mismatch') ? 'Les deux mots de passe sont différents.' : '';
  }

  submit() {
    this.submitted.set(true);
    this.error.set('');
    this.serverErrors.set({});
    if (this.form.invalid) return;
    this.sending.set(true);
    this.api.resetPassword(this.token, this.form.getRawValue().password).subscribe({
      next: ({ message }) => {
        this.sending.set(false);
        this.auth.logout();
        this.done.set(message);
      },
      error: (err) => {
        this.sending.set(false);
        if (['invalid', 'expired', 'used'].includes(errorCode(err))) {
          this.linkProblem.set(errorMessage(err));
        } else {
          this.error.set(errorMessage(err));
          this.serverErrors.set(fieldErrors(err));
        }
      },
    });
  }
}
