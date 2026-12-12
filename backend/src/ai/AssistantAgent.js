// L'AGENT : l'assistant de la plateforme, avec des outils.
//
// Une question suit toujours le même chemin (inspiré des assistants en production : Khanmigo,
// NotebookLM, Copilot) :
//   0. CONTEXTE D'ABORD : selon la page, la plateforme lit elle-même les données utiles (avec
//      les mêmes outils et les mêmes droits) et les met dans le message système. Mesuré avec
//      qwen2.5:3b : sans cela, il lui arrivait d'INVENTER une progression.
//   1. RECHERCHE DANS LE COURS (RAG) : les passages des leçons qui répondent à la question sont
//      donnés au modèle, numérotés [1], [2]… ; la réponse les cite et le site affiche les
//      sources (lien vers la bonne section de la leçon). Sans passage pertinent, le modèle le
//      sait : c'est ainsi qu'il reconnaît une question hors cours.
//   2. BOUCLE D'OUTILS (au plus MAX_STEPS tours) : le modèle reçoit les outils PERMIS pour cet
//      utilisateur ; s'il en demande, on les exécute (avec ses droits) et on lui renvoie les
//      résultats. S'il tourne en rond, un dernier appel SANS outils l'oblige à conclure.
//   3. GARDE-FOU DU QUIZ : pendant un exercice, une réponse qui donne la solution est réécrite,
//      puis remplacée par une piste de l'enseignant (guards/AnswerGuard.js).
//   4. FINITION : noms d'outils retirés, sources citées (ou déduites), boutons déduits.
//
// onEvent (facultatif) reçoit le déroulé, pour un affichage en direct comme dans ChatGPT :
//   { type: 'status', text }  « Je cherche dans le cours… »
//   { type: 'delta', text }   un morceau de la réponse
//   { type: 'reset' }         le texte streamé n'était pas la réponse finale (le modèle a
//                             finalement appelé un outil) : l'effacer
// Pendant un exercice non encore répondu, rien n'est streamé : la réponse est d'abord vérifiée.
import { revealsAnswer } from './guards/AnswerGuard.js';
import { tokens } from './knowledge/CourseIndex.js';
import { AssistantInteraction } from './interactions/interactions.js';

export const MAX_STEPS = 4;
const RESULT_LIMIT = 4000; // caractères envoyés au modèle par résultat d'outil
const RETRIEVE_K = 4; // extraits du cours au plus, en plus du chapitre courant
// (la relance d'un outil annoncé mais pas appelé compte comme un tour)

const STATUS = {
  get_my_progress: 'Je lis ta progression…',
  get_learning_path: 'Je consulte ton parcours…',
  list_chapters: 'Je parcours les chapitres…',
  get_lesson: 'Je lis la leçon…',
  get_class_overview: 'J’analyse la classe…',
  get_student_questions: 'Je lis les questions des étudiants…',
  search_course: 'Je cherche dans le cours…',
  calculate: 'Je calcule…',
  suggest_action: 'Je prépare un lien…',
};

export class AssistantAgent {
  constructor({ llm, tools, knowledge = null }) {
    this.llm = llm;
    this.tools = tools;
    this.knowledge = knowledge; // KnowledgeIndex, ou null (pas de recherche : la leçon courante suffit)
    this.interaction = new AssistantInteraction();
  }

  // input : { user, place, course, concept, lesson, focus, history, message, services }
  async respond(input, { onEvent = () => {} } = {}) {
    // Essayé puis retiré : ne proposer la calculatrice qu'aux questions avec des nombres. Mesuré :
    // la question hors cours tombait de 8/10 à 3/10 (changer la liste d'outils change le
    // comportement d'un petit modèle). Les erreurs racontées sont retirées dans #finish.
    const allowed = this.tools.filter((t) => t.availableTo(input.user));
    const specs = allowed.map((t) => t.spec());
    const sources = [];
    const ctx = {
      user: input.user,
      place: input.place,
      course: input.course,
      concept: input.concept,
      services: input.services,
      knowledge: this.knowledge,
      actions: [],
      sources,
      // Numérote un passage (une seule fois) et le garde comme source possible.
      cite: (p) => sources.find((s) => s.id === p.id) ?? (sources.push({ ...p, n: sources.length + 1 }), sources.at(-1)),
    };

    const facts = await this.#prefetch(input, allowed, ctx, onEvent);
    const passages = await this.#retrieve(input, ctx, onEvent);
    const messages = this.interaction.buildMessages({ ...input, facts, passages });
    const toolsUsed = [];
    // Exercice en cours, pas encore répondu : on vérifie AVANT d'afficher, donc pas de streaming.
    const guarded = !!input.focus && !input.focus.reveal;
    const options = { maxTokens: this.interaction.maxTokens, temperature: this.interaction.temperature };

    let nudged = false;
    let content = null;
    for (let step = 0; step < MAX_STEPS && content === null; step++) {
      let streamed = false;
      const onDelta = guarded
        ? undefined
        : (text) => {
            streamed = true;
            onEvent({ type: 'delta', text });
          };
      const out = await this.llm.chat(messages, { ...options, tools: specs, onDelta });
      if (!out.toolCalls.length) {
        // Petits modèles : ils ANNONCENT parfois un outil (« je vais utiliser get_learning_path »)
        // sans l'appeler. Une seule relance leur demande de faire l'appel.
        if (!nudged && !toolsUsed.length && announcesTool(out.content, allowed)) {
          nudged = true;
          if (streamed) onEvent({ type: 'reset' });
          messages.push({ role: 'assistant', content: out.content }, { role: 'user', content: NUDGE });
          continue;
        }
        content = out.content;
        break;
      }
      if (streamed) onEvent({ type: 'reset' });
      messages.push({ role: 'assistant', content: out.content, toolCalls: out.toolCalls });
      for (const call of out.toolCalls) {
        toolsUsed.push(call.name);
        if (STATUS[call.name]) onEvent({ type: 'status', text: STATUS[call.name] });
        messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: await this.#execute(allowed, call, ctx) });
      }
    }
    if (content === null) {
      const out = await this.llm.chat(messages, { ...options, tools: [], onDelta: guarded ? undefined : (text) => onEvent({ type: 'delta', text }) });
      content = out.content;
    }

    let guard = null;
    if (guarded) ({ content, guard } = await this.#guard(content, messages, options, input.focus, ctx, onEvent));
    return { ...(await this.#finish(content, ctx, toolsUsed)), ...(guard ? { guard } : {}) };
  }

  // Les données lues d'office selon la page et le rôle (une erreur de droits = donnée absente).
  async #prefetch(input, allowed, ctx, onEvent) {
    if (!input.course) return [];
    const wanted = PREFETCH[input.user.role === 'student' ? 'student' : 'teacher'][input.place] ?? [];
    const facts = [];
    for (const name of wanted) {
      const tool = allowed.find((t) => t.name === name);
      if (!tool) continue;
      onEvent({ type: 'status', text: STATUS[name] });
      try {
        const result = await tool.run({}, ctx);
        facts.push({ name, data: (typeof result === 'string' ? result : JSON.stringify(result)).slice(0, RESULT_LIMIT) });
      } catch {
        /* pas le droit (ex. non inscrit) : on n'ajoute rien */
      }
    }
    return facts;
  }

  // Les extraits du cours pour cette question : toute la leçon du chapitre courant (s'il y en a
  // un), puis les meilleurs passages des AUTRES chapitres. null = pas d'index (ancien comportement).
  async #retrieve(input, ctx, onEvent) {
    if (!this.knowledge || !input.course) return null;
    onEvent({ type: 'status', text: STATUS.search_course });
    try {
      const own = input.concept ? await this.knowledge.chapter(input.concept) : [];
      const options = { k: RETRIEVE_K - (own.length ? 2 : 0), exclude: input.concept ? [input.concept.id] : [] };
      let others = await this.knowledge.search(input.course.id, input.message, options);
      const followUp = !others.length && followUpQuery(input);
      if (followUp) others = await this.knowledge.search(input.course.id, followUp, options);
      return [...own, ...others].map((p) => ctx.cite(p));
    } catch (err) {
      console.warn(`Recherche dans le cours impossible : ${err.message}`);
      return null;
    }
  }

  async #execute(allowed, call, ctx) {
    const tool = allowed.find((t) => t.name === call.name);
    // Un outil non permis (ou inventé par le modèle) n'est jamais exécuté.
    if (!tool) return JSON.stringify({ error: `Outil « ${call.name} » indisponible.` });
    try {
      const result = await tool.run(call.arguments ?? {}, ctx);
      return (typeof result === 'string' ? result : JSON.stringify(result)).slice(0, RESULT_LIMIT);
    } catch (err) {
      return JSON.stringify({ error: err.message || 'Erreur.' });
    }
  }

  // Garde-fou du quiz : 1) la réponse donne la solution ? une réécriture est demandée ;
  // 2) toujours ? elle est remplacée par la piste de l'enseignant et par la section de la leçon
  //    qui traite l'exercice (une source cliquable), comme un tuteur dirait « relis le § 2 ».
  async #guard(content, messages, options, focus, ctx, onEvent) {
    let leak = revealsAnswer(content, focus.question);
    if (!leak.leaked) return { content, guard: null };
    onEvent({ type: 'status', text: 'Je reformule pour ne pas te donner la réponse…' });
    const retry = await this.llm.chat(
      [...messages, { role: 'assistant', content }, { role: 'user', content: REWRITE }],
      { ...options, tools: [] },
    );
    leak = revealsAnswer(retry.content, focus.question);
    if (retry.content?.trim() && !leak.leaked) return { content: retry.content, guard: 'rewritten' };
    const hint = focus.hints?.[0];
    const section = bestSection(focus, ctx.sources);
    return {
      content:
        'Pendant le quiz, je ne te donne pas la réponse : c’est en la cherchant que tu progresses. ' +
        (hint ? `Une piste : ${hint} ` : '') +
        (section
          ? `Relis la partie « ${section.heading} » de la leçon « ${section.chapter} » [${section.n}], puis dis-moi ce que tu en retiens.`
          : 'Relis la notion dans la leçon et écris la première étape du raisonnement.') +
        ' Je t’aide ensuite pas à pas.',
      guard: 'replaced',
    };
  }

  async #finish(content, ctx, toolsUsed) {
    let reply = content?.trim() ?? '';
    // Les noms techniques des outils, et les erreurs internes racontées (« il semble qu'il y ait
    // eu une erreur dans la fonction appelée »), n'ont rien à faire dans la réponse.
    reply = stripInternalErrors(reply);
    const withoutToolNames = stripToolMentions(reply, this.tools);
    if (withoutToolNames && withoutToolNames !== reply && toolsUsed.length + ctx.actions.length > 0) reply = withoutToolNames;
    else if (withoutToolNames && withoutToolNames !== reply && !announcesTool(withoutToolNames, this.tools)) reply = withoutToolNames;
    // Une promesse d'outil jamais tenue n'est pas une réponse (et ne doit pas être mémorisée).
    const failed = !reply || (announcesTool(reply, this.tools) && !toolsUsed.length);
    if (failed) reply = ctx.actions.length ? 'Voici ce que je te propose :' : "Je n'ai pas réussi à répondre. Reformule ta question.";
    const { text, used } = citedSources(reply, ctx.sources);
    if (!failed) {
      reply = text;
      if (!ctx.actions.length) await this.#inferActions(reply, used, ctx);
    }
    return { reply, actions: ctx.actions, sources: failed ? [] : used.map(publicSource), toolsUsed, failed };
  }

  // Filet de sécurité : si le modèle n'a proposé aucun bouton, on en déduit un, en passant par
  // suggest_action (donc avec les mêmes vérifications de droits) :
  //   - le bouton SUIT LES SOURCES : le chapitre de la première source utilisée (mesuré : sur la
  //     leçon Nyquist, le verbe « échantillonner » faisait proposer le quiz « Échantillonnage ») ;
  //   - sans source (tableau de bord…), le premier chapitre cité par son nom (chapterPosition) ;
  //   - étudiant : quiz s'il peut s'entraîner, sinon leçon ; sur le quiz de ce chapitre, la
  //     leçon (il est déjà en train de s'entraîner) ;
  //   - enseignant : modifier la leçon (c'est d'elle que partent les réponses), sinon la lire.
  async #inferActions(reply, used, ctx) {
    const suggest = this.tools.find((t) => t.name === 'suggest_action');
    if (!suggest || !ctx.course) return;
    let conceptId = used[0]?.conceptId;
    if (!conceptId) {
      const chapters = await ctx.services.repositories.concepts.findByCourse(ctx.course.id);
      conceptId = chapters
        .map((c) => ({ c, at: chapterPosition(reply, c.title) }))
        .filter((x) => x.at >= 0)
        .sort((a, b) => a.at - b.at)[0]?.c.id;
    }
    if (!conceptId) return;
    const practising = ctx.place === 'quiz' && conceptId === ctx.concept?.id;
    const kinds = ctx.user.role !== 'student' ? ['edit_lesson', 'open_lesson'] : practising ? ['open_lesson'] : ['start_quiz', 'open_lesson'];
    for (const kind of kinds) {
      try {
        const res = await suggest.run({ kind, conceptId }, ctx);
        if (res.ok) return;
      } catch {
        /* pas le droit : on essaie l'action suivante */
      }
    }
  }
}

const NUDGE = "Appelle maintenant l'outil dont tu parles, sans écrire de texte.";
const REWRITE =
  "Ta réponse donne la solution de l'exercice en cours, c'est interdit pendant le quiz. Réécris-la SANS le résultat, " +
  'sans la valeur finale, sans le bon choix et sans énoncer la règle qui le donne : une seule piste (un exemple, une ' +
  'conséquence), puis une question à l’étudiant.';

// La section de la leçon qui traite l'exercice : celle du chapitre qui partage le plus de mots
// avec l'énoncé et ses choix (hors introduction, trop générale).
function bestSection(focus, sources) {
  const { question, publicView } = focus;
  const words = new Set(tokens([publicView.text, ...(publicView.choices ?? []), ...(publicView.items ?? [])].join(' ')));
  return sources
    .filter((s) => s.conceptId === question.conceptId && s.anchor !== 'intro')
    .map((s) => ({ s, shared: tokens(`${s.heading} ${s.text}`).filter((w) => words.has(w)).length }))
    .sort((a, b) => b.shared - a.shared)[0]?.s;
}

// Quelles données lire d'office, selon le rôle et la page.
const PREFETCH = {
  student: {
    dashboard: ['get_my_progress', 'get_learning_path'],
    path: ['get_learning_path', 'get_my_progress'],
    course: ['get_my_progress'],
    lesson: ['get_my_progress'],
    quiz: ['get_my_progress'],
  },
  teacher: {
    teacher: ['get_class_overview'],
    course: ['get_class_overview'],
    editor: ['list_chapters'],
  },
};

// Une RELANCE (« et pour la 16-QAM ? », « pourquoi ça ? ») n'a pas de sens seule : si elle ne
// trouve rien, on la cherche avec la question précédente. Seulement si elle en a l'air : une
// nouvelle question hors cours juste après une question du cours doit rester sans extrait.
const FOLLOW_UP = /^(et|mais|alors|donc|pourquoi|comment ça|encore|plus|un autre|une autre|explique|détaille|précise|donne|montre)\b|\b(ça|cela|celui|celle|ceux|lequel|laquelle|le même|la même)\b/i;
function followUpQuery({ message, history = [] }) {
  if (tokens(message).length >= 4 || !FOLLOW_UP.test(message.trim())) return null;
  const previous = [...history].reverse().find((m) => m.role === 'user')?.content;
  return previous ? `${previous} ${message}` : null;
}

// Où la réponse cite-t-elle ce chapitre (-1 : pas du tout) ? Un modèle ne recopie pas le titre
// exact (mesuré : « la quantification et la MIC » pour « Quantification et MIC ») : le chapitre
// est cité si les MOTS-CLÉS du début de son titre y sont (racines, sans accents ni mots vides).
export function chapterPosition(reply, title) {
  const keys = tokens(title).slice(0, 2);
  if (!keys.length) return -1;
  const words = tokens(reply);
  const positions = keys.map((k) => words.indexOf(k));
  return positions.every((p) => p >= 0) ? Math.min(...positions) : -1;
}

// Les sources réellement utilisées : celles que la réponse cite ([2]) ; sinon, celles dont elle
// reprend le vocabulaire (un petit modèle oublie souvent de citer). Les numéros cités qui
// n'existent pas sont retirés du texte ; les sources gardées sont renumérotées 1, 2, 3…
export function citedSources(reply, sources) {
  if (!sources.length) return { text: reply.replace(/\s?\[\d+(?:\s*[,;]\s*\d+)*\]/g, ''), used: [] };
  const byN = new Map(sources.map((s) => [s.n, s]));
  const citedNs = [...reply.matchAll(/\[(\d+(?:\s*[,;]\s*\d+)*)\]/g)].flatMap((m) => m[1].split(/[,;]/).map((x) => Number(x.trim())));
  let used = [...new Set(citedNs)].filter((n) => byN.has(n)).map((n) => byN.get(n));
  if (!used.length) used = attribute(reply, sources);
  const renumber = new Map(used.map((s, i) => [s.n, i + 1]));
  const text = reply
    .replace(/\[(\d+(?:\s*[,;]\s*\d+)*)\]/g, (all, list) => {
      const kept = [...new Set(list.split(/[,;]/).map((x) => renumber.get(Number(x.trim()))).filter(Boolean))];
      return kept.length ? `[${kept.join(', ')}]` : '';
    })
    .replace(/\s+([.,])/g, '$1') // l'espace laissée par un numéro retiré (pas avant « : ! ? », typographie française)
    .replace(/ {2,}/g, ' ')
    .trim();
  return { text, used: used.map((s) => ({ ...s, n: renumber.get(s.n) })) };
}

// Attribution sans citation : les passages qui partagent le plus de mots porteurs de sens
// (4 lettres et plus) avec la réponse ; au plus 3, et au moins 3 mots en commun.
function attribute(reply, sources) {
  const words = new Set(tokens(reply).filter((w) => w.length >= 4));
  if (!words.size) return [];
  return sources
    .map((s) => ({ s, shared: new Set(tokens(`${s.heading} ${s.text}`).filter((w) => words.has(w))).size }))
    .filter((x) => x.shared >= 3)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, 3)
    .sort((a, b) => a.s.n - b.s.n)
    .map((x) => x.s);
}

// Ce que le site reçoit d'une source : de quoi afficher « [1] Chapitre › Section » et ouvrir
// la leçon à la bonne section (pas le texte entier).
function publicSource(s) {
  return { n: s.n, conceptId: s.conceptId, chapter: s.chapter, heading: s.heading, route: ['/lessons', s.conceptId], fragment: s.anchor };
}

// Retire les phrases qui citent un outil par son nom technique (ex. « … avec suggest_action. »).
export function stripToolMentions(text, tools) {
  return String(text ?? '')
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !tools.some((t) => sentence.includes(t.name)))
    .join(' ')
    .trim();
}

// Retire les phrases où le modèle raconte une erreur interne (calcul refusé, outil en échec),
// sauf si la réponse n'est faite que de cela.
const INTERNAL = /erreur dans (la|l['’]|le) ?(fonction|expression|calcul|outil|appel)|fonction appel[ée]e|je vais réessayer|réessayer avec (la|une) bonne/i;
export function stripInternalErrors(text) {
  const sentences = String(text ?? '').split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !INTERNAL.test(s));
  return kept.length ? kept.join(' ').trim() : String(text ?? '').trim();
}

// Le texte annonce-t-il un outil (« je vais utiliser l'outil… », ou le nom d'un outil) ?
export function announcesTool(content, tools) {
  const text = String(content ?? '');
  return tools.some((t) => text.includes(t.name)) || /je vais (utiliser|consulter|appeler)[^.]*outil/i.test(text);
}
