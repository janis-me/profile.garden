// The screens on the plots around a point, with where they stand in the world.
import { type P2, plotToWorld } from '@profile-garden/core';
import { type GroundSource, terrainHeight } from '../avatar/ground.ts';
import { facing } from '../plot/custom.ts';
import type { PlotLayer } from '../plot/PlotLayer.ts';
import type { ChunkManager } from '../world/ChunkManager.ts';

/** Where a thing on a plot stands and where it looks. */
export interface Pose {
  x: number;
  z: number;
  /** Turn around the vertical axis that brings local +x to its front (rad). */
  angle: number;
}

const ahead: P2 = { x: 0, z: 0 };

/** The pose of an item at (x, y) of a plot's frame. */
export function itemPose(
  plot: { seed: number; cx: number; cz: number },
  item: { x: number; y: number; rotation: number },
): Pose {
  const [dx, dy] = facing(item.rotation);
  const at = plotToWorld(plot.seed, plot.cx, plot.cz, item.x, item.y, { x: 0, z: 0 });
  const front = plotToWorld(plot.seed, plot.cx, plot.cz, item.x + dx * 10, item.y + dy * 10, ahead);
  return { ...at, angle: Math.atan2(-(front.z - at.z), front.x - at.x) };
}

export interface NearScreen extends Pose {
  id: string;
  /** The owner of the plot. */
  did: string;
  source: string | null;
  /** The ground it stands on. */
  y: number;
  /** Distance from the point (m). */
  away: number;
}

/** A plot reaches this far from its anchor (m). */
const PLOT_REACH = 26;

/** The screens within `radius` of (x, z) on loaded ground, nearest first. */
export function screensNear(
  {
    manager,
    plots,
    seed,
  }: { manager: GroundSource & Pick<ChunkManager, 'anchorsNear'>; plots: PlotLayer; seed: number },
  { x, z }: { x: number; z: number },
  radius: number,
): NearScreen[] {
  const out: NearScreen[] = [];
  for (const a of manager.anchorsNear(x, z, radius + PLOT_REACH)) {
    for (const s of plots.screens(a.cx, a.cz)) {
      const pose = itemPose({ seed, cx: a.cx, cz: a.cz }, s);
      const y = terrainHeight(manager, pose);
      const away = Math.hypot(pose.x - x, pose.z - z);
      if (y !== null && away <= radius) {
        out.push({ ...pose, id: `screen ${a.cx},${a.cz},${s.index}`, did: a.did, source: s.source, y, away });
      }
    }
  }
  return out.sort((a, b) => a.away - b.away);
}
