// Types de learning-rules.js, pour le frontend TypeScript (le backend est en JavaScript).

export type MasteryStatus = 'mastered' | 'in-progress' | 'weak' | 'not-assessed';
export type PathStepKind = 'prerequisite' | 'diagnostic' | 'practice';
/** { conceptId: niveau de 0 à 100 } ; un concept absent n'a jamais été évalué. */
export type Levels = Record<string, number>;

export interface RuleConcept {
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
  concepts: RuleConcept[],
  levels: Levels,
): {
  concepts: (RuleConcept & { level: number | null; status: MasteryStatus })[];
  overall: number;
  counts: { mastered: number; inProgress: number; weak: number; notAssessed: number };
  thresholds: { mastered: number; inProgress: number };
};

export declare function buildPath(
  concepts: Pick<RuleConcept, 'id' | 'title' | 'prerequisites'>[],
  levels: Levels,
): { conceptId: string; title: string; level: number | null; reason: string; kind: PathStepKind }[];

export declare function buildHeatmap<S extends { id: string; name: string; levels: Levels }>(
  concepts: Pick<RuleConcept, 'id' | 'title' | 'short'>[],
  students: S[],
): {
  concepts: { id: string; title: string; short: string }[];
  students: S[];
  averages: Record<string, number | null>;
  blockingConcept: { id: string; title: string; average: number } | null;
};
