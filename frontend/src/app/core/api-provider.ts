import { Provider } from '@angular/core';
import { ApiService, DEMO_MODE } from './api';
import { DemoApi } from './demo-api';

// Quelle implémentation de l'API les pages reçoivent quand elles demandent ApiService :
// la vraie (HttpClient vers le serveur) ou, sans adresse de serveur, le mode démo (DemoApi,
// qui fait tout dans le navigateur). Développement et build de démonstration.
//
// Le build de production remplace ce fichier par api-provider.prod.ts (fileReplacements
// d'angular.json) : fhemt.me utilise toujours le serveur, et le code du mode démo (règles,
// données, examens) n'est même pas téléchargé.
export const API_PROVIDER: Provider = {
  provide: ApiService,
  useClass: DEMO_MODE ? DemoApi : ApiService,
};
