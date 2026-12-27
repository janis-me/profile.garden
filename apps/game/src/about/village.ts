// The village of the About window: three groups that follow something of their own, and a news site that all of them
// follow. It shows the idea of the map build (packages/map similarity.py), not its sums.

export type Interest = 'birds' | 'bread' | 'trains';

export interface Spot {
  x: number;
  y: number;
}

interface Neighbours {
  id: Interest;
  name: string;
  /** Where the name stands. */
  sign: Spot;
  houses: readonly Spot[];
  /** The free plot in the middle of them. */
  free: Spot;
}

export const VILLAGE = { columns: 9, rows: 7 } as const;

export const NEIGHBOURS: readonly Neighbours[] = [
  {
    id: 'birds',
    name: 'Bird people',
    sign: { x: 1, y: 0 },
    houses: [
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 1, y: 2 },
    ],
    free: { x: 2, y: 2 },
  },
  {
    id: 'bread',
    name: 'Bread people',
    sign: { x: 7, y: 0 },
    houses: [
      { x: 6, y: 1 },
      { x: 7, y: 1 },
      { x: 8, y: 1 },
      { x: 7, y: 2 },
    ],
    free: { x: 6, y: 2 },
  },
  {
    id: 'trains',
    name: 'Train people',
    sign: { x: 4, y: 6 },
    houses: [
      { x: 3, y: 4 },
      { x: 5, y: 4 },
      { x: 3, y: 5 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
    ],
    free: { x: 4, y: 4 },
  },
];

/** Among the people who follow the same, or halfway between them; null when nothing is known. */
export function plotFor(interests: ReadonlySet<Interest>): Spot | null {
  const like = NEIGHBOURS.filter(n => interests.has(n.id));
  if (like.length === 0) {
    return null;
  }
  const middle = (axis: 'x' | 'y') => Math.round(like.reduce((sum, n) => sum + n.free[axis], 0) / like.length);
  return { x: middle('x'), y: middle('y') };
}
