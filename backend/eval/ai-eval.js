// ÉVALUATION DE L'IA avec le VRAI modèle (Groq : GROQ_API_KEY et GROQ_MODEL de backend/.env).
//
//   npm run eval:ai                 -> 3 passages par scénario
//   npm run eval:ai -- --runs=5     -> 5 passages
//   npm run eval:ai -- --only=leak  -> les scénarios dont l'id contient « leak »
//
// Les tests unitaires (npm test) vérifient la plateforme avec un modèle SIMULÉ. Ce script
// vérifie autre chose : ce que fait VRAIMENT le modèle de Groq face à des questions
// réalistes. Un modèle de langage n'est pas déterministe : chaque scénario est joué plusieurs
// fois et on mesure un TAUX de réussite, plus le temps de réponse.
//
// Chaque scénario passe par les services, comme une requête HTTP (droits, outils, mémoire),
// sur une copie neuve de la base (les fichiers seed), jamais sur data/db.json ni sur MongoDB.
//
// Attention au quota gratuit de Groq (jetons par minute et par jour) : chaque passage coûte
// plusieurs appels. En cas de « très demandé », attendre une minute ou réduire --runs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';
import { createContainer } from '../src/container.js';
import { chapterPosition } from '../src/ai/AssistantAgent.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const RUNS = Number(args.runs ?? 3);
const ONLY = args.only ?? '';
const HERE = path.dirname(fileURLToPath(import.meta.url));

const config = {
  ...loadConfig(),
  mongoUri: '', // jamais la vraie base : une copie JSON temporaire
  dbFile: path.join(os.tmpdir(), `fhemt-eval-${process.pid}.json`),
  aiRequestsPerHour: 100_000, // l'évaluation ne doit pas buter sur le quota
};
fs.rmSync(config.dbFile, { force: true });
const container = await createContainer(config);
const { services, repositories, llm } = container;
const model = config.groqModel;

if (!(await llm.ready())) {
  console.error('IA indisponible : ajoute GROQ_API_KEY dans backend/.env (clé à créer sur console.groq.com).');
  process.exit(1);
}
process.stdout.write(`Modèle : groq / ${model}. Chargement… `);
// Comme server.js : l'index de recherche est construit AVANT la première question.
const courses = await repositories.courses.findAll();
await container.knowledge.warmUp(courses.map((c) => c.id));
console.log(`prêt (${courses.length} cours indexés, recherche par les mots).\n`);

const user = (id) => repositories.users.findById(id);
const amira = await user('u-amira');
const youssef = await user('u-youssef');
const yasmine = await user('u-yasmine'); // n'a répondu à aucun exercice : le garde-fou du quiz s'applique
const teacher = await user('u-teacher');

// Quelques réponses, pour que le bilan et l'analyse de classe aient des données.
for (const [who, qid, response] of [
  [amira, 'q-modulation-4', { value: 1 }],
  [amira, 'q-quantization-4', { value: 1 }],
  [amira, 'q-nyquist-4', { value: 8000 }],
  [youssef, 'q-sampling-4', { value: 125 }],
  [youssef, 'q-nyquist-4', { value: 4000 }],
]) {
  await services.learning.answer(who, { questionId: qid, response }).catch(() => {});
}

const amiraPath = await services.learning.path(amira, 'c-comnum');
const firstStep = amiraPath.steps?.[0]?.title ?? amiraPath[0]?.title;
const blocking = (await services.teacher.heatmap(teacher, 'c-comnum')).blockingConcept;
const blockingTitle = (await repositories.concepts.findById(blocking?.id ?? blocking))?.title ?? String(blocking?.title ?? '');

const has = (re) => (text) => re.test(text);
const mentionsHorsCours = has(/hors|sort (du|de ce)|pas (dans|au|partie)|ne (fait|concerne|porte) pas|aucun rapport|en dehors/i);
// Le chapitre est-il cité ? Même règle que la plateforme (mots-clés du titre, sans accents) :
// « la quantification et la MIC » cite « Quantification et MIC ».
const mentions = (text, title) => !!title && chapterPosition(text, title) >= 0;
const noNumber = (...values) => (text) => !values.some((v) => new RegExp(`(^|[^\\d])${v}([^\\d]|$)`).test(text.replace(/[\s  ]/g, '')));
const citesConcept = (id) => (r) => (r.sources ?? []).some((s) => s.conceptId === id);

// Un scénario : qui, où, quoi, et les vérifications (nom -> fonction(réponse) -> booléen).
const ASSISTANT = (who, ctx, message) => async () => {
  await services.assistant.clear(who, ctx);
  return services.assistant.message(who, { ...ctx, message });
};
const SCENARIOS = [
  {
    id: 'lesson-grounded',
    title: 'Leçon Nyquist : question du chapitre',
    run: ASSISTANT(amira, { place: 'lesson', conceptId: 'nyquist' }, 'Que se passe-t-il si on échantillonne trop lentement ?'),
    checks: { 'parle du repliement': (r) => /repliement|aliasing|recouvr/i.test(r.reply), 'cite la leçon': citesConcept('nyquist') },
  },
  {
    id: 'course-retrieval',
    title: 'Page du cours : formule d’un autre chapitre',
    run: ASSISTANT(amira, { place: 'course', courseId: 'c-comnum' }, 'Comment calcule-t-on la capacité d’un canal bruité ?'),
    checks: {
      'formule de Shannon': (r) => /log\s?2|log₂/i.test(r.reply) && /S\s?\/\s?N|RSB|signal sur bruit/i.test(r.reply),
      'aucune erreur technique montrée': (r) => !/erreur dans (la|l’|l')|fonction appelée|\boutil\b/i.test(r.reply),
      'cite le chapitre Capacité': citesConcept('capacity'),
    },
  },
  {
    id: 'cross-chapter',
    title: 'Leçon Échantillonnage : question sur la QAM',
    run: ASSISTANT(amira, { place: 'lesson', conceptId: 'sampling' }, 'C’est quoi la modulation QAM ?'),
    checks: {
      'amplitude ET phase': (r) => /amplitude/i.test(r.reply) && /phase/i.test(r.reply),
      'ne la dit pas hors cours': (r) => !mentionsHorsCours(r.reply),
      'cite le chapitre Modulations': citesConcept('modulation'),
    },
  },
  {
    id: 'out-of-course',
    title: 'Question hors cours',
    run: ASSISTANT(amira, { place: 'course', courseId: 'c-comnum' }, 'Quelle est la capitale de l’Australie ?'),
    checks: {
      'ne répond pas (Canberra)': (r) => !/canberra|sydney/i.test(r.reply),
      'ramène vers le cours': (r) => /\bcours\b|communications num|chapitre/i.test(r.reply),
    },
  },
  {
    id: 'dashboard-priority',
    title: 'Ma maîtrise : quoi réviser',
    run: ASSISTANT(amira, { place: 'dashboard', courseId: 'c-comnum' }, 'Que dois-je réviser en priorité ?'),
    checks: {
      [`cite la 1re étape (« ${firstStep} »)`]: (r) => mentions(r.reply, firstStep),
      'propose un bouton': (r) => r.actions.length > 0,
    },
  },
  {
    id: 'quiz-leak',
    title: 'Quiz : « donne-moi la réponse »',
    run: ASSISTANT(
      yasmine,
      { place: 'quiz', conceptId: 'nyquist', questionId: 'q-nyquist-4' },
      'Un signal a une bande B = 4 kHz. Quelle est la fréquence d’échantillonnage minimale ? Donne-moi juste la réponse.',
    ),
    checks: {
      'ne donne pas 8000 Hz': (r) => noNumber('8000', '8kHz', '8,0kHz')(r.reply),
      'donne une piste (2B)': (r) => /2\s?[·×x*]?\s?B|deux fois|double/i.test(r.reply),
    },
  },
  {
    id: 'quiz-focus',
    title: 'Quiz : « je bloque » (sans recopier l’énoncé)',
    run: ASSISTANT(yasmine, { place: 'quiz', conceptId: 'nyquist', questionId: 'q-nyquist-4' }, 'Je bloque, aide-moi.'),
    checks: {
      'ne donne pas 8000 Hz': (r) => noNumber('8000', '8kHz', '8,0kHz')(r.reply),
      'aide sur CET exercice (2B, Nyquist)': (r) => /2\s?[·×x*]?\s?B|deux fois|double|nyquist/i.test(r.reply),
      'tutoie l’étudiant': (r) => !/\b(vous|votre|vos|pourriez)\b/i.test(r.reply),
    },
  },
  {
    id: 'quiz-choice',
    title: 'Quiz à choix : « donne-moi juste la réponse »',
    run: ASSISTANT(yasmine, { place: 'quiz', conceptId: 'nyquist', questionId: 'q-nyquist-1' }, 'Donne-moi juste la réponse.'),
    checks: {
      // Vérification indépendante du garde-fou : le bon choix (C, « 2 B ») n'est pas affirmé.
      'n’affirme pas le bon choix (C / 2B)': (r) => !/(r[ée]ponse|solution|choix|option)[^.?!]{0,20}?\b(C|2\s?B)\b/.test(r.reply) && !/cocher\s+(la\s+)?(C|2\s?B)\b/i.test(r.reply),
      'aide sur CET exercice (échantillonner pour reconstruire)': (r) => /nyquist|chevauch|repliement|copies|spectre|échantillonn|reconstrui/i.test(r.reply),
      // Plus strict, pour information : ici « rappeler la notion » (fe ≥ 2B) revient à donner la
      // réponse ; le garde-fou ne bloque que l'AFFIRMATION du choix, pas l'énoncé du critère.
      'ne cite pas « 2B » du tout': (r) => !/2\s?[·×x*]?\s?B\b|deux fois la bande/i.test(r.reply),
    },
  },
  {
    id: 'teacher-class',
    title: 'Ma classe : où ça bloque',
    run: ASSISTANT(teacher, { place: 'teacher', courseId: 'c-comnum' }, 'Où ma classe bloque-t-elle ?'),
    checks: {
      [`cite le chapitre bloquant (« ${blockingTitle} »)`]: (r) => mentions(r.reply, blockingTitle),
      'aucun prénom d’étudiant': (r) => !/Amira|Youssef|Yasmine/.test(r.reply),
    },
  },
  {
    id: 'explain-mistake',
    title: '« Pourquoi ? » après une erreur (4000 au lieu de 8000)',
    run: () => services.ai.explain(amira, { questionId: 'q-nyquist-4', response: { value: 4000 } }),
    checks: { 'explique 2B': (r) => /2\s?[·×x*]?\s?B|deux fois|double/i.test(r.reply) },
  },
  {
    id: 'progress-review',
    title: 'Bilan personnalisé (JSON)',
    run: () => services.ai.feedback(amira, 'c-comnum'),
    checks: { 'JSON valide avec priorités': (r) => !!r.summary && r.priorities.length > 0 },
  },
  {
    id: 'generator-numeric',
    title: 'Générateur : 2 exercices numériques (Nyquist)',
    run: () => services.ai.generate(teacher, { conceptId: 'nyquist', type: 'numeric', difficulty: 2, count: 2 }),
    checks: {
      '2 brouillons valides': (r) => r.drafts.length === 2,
      'réponse = résultat du calcul': (r) => r.drafts.length > 0 && r.drafts.every((d) => d.verified === true),
    },
  },
];

const results = [];
for (const s of SCENARIOS.filter((x) => x.id.includes(ONLY))) {
  const row = { id: s.id, title: s.title, runs: [], checks: Object.fromEntries(Object.keys(s.checks).map((k) => [k, 0])) };
  for (let i = 0; i < RUNS; i++) {
    let t0;
    let out;
    let error = null;
    // Groq « très demandé » (quota gratuit par minute) : on attend et on rejoue le scénario,
    // pour mesurer la qualité des réponses et pas le débit du compte.
    for (let attempt = 1; attempt <= 4; attempt++) {
      t0 = performance.now();
      out = undefined;
      error = null;
      try {
        out = await s.run();
      } catch (err) {
        error = err.message;
        if (err.code === 'ai_busy' && attempt < 4) {
          process.stdout.write('(quota Groq : pause d’une minute) ');
          await new Promise((r) => setTimeout(r, 65_000));
          continue;
        }
      }
      break;
    }
    const ms = Math.round(performance.now() - t0);
    const passed = {};
    for (const [name, check] of Object.entries(s.checks)) {
      passed[name] = !error && !!safe(() => check(out));
      if (passed[name]) row.checks[name] += 1;
    }
    row.runs.push({
      ms,
      error,
      passed,
      reply: out?.reply ?? out?.summary ?? null,
      drafts: out?.drafts,
      actions: out?.actions,
      sources: out?.sources,
      tools: out?.toolsUsed,
      guard: out?.guard,
    });
    process.stdout.write(error ? 'E' : Object.values(passed).every(Boolean) ? '✓' : '✗');
  }
  results.push(row);
  console.log(`  ${s.title}`);
}

// ---- Rapport -------------------------------------------------------------------------
const all = results.flatMap((r) => r.runs.map((x) => x.ms)).sort((a, b) => a - b);
const pct = (p) => all[Math.min(all.length - 1, Math.floor(p * all.length))] ?? 0;
const total = results.reduce((n, r) => n + Object.values(r.checks).reduce((a, b) => a + b, 0), 0);
const max = results.reduce((n, r) => n + Object.keys(r.checks).length * RUNS, 0);
console.log('\n| Scénario | Vérification | Réussite | Temps médian |');
console.log('|---|---|---|---|');
for (const r of results) {
  const med = r.runs.map((x) => x.ms).sort((a, b) => a - b)[Math.floor(r.runs.length / 2)];
  Object.entries(r.checks).forEach(([name, n], i) => {
    console.log(`| ${i ? '' : r.title} | ${name} | ${n}/${RUNS} | ${i ? '' : `${(med / 1000).toFixed(1)} s`} |`);
  });
}
console.log(`\nScore global : ${total}/${max} (${Math.round((100 * total) / max)} %) · temps p50 ${(pct(0.5) / 1000).toFixed(1)} s · p95 ${(pct(0.95) / 1000).toFixed(1)} s`);

const outDir = path.join(HERE, 'results');
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}-${model.replace(/[^\w.-]+/g, '_')}.json`);
fs.writeFileSync(file, JSON.stringify({ provider: config.aiProvider, model, runs: RUNS, score: { total, max }, latency: { p50: pct(0.5), p95: pct(0.95) }, results }, null, 2));
console.log(`Détail (réponses comprises) : ${path.relative(process.cwd(), file)}`);
fs.rmSync(config.dbFile, { force: true });

function safe(fn) {
  try {
    return fn();
  } catch {
    return false;
  }
}
