// The world in the scene: chunk streaming around the player, name signs, and the water plane.
import { WATER_LEVEL } from '@profile-garden/core';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type * as THREE from 'three/webgpu';
import type { PlayerState } from '../player/state.ts';
import type { SignPool } from '../signs/SignPool.ts';
import type { ChunkManager } from './ChunkManager.ts';

/** Signs are re-ranked this often (ms) within this radius (m). */
const SIGN_INTERVAL = 200;
const SIGN_RADIUS = 80;
/** The water plane follows the camera in steps of this size, so its texture-free surface never swims. */
const WATER_SNAP = 64;
const WATER_SIZE = 2400;

export function World({ manager, signs, player }: { manager: ChunkManager; signs: SignPool; player: PlayerState }) {
  const { scene } = useThree();
  const lastSigns = useRef(0);

  useEffect(() => {
    scene.add(manager.group, signs.mesh);
    return () => {
      scene.remove(manager.group, signs.mesh);
    };
  }, [scene, manager, signs]);

  useFrame(() => {
    manager.update(player.x, player.z);
    const now = performance.now();
    if (now - lastSigns.current > SIGN_INTERVAL) {
      lastSigns.current = now;
      signs.update(manager.signsNear(player.x, player.z, SIGN_RADIUS), player.x, player.y, player.z, now);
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
