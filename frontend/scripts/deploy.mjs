// npm run deploy : compile le site et le publie sur https://fhemt.me
//
// Comment ça marche ? Le domaine fhemt.me (acheté chez Namecheap) pointe vers GitHub Pages,
// et GitHub Pages sert le dépôt RayenTouil.github.io. Ce script :
//   0. vérifie que l'API de production répond (sinon le site publié serait inutilisable) ;
//   1. compile l'application Angular (adresse de l'API : src/environments/environment.prod.ts) ;
//   2. clone RayenTouil.github.io dans un dossier temporaire ;
//   3. remplace son contenu par le site compilé, puis écrit UNE PAGE PAR ROUTE (voir plus bas),
//      404.html, sitemap.xml, CNAME et .nojekyll ; vérifie que chaque route a son fichier ;
//   4. fait un commit et un push. GitHub Pages met le site à jour en une minute environ.
//
// Usage : npm run deploy                (depuis le dossier frontend)
//         npm run deploy -- "texte"     (ajoute un texte à la fin du message de commit)
//         npm run deploy -- --dry-run   (prépare le site dans dist/site sans rien publier)
//
// Une page par route : GitHub Pages ne connaît pas les routes d'Angular. Sans fichier, ouvrir
// fhemt.me/about répondait 404 (avec 404.html, une copie de index.html) avant qu'Angular affiche
// la page : erreur dans la console et page ignorée par les moteurs de recherche. GitHub Pages
// sert about.html à l'adresse /about avec le code 200 : on écrit donc about.html,
// teacher/questions.html… pour chaque route sans paramètre de scripts/routes.mjs, chacune avec son
// titre, sa description, son adresse canonique et ses balises de partage.
// (Un dossier about/index.html ferait d'abord une redirection 301 vers /about/.)
//
// On ne publie qu'à la porte de validation d'une phase (voir docs/conception/README.md).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, SITE_URL } from './routes.mjs';

const SITE_REPO = 'https://github.com/RayenTouil/RayenTouil.github.io.git';
const DOMAIN = new URL(SITE_URL).host;

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(frontendDir, 'dist', 'fhemt', 'browser');
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });
const read = (cmd, cwd) => execSync(cmd, { cwd, encoding: 'utf8' }).trim();

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const extra = args.filter((a) => a !== '--dry-run').join('\n');

// ---- Les pages HTML -------------------------------------------------------------------------

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const urlOf = (page) => `${SITE_URL}/${page.path}`;

// Remplace UNE balise attendue dans la page ; s'arrête si elle manque (index.html a changé ?).
function replaceOnce(html, pattern, replacement, label) {
  const matches = html.match(new RegExp(pattern.source, 'g')) ?? [];
  if (matches.length !== 1) {
    throw new Error(`index.html : ${matches.length} balise(s) « ${label} » au lieu d'une.`);
  }
  return html.replace(pattern, replacement);
}
const metaPattern = (attr, key) =>
  new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*("\\s*/?>)`);
const setMeta = (html, attr, key, value) =>
  replaceOnce(html, metaPattern(attr, key), `$1${escapeHtml(value)}$2`, key);

// La page d'une route : la coquille de l'application (index.html compilé) avec ses propres balises.
function pageHtml(index, page) {
  let html = replaceOnce(
    index,
    /<title>[^<]*<\/title>/,
    `<title>${escapeHtml(page.title)}</title>`,
    'title',
  );
  html = setMeta(html, 'name', 'description', page.description);
  html = setMeta(html, 'property', 'og:title', page.title);
  html = setMeta(html, 'property', 'og:description', page.description);
  html = setMeta(html, 'property', 'og:url', urlOf(page));
  html = replaceOnce(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
    `<link rel="canonical" href="${urlOf(page)}">`,
    'canonical',
  );
  return page.index ? html : noindex(html);
}

// Une page réservée (ou 404.html) : les moteurs de recherche ne doivent pas l'indexer.
const noindex = (html) =>
  replaceOnce(html, /<\/head>/, '<meta name="robots" content="noindex">\n</head>', '</head>');

// 404.html sert TOUTES les autres adresses (/quiz/…, /courses/…, adresse inconnue) : pas d'adresse
// canonique ni d'og:url (ce n'est pas l'accueil), et pas d'indexation.
function fallbackHtml(index) {
  let html = replaceOnce(
    index,
    /\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
    '',
    'canonical',
  );
  html = replaceOnce(html, /\s*<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/, '', 'og:url');
  return noindex(html);
}

// Les fichiers d'une route : about → about.html. Une route qui est aussi le début d'une autre
// (teacher, à cause de teacher/questions) a aussi teacher/index.html : quel que soit le fichier
// que GitHub Pages choisit pour /teacher, la page s'affiche.
function filesOf(page) {
  if (page.path === '') return ['index.html'];
  const files = [`${page.path}.html`];
  if (PAGES.some((other) => other.path.startsWith(`${page.path}/`))) {
    files.push(`${page.path}/index.html`);
  }
  return files;
}

function sitemap() {
  const urls = PAGES.filter((p) => p.index).map((p) => `  <url><loc>${urlOf(p)}</loc></url>`);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!-- Généré par scripts/deploy.mjs à partir de scripts/routes.mjs : seulement les pages publiques. -->\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `${urls.join('\n')}\n</urlset>\n`
  );
}

function writePages(siteDir) {
  const index = fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8');
  for (const page of PAGES) {
    const html = pageHtml(index, page);
    for (const file of filesOf(page)) {
      fs.mkdirSync(path.dirname(path.join(siteDir, file)), { recursive: true });
      fs.writeFileSync(path.join(siteDir, file), html);
    }
  }
  fs.writeFileSync(path.join(siteDir, '404.html'), fallbackHtml(index));
  fs.writeFileSync(path.join(siteDir, 'sitemap.xml'), sitemap());
}

// Le contrôle : chaque route de la liste a son fichier, avec son titre et sa bonne adresse.
function checkPages(siteDir) {
  const problems = [];
  for (const page of PAGES) {
    for (const file of filesOf(page)) {
      const full = path.join(siteDir, file);
      if (!fs.existsSync(full)) {
        problems.push(`/${page.path} : ${file} manquant`);
        continue;
      }
      const html = fs.readFileSync(full, 'utf8');
      if (!html.includes(`<title>${escapeHtml(page.title)}</title>`)) {
        problems.push(`${file} : mauvais titre`);
      }
      if (!html.includes(`<link rel="canonical" href="${urlOf(page)}">`)) {
        problems.push(`${file} : mauvaise adresse canonique`);
      }
      if (html.includes('name="robots"') === page.index) {
        problems.push(`${file} : noindex ${page.index ? 'en trop' : 'manquant'}`);
      }
    }
  }
  for (const file of ['404.html', 'sitemap.xml', 'og-image.png', 'favicon.ico']) {
    if (!fs.existsSync(path.join(siteDir, file))) problems.push(`${file} manquant`);
  }
  if (problems.length) {
    throw new Error(`Site incomplet, rien n'est publié :\n- ${problems.join('\n- ')}`);
  }
  const count = PAGES.reduce((n, p) => n + filesOf(p).length, 0);
  console.log(`   ${PAGES.length} routes vérifiées (${count} fichiers), 404.html et sitemap.xml.`);
}

// ---- La publication ---------------------------------------------------------------------------

// L'API de production doit répondre : sans elle, le site publié serait inutilisable (il n'a
// plus de mode démo). Pas de vérification pour --dry-run, qui ne publie rien.
if (!dryRun) {
  console.log('0/4 Vérification de l’API de production…');
  const envFile = fs.readFileSync(
    path.join(frontendDir, 'src/environments/environment.prod.ts'),
    'utf8',
  );
  const apiUrl = envFile.match(/apiUrl:\s*'([^']+)'/)?.[1];
  try {
    // Le service gratuit de Render peut dormir : on lui laisse une minute pour se réveiller.
    const res = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    console.error(`L'API ${apiUrl} ne répond pas (${err.message}) : publication annulée.`);
    process.exit(1);
  }
}

console.log('1/4 Compilation du site…');
run('npm run build', frontendDir);

let work;
if (dryRun) {
  work = path.join(frontendDir, 'dist', 'site');
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  console.log(`2/4 Aperçu local (--dry-run) dans ${work}`);
} else {
  console.log('2/4 Récupération du dépôt du site…');
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'fhemt-deploy-'));
  run(`git clone --depth 1 ${SITE_REPO} "${work}"`);
}

console.log('3/4 Copie des fichiers compilés et des pages…');
for (const entry of fs.readdirSync(work)) {
  if (entry !== '.git') fs.rmSync(path.join(work, entry), { recursive: true, force: true });
}
fs.cpSync(distDir, work, { recursive: true });
writePages(work);
fs.writeFileSync(path.join(work, 'CNAME'), DOMAIN + '\n');
fs.writeFileSync(path.join(work, '.nojekyll'), ''); // servir les fichiers tels quels
checkPages(work);

if (dryRun) {
  console.log('4/4 --dry-run : rien n’a été publié.');
  process.exit(0);
}

const sourceSha = read('git rev-parse --short HEAD', frontendDir);
fs.writeFileSync(
  path.join(work, 'README.md'),
  `# fhemt.me\n\nSite compilé de **Fhemt ?**, publié automatiquement par \`npm run deploy\`.\n\n` +
    `Ne pas modifier ici : le code source est dans https://github.com/RayenTouil/Fhemt- ` +
    `(version déployée : ${sourceSha}).\n`,
);

console.log('4/4 Publication…');
run('git add -A', work);
if (!read('git status --porcelain', work)) {
  console.log('Aucun changement : le site en ligne est déjà à jour.');
} else {
  const message = `deploy: ${sourceSha}` + (extra ? `\n\n${extra}` : '');
  const msgFile = path.join(work, '..', `fhemt-deploy-msg-${Date.now()}.txt`);
  fs.writeFileSync(msgFile, message);
  run(`git commit -q -F "${msgFile}"`, work);
  fs.rmSync(msgFile);
  run('git push origin HEAD', work);
  console.log(`Publié. Le site sera à jour sur https://${DOMAIN} dans une minute environ.`);
}
fs.rmSync(work, { recursive: true, force: true });
