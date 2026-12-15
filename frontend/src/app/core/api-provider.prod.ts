import { Provider } from '@angular/core';
import { ApiService } from './api';

// Build de production (fhemt.me) : toujours la vraie API, sans le code du mode démo.
// Voir api-provider.ts.
export const API_PROVIDER: Provider = { provide: ApiService, useClass: ApiService };
