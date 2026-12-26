// The skateboard, in cubes like the characters. It lies along +z, wheels on the ground, the deck at
// DECK_HEIGHT (size.ts).
import type { RefObject } from 'react';
import type * as THREE from 'three/webgpu';

const WOOD = '#d79a55';
const GRIP = '#3a3b45';
const STRIPE = '#e8604c';
const METAL = '#b9c0c6';
const WHEEL = '#f6e7c4';

type Vec = [number, number, number];

const Box = ({ at, size, color, tilt = 0 }: { at: Vec; size: Vec; color: string; tilt?: number }) => (
  <mesh position={at} rotation-x={tilt} castShadow receiveShadow>
    <boxGeometry args={size} />
    <meshLambertNodeMaterial color={color} />
  </mesh>
);

const ENDS = [-1, 1] as const;
/** Where the deck bends up (m from its middle), and by how much (rad). */
const BEND = 0.4;
const KICK = 0.36;

export function Board({ ref }: { ref: RefObject<THREE.Group | null> }) {
  return (
    <group ref={ref}>
      <Box at={[0, 0.14, 0]} size={[0.27, 0.03, 0.82]} color={WOOD} />
      <Box at={[0, 0.16, 0]} size={[0.27, 0.015, 0.82]} color={GRIP} />
      <Box at={[0, 0.123, 0]} size={[0.1, 0.012, 0.8]} color={STRIPE} />
      {ENDS.map(end => (
        <group key={end}>
          <Box at={[0, 0.17, end * (BEND + 0.08)]} size={[0.24, 0.03, 0.19]} color={WOOD} tilt={-end * KICK} />
          <Box at={[0, 0.19, end * (BEND + 0.08)]} size={[0.24, 0.015, 0.19]} color={GRIP} tilt={-end * KICK} />
          <Box at={[0, 0.085, end * 0.28]} size={[0.2, 0.05, 0.06]} color={METAL} />
          {ENDS.map(side => (
            <Box key={side} at={[side * 0.12, 0.05, end * 0.28]} size={[0.06, 0.1, 0.1]} color={WHEEL} />
          ))}
        </group>
      ))}
    </group>
  );
}
