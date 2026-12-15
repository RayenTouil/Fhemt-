import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeader } from '../../shared/page-header/page-header';

// Mentions légales : qui publie le site, qui l'héberge, à qui appartiennent le code et les cours.
@Component({
  selector: 'app-legal-notice',
  imports: [RouterLink, PageHeader],
  templateUrl: './legal-notice.html',
  styleUrl: './legal.css',
})
export class LegalNotice {}
