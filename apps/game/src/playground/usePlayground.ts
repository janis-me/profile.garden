import { spawnOf } from '@profile-garden/worldgen';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import { type GroundSource, type Point, terrainHeight } from '../avatar/ground.ts';
import type { PlayerState } from '../player/state.ts';
import type { Snapshot } from '../snapshot/snapshot.ts';

/** The playground is there while the player is this close to it (m). */
const NEAR = 130;
const LOOK_MS = 100;

/** The middle of the green at the start; null on a map without one. */
export function useGreen(snapshot: Snapshot): Point | null {
  return useMemo(() => {
    const s = spawnOf(snapshot.manifest.landforms);
    return s && { x: s.x, z: s.z };
  }, [snapshot]);
}

/** Whether the player is near the green and its terrain is loaded; then `height` can be asked for everything on it. */
export function useGreenReady(
  { manager, snapshot, player }: { manager: GroundSource; snapshot: Snapshot; player: PlayerState },
  reach: number,
): Point | null {
  const green = useGreen(snapshot);
  const [ready, setReady] = useState(false);
  const last = useRef(0);
  useFrame(() => {
    const now = performance.now();
    if (!green || now - last.current < LOOK_MS) {
      return;
    }
    last.current = now;
    const near = Math.hypot(player.x - green.x, player.z - green.z) < NEAR;
    if (!near) {
      setReady(false);
    } else if (!ready) {
      const corners = [-reach, 0, reach].flatMap(x =>
        [-reach, 0, reach].map(z => ({ x: green.x + x, z: green.z + z })),
      );
      setReady(corners.every(p => terrainHeight(manager, p) !== null));
    }
  });
  return ready ? green : null;
}
