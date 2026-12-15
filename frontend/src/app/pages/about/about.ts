import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeader } from '../../shared/page-header/page-header';

// Page « À propos » (publique) : le produit, l'équipe fondatrice et les technologies.
// Le contenu est rangé dans des tableaux ci-dessous ; le template les affiche avec @for.
@Component({
  selector: 'app-about',
  imports: [RouterLink, PageHeader],
  templateUrl: './about.html',
})
export class About {
  // L'équipe. `role` : ce que chacun a pris en charge (affiché seulement s'il est rempli).
  readonly team = [
    {
      name: 'Rayen Touil',
      initials: 'RT',
      role: 'Frontend et mise en ligne : pages Angular, design, accessibilité, fhemt.me.',
    },
    {
      name: 'Wajdi Zentani',
      initials: 'WZ',
      role: 'Backend, IA et qualité : API Express, cours et examens, assistant IA, mode démo, tests et CI.',
    },
  ];

  readonly stack = [
    { name: 'Angular 22', role: 'l’interface : pages, composants, routing' },
    { name: 'Node.js + Express 5', role: 'l’API REST et le contrôle des rôles' },
    { name: 'Ollama ou Groq', role: 'le modèle de langue de l’assistant IA' },
    { name: 'GitHub Actions', role: 'les tests automatiques à chaque push' },
    { name: 'GitHub Pages', role: 'l’hébergement du site sur fhemt.me' },
  ];
}
