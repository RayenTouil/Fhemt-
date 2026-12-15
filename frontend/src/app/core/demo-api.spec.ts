// Tests du mode démo : DemoApi doit appliquer les mêmes règles que le backend
// (création, mise à jour, droits d'accès), avec les fichiers seed servis par HttpClient.
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable, firstValueFrom } from 'rxjs';
import { AuthService } from './auth';
import { DEMO_PASSWORD, DemoApi } from './demo-api';
import { errorMessage, fieldErrors } from './api';
import { User } from './models';

// Un mini-cours de démonstration (les vrais fichiers sont dans public/demo).
const seeds: Record<string, object> = {
  'demo/courses.json': [
    {
      id: 'c1',
      code: 'C1',
      title: 'Cours 1',
      description: 'Le cours de test.',
      ownerId: 'u-prof',
      published: true,
    },
    {
      id: 'c2',
      code: 'C2',
      title: 'Cours 2',
      description: 'Le cours d’une collègue.',
      ownerId: 'u-autre',
      published: true,
    },
  ],
  'demo/enrollments.json': [{ userId: 'u-eleve', courseId: 'c1' }],
  'demo/lessons.json': [],
  'demo/concepts.json': [
    {
      id: 'a',
      courseId: 'c1',
      title: 'Concept A',
      short: 'A',
      summary: 'Le premier.',
      prerequisites: [],
    },
    {
      id: 'b',
      courseId: 'c1',
      title: 'Concept B',
      short: 'B',
      summary: 'Le second.',
      prerequisites: ['a'],
    },
    {
      id: 'z',
      courseId: 'c2',
      title: 'Concept Z',
      short: 'Z',
      summary: 'Un autre cours.',
      prerequisites: [],
    },
  ],
  'demo/questions.json': [
    {
      id: 'q1',
      conceptId: 'a',
      type: 'single-choice',
      difficulty: 1,
      hints: [],
      text: 'Question A ?',
      choices: ['Oui', 'Non'],
      correctIndex: 0,
      explanation: 'Parce que.',
    },
    {
      id: 'q2',
      conceptId: 'a',
      type: 'numeric',
      difficulty: 3,
      hints: ['Un indice.'],
      text: 'Combien vaut 2 × 4 000 ?',
      answer: 8000,
      tolerance: 0.02,
      unit: 'Hz',
      explanation: '2 × 4 000 = 8 000.',
    },
  ],
  'demo/users.json': [
    { id: 'u-eleve', email: 'eleve@fhemt.tn', name: 'Élève', role: 'student' },
    { id: 'u-prof', email: 'prof@fhemt.tn', name: 'Prof', role: 'teacher' },
  ],
  'demo/mastery.json': [],
  // Un examen blanc de 20 points : une question de cours, un exercice en deux étapes.
  'demo/exams.json': [
    {
      id: 'x1',
      courseId: 'c1',
      title: 'Examen blanc',
      session: 'Session de test',
      durationMinutes: 60,
      documents: 'Documents non autorisés',
      instructions: '',
      sections: [
        {
          title: 'Questions de cours',
          context: '',
          items: [
            {
              id: 'x1-c1',
              points: 4,
              conceptId: 'a',
              question: {
                type: 'single-choice',
                text: 'Vrai ou faux : A précède B ?',
                choices: ['Vrai', 'Faux'],
                correctIndex: 0,
                explanation: 'Vrai : B a A pour prérequis.',
              },
            },
          ],
        },
        {
          title: 'Exercice',
          context: 'Un exercice en deux étapes.',
          items: [
            {
              id: 'x1-e1',
              points: 16,
              conceptId: 'b',
              question: {
                type: 'multi-part',
                text: 'Calculs successifs.',
                explanation: 'a) 2 × 4 = 8. b) 8 + 2 = 10.',
                parts: [
                  { type: 'numeric', text: 'a) 2 × 4 ?', answer: 8, tolerance: 0.01, unit: '' },
                  { type: 'numeric', text: 'b) a) + 2 ?', answer: 10, tolerance: 0.01, unit: '' },
                ],
              },
            },
          ],
        },
      ],
    },
  ],
};
const student = (seeds['demo/users.json'] as User[])[0];
const teacher = (seeds['demo/users.json'] as User[])[1];

describe('DemoApi (mode démo)', () => {
  let api: DemoApi;
  let http: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(DemoApi);
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  // Lance un appel, répond aux demandes de fichiers seed, puis attend le résultat.
  async function run<T>(call: Observable<T>): Promise<T> {
    const result = firstValueFrom(call);
    for (const [url, body] of Object.entries(seeds)) {
      http.match(url).forEach((req) => req.flush(structuredClone(body)));
    }
    return result;
  }

  it('un enseignant crée une question : elle apparaît dans le quiz, sans la réponse', async () => {
    auth.setUser(teacher);
    const { question } = await run(
      api.createQuestion({
        conceptId: 'a',
        type: 'single-choice',
        difficulty: 1,
        hints: [],
        text: 'Une nouvelle question ?',
        choices: ['Vrai', 'Faux', 'Je ne sais pas'],
        correctIndex: 1,
        explanation: 'Voici pourquoi en détail.',
      }),
    );
    expect(question.id).toMatch(/^q-a-/);

    auth.setUser(student);
    const quiz = await run(api.quiz('a'));
    const seen = quiz.questions.find((q) => q.id === question.id);
    expect(seen).toBeTruthy();
    expect((seen as unknown as Record<string, unknown>)['correctIndex']).toBeUndefined();
  });

  it('un enseignant modifie une question existante', async () => {
    auth.setUser(teacher);
    const { question } = await run(
      api.updateQuestion('q1', {
        conceptId: 'a',
        type: 'single-choice',
        difficulty: 1,
        hints: [],
        text: 'Question A, version corrigée ?',
        choices: ['Oui', 'Non'],
        correctIndex: 1,
        explanation: 'Nouvelle explication complète.',
      }),
    );
    expect(question.text).toBe('Question A, version corrigée ?');
    const { questions } = await run(api.teacherQuestions('a'));
    expect(questions[0].correctIndex).toBe(1);
  });

  it('refuse une question invalide avec le détail par champ (400)', async () => {
    auth.setUser(teacher);
    const err = await run(
      api.createQuestion({
        conceptId: 'a',
        type: 'single-choice',
        difficulty: 1,
        hints: [],
        text: 'Court',
        choices: ['Oui', ''],
        correctIndex: 4,
        explanation: '',
      }),
    ).catch((e) => e);
    expect(err.status).toBe(400);
    expect(fieldErrors(err)['choices']).toBe('Un des choix est vide.');
    expect(fieldErrors(err)['text']).toBe('Au moins 10 caractères.');
  });

  it('un étudiant ne peut ni voir ni créer les questions avec réponses (403)', async () => {
    auth.setUser(student);
    const err = await run(api.teacherQuestions('a')).catch((e) => e);
    expect(err.status).toBe(403);
  });

  it('met à jour le profil (nom et préférences) sans toucher au rôle', async () => {
    auth.setUser(student);
    const { user } = await run(
      api.updateProfile({
        name: '  Élève modèle ',
        preferences: { uiMode: 'fiche', reduceMotion: true },
      }),
    );
    expect(user.name).toBe('Élève modèle');
    expect(user.role).toBe('student');
    expect(user.preferences).toEqual({ uiMode: 'fiche', reduceMotion: true });
  });

  it('enregistre un message de contact dans le localStorage, même sans compte', async () => {
    const res = await run(
      api.sendContact({
        name: 'Visiteur',
        email: 'v@exemple.tn',
        subject: 'Autre',
        message: 'Bonjour à toute l’équipe !',
      }),
    );
    expect(res.ok).toBe(true);
    const saved = JSON.parse(localStorage.getItem('fhemt.demo') ?? '{}');
    expect(saved.messages[0].email).toBe('v@exemple.tn');
  });

  it('mot de passe oublié : la fonction demande le serveur (503)', async () => {
    await expect(run(api.forgotPassword())).rejects.toMatchObject({
      status: 503,
      error: { error: 'Cette fonction nécessite le serveur.' },
    });
    await expect(run(api.resetPassword())).rejects.toMatchObject({
      status: 503,
    });
  });

  it('messagerie : la fonction demande le serveur (503)', async () => {
    const server = { status: 503, error: { error: 'Cette fonction nécessite le serveur.' } };
    await expect(run(api.inbox())).rejects.toMatchObject(server);
    await expect(run(api.inboxUnread())).rejects.toMatchObject(server);
    await expect(run(api.inboxThread())).rejects.toMatchObject(server);
    await expect(run(api.inboxReply())).rejects.toMatchObject(server);
  });

  it('une bonne réponse fait monter la maîtrise de 20 points', async () => {
    auth.setUser(student);
    const res = await run(api.answer('q1', { choiceIndex: 0 }));
    expect(res.isCorrect).toBe(true);
    expect(res.mastery).toEqual({ before: 0, after: 20, status: 'weak' });
  });

  it('connexion : le mot de passe de démonstration ouvre un compte du seed', async () => {
    const session = await run(api.login('Eleve@Fhemt.tn', DEMO_PASSWORD));
    expect(session.user.id).toBe('u-eleve');
    expect(session.token).toBeTruthy();
  });

  it('connexion : un mauvais mot de passe est refusé (401), sans dire si le compte existe', async () => {
    const wrong = await run(api.login('eleve@fhemt.tn', 'pas-le-bon')).catch((e) => e);
    const unknown = await run(api.login('personne@fhemt.tn', DEMO_PASSWORD)).catch((e) => e);
    expect(wrong.status).toBe(401);
    expect(errorMessage(wrong)).toBe(errorMessage(unknown));
  });

  it('inscription : un compte étudiant, puis la connexion avec son propre mot de passe', async () => {
    const { user } = await run(
      api.register({ email: 'nour@fhemt.tn', name: 'Nour', password: 'mot-de-passe-long' }),
    );
    expect(user.role).toBe('student');
    expect(localStorage.getItem('fhemt.demo')).not.toContain('mot-de-passe-long'); // jamais en clair
    expect((await run(api.login('nour@fhemt.tn', 'mot-de-passe-long'))).user.id).toBe(user.id);
    const taken = await run(
      api.register({ email: 'nour@fhemt.tn', name: 'Nour', password: 'mot-de-passe-long' }),
    ).catch((e) => e);
    expect(taken.status).toBe(409);
  });

  it('inscription : mot de passe trop court, avec le détail par champ (400)', async () => {
    const err = await run(api.register({ email: 'x@fhemt.tn', name: 'Xa', password: '123' })).catch(
      (e) => e,
    );
    expect(fieldErrors(err)['password']).toBe('Au moins 8 caractères.');
  });

  it('numérique difficile : juste dans la tolérance, et le gain dépend de la difficulté', async () => {
    auth.setUser(student);
    const quiz = await run(api.quiz('a'));
    expect(JSON.stringify(quiz.questions)).not.toContain('8000'); // la réponse n'est jamais envoyée
    const res = await run(api.answer('q2', { value: 8050 }));
    expect(res.isCorrect).toBe(true);
    expect(res.mastery.after).toBe(40); // difficulté 3 : +20 × 2
  });

  it('cours : un étudiant non inscrit voit le cours mais pas ses quiz (403), puis s’inscrit', async () => {
    auth.setUser(student);
    const { courses } = await run(api.courses());
    expect(courses.find((c) => c.id === 'c2')?.enrolled).toBe(false);
    const denied = await run(api.quiz('z')).catch((e) => e);
    expect(denied.status).toBe(403);
    const detail = await run(api.enroll('c2'));
    expect(detail.canStudy).toBe(true);
  });

  it('cours : un enseignant ne modifie pas le cours d’une collègue (403)', async () => {
    auth.setUser(teacher);
    const err = await run(
      api.saveLesson('z', {
        intro: 'Une introduction suffisante.',
        sections: [{ heading: 'X', body: 'Un texte suffisant.' }],
        formulas: [],
        example: null,
      }),
    ).catch((e) => e);
    expect(err.status).toBe(403);
  });

  it('cours : un enseignant crée un cours, un chapitre et sa leçon', async () => {
    auth.setUser(teacher);
    const { course } = await run(
      api.createCourse({
        title: 'Nouveau cours',
        code: 'neuf',
        description: 'Une description assez longue.',
        published: false,
      }),
    );
    expect(course.code).toBe('NEUF');
    const { concept } = await run(
      api.createConcept(course.id, {
        title: 'Chapitre 1',
        short: 'Ch1',
        summary: 'Le premier chapitre.',
        prerequisites: [],
      }),
    );
    await run(
      api.saveLesson(concept.id, {
        intro: 'Une introduction suffisante.',
        sections: [{ heading: 'Partie', body: 'Un texte suffisant.' }],
        formulas: [],
        example: null,
      }),
    );
    const { lesson } = await run(api.lesson(concept.id));
    expect(lesson?.sections[0].heading).toBe('Partie');
  });

  it('examen blanc : liste, sujet sans réponses, copie corrigée sur 20 avec crédit partiel', async () => {
    auth.setUser(student);
    const { exams } = await run(api.exams('c1'));
    expect(exams[0]).toMatchObject({ id: 'x1', total: 20, itemCount: 2, attempts: 0, best: null });

    const { exam, concepts } = await run(api.exam('x1'));
    expect(JSON.stringify(exam)).not.toMatch(/correctIndex|"answer"|explanation/);
    expect(concepts.map((c) => c.id)).toEqual(['a', 'b']);

    // Question de cours juste, partie a) juste, partie b) laissée blanche.
    const started = new Date(Date.now() - 20 * 60000).toISOString();
    const result = await run(
      api.submitExam(
        'x1',
        { 'x1-c1': { choiceIndex: 0 }, 'x1-e1': { parts: [{ value: 8 }, {}] } },
        started,
      ),
    );
    expect(result.score).toBe(12); // 4 + 16/2
    expect(result.mention).toBe('Assez bien');
    expect(result.minutes).toBe(20);
    expect(result.items.find((i) => i.id === 'x1-e1')?.answer.parts?.[1].answer).toBe(10);
    expect(result.mastery['a'].after).toBeGreaterThan(0);

    const after = await run(api.exams('c1'));
    expect(after.exams[0]).toMatchObject({ attempts: 1, best: 12 });
    // Un étudiant non inscrit au cours ne peut pas passer l'examen.
    auth.setUser({ ...student, id: 'u-autre' });
    const err = await firstValueFrom(api.exam('x1')).catch((e) => e);
    expect(err.status).toBe(403);
  });

  it('un visiteur qui revient reçoit le nouveau contenu (cours, examen) sans perdre le sien', async () => {
    // Sauvegarde d'une version plus ancienne du site : pas d'examen, une maîtrise à garder.
    localStorage.setItem(
      'fhemt.demo',
      JSON.stringify({
        users: seeds['demo/users.json'],
        courses: (seeds['demo/courses.json'] as { id: string }[]).filter((c) => c.id === 'c1'),
        enrollments: seeds['demo/enrollments.json'],
        concepts: seeds['demo/concepts.json'],
        lessons: [],
        questions: seeds['demo/questions.json'],
        mastery: [{ userId: 'u-eleve', conceptId: 'a', level: 55 }],
        messages: [],
        credentials: [],
      }),
    );
    auth.setUser(student);
    const { exams } = await run(api.exams('c1'));
    expect(exams.map((x) => x.id)).toEqual(['x1']);
    const catalogue = await run(api.courses());
    expect(catalogue.courses.map((c) => c.id).sort()).toEqual(['c1', 'c2']);
    const dash = await run(api.mastery('c1'));
    expect(dash.concepts.find((c) => c.id === 'a')?.level).toBe(55);
  });

  it('IA : désactivée en mode démo (la clé ne peut pas être publiée)', async () => {
    expect(await firstValueFrom(api.aiStatus())).toEqual({ enabled: false });
    const err = await firstValueFrom(api.assistantMessage()).catch((e) => e);
    expect(err.status).toBe(503);
  });

  afterEach(() => http.verify());
});
