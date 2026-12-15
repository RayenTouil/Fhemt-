import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage, fieldErrors } from '../../core/api';
import { fieldError } from '../../core/forms';
import { EMAIL_PATTERN } from '../../core/validation';
import { FieldControl, FormField } from '../../shared/form-field/form-field';

// « Mot de passe oublié » (publique) : on demande un lien par e-mail.
// Le serveur répond la même chose que le compte existe ou non : la page ne peut donc pas
// révéler qui a un compte. Le lien reçu ouvre la page /reset-password.
@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, FieldControl, FormField],
  templateUrl: './forgot-password.html',
})
export class ForgotPassword {
  private readonly api = inject(ApiService);

  readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.pattern(EMAIL_PATTERN)]],
  });
  readonly submitted = signal(false);
  readonly sending = signal(false);
  readonly done = signal(''); // le message du serveur après la demande
  readonly error = signal('');
  readonly serverErrors = signal<Record<string, string>>({});

  emailError(): string {
    return this.serverErrors()['email'] || fieldError(this.form.controls.email, this.submitted());
  }

  submit() {
    this.submitted.set(true);
    this.error.set('');
    this.serverErrors.set({});
    if (this.form.invalid) return;
    this.sending.set(true);
    this.api.forgotPassword(this.form.getRawValue().email).subscribe({
      next: ({ message }) => {
        this.sending.set(false);
        this.done.set(message);
      },
      error: (err) => {
        this.sending.set(false);
        this.error.set(errorMessage(err));
        this.serverErrors.set(fieldErrors(err));
      },
    });
  }
}
