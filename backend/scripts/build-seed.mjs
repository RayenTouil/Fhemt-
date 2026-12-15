// `npm run seed:build` : intègre les cours réels (data/packs/*.json) aux fichiers seed, puis
// copie les seeds dans le site public (frontend/public/demo), sauf credentials.json.
// Rien n'est écrit si un pack a un problème (réponse numérique fausse, leçon manquante…).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPack, checkUnique, composeSeed, describePack } from '../src/content/packs.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const packsDir = path.join(root, 'backend', 'data', 'packs');
const seedDir = path.join(root, 'backend', 'data', 'seed');
const demoDir = path.join(root, 'frontend', 'public', 'demo');
const CONTENT = ['courses', 'concepts', 'lessons', 'questions', 'exams', 'enrollments'];
const BACKEND_ONLY = ['credentials.json'];

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const files = fs.existsSync(packsDir) ? fs.readdirSync(packsDir).filter((f) => f.endsWith('.json')).sort() : [];
const packs = files.map((f) => readJson(path.join(packsDir, f)));
const base = Object.fromEntries(CONTENT.map((name) => [name, readJson(path.join(seedDir, `${name}.json`))]));

const problems = [...packs.flatMap((p, i) => checkPack(p, files[i])), ...checkUnique(packs, base)];
if (problems.length) {
  console.error(`${problems.length} problème(s), aucun fichier modifié :\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const seed = composeSeed(base, packs);
for (const name of CONTENT) fs.writeFileSync(path.join(seedDir, `${name}.json`), `${JSON.stringify(seed[name], null, 2)}\n`);
for (const file of fs.readdirSync(seedDir).filter((f) => f.endsWith('.json') && !BACKEND_ONLY.includes(f))) {
  fs.copyFileSync(path.join(seedDir, file), path.join(demoDir, file));
}
for (const p of packs) console.log(describePack(p));
console.log(`Seeds à jour (${packs.length} cours réels) et copiés dans frontend/public/demo.`);
