// Rivers, lakes and the sea: one flat plane at the water level under the player (one draw call). What lies below it (the
// colour of deep water, the foam at the shore, the light on the bottom) is drawn on the ground itself, which knows its
// depth (ground/material.ts); this surface adds waves, the sky and the sun.
import { WATER_LEVEL } from '@profile-garden/core';
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three/webgpu';
import { createWaterMaterial } from '../look/water.ts';
import type { PlayerState } from '../player/state.ts';
import { VIEW_DISTANCE } from '../settings.ts';

/** The plane follows the player in steps of this size (m). */
const SNAP = 64;
/** Reaches past the farthest view, so the sea has no edge. */
const SIZE = 4 * VIEW_DISTANCE.max;

export function Water({ player }: { player: PlayerState }) {
  const ref = useRef<THREE.Mesh>(null);
  const [material] = useState(createWaterMaterial);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    ref.current?.position.set(Math.round(player.x / SNAP) * SNAP, WATER_LEVEL, Math.round(player.z / SNAP) * SNAP);
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} renderOrder={1} material={material}>
      <planeGeometry args={[SIZE, SIZE]} />
    </mesh>
  );
}
