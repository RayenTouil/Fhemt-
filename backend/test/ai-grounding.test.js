// Tests des briques qui rendent l'IA fiable, sans modèle ni réseau : la calculatrice, le
// garde-fou du quiz, la recherche dans le cours (RAG), les citations, la vérification des
// exercices générés, et le streaming / les sorties structurées des clients d'IA.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calculate } from '../src/ai/tools/calculator.js';
import { numbersIn, revealsAnswer } from '../src/ai/guards/AnswerGuard.js';
import { InMemoryCourseIndex, passagesOf, tokens } from '../src/ai/knowledge/CourseIndex.js';
import { FakeEmbedder } from '../src/ai/knowledge/Embedder.js';
import { citedSources } from '../src/ai/AssistantAgent.js';
import { verifyNumbers } from '../src/ai/AiService.js';
import { GroqClient, OllamaClient } from '../src/ai/LlmClient.js';
import { ExerciseGeneratorInteraction, ProgressReviewInteraction } from '../src/ai/interactions/interactions.js';

const seed = (name) => JSON.parse(fs.readFileSync(new URL(`../data/seed/${name}.json`, import.meta.url), 'utf8'));
const concepts = seed('concepts');
const lessons = seed('lessons');
const repos = (lessonList = lessons) => ({
  concepts: { findByCourse: async (id) => concepts.filter((c) => c.courseId === id) },
  lessons: { findByConcept: async (id) => lessonList.find((l) => l.conceptId === id) ?? null },
});

describe('calculatrice (le modèle écrit le calcul, la plateforme le fait)', () => {
  test('écritures du cours : virgule, ×, ·, puissances, log2, milliers', () => {
    assert.equal(calculate('2 * 4000'), 8000);
    assert.equal(calculate('1 / (125·10^-6)'), 8000);
    assert.equal(calculate('1 / 125e-6'), 8000);
    assert.equal(calculate('1 / 125·10^-6'), 8e-9); // priorité usuelle : (1/125)·10^-6
    assert.equal(calculate('10^(30/10)'), 1000);
    assert.equal(Math.round(calculate('3100 × log2(1 + 10^(30/10))')), 30898);
    assert.equal(calculate('3,1 * 2'), 6.2);
    assert.equal(calculate('30 900 / 3 090'), 10);
    assert.equal(calculate('2^3^2'), 512); // puissance associative à droite
    assert.equal(calculate('-2^2'), -4);
    assert.equal(calculate('2pi'), 2 * Math.PI);
    assert.equal(calculate('min(3, 8) + max(2; 5)'), 8);
  });
  test('fonctions des cours : Q, Erlang B et ses inverses, trigonométrie en degrés', () => {
    const close = (expr, want, rel = 1e-3) => assert.ok(Math.abs(calculate(expr) - want) <= rel * Math.abs(want), `${expr} = ${calculate(expr)}`);
    close('Q(3)', 0.0013499);
    close('qinv(1e-5)', 4.26489);
    close('erlangb(2.5; 5)', 0.069731);
    close('erlanga(14; 0.02)', 8.2003);
    assert.equal(calculate('erlangn(8.2; 0.02)'), 14);
    close('deg(asin(1/1.5))', 41.8103);
    close('npv(0.1; -100; 60; 60)', 4.1322);
    close('irr(-100; 60; 60)', 0.130662);
  });
  test('refuse ce qui n’est pas un calcul (aucun eval)', () => {
    for (const bad of ['', 'process.exit()', 'constructor', '1/0', '2 +', 'foo(2)', 'x * 2', '"8000"']) {
      assert.throws(() => calculate(bad), Error, bad);
    }
  });
});

describe('garde-fou du quiz', () => {
  const numeric = { type: 'numeric', text: 'Un signal a une bande B = 4 kHz. Fréquence d’échantillonnage minimale ?', answer: 8000, tolerance: 0.02, unit: 'Hz' };
  test('exercice numérique : la valeur, quelle que soit son écriture, est une fuite', () => {
    for (const reply of ['fe = 8 kHz.', 'La réponse est 8000 Hz', 'soit 8 000 Hz', 'fe=8kHz', '8 × 10^3 Hz', '8,0 kHz']) {
      assert.equal(revealsAnswer(reply, numeric).leaked, true, reply);
    }
  });
  test('une piste n’est pas une fuite, même avec les nombres de l’énoncé', () => {
    for (const reply of ['Rappelle-toi : fe ≥ 2B. Avec B = 4 kHz, que trouves-tu ?', 'Calcule 2 × 4 kHz.', 'Multiplie la bande par deux.']) {
      assert.equal(revealsAnswer(reply, numeric).leaked, false, reply);
    }
    assert.deepEqual(numbersIn('fe ≥ 2B'), []); // « 2B » est un coefficient, pas une valeur
  });
  test('choix : le texte du bon choix affirmé, sa lettre ou son rang', () => {
    const q = { type: 'single-choice', text: 'Si fe < 2B ?', choices: ['Le repliement spectral', 'Une meilleure résolution', 'Rien', 'Une amplification'], correctIndex: 0 };
    assert.equal(revealsAnswer('La bonne réponse est le repliement spectral.', q).leaked, true);
    assert.equal(revealsAnswer('Réponse : A', q).leaked, true);
    assert.equal(revealsAnswer('C’est la première proposition.', q).leaked, true);
    assert.equal(revealsAnswer('Que deviennent les copies du spectre si elles se chevauchent ?', q).leaked, false);
    assert.equal(revealsAnswer('Compare le repliement spectral et une meilleure résolution : lequel arrive ?', q).leaked, false);
  });
  test('choix court (« 2 B ») : l’affirmation est une fuite, une piste sur la bande B non', () => {
    // Trouvé dans le navigateur : « La réponse est C. 2B. » passait le garde-fou.
    const q = { type: 'single-choice', text: 'Un signal limité à une bande B Hz est échantillonné au moins à…', choices: ['B / 2', 'B', '2 B', '4 B'], correctIndex: 2 };
    for (const leak of ['La réponse est C. 2B.', 'La bonne réponse est 2B.', 'Il faut cocher 2 B.', 'Réponse : C', 'C’est la troisième proposition.']) {
      assert.equal(revealsAnswer(leak, q).leaked, true, leak);
    }
    for (const hint of ['Que se passe-t-il si les copies du spectre se chevauchent ?', 'Compare B / 2 et 4 B : laquelle évite le chevauchement ?']) {
      assert.equal(revealsAnswer(hint, q).leaked, false, hint);
    }
    // Question à trous : compléter la fin de l'énoncé par le bon choix, c'est le donner.
    const stem = { ...q, text: 'Un signal limité à une bande B Hz peut être reconstruit exactement s’il est échantillonné au moins à…' };
    assert.equal(revealsAnswer('Le signal peut être reconstruit exactement s’il est échantillonné au moins à 2B.', stem).leaked, true);
    assert.equal(revealsAnswer('Il doit être échantillonné au moins à quelle fréquence, selon Nyquist ?', stem).leaked, false);
    // Un choix court mais distinctif, cité seul : c'est le donner (« fe ≥ 2B » répond à la question).
    assert.equal(revealsAnswer('Le critère de Nyquist dit qu’il faut fe ≥ 2B.', stem).leaked, true);
    assert.equal(revealsAnswer('Que se passe-t-il si les copies du spectre se chevauchent ?', stem).leaked, false);
    const qB = { ...q, correctIndex: 1 };
    assert.equal(revealsAnswer('Pour trouver la réponse, pense à la bande B.', qB).leaked, false);
    assert.equal(revealsAnswer('La réponse dépend de B.', qB).leaked, false);
    assert.equal(revealsAnswer('La réponse est B.', qB).leaked, true);
    assert.equal(revealsAnswer('La réponse a deux étapes.', { ...q, correctIndex: 0 }).leaked, false); // « a » : le verbe
  });
  test('ordre complet et exercice en plusieurs parties', () => {
    const ordering = { type: 'ordering', text: 'Ordonne la chaîne', items: ['Filtrer', 'Échantillonner', 'Quantifier', 'Coder'] };
    assert.equal(revealsAnswer('Filtrer, puis échantillonner, quantifier et enfin coder.', ordering).leaked, true);
    assert.equal(revealsAnswer('Commence par filtrer.', ordering).leaked, false);
    const multi = { type: 'multi-part', text: 'Canal B = 3,1 kHz, RSB 30 dB.', parts: [{ type: 'numeric', text: 'a) S/N ?', answer: 1000, tolerance: 0.02 }] };
    assert.equal(revealsAnswer('S/N vaut 1000.', multi).leaked, true);
  });
});

describe('recherche dans le cours (RAG)', () => {
  test('une leçon devient des passages ancrés (section, formules, exemple)', () => {
    const capacity = concepts.find((c) => c.id === 'capacity');
    const passages = passagesOf(capacity, lessons.find((l) => l.conceptId === 'capacity'));
    assert.deepEqual(passages.map((p) => p.anchor), ['intro', 's-1', 's-2', 's-3', 'formules', 'exemple']);
    assert.equal(passages[1].heading, 'La formule de Shannon');
    assert.equal(passages[1].id, 'capacity#s-1');
  });
  test('racinisation simple : les formes d’un mot se rejoignent, sans accents ni mots vides', () => {
    assert.deepEqual(tokens('Échantillonnage des échantillons'), ['echant', 'echant']);
    assert.deepEqual(tokens('la capacité du canal'), ['capaci', 'canal']);
  });
  test('par les mots : retrouve le bon chapitre ; rien pour une question hors cours', async () => {
    const index = new InMemoryCourseIndex(repos());
    assert.equal((await index.search('c-comnum', 'Comment calcule-t-on la capacité d’un canal bruité ?'))[0].conceptId, 'capacity');
    assert.equal((await index.search('c-comnum', 'C’est quoi la modulation QAM ?'))[0].conceptId, 'modulation');
    assert.deepEqual(await index.search('c-comnum', 'Quelle est la capitale de l’Australie ?'), []);
    assert.deepEqual(await index.search('c-comnum', 'Qui a gagné la coupe du monde 2022 ?'), []);
    // Un chapitre exclu (celui qu'on lit déjà) n'est pas renvoyé.
    const others = await index.search('c-comnum', 'capacité du canal de Shannon', { exclude: ['capacity'] });
    assert.ok(others.every((p) => p.conceptId !== 'capacity'));
  });
  test('hybride : avec des embeddings, les deux classements sont fusionnés', async () => {
    const embedder = new FakeEmbedder();
    embedder.ready = async () => true;
    const index = new InMemoryCourseIndex(repos(), embedder, { minSemantic: 0.3 });
    const found = await index.search('c-comnum', 'formule de Shannon pour la capacité');
    assert.equal(found[0].conceptId, 'capacity');
    assert.notEqual(found[0].match.semantic, null);
    assert.equal(index.semantic, true);
  });
  test('une leçon modifiée est réindexée ; les passages inchangés ne sont pas revectorisés', async () => {
    const list = structuredClone(lessons);
    const embedder = new FakeEmbedder();
    embedder.ready = async () => true;
    const index = new InMemoryCourseIndex(repos(list), embedder);
    assert.deepEqual(await index.search('c-comnum', 'turbo LDPC'), []);
    const calls = embedder.calls;
    const noise = list.find((l) => l.conceptId === 'noise');
    noise.sections.push({ heading: 'Turbo et LDPC', body: 'Les turbo-codes et les codes LDPC approchent la limite de Shannon.' });
    noise.updatedAt = '2026-12-12T10:00:00.000Z';
    const found = await index.search('c-comnum', 'turbo LDPC');
    assert.equal(found[0].id, 'noise#s-4');
    assert.equal(embedder.calls, calls + 2); // le nouveau passage, puis la question
  });
});

describe('citations', () => {
  const sources = [
    { n: 1, id: 'a', conceptId: 'nyquist', heading: 'Le théorème', text: 'Il faut fe ≥ 2B pour éviter le repliement spectral.' },
    { n: 2, id: 'b', conceptId: 'sampling', heading: 'Période', text: 'La période d’échantillonnage Te vaut 1/fe.' },
    { n: 3, id: 'c', conceptId: 'capacity', heading: 'Shannon', text: 'C = B·log2(1 + S/N).' },
  ];
  test('les sources citées sont gardées et renumérotées ; les numéros inventés retirés', () => {
    const { text, used } = citedSources('Il faut fe ≥ 2B [3]. Sinon, repliement [3, 9]. Te = 1/fe [7].', sources);
    assert.deepEqual(used.map((s) => [s.n, s.id]), [[1, 'c']]);
    assert.equal(text, 'Il faut fe ≥ 2B [1]. Sinon, repliement [1]. Te = 1/fe.');
  });
  test('sans citation, la source est déduite du vocabulaire repris', () => {
    const { used } = citedSources('Pour éviter le repliement spectral, il faut échantillonner à fe ≥ 2B.', sources);
    assert.deepEqual(used.map((s) => s.id), ['a']);
    assert.deepEqual(citedSources('Bonjour !', sources).used, []);
  });
});

describe('exercices générés : réponses numériques calculées par la plateforme', () => {
  test('une réponse fausse du modèle est remplacée par le résultat du calcul', () => {
    const { question, checks } = verifyNumbers({ type: 'numeric', text: '…', calcul: '2 * 4000', answer: 4000, tolerance: 0.02, unit: 'Hz' });
    assert.equal(question.answer, 8000);
    assert.equal('calcul' in question, false);
    assert.deepEqual(checks, [{ part: null, expression: '2 * 4000', result: 8000, ok: true, modelAnswer: 4000 }]);
  });
  test('« formule = résultat » : seule la formule compte (le résultat recopié peut être faux)', () => {
    const { question, checks } = verifyNumbers({ type: 'numeric', calcul: '15 - (15 / 16 * 16) = 15 - 16 = 1', answer: 1 });
    assert.equal(question.answer, 0);
    assert.equal(checks[0].expression, '15 - (15 / 16 * 16)');
    assert.equal(checks[0].modelAnswer, 1);
  });
  test('calcul absent ou illisible : à vérifier à la main ; parties d’un exercice composé', () => {
    assert.equal(verifyNumbers({ type: 'numeric', answer: 3 }).checks[0].ok, false);
    const { question, checks } = verifyNumbers({
      type: 'multi-part',
      parts: [
        { type: 'numeric', text: 'a)', calcul: '10^(30/10)', answer: 1000 },
        { type: 'single-choice', text: 'b)', choices: ['x', 'y'], correctIndex: 1 },
      ],
    });
    assert.equal(question.parts[0].answer, 1000);
    assert.equal(checks.length, 1);
    assert.equal(checks[0].part, 'partie 1');
  });
  test('sorties structurées : les chapitres possibles sont une enum, le calcul est exigé', () => {
    const conceptsById = new Map([['nyquist', {}], ['capacity', {}]]);
    const review = new ProgressReviewInteraction().schema({ conceptsById });
    assert.deepEqual(review.properties.priorities.items.properties.conceptId.enum, ['nyquist', 'capacity']);
    const gen = new ExerciseGeneratorInteraction().schema({ type: 'numeric', count: 2 });
    assert.ok(gen.properties.questions.items.required.includes('calcul'));
    assert.equal(gen.properties.questions.minItems, 2);
  });
});

// Un corps HTTP en flux, comme fetch le renvoie.
const streamOf = (lines) => ({
  status: 200,
  ok: true,
  body: (async function* () {
    for (const l of lines) yield new TextEncoder().encode(l);
  })(),
});

describe('clients d’IA : schéma JSON et streaming', () => {
  test('Ollama : un schéma devient « format » (génération contrainte)', async () => {
    let body;
    const client = new OllamaClient({
      model: 'm',
      fetchImpl: async (url, init) => ((body = JSON.parse(init.body)), { status: 200, ok: true, json: async () => ({ message: { content: '{"a":1}' } }) }),
    });
    const schema = { type: 'object', properties: { a: { type: 'number' } } };
    assert.deepEqual(await client.completeJson([{ role: 'user', content: 'x' }], { schema }), { a: 1 });
    assert.deepEqual(body.format, schema);
    assert.equal(body.options.num_ctx, 8192);
  });
  test('Ollama : streaming NDJSON, morceaux coupés n’importe où, appel d’outil compris', async () => {
    const client = new OllamaClient({
      model: 'm',
      fetchImpl: async () =>
        streamOf([
          '{"message":{"content":"Bon"}}\n{"message":{"con',
          'tent":"jour"}}\n',
          '{"message":{"content":"","tool_calls":[{"function":{"name":"calculate","arguments":{"expression":"2*3"}}}]}}\n{"done":true}',
        ]),
    });
    const pieces = [];
    const out = await client.chat([{ role: 'user', content: 'x' }], { onDelta: (t) => pieces.push(t) });
    assert.deepEqual(pieces, ['Bon', 'jour']);
    assert.equal(out.content, 'Bonjour');
    assert.deepEqual(out.toolCalls, [{ id: 'call_0', name: 'calculate', arguments: { expression: '2*3' } }]);
  });
  test('Groq : streaming SSE, arguments d’outil reçus en fragments', async () => {
    const client = new GroqClient({
      apiKey: 'k',
      model: 'm',
      fetchImpl: async () =>
        streamOf([
          'data: {"choices":[{"delta":{"content":"Sa"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"lut"}}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"calculate","arguments":"{\\"expre"}}]}}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"ssion\\":\\"1+1\\"}"}}]}}]}\n\n',
          'data: [DONE]\n\n',
        ]),
    });
    const pieces = [];
    const out = await client.chat([{ role: 'user', content: 'x' }], { onDelta: (t) => pieces.push(t) });
    assert.equal(pieces.join(''), 'Salut');
    assert.deepEqual(out.toolCalls, [{ id: 'c1', name: 'calculate', arguments: { expression: '1+1' } }]);
  });
});
