// Le message « le serveur se réveille » : seulement après 4 s sans réponse, et il disparaît
// dès que toutes les requêtes lentes ont répondu.
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ServerWake, WAKE_DELAY_MS } from './server-wake';

describe('ServerWake', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('s’affiche après 4 s d’attente et disparaît à la réponse', () => {
    const wake = TestBed.inject(ServerWake);
    const slow = new Subject<string>();
    const fast = new Subject<string>();
    wake.track(slow).subscribe();
    wake.track(fast).subscribe();

    vi.advanceTimersByTime(1000);
    fast.complete(); // une réponse rapide : aucun message
    vi.advanceTimersByTime(WAKE_DELAY_MS - 1001);
    expect(wake.waking()).toBe(false);

    vi.advanceTimersByTime(1);
    expect(wake.waking()).toBe(true);

    slow.next('ok');
    slow.complete();
    expect(wake.waking()).toBe(false);
  });

  it('une erreur réseau aussi fait disparaître le message', () => {
    const wake = TestBed.inject(ServerWake);
    const request = new Subject<string>();
    wake.track(request).subscribe({ error: () => undefined });
    vi.advanceTimersByTime(WAKE_DELAY_MS);
    expect(wake.waking()).toBe(true);
    request.error(new Error('hors ligne'));
    expect(wake.waking()).toBe(false);
  });
});
