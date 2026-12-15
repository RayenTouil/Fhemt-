import { PAGES } from '../../scripts/routes.mjs';
import { routes } from './app.routes';

// scripts/routes.mjs (les pages écrites par npm run deploy et le sitemap) doit suivre le routeur :
// même liste de routes sans paramètre, mêmes titres d'onglet.
describe('liste des pages du site (scripts/routes.mjs)', () => {
  const staticRoutes = routes.filter(
    (r) => r.path !== undefined && r.path !== '**' && !r.path.includes(':'),
  );

  it('contient chaque route sans paramètre du routeur, et rien d’autre', () => {
    expect(PAGES.map((p) => p.path).sort()).toEqual(staticRoutes.map((r) => r.path).sort());
  });

  it('a le même titre que le routeur pour chaque page', () => {
    for (const page of PAGES) {
      expect(page.title).toBe(staticRoutes.find((r) => r.path === page.path)?.title);
    }
  });

  it('n’annonce aux moteurs de recherche que des pages publiques (sans guard)', () => {
    for (const page of PAGES.filter((p) => p.index)) {
      expect(staticRoutes.find((r) => r.path === page.path)?.canActivate ?? []).toEqual([]);
    }
    // Et une page réservée (avec guard) n'est jamais annoncée.
    for (const route of staticRoutes.filter((r) => r.canActivate?.length)) {
      expect(PAGES.find((p) => p.path === route.path)?.index).toBe(false);
    }
  });
});
