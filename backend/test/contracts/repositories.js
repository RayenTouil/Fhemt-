// LES TESTS DE CONTRAT des repositories : une seule suite, lancée sur CHAQUE implémentation
// (repositories-json.test.js et repositories-mongo.test.js). Si les deux passent, les services
// peuvent utiliser l'une ou l'autre sans voir de différence.
//
// `open()` renvoie une base NEUVE remplie avec les seeds (comptes de démonstration compris) :
// { repos, close }. Chaque test part donc des mêmes données.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as contracts from '../../src/repositories/contracts.js';

const CONTRACTS = {
  courses: contracts.CourseRepository,
  enrollments: contracts.EnrollmentRepository,
  concepts: contracts.ConceptRepository,
  lessons: contracts.LessonRepository,
  questions: contracts.QuestionRepository,
  users: contracts.UserRepository,
  credentials: contracts.CredentialRepository,
  mastery: contracts.MasteryRepository,
  answers: contracts.AnswerRepository,
  contactMessages: contracts.ContactMessageRepository,
  passwordResets: contracts.PasswordResetRepository,
  inboxThreads: contracts.InboxRepository,
  directMessages: contracts.DirectMessageRepository,
  conversations: contracts.ConversationRepository,
  exams: contracts.ExamRepository,
  examAttempts: contracts.ExamAttemptRepository,
};

/**
 * @param {string} label le nom de l'implémentation (« JSON », « MongoDB »)
 * @param {() => Promise<{ repos: object, close: () => Promise<void> }>} open
 * @param {Record<string, object[]>} seed les fichiers seed, pour connaître les données attendues
 * @param {{ skip?: string|false }} options
 */
export function defineRepositoryContract(label, open, seed, { skip = false } = {}) {
  describe(`Contrat des repositories : ${label}`, { skip }, () => {
    let repos;
    let close;
    beforeEach(async () => {
      ({ repos, close } = await open());
    });
    afterEach(async () => {
      await close();
    });

    const firstCourse = seed.courses[0];
    const conceptsOf = (courseId) => seed.concepts.filter((c) => c.courseId === courseId);
    const firstConcept = conceptsOf(firstCourse.id)[0];
    const questionsOf = (conceptId) => seed.questions.filter((q) => q.conceptId === conceptId);
    const student = seed.users.find((u) => u.role === 'student');

    it('chaque repository respecte son contrat', () => {
      for (const [name, Contract] of Object.entries(CONTRACTS)) {
        assert.ok(repos[name] instanceof Contract, `${name} doit étendre ${Contract.name}`);
      }
    });

    it('utilisateurs : lecture, e-mail sans casse, rôle, création, modification', async () => {
      assert.deepEqual(await repos.users.findById(student.id), seed.users.find((u) => u.id === student.id));
      assert.equal(await repos.users.findById('inconnu'), null);
      assert.equal((await repos.users.findByEmail(student.email.toUpperCase())).id, student.id);
      assert.equal(await repos.users.findByEmail('personne@fhemt.tn'), null);
      assert.deepEqual(
        (await repos.users.findByRole('teacher')).map((u) => u.id),
        seed.users.filter((u) => u.role === 'teacher').map((u) => u.id),
      );

      const created = await repos.users.create({ email: 'Nouveau@Fhemt.TN', name: 'Nouveau', role: 'student' });
      assert.match(created.id, /^u-/);
      assert.equal(created.email, 'nouveau@fhemt.tn');
      assert.deepEqual(await repos.users.findByEmail('nouveau@fhemt.tn'), created);

      await repos.users.update(student.id, { preferences: { uiMode: 'fiche' } });
      const updated = await repos.users.update(student.id, { name: 'Autre nom', preferences: { reduceMotion: true } });
      assert.equal(updated.name, 'Autre nom');
      assert.deepEqual(updated.preferences, { ...student.preferences, uiMode: 'fiche', reduceMotion: true });
      assert.ok(updated.updatedAt);
      assert.deepEqual(await repos.users.findById(student.id), updated);
      assert.equal(await repos.users.update('inconnu', { name: 'X' }), null);

      await repos.users.setPasswordChangedAt(student.id, '2026-12-01T10:00:00.000Z');
      assert.equal((await repos.users.findById(student.id)).passwordChangedAt, '2026-12-01T10:00:00.000Z');
    });

    it('mot de passe oublié : demande, lecture par empreinte, usage unique', async () => {
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      const first = await repos.passwordResets.create({ userId: student.id, tokenHash: 'a'.repeat(64), expiresAt });
      assert.match(first.id, /^pr-/);
      assert.equal(first.usedAt, null);
      assert.deepEqual(await repos.passwordResets.findByTokenHash('a'.repeat(64)), first);
      assert.equal(await repos.passwordResets.findByTokenHash('b'.repeat(64)), null);

      const [one, two] = await Promise.all([repos.passwordResets.markUsed(first.id), repos.passwordResets.markUsed(first.id)]);
      assert.deepEqual([one, two].sort(), [false, true]); // une seule des deux réussit
      assert.ok((await repos.passwordResets.findByTokenHash('a'.repeat(64))).usedAt);
      assert.equal(await repos.passwordResets.markUsed('inconnu'), false);

      const second = await repos.passwordResets.create({ userId: student.id, tokenHash: 'c'.repeat(64), expiresAt });
      const other = await repos.passwordResets.create({ userId: 'u-autre', tokenHash: 'd'.repeat(64), expiresAt });
      await repos.passwordResets.invalidateForUser(student.id);
      assert.ok((await repos.passwordResets.findByTokenHash(second.tokenHash)).usedAt);
      assert.equal((await repos.passwordResets.findByTokenHash(other.tokenHash)).usedAt, null);
    });

    it('les objets renvoyés sont des copies', async () => {
      const user = await repos.users.findById(student.id);
      user.role = 'admin';
      assert.equal((await repos.users.findById(student.id)).role, 'student');
      const [course] = await repos.courses.findAll();
      course.title = 'modifié';
      assert.equal((await repos.courses.findAll())[0].title, firstCourse.title);
    });

    it('cours : liste dans l’ordre, code sans casse, création, modification', async () => {
      assert.deepEqual(await repos.courses.findAll(), seed.courses);
      assert.equal((await repos.courses.findByCode(firstCourse.code.toLowerCase())).id, firstCourse.id);
      assert.equal(await repos.courses.findByCode('INCONNU.*'), null);

      const created = await repos.courses.create({ code: 'TEST-1', title: 'Cours test', description: 'Un cours de test.', ownerId: 'u-teacher', published: false });
      assert.match(created.id, /^c-/);
      assert.ok(created.createdAt);
      assert.deepEqual((await repos.courses.findAll()).at(-1), created); // ajouté à la fin
      assert.deepEqual(await repos.courses.findById(created.id), created);

      const updated = await repos.courses.update(created.id, { title: 'Nouveau titre', published: true });
      assert.equal(updated.title, 'Nouveau titre');
      assert.equal(updated.published, true);
      assert.equal(updated.code, 'TEST-1');
      assert.ok(updated.updatedAt);
      assert.equal(await repos.courses.update('inconnu', { title: 'X' }), null);
    });

    it('inscriptions : lecture, inscription sans doublon', async () => {
      const mine = seed.enrollments.filter((e) => e.userId === student.id).map((e) => e.courseId);
      assert.deepEqual(await repos.enrollments.courseIdsForUser(student.id), mine);
      assert.equal(await repos.enrollments.isEnrolled(student.id, mine[0]), true);
      assert.deepEqual(
        await repos.enrollments.userIdsForCourse(firstCourse.id),
        seed.enrollments.filter((e) => e.courseId === firstCourse.id).map((e) => e.userId),
      );

      const other = seed.courses.find((c) => !mine.includes(c.id));
      assert.equal(await repos.enrollments.isEnrolled(student.id, other.id), false);
      await repos.enrollments.enroll(student.id, other.id);
      await repos.enrollments.enroll(student.id, other.id); // une deuxième fois : sans effet
      assert.deepEqual(await repos.enrollments.courseIdsForUser(student.id), [...mine, other.id]);
      assert.equal(await repos.enrollments.isEnrolled(student.id, other.id), true);
    });

    it('chapitres : dans l’ordre du cours, ajout à la fin, modification', async () => {
      assert.deepEqual(await repos.concepts.findByCourse(firstCourse.id), conceptsOf(firstCourse.id));
      assert.deepEqual(await repos.concepts.findById(firstConcept.id), firstConcept);
      assert.equal(await repos.concepts.findById('inconnu'), null);

      const created = await repos.concepts.create({ courseId: firstCourse.id, title: 'Nouveau chapitre', short: 'Nouveau', prerequisites: [], summary: 'Un chapitre de test.' });
      assert.match(created.id, /^k-/);
      assert.deepEqual((await repos.concepts.findByCourse(firstCourse.id)).at(-1), created);
      const updated = await repos.concepts.update(created.id, { title: 'Titre modifié' });
      assert.equal(updated.title, 'Titre modifié');
      assert.equal(updated.courseId, firstCourse.id);
      assert.equal(await repos.concepts.update('inconnu', { title: 'X' }), null);
    });

    it('leçons : lecture, remplacement complet, chapitres qui ont une leçon', async () => {
      const lesson = seed.lessons.find((l) => l.conceptId === firstConcept.id);
      assert.deepEqual(await repos.lessons.findByConcept(firstConcept.id), lesson);
      assert.equal(await repos.lessons.findByConcept('inconnu'), null);
      assert.deepEqual(await repos.lessons.conceptIdsWithLesson([firstConcept.id, 'inconnu']), [firstConcept.id]);

      const saved = await repos.lessons.save(firstConcept.id, { intro: 'Nouvelle introduction.', sections: [], updatedBy: 'u-teacher' });
      assert.equal(saved.conceptId, firstConcept.id);
      assert.ok(saved.updatedAt);
      assert.equal(saved.formulas, undefined); // les anciens champs disparaissent
      assert.deepEqual(await repos.lessons.findByConcept(firstConcept.id), saved);

      const fresh = await repos.concepts.create({ courseId: firstCourse.id, title: 'Sans leçon', short: 'Sans', prerequisites: [], summary: 'Un chapitre de test.' });
      await repos.lessons.save(fresh.id, { intro: 'Une leçon toute neuve.', sections: [] });
      assert.deepEqual(await repos.lessons.conceptIdsWithLesson([fresh.id]), [fresh.id]);
    });

    it('exercices : lecture dans l’ordre, comptage, création, modification', async () => {
      const expected = questionsOf(firstConcept.id);
      assert.deepEqual(await repos.questions.findByConcept(firstConcept.id), expected);
      assert.deepEqual(await repos.questions.findById(expected[0].id), expected[0]);
      assert.equal(await repos.questions.findById('inconnu'), null);
      assert.deepEqual(await repos.questions.countByConcept([firstConcept.id, 'inconnu']), { [firstConcept.id]: expected.length });

      const created = await repos.questions.create({ conceptId: firstConcept.id, type: 'mcq', text: 'Une question de test ?', choices: ['A', 'B'], correctIndex: 0, explanation: 'Parce que A.', createdBy: 'u-teacher' });
      assert.ok(created.id.startsWith(`q-${firstConcept.id}-`));
      assert.deepEqual((await repos.questions.findByConcept(firstConcept.id)).at(-1), created);
      const updated = await repos.questions.update(created.id, { text: 'Question modifiée ?', updatedBy: 'u-teacher' });
      assert.equal(updated.text, 'Question modifiée ?');
      assert.deepEqual(updated.choices, ['A', 'B']);
      assert.equal(await repos.questions.update('inconnu', { text: 'X' }), null);
    });

    it('mots de passe : lecture, remplacement, création', async () => {
      const row = seed.credentials.find((c) => c.userId === student.id);
      assert.equal(await repos.credentials.findHashByUserId(student.id), row.passwordHash);
      assert.equal(await repos.credentials.findHashByUserId('inconnu'), null);
      await repos.credentials.save(student.id, 'scrypt:sel:nouvelle');
      assert.equal(await repos.credentials.findHashByUserId(student.id), 'scrypt:sel:nouvelle');
      await repos.credentials.save('u-nouveau', 'scrypt:sel:autre');
      assert.equal(await repos.credentials.findHashByUserId('u-nouveau'), 'scrypt:sel:autre');
    });

    it('maîtrise : lecture groupée, mise à jour avant/après', async () => {
      const levels = Object.fromEntries(seed.mastery.filter((m) => m.userId === student.id).map((m) => [m.conceptId, m.level]));
      assert.deepEqual(await repos.mastery.levelsForUser(student.id), levels);
      const both = await repos.mastery.levelsForUsers([student.id, 'u-personne']);
      assert.deepEqual(both.get(student.id), levels);
      assert.deepEqual(both.get('u-personne'), {});

      assert.deepEqual(await repos.mastery.update('u-x', 'k-test', (cur) => (cur ?? 0) + 2), { before: undefined, after: 2 });
      assert.deepEqual(await repos.mastery.update('u-x', 'k-test', (cur) => cur * 10), { before: 2, after: 20 });
      assert.deepEqual(await repos.mastery.levelsForUser('u-x'), { 'k-test': 20 });
    });

    it('maîtrise : 50 mises à jour simultanées sont toutes comptées', async () => {
      await Promise.all(Array.from({ length: 50 }, () => repos.mastery.update('u-x', 'k-course', (cur) => (cur ?? 0) + 1)));
      assert.equal((await repos.mastery.levelsForUser('u-x'))['k-course'], 50);
    });

    it('réponses : de la plus récente à la plus ancienne, limite, tous les étudiants', async () => {
      for (const [userId, correct] of [['u-a', true], ['u-b', false], ['u-a', false], ['u-a', true]]) {
        await repos.answers.record({ userId, conceptId: firstConcept.id, questionId: 'q-1', correct });
      }
      await repos.answers.record({ userId: 'u-a', conceptId: 'autre', questionId: 'q-2', correct: true });

      const mine = await repos.answers.findRecent({ userId: 'u-a', conceptIds: [firstConcept.id] });
      assert.deepEqual(mine.map((a) => a.correct), [true, false, true]);
      assert.ok(mine.every((a) => a.at && a.userId === 'u-a' && a.conceptId === firstConcept.id));
      assert.equal((await repos.answers.findRecent({ userId: 'u-a', conceptIds: [firstConcept.id], limit: 2 })).length, 2);
      const everyone = await repos.answers.findRecent({ conceptIds: [firstConcept.id] });
      assert.deepEqual(everyone.map((a) => a.userId), ['u-a', 'u-a', 'u-b', 'u-a']);
    });

    it('conversations de l’assistant : ajout, limite, note, suppression', async () => {
      const where = { courseId: firstCourse.id, conceptId: firstConcept.id };
      const first = await repos.conversations.append('u-a', 't1', where, [
        { role: 'user', content: 'Bonjour' },
        { role: 'assistant', content: 'Bonjour !' },
      ]);
      assert.equal(first.userId, 'u-a');
      assert.equal(first.threadKey, 't1');
      assert.equal(first.courseId, firstCourse.id);
      assert.equal(first.conceptId, firstConcept.id);
      assert.ok(first.createdAt && first.updatedAt);
      assert.equal(first.messages.length, 2);
      assert.ok(first.messages.every((m) => m.id.startsWith('msg-') && m.at));

      const kept = await repos.conversations.append('u-a', 't1', where, [
        { role: 'user', content: 'Question ?' },
        { role: 'assistant', content: 'Réponse.' },
      ], 3);
      assert.deepEqual(kept.messages.map((m) => m.content), ['Bonjour !', 'Question ?', 'Réponse.']);
      assert.deepEqual(await repos.conversations.find('u-a', 't1'), kept);
      assert.equal(await repos.conversations.find('u-a', 'autre'), null);

      const answer = kept.messages.at(-1);
      assert.equal(await repos.conversations.rate('u-a', 't1', answer.id, 'up'), true);
      assert.equal((await repos.conversations.find('u-a', 't1')).messages.at(-1).rating, 'up');
      assert.equal(await repos.conversations.rate('u-a', 't1', answer.id, null), true);
      assert.equal((await repos.conversations.find('u-a', 't1')).messages.at(-1).rating, undefined);
      assert.equal(await repos.conversations.rate('u-a', 't1', kept.messages[1].id, 'up'), false); // message de l'étudiant
      assert.equal(await repos.conversations.rate('u-b', 't1', answer.id, 'up'), false); // pas son fil

      await repos.conversations.append('u-b', 't2', { courseId: 'c-autre', conceptId: null }, [{ role: 'user', content: 'Salut' }]);
      assert.deepEqual((await repos.conversations.findByCourse(firstCourse.id)).map((c) => c.userId), ['u-a']);

      assert.equal(await repos.conversations.remove('u-a', 't1'), true);
      assert.equal(await repos.conversations.remove('u-a', 't1'), false);
      assert.equal(await repos.conversations.find('u-a', 't1'), null);
    });

    it('messagerie : fils (sans doublon), non-lus, ordre', async () => {
      const first = await repos.inboxThreads.findOrCreate({ participants: ['u-teacher', 'u-amira'], courseId: 'c-1' });
      assert.match(first.id, /^th-/);
      assert.deepEqual(first.participants, ['u-amira', 'u-teacher']); // triés
      assert.equal(first.pairKey, 'u-amira|u-teacher');
      assert.deepEqual(first.unread, { 'u-amira': 0, 'u-teacher': 0 });
      assert.equal(first.lastMessage, null);
      // Même paire, même cours, dans l'autre sens : le même fil.
      assert.equal((await repos.inboxThreads.findOrCreate({ participants: ['u-amira', 'u-teacher'], courseId: 'c-1' })).id, first.id);
      const [x, y] = await Promise.all([
        repos.inboxThreads.findOrCreate({ participants: ['u-amira', 'u-teacher'], courseId: 'c-2' }),
        repos.inboxThreads.findOrCreate({ participants: ['u-teacher', 'u-amira'], courseId: 'c-2' }),
      ]);
      assert.equal(x.id, y.id); // deux créations simultanées : un seul fil
      const adminThread = await repos.inboxThreads.findOrCreate({ participants: ['u-admin', 'u-amira'], courseId: null });
      assert.equal(adminThread.courseId, null);

      await repos.inboxThreads.recordMessage(first.id, 'u-amira', { senderId: 'u-teacher', preview: 'Bonjour', at: '2026-12-01T10:00:00.000Z' });
      await repos.inboxThreads.recordMessage(first.id, 'u-amira', { senderId: 'u-teacher', preview: 'Tu es là ?', at: '2026-12-01T10:05:00.000Z' });
      await repos.inboxThreads.recordMessage(x.id, 'u-teacher', { senderId: 'u-amira', preview: 'Oui', at: '2026-12-01T09:00:00.000Z' });
      const thread = await repos.inboxThreads.findById(first.id);
      assert.deepEqual(thread.lastMessage, { senderId: 'u-teacher', preview: 'Tu es là ?', at: '2026-12-01T10:05:00.000Z' });
      assert.equal(thread.unread['u-amira'], 2);
      assert.equal(await repos.inboxThreads.unreadTotal('u-amira'), 2);
      assert.equal(await repos.inboxThreads.unreadTotal('u-teacher'), 1);
      assert.equal(await repos.inboxThreads.unreadTotal('u-personne'), 0);

      // Ses fils, du plus récent au plus ancien (le fil sans message est daté de sa création).
      const mine = (await repos.inboxThreads.findForUser('u-amira')).map((t) => t.id);
      assert.deepEqual(mine, [adminThread.id, first.id, x.id]);
      assert.deepEqual((await repos.inboxThreads.findForUser('u-teacher')).map((t) => t.id), [first.id, x.id]);

      await repos.inboxThreads.markRead(first.id, 'u-amira');
      assert.equal(await repos.inboxThreads.unreadTotal('u-amira'), 0);
      assert.equal(await repos.inboxThreads.findById('inconnu'), null);
    });

    it('messagerie : messages d’un fil, du plus ancien au plus récent', async () => {
      const sent = [];
      for (const text of ['un', 'deux', 'trois']) sent.push(await repos.directMessages.create({ threadId: 'th-1', senderId: 'u-a', text }));
      await repos.directMessages.create({ threadId: 'th-2', senderId: 'u-b', text: 'ailleurs' });
      assert.match(sent[0].id, /^dm-/);
      assert.ok(sent[0].at);
      assert.deepEqual(await repos.directMessages.findByThread('th-1'), sent);
      assert.deepEqual((await repos.directMessages.findByThread('th-1', 2)).map((m) => m.text), ['deux', 'trois']);
      assert.deepEqual(await repos.directMessages.findByThread('inconnu'), []);
    });

    it('messages de contact : création et liste', async () => {
      const created = await repos.contactMessages.create({ name: 'Test', email: 't@t.tn', subject: 'Autre', message: 'Bonjour à tous' });
      assert.match(created.id, /^m-/);
      assert.ok(created.createdAt);
      assert.deepEqual(await repos.contactMessages.findAll(), [created]);
    });

    it('examens blancs et copies : lecture, enregistrement, ordre', async () => {
      const exam = seed.exams[0];
      assert.deepEqual(await repos.exams.findByCourse(exam.courseId), seed.exams.filter((x) => x.courseId === exam.courseId));
      assert.deepEqual(await repos.exams.findById(exam.id), exam);
      assert.equal(await repos.exams.findById('inconnu'), null);

      const older = await repos.examAttempts.record({ userId: 'u-a', examId: exam.id, courseId: exam.courseId, score: 5, total: 20, submittedAt: '2026-01-01T10:00:00.000Z' });
      const newer = await repos.examAttempts.record({ userId: 'u-a', examId: exam.id, courseId: exam.courseId, score: 12, total: 20, submittedAt: '2026-01-02T10:00:00.000Z' });
      const other = await repos.examAttempts.record({ userId: 'u-b', examId: exam.id, courseId: exam.courseId, score: 8, total: 20 });
      assert.match(older.id, /^att-/);
      assert.ok(other.submittedAt);
      assert.deepEqual(await repos.examAttempts.findByUserAndExam('u-a', exam.id), [newer, older]);
      assert.deepEqual(await repos.examAttempts.findByExam(exam.id), [older, newer, other]);
      assert.deepEqual(await repos.examAttempts.findByExam('inconnu'), []);
    });
  });
}
