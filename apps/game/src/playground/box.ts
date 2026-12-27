// Things made of boxes, described as data: the same list makes them solid (Bodies.tsx) and draws them (Boxes.tsx). A box
// is given by two corners in the frame of its thing, whose front is at +x and whose ground is y = 0.
import type { SURFACE } from '@profile-garden/assets';

type Corner = readonly [x: number, y: number, z: number];

export interface Box {
  from: Corner;
  to: Corner;
  colour: string;
  /** WOOD if left out. */
  of?: keyof typeof SURFACE;
  /** Turned around local +x through its middle (rad). */
  tilt?: number;
  /** Too small to bump into. */
  loose?: true;
}

/** Half the size of a box and its middle, as Rapier takes them. */
export const cuboid = ({ from, to }: Box): { args: [number, number, number]; position: [number, number, number] } => ({
  args: [(to[0] - from[0]) / 2, (to[1] - from[1]) / 2, (to[2] - from[2]) / 2],
  position: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
});
