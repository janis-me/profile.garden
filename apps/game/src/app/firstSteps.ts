// The tour for a new player: what to do next, one thing at a time. A step is over when it was done, in whatever
// order, so nobody is asked for what they found out alone.

export const STEPS = ['walk', 'road', 'garden', 'map'] as const;
export type Step = (typeof STEPS)[number];

/** What the player does now, as far as the steps care. */
export interface Doing {
  /** Metres from where they started. */
  walked: number;
  /** Metres to the end of the road; null without a road. */
  toTown: number | null;
  atGarden: boolean;
}

/** Somebody who came this far walks (m). */
const WALKED = 5;
/** This near to its end, the road has done its work (m). */
const ARRIVED = 22;
/** Who starts the tour this far from it is not sent there (m). */
const ELSEWHERE = 250;

/** The steps that are over by where the player is. */
export function doneNow({ walked, toTown, atGarden }: Doing): Step[] {
  const done: Partial<Record<Step, boolean>> = {
    walk: walked > WALKED,
    // who travelled over the map found gardens another way
    road: toTown === null || toTown < ARRIVED || toTown > ELSEWHERE || atGarden,
    garden: atGarden,
  };
  return STEPS.filter(s => done[s]);
}

/** The step to show, or null when all are over. */
export const nextStep = (done: ReadonlySet<Step>): Step | null => STEPS.find(s => !done.has(s)) ?? null;
