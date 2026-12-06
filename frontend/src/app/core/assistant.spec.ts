// Le contexte de l'assistant vient de l'URL : il choisit le fil de conversation (un par
// chapitre) et les données que l'agent lit d'office.
import { contextFromUrl } from './assistant';

describe('contexte de l’assistant', () => {
  it('une leçon ou un quiz : le fil du chapitre', () => {
    expect(contextFromUrl('/lessons/nyquist', 'c-comnum')).toEqual({
      place: 'lesson',
      conceptId: 'nyquist',
    });
    expect(contextFromUrl('/quiz/sampling?x=1', null)).toEqual({
      place: 'quiz',
      conceptId: 'sampling',
    });
  });

  it('les pages d’un cours : le cours courant', () => {
    expect(contextFromUrl('/dashboard', 'c-comnum')).toEqual({
      place: 'dashboard',
      courseId: 'c-comnum',
    });
    expect(contextFromUrl('/path', 'c-comnum')).toEqual({ place: 'path', courseId: 'c-comnum' });
    expect(contextFromUrl('/courses/c-reseaux', 'c-comnum')).toEqual({
      place: 'course',
      courseId: 'c-reseaux',
    });
  });

  it('l’espace enseignant', () => {
    expect(contextFromUrl('/teacher', 'c-comnum')).toEqual({
      place: 'teacher',
      courseId: 'c-comnum',
    });
    expect(contextFromUrl('/teacher/lessons/ipv4', null)).toEqual({
      place: 'editor',
      conceptId: 'ipv4',
    });
    expect(contextFromUrl('/teacher/courses/new', 'c-comnum')).toEqual({
      place: 'editor',
      courseId: 'c-comnum',
    });
  });

  it('ailleurs : le fil général (ou le cours courant)', () => {
    expect(contextFromUrl('/about', null)).toEqual({ place: 'other' });
  });
});
