// What the playground looks like. The bodies that make it solid are in Bodies.tsx, inside the walker's physics.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three/webgpu';
import type { Game } from '../app/load.ts';
import { terrainHeight } from '../avatar/ground.ts';
import { PublicScreen } from '../screens/PublicScreen.tsx';
import { surfaceMaterial } from '../world/materials.ts';
import {
  MAT_HEIGHT,
  PUBLIC_SCREEN,
  RAMP_FOOT,
  RAMPS,
  type Ramp,
  RIM,
  TRAMPOLINES,
  type Trampoline,
} from './layout.ts';
import { useGreenReady } from './usePlayground.ts';

const REACH = 21;

function rampGeometry({ profile, width }: Ramp): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const [first, last] = [profile[0], profile.at(-1)];
  shape.moveTo(first?.[0] ?? 0, -RAMP_FOOT);
  for (const [x, y] of profile) {
    shape.lineTo(x, y);
  }
  shape.lineTo(last?.[0] ?? 0, -RAMP_FOOT);
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2);
}

export function Playground({ game }: { game: Game }) {
  const green = useGreenReady(game, REACH);
  if (!green) {
    return null;
  }
  const height = (p: { x: number; z: number }) =>
    terrainHeight(game.manager, { x: green.x + p.x, z: green.z + p.z }) ?? 0;
  return (
    <group position={[green.x, 0, green.z]}>
      {RAMPS.map(r => (
        <RampLook key={r.yaw} ramp={r} y={height(r.at)} />
      ))}
      {TRAMPOLINES.map(t => (
        <TrampolineLook key={t.power} trampoline={t} y={height(t.at)} />
      ))}
      <group
        position={[PUBLIC_SCREEN.at.x, height(PUBLIC_SCREEN.at), PUBLIC_SCREEN.at.z]}
        rotation-y={PUBLIC_SCREEN.yaw}
      >
        <PublicScreen media={game.media} />
      </group>
    </group>
  );
}

const useMaterial = (make: () => THREE.Material): THREE.Material => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: made once per component, from constants
  const material = useMemo(make, []);
  useEffect(() => () => material.dispose(), [material]);
  return material;
};

function RampLook({ ramp, y }: { ramp: Ramp; y: number }) {
  const geometry = useMemo(() => rampGeometry(ramp), [ramp]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const wood = useMaterial(() => surfaceMaterial('#c98f56', 'WOOD'));
  const metal = useMaterial(() => surfaceMaterial('#e8604c', 'PLAIN'));
  const lips = ramp.profile.slice(1, -1).filter(([, up]) => up > 0);
  return (
    <group position={[ramp.at.x, y, ramp.at.z]} rotation-y={ramp.yaw}>
      <mesh geometry={geometry} material={wood} castShadow receiveShadow />
      {lips.map(([x, up]) => (
        <mesh key={x} position={[x, up - 0.02, 0]} material={metal} castShadow>
          <boxGeometry args={[0.08, 0.08, ramp.width + 0.06]} />
        </mesh>
      ))}
    </group>
  );
}

function TrampolineLook({ trampoline: { at, radius }, y }: { trampoline: Trampoline; y: number }) {
  const rim = useMaterial(() => surfaceMaterial('#4f8fd0', 'PLAIN'));
  const mat = useMaterial(() => surfaceMaterial('#33343d', 'PLAIN'));
  return (
    <group position={[at.x, y, at.z]}>
      <mesh position-y={0.05} material={rim} castShadow receiveShadow>
        <cylinderGeometry args={[radius + RIM, radius + RIM, 0.3, 16]} />
      </mesh>
      <mesh position-y={MAT_HEIGHT - 0.01} material={mat} receiveShadow>
        <cylinderGeometry args={[radius, radius, 0.02, 16]} />
      </mesh>
    </group>
  );
}
