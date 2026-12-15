// Types de scripts/routes.mjs, pour le test src/app/site-pages.spec.ts (TypeScript).
export interface SitePage {
  path: string;
  title: string;
  description: string;
  index: boolean;
}
export const SITE_URL: string;
export const PAGES: SitePage[];
