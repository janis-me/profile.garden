// The world in the scene: chunk streaming around the player, ground cover, the profiles of nearby plots, and the water
// plane.
import { WATER_LEVEL } from '@profile-garden/core';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type * as THREE from 'three/webgpu';
import type { PlayerState } from '../player/state.ts';
import type { ProfileFeed } from '../profiles/ProfileFeed.ts';
import type { ChunkManager } from './ChunkManager.ts';
import type { GroundCover } from './ground/cover.ts';

/** Nearby plots are re-ranked for profile requests this often (ms) within this radius (m). */
const PROFILE_INTERVAL = 200;
const PROFILE_RADIUS = 80;
/** The water plane follows the camera in steps of this size, so its texture-free surface never swims. */
const WATER_SNAP = 64;
const WATER_SIZE = 2400;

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

  useFrame(() => {
    manager.update(player.x, player.z, gl as unknown as THREE.WebGPURenderer);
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

/** Lakes: one flat plane at the global water level under the player (one draw call). */
function Water({ player }: { player: PlayerState }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    ref.current?.position.set(
      Math.round(player.x / WATER_SNAP) * WATER_SNAP,
      WATER_LEVEL,
      Math.round(player.z / WATER_SNAP) * WATER_SNAP,
    );
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} renderOrder={1}>
      <planeGeometry args={[WATER_SIZE, WATER_SIZE]} />
      <meshLambertNodeMaterial color="#3f6f8f" transparent opacity={0.82} depthWrite={false} />
    </mesh>
  );
}
