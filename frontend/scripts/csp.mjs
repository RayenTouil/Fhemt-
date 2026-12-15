// LA CONTENT-SECURITY-POLICY DU SITE, ajoutée après chaque build (npm run build, build:demo).
//
// Ce que dit la politique au navigateur : ce site ne charge que ses propres fichiers, ne parle
// qu'à son API (https://api.fhemt.me) et ne télécharge que les polices Google du mode fiche.
// Un script injecté (une faille XSS) ne peut donc ni s'exécuter ni envoyer des données ailleurs.
//
// Comment elle est construite :
//   1. Angular (option security.autoCsp d'angular.json) écrit une balise
//      <meta http-equiv="Content-Security-Policy"> avec l'empreinte (sha256) de chaque script
//      inline de index.html : son chargeur et notre petit script qui applique l'habillage fiche
//      avant l'affichage. Rien d'autre ne peut s'exécuter.
//   2. Ce script ajoute à CETTE balise (une seule politique) les autres directives ci-dessous,
//      et vérifie que chaque script inline a bien son empreinte.
//
// Limite d'une CSP en balise <meta> (GitHub Pages ne permet pas d'envoyer des en-têtes) :
// frame-ancestors y est ignoré, on ne le met donc pas (le navigateur afficherait un
// avertissement). Voir docs/DEPLOIEMENT.md.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const API_ORIGIN = 'https://api.fhemt.me';

// Les directives ajoutées à celles d'Angular (script-src, object-src, base-uri).
export const EXTRA_DIRECTIVES = {
  'default-src': ["'self'"],
  // 'unsafe-inline' : Angular insère les styles des composants dans des balises <style> à
  // l'exécution (impossible à hacher à l'avance). Les styles ne peuvent pas exécuter de code.
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com'],
  'img-src': ["'self'", 'data:'],
  'connect-src': ["'self'", API_ORIGIN],
  'form-action': ["'self'"],
  'upgrade-insecure-requests': [],
};

const META = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g;

// Complète la politique d'Angular dans le HTML ; lève une erreur si quelque chose cloche.
export function completePolicy(html) {
  const metas = [...html.matchAll(META)];
  if (metas.length !== 1) {
    throw new Error(
      `index.html : ${metas.length} balise(s) CSP au lieu d'une (security.autoCsp est-il activé ?).`,
    );
  }
  const directives = new Map(
    metas[0][1]
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name, ...values] = d.split(/\s+/);
        return [name, values];
      }),
  );
  // Chaque script inline doit être autorisé par son empreinte.
  const scriptSrc = directives.get('script-src') ?? [];
  for (const [, body] of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    const hash = `'sha256-${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}'`;
    if (!scriptSrc.includes(hash))
      throw new Error(`Script inline sans empreinte dans la CSP : ${body.slice(0, 60)}…`);
  }
  for (const [name, values] of Object.entries(EXTRA_DIRECTIVES)) directives.set(name, values);
  const policy = [...directives].map(([name, values]) => [name, ...values].join(' ')).join('; ');
  return html.replace(META, `<meta http-equiv="Content-Security-Policy" content="${policy}">`);
}

// npm run build : complète dist/fhemt/browser/index.html.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'dist',
    'fhemt',
    'browser',
    'index.html',
  );
  fs.writeFileSync(file, completePolicy(fs.readFileSync(file, 'utf8')));
  console.log('Content-Security-Policy ajoutée à index.html.');
}
