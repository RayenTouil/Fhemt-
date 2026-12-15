import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { interval } from 'rxjs';
import { filter } from 'rxjs/operators';
import { ApiService, DEMO_MODE } from './api';
import { AuthService } from './auth';

// Le nombre de messages non lus, affiché en pastille dans la barre de navigation.
// Mis à jour à chaque changement de page, et toutes les 60 s quand l'onglet est visible (un
// onglet caché ne sollicite pas le serveur). En mode démo, il n'y a pas de messagerie : 0.
@Injectable({ providedIn: 'root' })
export class UnreadMessages {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);

  readonly count = signal(0);

  constructor() {
    if (DEMO_MODE) return;
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.refresh());
    interval(60_000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.document.visibilityState === 'visible') this.refresh();
      });
  }

  refresh() {
    if (DEMO_MODE || !this.auth.isLoggedIn()) {
      this.count.set(0);
      return;
    }
    this.api.inboxUnread().subscribe({
      next: ({ unread }) => this.count.set(unread),
      error: () => undefined, // une pastille en moins n'empêche pas d'utiliser le site
    });
  }
}
