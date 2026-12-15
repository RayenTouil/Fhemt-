// Types de learning-rules.js, pour le frontend TypeScript (le backend est en JavaScript).

export type MasteryStatus = 'mastered' | 'in-progress' | 'weak' | 'not-assessed';
export type PathStepKind = 'prerequisite' | 'diagnostic' | 'practice';
/** { chapterId: niveau de 0 à 100 } ; un chapitre absent n'a jamais été évalué. */
export type Levels = Record<string, number>;

export interface RuleChapter {
  id: string;
  title: string;
  short: string;
  summary: string;
  prerequisites: string[];
}

export declare const CORRECT_DELTA: number;
export declare const WRONG_DELTA: number;
export declare const MASTERED: number;
export declare const IN_PROGRESS: number;
export declare const MAX_PATH_STEPS: number;

export declare const DIFFICULTY_WEIGHT: Readonly<Record<1 | 2 | 3, number>>;
export declare function nextLevel(
  current: number | null | undefined,
  result: boolean | number,
  difficulty?: 1 | 2 | 3,
): number;
export declare function statusOf(level: number | null | undefined): MasteryStatus;

export declare function buildDashboard(
  chapters: RuleChapter[],
  levels: Levels,
): {
  chapters: (RuleChapter & { level: number | null; status: MasteryStatus })[];
  overall: number;
  counts: { mastered: number; inProgress: number; weak: number; notAssessed: number };
  thresholds: { mastered: number; inProgress: number };
};

export declare function buildPath(
  chapters: Pick<RuleChapter, 'id' | 'title' | 'prerequisites'>[],
  levels: Levels,
): { chapterId: string; title: string; level: number | null; reason: string; kind: PathStepKind }[];

export declare function buildHeatmap<S extends { id: string; name: string; levels: Levels }>(
  chapters: Pick<RuleChapter, 'id' | 'title' | 'short'>[],
  students: S[],
): {
  chapters: { id: string; title: string; short: string }[];
  students: S[];
  averages: Record<string, number | null>;
  blockingChapter: { id: string; title: string; average: number } | null;
};
