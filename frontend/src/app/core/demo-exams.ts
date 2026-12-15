// LES EXAMENS BLANCS DU MODE DÉMO : les mêmes règles que ExamService (backend), dans
// shared/exam-rules.js. Ce module est chargé à la demande par DemoApi (import dynamique) :
// il ne pèse pas sur le premier affichage du site.
import { Observable, of } from 'rxjs';
import { isCourseEditor } from '@fhemt/shared/access-rules.js';
import {
  EXAM_DIFFICULTY,
  ExamSource,
  examTotal,
  gradeExam,
  itemCount,
  publicExam,
  sectionPoints,
  timing,
} from '@fhemt/shared/exam-rules.js';
import { nextLevel } from '@fhemt/shared/learning-rules.js';
import {
  Concept,
  Course,
  CourseRef,
  ExamAttemptSummary,
  ExamResponse,
  ExamResult,
  ExamSummary,
  QuizAnswer,
  User,
} from './models';

// Une copie rendue, gardée dans le localStorage avec le reste de l'état du mode démo.
export interface StoredAttempt extends ExamAttemptSummary {
  userId: string;
  examId: string;
  courseId: string;
  responses: Record<string, QuizAnswer>;
}

// Ce que DemoApi prête à ce module : son état et ses vérifications de droits.
export interface ExamHost {
  state: {
    courses: Course[];
    concepts: Concept[];
    exams: ExamSource[];
    examAttempts: StoredAttempt[];
    mastery: { userId: string; conceptId: string; level: number }[];
  };
  me: User;
  fail(status: number, error: string): Observable<never>;
  seeOrFail(course: Course | undefined): Observable<never> | null;
  studyOrFail(course: Course | undefined): Observable<never> | null;
  isEnrolled(courseId: string): boolean;
  ref(course: Course): CourseRef;
  newId(prefix: string): string;
  save(): void;
}

function examFor(host: ExamHost, examId: string) {
  const exam = host.state.exams.find((x) => x.id === examId);
  if (!exam) return { denied: host.fail(404, 'Examen introuvable.') };
  const course = host.state.courses.find((c) => c.id === exam.courseId);
  const hidden = host.seeOrFail(course);
  if (hidden || !course) return { denied: hidden ?? host.fail(404, 'Cours introuvable.') };
  const denied = isCourseEditor(host.me, course) ? null : host.studyOrFail(course);
  return denied ? { denied } : { exam, course };
}

function attemptsOf(host: ExamHost, examId: string): StoredAttempt[] {
  return host.state.examAttempts
    .filter((a) => a.userId === host.me.id && a.examId === examId)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

export function listExams(host: ExamHost, courseId: string): Observable<{ exams: ExamSummary[] }> {
  const course = host.state.courses.find((c) => c.id === courseId);
  const hidden = host.seeOrFail(course);
  if (hidden || !course) return hidden ?? host.fail(404, 'Cours introuvable.');
  const exams = host.state.exams
    .filter((x) => x.courseId === course.id)
    .map((exam) => {
      const attempts = attemptsOf(host, exam.id);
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
        last: attempts[0]
          ? { score: attempts[0].score, submittedAt: attempts[0].submittedAt }
          : null,
      };
    });
  return of({ exams });
}

export function getExam(host: ExamHost, examId: string): Observable<ExamResponse> {
  const { denied, exam, course } = examFor(host, examId);
  if (denied || !exam || !course) return denied ?? host.fail(404, 'Examen introuvable.');
  return of({
    exam: publicExam(exam) as ExamResponse['exam'],
    course: host.ref(course),
    concepts: host.state.concepts
      .filter((c) => c.courseId === course.id)
      .map((c) => ({ id: c.id, title: c.title })),
    attempts: attemptsOf(host, exam.id).map(
      ({ id, score, total, mention, submittedAt, minutes, late }) => ({
        id,
        score,
        total,
        mention,
        submittedAt,
        minutes,
        late,
      }),
    ),
  });
}

export function submitExam(
  host: ExamHost,
  examId: string,
  responses: Record<string, QuizAnswer>,
  startedAt: string,
): Observable<ExamResult> {
  const { denied, exam, course } = examFor(host, examId);
  if (denied || !exam || !course) return denied ?? host.fail(404, 'Examen introuvable.');
  const ids = new Set(exam.sections.flatMap((s) => s.items.map((it) => it.id)));
  const kept = Object.fromEntries(Object.entries(responses).filter(([id]) => ids.has(id)));
  const result = gradeExam(exam, kept);
  const { minutes, late } = timing(exam, startedAt);
  // La maîtrise suit l'examen (étudiants inscrits) : une mise à jour par chapitre.
  const mastery: ExamResult['mastery'] = {};
  if (host.me.role === 'student' && host.isEnrolled(course.id)) {
    for (const [conceptId, { earned, points }] of Object.entries(result.concepts)) {
      if (!points) continue;
      const row = host.state.mastery.find(
        (m) => m.userId === host.me.id && m.conceptId === conceptId,
      );
      const before = row?.level;
      const after = nextLevel(before, earned / points, EXAM_DIFFICULTY);
      if (row) row.level = after;
      else host.state.mastery.push({ userId: host.me.id, conceptId, level: after });
      mastery[conceptId] = { before: before ?? null, after };
    }
  }
  const attempt: StoredAttempt = {
    id: host.newId('att'),
    userId: host.me.id,
    examId: exam.id,
    courseId: course.id,
    responses: kept,
    score: result.score,
    total: result.total,
    mention: result.mention,
    submittedAt: new Date().toISOString(),
    minutes,
    late,
  };
  host.state.examAttempts.push(attempt);
  host.save();
  return of({
    attemptId: attempt.id,
    submittedAt: attempt.submittedAt,
    minutes,
    late,
    mastery,
    ...result,
    items: result.items as ExamResult['items'],
  });
}
