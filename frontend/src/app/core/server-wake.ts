import { HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, defer } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { API_URL, DEMO_MODE } from './api';

// LE RÉVEIL DU SERVEUR. L'offre gratuite de Render endort l'API après 15 minutes sans visite :
// la requête suivante attend qu'elle redémarre (jusqu'à une minute). Sans rien dire, le site
// aurait l'air en panne. Si une requête dépasse 4 secondes, la coquille de l'application affiche
// « Le serveur se réveille, cela peut prendre jusqu'à une minute… » jusqu'à la réponse.
// (Un workflow GitHub planifié appelle /api/health toutes les 14 minutes pour que cela reste rare.)
export const WAKE_DELAY_MS = 4000;

// Les fonctions d'IA prennent normalement plusieurs secondes : elles ne comptent pas.
const SLOW_BY_NATURE = ['/ai/', '/assistant/'];

@Injectable({ providedIn: 'root' })
export class ServerWake {
  readonly waking = signal(false);
  private slow = 0; // requêtes en cours qui ont dépassé le délai

  track<T>(request: Observable<T>): Observable<T> {
    return defer(() => {
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        this.slow += 1;
        this.waking.set(true);
      }, WAKE_DELAY_MS);
      return request.pipe(
        finalize(() => {
          clearTimeout(timer);
          if (late) this.slow -= 1;
          this.waking.set(this.slow > 0);
        }),
      );
    });
  }
}

export const serverWakeInterceptor: HttpInterceptorFn = (req, next) => {
  if (
    DEMO_MODE ||
    !req.url.startsWith(API_URL) ||
    SLOW_BY_NATURE.some((p) => req.url.includes(p))
  ) {
    return next(req);
  }
  return inject(ServerWake).track(next(req));
};
