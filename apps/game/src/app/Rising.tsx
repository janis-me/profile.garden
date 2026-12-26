import { useFrame } from '@react-three/fiber';
import { type ReactNode, useRef } from 'react';
import type * as THREE from 'three/webgpu';
import { intro, riseAt } from './intro.ts';

/** Deeper than anything in it is high (m). */
const DEPTH = 3;

/** Things near the player that are not part of the chunks; at the start they come out of the ground with the rest. */
export function Rising({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    if (group.current) {
      group.current.position.y = (riseAt(intro.t) - 1) * DEPTH;
    }
  });
  return <group ref={group}>{children}</group>;
}
