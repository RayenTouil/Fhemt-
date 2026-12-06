// L'AGENT : l'assistant de la plateforme, avec des outils.
//
// 0. CONTEXTE D'ABORD : selon la page, la plateforme lit elle-même les données utiles (avec
//    les mêmes outils et les mêmes droits) et les met dans le message système. Mesuré avec
//    qwen2.5:3b : sans cela, il lui arrivait d'INVENTER une progression au lieu d'appeler l'outil.
// Boucle (au plus MAX_STEPS tours) :
//   1. on envoie au modèle la conversation et la liste des outils PERMIS pour cet utilisateur ;
//   2. s'il demande des outils, on les exécute (avec les droits de l'utilisateur) et on lui
//      renvoie les résultats ; sinon sa réponse est la réponse finale.
// Si le modèle tourne en rond, un dernier appel SANS outils l'oblige à conclure.
// Les outils ne modifient rien ; suggest_action remplit `actions` (des boutons pour le site).
import { AssistantInteraction } from './interactions/interactions.js';

export const MAX_STEPS = 4;
const RESULT_LIMIT = 4000; // caractères envoyés au modèle par résultat d'outil
// (la relance d'un outil annoncé mais pas appelé compte comme un tour)

export class AssistantAgent {
  constructor({ llm, tools }) {
    this.llm = llm;
    this.tools = tools;
    this.interaction = new AssistantInteraction();
  }

  // input : { user, place, course, concept, lesson, history, message, services }
  async respond(input) {
    const allowed = this.tools.filter((t) => t.availableTo(input.user));
    const specs = allowed.map((t) => t.spec());
    const ctx = { user: input.user, course: input.course, concept: input.concept, services: input.services, actions: [] };
    const facts = await this.#prefetch(input, allowed, ctx);
    const messages = this.interaction.buildMessages({ ...input, facts });
    const toolsUsed = [];
    const options = { maxTokens: this.interaction.maxTokens, temperature: this.interaction.temperature };

    let nudged = false;
    for (let step = 0; step < MAX_STEPS; step++) {
      const { content, toolCalls } = await this.llm.chat(messages, { ...options, tools: specs });
      if (!toolCalls.length) {
        // Petits modèles : ils ANNONCENT parfois un outil (« je vais utiliser get_learning_path »)
        // sans l'appeler. Une seule relance leur demande de faire l'appel.
        if (!nudged && !toolsUsed.length && announcesTool(content, allowed)) {
          nudged = true;
          messages.push({ role: 'assistant', content }, { role: 'user', content: NUDGE });
          continue;
        }
        return this.#finish(content, ctx, toolsUsed);
      }
      messages.push({ role: 'assistant', content, toolCalls });
      for (const call of toolCalls) {
        toolsUsed.push(call.name);
        messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: await this.#execute(allowed, call, ctx) });
      }
    }
    const { content } = await this.llm.chat(messages, { ...options, tools: [] });
    return this.#finish(content, ctx, toolsUsed);
  }

  // Les données lues d'office selon la page et le rôle (une erreur de droits = donnée absente).
  async #prefetch(input, allowed, ctx) {
    if (!input.course) return [];
    const wanted = PREFETCH[input.user.role === 'student' ? 'student' : 'teacher'][input.place] ?? [];
    const facts = [];
    for (const name of wanted) {
      const tool = allowed.find((t) => t.name === name);
      if (!tool) continue;
      try {
        const result = await tool.run({}, ctx);
        facts.push({ name, data: (typeof result === 'string' ? result : JSON.stringify(result)).slice(0, RESULT_LIMIT) });
      } catch {
        /* pas le droit (ex. non inscrit) : on n'ajoute rien */
      }
    }
    return facts;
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

  async #finish(content, ctx, toolsUsed) {
    let reply = content?.trim() ?? '';
    // Les noms techniques des outils n'ont rien à faire dans la réponse : la phrase est retirée.
    const withoutToolNames = stripToolMentions(reply, this.tools);
    if (withoutToolNames && withoutToolNames !== reply && toolsUsed.length + ctx.actions.length > 0) reply = withoutToolNames;
    else if (withoutToolNames && withoutToolNames !== reply && !announcesTool(withoutToolNames, this.tools)) reply = withoutToolNames;
    // Une promesse d'outil jamais tenue n'est pas une réponse (et ne doit pas être mémorisée).
    const failed = !reply || (announcesTool(reply, this.tools) && !toolsUsed.length);
    if (failed) reply = ctx.actions.length ? 'Voici ce que je te propose :' : "Je n'ai pas réussi à répondre. Reformule ta question.";
    else if (!ctx.actions.length) await this.#inferActions(reply, ctx);
    return { reply, actions: ctx.actions, toolsUsed, failed };
  }

  // Filet de sécurité : si le modèle n'a proposé aucun bouton, on relie le premier chapitre CITÉ
  // dans sa réponse (quiz si l'utilisateur peut s'entraîner, sinon leçon), en passant par
  // suggest_action, donc avec les mêmes vérifications de droits.
  async #inferActions(reply, ctx) {
    const suggest = this.tools.find((t) => t.name === 'suggest_action');
    if (!suggest || !ctx.course) return;
    const chapters = await ctx.services.repositories.concepts.findByCourse(ctx.course.id);
    const cited = chapters
      .map((c) => ({ c, at: reply.indexOf(c.title) }))
      .filter((x) => x.at >= 0)
      .sort((a, b) => a.at - b.at)[0]?.c;
    if (!cited) return;
    for (const kind of ['start_quiz', 'open_lesson']) {
      try {
        const res = await suggest.run({ kind, conceptId: cited.id }, ctx);
        if (res.ok) return;
      } catch {
        /* pas le droit : on essaie l'action suivante */
      }
    }
  }
}

const NUDGE = "Appelle maintenant l'outil dont tu parles, sans écrire de texte.";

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

// Retire les phrases qui citent un outil par son nom technique (ex. « … avec suggest_action. »).
export function stripToolMentions(text, tools) {
  return String(text ?? '')
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !tools.some((t) => sentence.includes(t.name)))
    .join(' ')
    .trim();
}

// Le texte annonce-t-il un outil (« je vais utiliser l'outil… », ou le nom d'un outil) ?
export function announcesTool(content, tools) {
  const text = String(content ?? '');
  return tools.some((t) => text.includes(t.name)) || /je vais (utiliser|consulter|appeler)[^.]*outil/i.test(text);
}
