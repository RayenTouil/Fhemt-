import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeader } from '../../shared/page-header/page-header';

// Confidentialité : ce que Fhemt ? enregistre (d'après le code), où, combien de temps, et
// comment demander l'accès ou la suppression.
@Component({
  selector: 'app-privacy',
  imports: [RouterLink, PageHeader],
  templateUrl: './privacy.html',
  styleUrl: './legal.css',
})
export class Privacy {}
