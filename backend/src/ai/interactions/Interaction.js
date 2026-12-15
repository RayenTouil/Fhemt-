// UNE INTERACTION avec l'IA = un rôle, des règles, des données et un format de sortie.
//
// Patron de méthode : run() fait toujours la même chose (construire les messages, appeler le
// modèle en texte ou en JSON, vérifier la réponse) ; chaque sous-classe ne définit que
//   - system(input)       : le message système (rôle + règles de policy.js + données du cours)
//   - conversation(input) : les messages qui suivent (question, historique…)
//   - parse(raw, input)   : la vérification de la sortie (par défaut : le texte tel quel)
// Les interactions ne vérifient PAS les droits ni le quota : c'est le rôle d'AiService, qui
// les appelle après CourseAccessPolicy et RateLimiter.
export class Interaction {
  constructor({ id, audience, output = 'text', maxTokens = 600, temperature = 0.3 }) {
    if (new.target === Interaction) throw new TypeError('Interaction est abstraite.');
    this.id = id; // ex. 'tutor'
    this.audience = audience; // 'student' | 'teacher'
    this.output = output; // 'text' | 'json'
    this.maxTokens = maxTokens;
    this.temperature = temperature;
  }

  async run(llm, input) {
    const messages = this.buildMessages(input);
    const options = { maxTokens: this.maxTokens, temperature: this.temperature };
    const raw =
      this.output === 'json'
        ? await llm.completeJson(messages, { ...options, schema: this.schema(input) ?? undefined })
        : await llm.complete(messages, options);
    return this.parse(raw, input);
  }

  // Pour une sortie JSON : le SCHÉMA que la réponse doit respecter (ex. un identifiant de
  // chapitre est une « enum » des chapitres réels). Groq répond en mode JSON, puis parse()
  // vérifie la forme et écarte ce qui n'existe pas (un chapitre inventé n'est jamais affiché).
  schema() {
    return null;
  }

  buildMessages(input) {
    return [{ role: 'system', content: this.system(input) }, ...this.conversation(input)];
  }

  /** @abstract */
  system() {
    throw new Error(`${this.constructor.name}.system() n'est pas implémentée.`);
  }

  /** @abstract */
  conversation() {
    throw new Error(`${this.constructor.name}.conversation() n'est pas implémentée.`);
  }

  parse(raw) {
    return raw;
  }
}

// Le chapitre (et sa leçon) en texte, pour l'envoyer au modèle.
export function chapterText(concept, lesson) {
  const lines = [`Chapitre : ${concept.title}`, `Résumé : ${concept.summary}`];
  if (!lesson) return [...lines, '(Pas encore de leçon écrite pour ce chapitre.)'].join('\n');
  lines.push(`Introduction : ${lesson.intro}`);
  for (const s of lesson.sections) lines.push(`## ${s.heading}\n${s.body}`);
  if (lesson.formulas.length) {
    lines.push('Formules :', ...lesson.formulas.map((f) => `- ${f.label} : ${f.expression}${f.note ? ` (${f.note})` : ''}`));
  }
  if (lesson.example) {
    lines.push(
      `Exemple : ${lesson.example.statement}`,
      ...lesson.example.steps.map((s, i) => `${i + 1}. ${s}`),
      `Résultat : ${lesson.example.result}`,
    );
  }
  return lines.join('\n');
}
