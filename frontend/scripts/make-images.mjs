// npm run images : fabrique les images du site à partir des sources SVG, sans aucune dépendance.
//
//   public/og-image.png (1200 × 630) : l'aperçu affiché quand on partage un lien (WhatsApp,
//     LinkedIn, Facebook, X). Construite à partir de assets/banner.svg, figée dans son état final
//     (sans animation) sur un fond uni : le fichier reste léger (WhatsApp ignore les images lourdes).
//   public/favicon.ico (16, 32 et 48 px) : l'icône des navigateurs qui demandent /favicon.ico,
//     construite à partir de public/favicon.svg.
//
// Les images sont dessinées par Chrome (ou Edge) sans fenêtre, déjà installé sur l'ordinateur.
// CHROME_PATH=… pour un navigateur rangé ailleurs. À relancer seulement si une source change.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(frontendDir, 'public');
const bannerFile = path.join(frontendDir, '..', 'assets', 'banner.svg');

const browser = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && fs.existsSync(p));
if (!browser) throw new Error('Chrome ou Edge introuvable : indique son chemin dans CHROME_PATH.');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fhemt-images-'));

// Dessine une page HTML de width × height pixels dans un PNG, et renvoie ses octets.
function screenshot(html, width, height) {
  const page = path.join(work, `page-${width}x${height}.html`);
  const png = path.join(work, `shot-${width}x${height}.png`);
  fs.writeFileSync(page, html);
  execFileSync(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--default-background-color=00000000', // fond transparent (coins arrondis de l'icône)
      `--user-data-dir=${path.join(work, 'profil')}`,
      `--window-size=${width},${height}`,
      `--screenshot=${png}`,
      `file:///${page.replace(/\\/g, '/')}`,
    ],
    { stdio: 'ignore', timeout: 60_000 },
  );
  const data = fs.readFileSync(png);
  // Un PNG commence par sa largeur et sa hauteur (octets 16 à 23) : on vérifie la taille.
  if (data.readUInt32BE(16) !== width || data.readUInt32BE(20) !== height) {
    throw new Error(
      `Image de ${data.readUInt32BE(16)} × ${data.readUInt32BE(20)} px au lieu de ${width} × ${height}.`,
    );
  }
  return data;
}

const pageOf = (body, css = '') =>
  `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>html,body{margin:0}${css}</style></head><body>${body}</body></html>`;

// ---- og-image.png -----------------------------------------------------------------------------

// La bannière du README, figée dans l'état où son animation se termine.
function staticBanner(svg) {
  const result = svg
    .replace(/<(animate|animateTransform|set)\b[^>]*?\/>/gs, '') // les animations
    .replace(/ (fill-)?opacity="0"/g, ' $1opacity="1"') // ce qui apparaît en fondu
    .replace('width="0" height="4"', 'width="118" height="4"') // le trait sous le titre
    .replace(' clip-path="url(#c0)"', '') // la première phrase, tapée en entier
    .replace(/<text [^>]*clip-path="url\(#c\d\)"[^>]*>.*?<\/text>/g, '') // les autres phrases
    .replace(/<rect x="83" y="179"[^>]*>\s*<\/rect>/, '') // le curseur clignotant
    .replace(/<rect [^>]*fill="url\(#stars\)"[^>]*\/>/, '') // le motif de fond (image plus légère)
    .replace(/fill="url\(#bg\)"/, 'fill="#0F3570"') // un fond uni au lieu du dégradé
    .replace("ADAPTATIF · SUP'COM", 'ADAPTATIF · PLUSIEURS COURS')
    .replace('width="900" height="260" viewBox', 'width="1120" height="324" viewBox');
  if (/<animate|<set |SUP'COM|width="900" height="260" viewBox/.test(result)) {
    throw new Error('assets/banner.svg a changé : mets à jour staticBanner() dans ce script.');
  }
  return result;
}

const banner = staticBanner(fs.readFileSync(bannerFile, 'utf8'));
const og = screenshot(
  pageOf(
    `<div class="b">${banner}</div>` +
      '<p class="t">Leçons, quiz et examens blancs : un niveau de maîtrise par chapitre et un parcours de révision.</p>' +
      '<p class="u">fhemt.me</p>',
    'body{width:1200px;height:630px;overflow:hidden;background:#0B2A5A;font-family:"Segoe UI",system-ui,sans-serif}' +
      '.b{position:absolute;left:40px;top:70px}' +
      '.t{position:absolute;left:96px;right:96px;top:430px;margin:0;color:#DCE6F5;font-size:34px;line-height:1.35}' +
      '.u{position:absolute;left:96px;bottom:56px;margin:0;color:#E8A33D;font-size:30px;font-weight:700;letter-spacing:1px}',
  ),
  1200,
  630,
);
fs.writeFileSync(path.join(publicDir, 'og-image.png'), og);
console.log(`public/og-image.png : 1200 × 630 px, ${Math.round(og.length / 1024)} Ko`);

// ---- favicon.ico ------------------------------------------------------------------------------

// Un fichier .ico est un petit en-tête suivi des images ; les navigateurs actuels acceptent des
// images PNG à l'intérieur (format ICO « PNG », depuis Windows Vista).
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // réservé
  header.writeUInt16LE(1, 2); // type 1 = icône
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry[0] = size; // largeur (< 256)
    entry[1] = size; // hauteur
    entry.writeUInt16LE(1, 4); // plans de couleur
    entry.writeUInt16LE(32, 6); // bits par pixel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

const iconSvg = fs.readFileSync(path.join(publicDir, 'favicon.svg'), 'utf8');
const sizes = [16, 32, 48].map((size) => ({
  size,
  data: screenshot(
    pageOf(
      iconSvg.replace('<svg ', `<svg width="${size}" height="${size}" `),
      'svg{display:block}',
    ),
    size,
    size,
  ),
}));
const favicon = ico(sizes);
fs.writeFileSync(path.join(publicDir, 'favicon.ico'), favicon);
console.log(`public/favicon.ico : 16, 32 et 48 px, ${Math.round(favicon.length / 1024)} Ko`);

fs.rmSync(work, { recursive: true, force: true });
