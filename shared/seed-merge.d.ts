// Types de seed-merge.js, pour le frontend TypeScript.
export declare const SEED_KEYS: Readonly<Record<string, (row: never) => string>>;
export declare function mergeNewSeed(
  data: Record<string, unknown[]>,
  seed: Record<string, unknown[] | undefined>,
): Record<string, number>;
