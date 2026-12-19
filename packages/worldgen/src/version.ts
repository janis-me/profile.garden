/**
 * Version of the world generation rules. Bump it with every change of the golden hash (tests/golden.test.ts). A
 * snapshot pins the version its baked heights were computed with, and the game refuses snapshots of another version.
 */
export const WORLDGEN_VERSION = '1.3.0';
