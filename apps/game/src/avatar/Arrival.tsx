import { useFrame } from '@react-three/fiber';
import { type ReactNode, useRef } from 'react';
import type * as THREE from 'three/webgpu';
import { arrivedAt, intro, useIntro } from '../app/intro.ts';
import { drop, REST } from './arrival.ts';

/**
 * The player's character; at the start it drops into the world (arrival.ts). Only its picture does: the player can walk
 * all the time.
 */
export function Arrival({ children }: { children: ReactNode }) {
  const body = useRef<THREE.Group>(null);
  const since = useRef(arrivedAt(intro.t));
  useFrame((_, delta) => {
    const g = body.current;
    if (!g || since.current >= REST) {
      return;
    }
    // the last swing goes on when the intro is over
    const more = useIntro.getState().stage === 'done' ? since.current + delta : Number.NEGATIVE_INFINITY;
    since.current = Math.max(arrivedAt(intro.t), more);
    const { y, stretch } = since.current < REST ? drop(since.current) : { y: 0, stretch: 1 };
    g.visible = since.current >= 0;
    g.position.y = y;
    g.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
  });
  return (
    <group ref={body} visible={since.current >= 0}>
      {children}
    </group>
  );
}
