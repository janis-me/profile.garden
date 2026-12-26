// The world in the scene: chunk streaming around the player, ground cover, the profiles of nearby plots, and the water.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type * as THREE from 'three/webgpu';
import { intro, sightAt } from '../app/intro.ts';
import { reveal } from '../look/reveal.ts';
import type { PlayerState } from '../player/state.ts';
import type { ProfileFeed } from '../profiles/ProfileFeed.ts';
import { usePrefs } from '../settings.ts';
import type { ChunkManager } from './ChunkManager.ts';
import type { GroundCover } from './ground/cover.ts';
import { Water } from './Water.tsx';

/** Nearby plots are re-ranked for profile requests this often (ms) within this radius (m). */
const PROFILE_INTERVAL = 200;
const PROFILE_RADIUS = 80;

/** How fast the fog opens (1 / s). */
const OPENING = 7;

/**
 * Opens the fog as far as the world is there, at the start and after the player chose a longer view. It never closes on
 * its own: while walking there is always a chunk missing at the far end.
 */
function openSight(manager: ChunkManager, delta: number): void {
  const { sight } = reveal;
  const view = usePrefs.getState().viewDistance;
  const open = Math.min(view, manager.builtRadius, sightAt(intro.t));
  sight.value += Math.max(0, open - sight.value) * (1 - Math.exp(-delta * OPENING));
  sight.value = Math.min(view, sight.value);
}

interface WorldProps {
  manager: ChunkManager;
  cover: GroundCover;
  /** Whether the grass is drawn (high quality). */
  grass: boolean;
  profiles: ProfileFeed;
  player: PlayerState;
}

export function World({ manager, cover, grass, profiles, player }: WorldProps) {
  const { scene, gl } = useThree();
  const lastProfiles = useRef(0);

  useEffect(() => {
    const objects = [manager.group, cover.grass];
    scene.add(...objects);
    return () => {
      scene.remove(...objects);
    };
  }, [scene, manager, cover]);

  useFrame((_, delta) => {
    manager.update(player.x, player.z, gl as unknown as THREE.WebGPURenderer);
    openSight(manager, delta);
    cover.grass.visible = grass;
    if (grass) {
      cover.update(manager, player.x, player.z);
    }
    const now = performance.now();
    if (now - lastProfiles.current > PROFILE_INTERVAL) {
      lastProfiles.current = now;
      profiles.update(manager.anchorsNear(player.x, player.z, PROFILE_RADIUS), player.x, player.z, now);
    }
  });

  return <Water player={player} />;
}
