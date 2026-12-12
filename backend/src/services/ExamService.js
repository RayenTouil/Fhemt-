// LES EXAMENS BLANCS : lister ceux d'un cours, faire passer un examen (sans les réponses),
// corriger la copie, l'enregistrer et faire évoluer la maîtrise de chaque chapitre.
// Les règles (forme publique, correction, barème, mentions) sont dans shared/exam-rules.js,
// partagées avec le mode démo. Ce service va chercher les données et vérifie les droits :
// un examen se passe comme un quiz, si l'on est inscrit au cours (ou si l'on en est l'enseignant).
import { nextLevel } from '../../../shared/learning-rules.js';
import {
  EXAM_DIFFICULTY,
  examTotal,
  gradeExam,
  itemCount,
  publicExam,
  sectionPoints,
  timing,
} from '../../../shared/exam-rules.js';
import { NotFoundError } from '../domain/errors.js';

export class ExamService {
  constructor({ courses, concepts, exams, examAttempts, mastery, access }) {
    Object.assign(this, { courses, concepts, exams, examAttempts, mastery, access });
  }

  // GET /api/exams?courseId= : les examens d'un cours, avec mes résultats.
  async list(user, courseId) {
    const course = await this.courses.findById(String(courseId ?? ''));
    this.access.assertSee(user, course);
    const exams = await this.exams.findByCourse(course.id);
    return {
      exams: await Promise.all(
        exams.map(async (exam) => {
          const attempts = await this.examAttempts.findByUserAndExam(user.id, exam.id);
          return {
            id: exam.id,
            title: exam.title,
            session: exam.session ?? '',
            durationMinutes: exam.durationMinutes,
            documents: exam.documents ?? 'Documents non autorisés',
            total: examTotal(exam),
            itemCount: itemCount(exam),
            sections: exam.sections.map((s) => ({ title: s.title, points: sectionPoints(s) })),
            attempts: attempts.length,
            best: attempts.length ? Math.max(...attempts.map((a) => a.score)) : null,
            last: attempts[0] ? { score: attempts[0].score, submittedAt: attempts[0].submittedAt } : null,
          };
        }),
      ),
    };
  }

  async #examFor(user, examId) {
    const exam = await this.exams.findById(String(examId ?? ''));
    if (!exam) throw new NotFoundError('Examen introuvable.');
    const course = await this.courses.findById(exam.courseId);
    this.access.assertSee(user, course);
    if (!this.access.isEditor(user, course)) await this.access.assertStudy(user, course);
    return { exam, course };
  }

  // GET /api/exams/:id : l'examen à composer (sans réponses ni indices), les chapitres du cours
  // (pour le bilan par chapitre) et mes copies passées.
  async get(user, examId) {
    const { exam, course } = await this.#examFor(user, examId);
    const [attempts, chapters] = await Promise.all([this.examAttempts.findByUserAndExam(user.id, exam.id), this.concepts.findByCourse(course.id)]);
    return {
      exam: publicExam(exam),
      course: { id: course.id, title: course.title, code: course.code },
      concepts: chapters.map((c) => ({ id: c.id, title: c.title })),
      attempts: attempts.map(({ id, score, total, mention, submittedAt, minutes, late }) => ({ id, score, total, mention, submittedAt, minutes, late })),
    };
  }

  // POST /api/exams/:id/submit { responses: { [itemId]: réponse }, startedAt } : la copie.
  async submit(user, examId, body = {}) {
    const { exam, course } = await this.#examFor(user, examId);
    const ids = new Set(exam.sections.flatMap((s) => s.items.map((it) => it.id)));
    const raw = body.responses && typeof body.responses === 'object' ? body.responses : {};
    // Seules les réponses aux items de CET examen sont gardées.
    const responses = Object.fromEntries(Object.entries(raw).filter(([id]) => ids.has(id)));
    const result = gradeExam(exam, responses);
    const startedAt = typeof body.startedAt === 'string' ? body.startedAt : null;
    const { minutes, late } = timing(exam, startedAt ?? '');

    // La maîtrise suit l'examen (étudiants inscrits) : une mise à jour par chapitre, avec la
    // part des points obtenus, au poids d'un exercice « niveau examen ».
    const mastery = {};
    if (user.role === 'student' && (await this.access.canStudy(user, course))) {
      for (const [conceptId, { earned, points }] of Object.entries(result.concepts)) {
        if (!points) continue;
        const { before, after } = await this.mastery.update(user.id, conceptId, (current) => nextLevel(current, earned / points, EXAM_DIFFICULTY));
        mastery[conceptId] = { before: before ?? null, after };
      }
    }

    const attempt = await this.examAttempts.record({
      userId: user.id,
      examId: exam.id,
      courseId: course.id,
      startedAt,
      minutes,
      late,
      responses,
      score: result.score,
      total: result.total,
      mention: result.mention,
      sections: result.sections,
      concepts: result.concepts,
    });
    return { attemptId: attempt.id, submittedAt: attempt.submittedAt, minutes, late, mastery, ...result };
  }
}
