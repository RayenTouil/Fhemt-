// LES OUTILS DE L'AGENT. Chaque outil est une classe : un nom, une description et un schéma
// JSON (que le modèle lit pour savoir quand et comment l'appeler), les rôles qui y ont droit,
// et run() qui fait le travail.
//
// Règles de sécurité (voir docs/annexes/AGENT.md) :
//   1. un outil ne fait que LIRE ou PROPOSER : aucun outil ne modifie une donnée ;
//   2. un outil passe par les mêmes services que l'API, donc par CourseAccessPolicy : l'agent ne
//      voit jamais plus que l'utilisateur à qui il parle ;
//   3. les données de classe sont anonymes (aucun nom d'étudiant).
import { buildHeatmap } from '../../../../shared/learning-rules.js';
import { chapterText } from '../interactions/Interaction.js';
import { calculate } from './calculator.js';

export class Tool {
  constructor({ name, description, parameters = { type: 'object', properties: {} }, roles = ['student', 'teacher', 'admin'] }) {
    if (new.target === Tool) throw new TypeError('Tool est abstraite.');
    Object.assign(this, { name, description, parameters, roles });
  }
  availableTo(user) {
    return this.roles.includes(user.role);
  }
  // Ce que voit le modèle.
  spec() {
    return { name: this.name, description: this.description, parameters: this.parameters };
  }
  /** @abstract  ctx : { user, course, concept, actions, services } */
  // eslint-disable-next-line no-unused-vars
  async run(args, ctx) {
    throw new Error(`${this.constructor.name}.run() n'est pas implémentée.`);
  }
}

const conceptParam = { conceptId: { type: 'string', description: 'id du chapitre (voir list_chapters)' } };

// Le cours visé : celui de l'outil, sinon le cours courant de la conversation.
async function courseOf(args, ctx) {
  if (args.courseId && args.courseId !== ctx.course?.id) {
    const course = await ctx.services.repositories.courses.findById(String(args.courseId));
    ctx.services.access.assertSee(ctx.user, course);
    return course;
  }
  if (!ctx.course) throw new Error('Aucun cours choisi : demande à l’utilisateur d’ouvrir un cours.');
  return ctx.course;
}

export class ListChaptersTool extends Tool {
  constructor() {
    super({
      name: 'list_chapters',
      description: 'Liste les chapitres du cours courant (id, titre, prérequis, leçon écrite ou non, nombre d’exercices).',
    });
  }
  async run(args, ctx) {
    const course = await courseOf(args, ctx);
    const { concepts } = await ctx.services.course.detail(ctx.user, course.id);
    return concepts.map((c) => ({ id: c.id, title: c.title, prerequisites: c.prerequisites, hasLesson: c.hasLesson, exercises: c.questionCount }));
  }
}

export class GetMyProgressTool extends Tool {
  constructor() {
    super({
      name: 'get_my_progress',
      description: "Lit la maîtrise de l'utilisateur dans le cours courant : niveau (0-100) et statut par chapitre, niveau global.",
    });
  }
  async run(args, ctx) {
    const course = await courseOf(args, ctx);
    const d = await ctx.services.learning.dashboard(ctx.user, course.id);
    return { overall: d.overall, masteredFrom: d.thresholds.mastered, chapters: d.concepts.map((c) => ({ id: c.id, title: c.title, level: c.level, status: c.status })) };
  }
}

export class GetLearningPathTool extends Tool {
  constructor() {
    super({
      name: 'get_learning_path',
      description: "Lit les prochaines étapes recommandées pour l'utilisateur dans le cours courant, chacune avec sa raison.",
    });
  }
  async run(args, ctx) {
    const course = await courseOf(args, ctx);
    return ctx.services.learning.path(ctx.user, course.id);
  }
}

export class GetLessonTool extends Tool {
  constructor() {
    super({
      name: 'get_lesson',
      description: "Lit la leçon d'un chapitre (sections, formules, exemple résolu) pour répondre à partir du cours.",
      parameters: { type: 'object', properties: conceptParam, required: ['conceptId'] },
    });
  }
  async run(args, ctx) {
    const { concept, lesson } = await ctx.services.course.lesson(ctx.user, String(args.conceptId ?? ''));
    return chapterText(concept, lesson);
  }
}

export class GetClassOverviewTool extends Tool {
  constructor() {
    super({
      name: 'get_class_overview',
      description: 'Lit la situation ANONYME de la classe dans le cours courant : moyenne par chapitre, chapitre bloquant, nombre d’étudiants en difficulté.',
      roles: ['teacher', 'admin'],
    });
  }
  async run(args, ctx) {
    const course = await courseOf(args, ctx);
    const heat = await ctx.services.teacher.heatmap(ctx.user, course.id);
    const anonymous = buildHeatmap(heat.concepts, heat.students.map((s, i) => ({ id: `e${i + 1}`, name: `Étudiant ${i + 1}`, levels: s.levels })));
    return {
      students: anonymous.students.length,
      chapters: heat.concepts.map((c) => ({
        id: c.id,
        title: c.title,
        average: anonymous.averages[c.id],
        below30: anonymous.students.filter((s) => (s.levels[c.id] ?? 100) < 30).length,
      })),
      blocking: anonymous.blockingConcept,
    };
  }
}

export class GetStudentQuestionsTool extends Tool {
  constructor() {
    super({
      name: 'get_student_questions',
      description: "Lit les dernières questions posées à l'assistant par les étudiants du cours, par chapitre, SANS les noms.",
      roles: ['teacher', 'admin'],
    });
  }
  async run(args, ctx) {
    const course = await courseOf(args, ctx);
    return ctx.services.assistant.studentQuestions(ctx.user, course.id, { limit: 20 });
  }
}

// Recherche dans TOUT le cours (pas seulement le chapitre courant). Les passages trouvés
// deviennent des sources numérotées, citables ([n]) et affichées sous la réponse.
export class SearchCourseTool extends Tool {
  constructor() {
    super({
      name: 'search_course',
      description: 'Cherche dans les leçons du cours courant les passages qui parlent d’une notion (formule, définition, exemple). Renvoie des extraits numérotés à citer avec [n].',
      parameters: { type: 'object', properties: { query: { type: 'string', description: 'la notion cherchée, en quelques mots' } }, required: ['query'] },
    });
  }
  async run(args, ctx) {
    const course = await courseOf(args, ctx);
    if (!ctx.knowledge) return { error: 'Recherche indisponible.' };
    const found = await ctx.knowledge.search(course.id, String(args.query ?? '').slice(0, 300), { k: 3 });
    if (!found.length) return { results: [], note: 'Rien dans le cours sur ce sujet.' };
    return { results: found.map((p) => ctx.cite(p)).map((p) => `[${p.n}] ${p.chapter} › ${p.heading} : ${p.text}`) };
  }
}

// Une calculatrice exacte : un petit modèle calcule mal de tête (voir calculator.js).
export class CalculateTool extends Tool {
  constructor() {
    super({
      name: 'calculate',
      description: 'Calcule exactement une expression numérique (ex. "3100 * log2(1 + 10^(30/10))"). Fonctions : log2, log10, ln, sqrt, exp, min, max ; constantes pi, e.',
      parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
    });
  }
  async run(args) {
    const expression = String(args.expression ?? '');
    try {
      const value = calculate(expression);
      return { expression, result: Number(value.toPrecision(10)) };
    } catch (err) {
      // Une formule avec des lettres n'est pas un calcul : le modèle doit répondre sans calculer
      // (et ne pas raconter l'erreur à l'utilisateur).
      const symbolic = /inconnue|inattendu/.test(err.message) && /[a-z]/i.test(expression);
      return {
        expression,
        error: symbolic
          ? 'Ce n’est pas un calcul numérique (il y a des lettres). Réponds sans calculer, avec la formule du cours, et ne parle pas de cette erreur.'
          : err.message,
      };
    }
  }
}

// Le seul outil « d'action » : il n'agit pas, il PROPOSE un bouton à l'utilisateur.
const ACTIONS = {
  open_lesson: { label: (c) => `Lire la leçon « ${c.title} »`, route: (c) => ['/lessons', c.id], needsConcept: true },
  start_quiz: { label: (c) => `S’entraîner sur « ${c.title} »`, route: (c) => ['/quiz', c.id], needsConcept: true, study: true },
  open_path: { label: () => 'Voir mon parcours', route: () => ['/path'], study: true },
  open_dashboard: { label: () => 'Voir ma maîtrise', route: () => ['/dashboard'], study: true },
  open_class: { label: () => 'Voir la carte de chaleur', route: () => ['/teacher'], edit: true },
  edit_lesson: { label: (c) => `Modifier la leçon « ${c.title} »`, route: (c) => ['/teacher/lessons', c.id], needsConcept: true, edit: true },
  edit_exercises: { label: () => 'Ouvrir l’éditeur d’exercices', route: () => ['/teacher/questions'], edit: true },
};

export class SuggestActionTool extends Tool {
  constructor() {
    super({
      name: 'suggest_action',
      description:
        "Propose à l'utilisateur un bouton pour ouvrir une page : open_lesson, start_quiz (avec conceptId), open_path, " +
        'open_dashboard ; pour un enseignant : open_class, edit_lesson (avec conceptId), edit_exercises.',
      parameters: {
        type: 'object',
        properties: { kind: { type: 'string', enum: Object.keys(ACTIONS) }, ...conceptParam },
        required: ['kind'],
      },
    });
  }
  async run(args, ctx) {
    const action = ACTIONS[args.kind];
    if (!action) return { ok: false, error: 'Action inconnue.' };
    let concept = null;
    let course = ctx.course;
    if (action.needsConcept) {
      ({ concept, course } = await ctx.services.course.conceptWithCourse(String(args.conceptId ?? '')));
    }
    if (!course && (action.study || action.edit)) return { ok: false, error: 'Aucun cours choisi.' };
    // Le bouton n'est proposé que si l'utilisateur a vraiment le droit d'ouvrir la page.
    if (course) {
      ctx.services.access.assertSee(ctx.user, course);
      if (action.edit && !ctx.services.access.isEditor(ctx.user, course)) return { ok: false, error: 'Réservé à l’enseignant du cours.' };
      if (action.study && !(await ctx.services.access.canStudy(ctx.user, course))) return { ok: false, error: 'Inscription au cours nécessaire.' };
    }
    const proposed = { kind: args.kind, label: action.label(concept), route: action.route(concept), courseId: course?.id ?? null };
    if (!ctx.actions.some((a) => a.label === proposed.label)) ctx.actions.push(proposed);
    return { ok: true, shown: proposed.label };
  }
}

export function createTools() {
  return [
    new ListChaptersTool(),
    new GetMyProgressTool(),
    new GetLearningPathTool(),
    new GetLessonTool(),
    new GetClassOverviewTool(),
    new GetStudentQuestionsTool(),
    new SearchCourseTool(),
    new CalculateTool(),
    new SuggestActionTool(),
  ];
}
