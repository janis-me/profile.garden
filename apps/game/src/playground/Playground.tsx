// What the playground looks like. The bodies that make it solid are in Bodies.tsx, inside the walker's physics.
import { fromSpawn, type Spawn } from '@profile-garden/worldgen';
import { useMemo } from 'react';
import * as THREE from 'three/webgpu';
import type { Game } from '../app/load.ts';
import { type Point, terrainHeight } from '../avatar/ground.ts';
import { PublicScreen } from '../screens/PublicScreen.tsx';
import { tint } from '../world/materials.ts';
import { MAT_HEIGHT, PUBLIC_SCREEN, RIM, SIGNPOST, TRAMPOLINES, type Trampoline, worldYaw } from './layout.ts';
import { merged } from './merged.ts';
import { type Direction, Signpost } from './Signpost.tsx';
import { Thing } from './Thing.tsx';
import { townOf } from './town.ts';
import { useGreenReady } from './usePlayground.ts';

const REACH = 21;

export function Playground({ game }: { game: Game }) {
  const green = useGreenReady(game, REACH);
  return green && <OnTheGreen game={game} green={green} />;
}

function OnTheGreen({ game, green }: { game: Game; green: Spawn }) {
  const height = (p: Point) => terrainHeight(game.manager, fromSpawn(green, p)) ?? 0;
  const town = townOf(game)?.name;
  const directions = useMemo(
    (): Direction[] => [
      ...(town ? [{ text: town, to: 'left' } as const] : []),
      { text: 'Skate park', to: 'left' },
      { text: 'Live screen', to: 'right' },
    ],
    [town],
  );
  return (
    <group position={[green.x, 0, green.z]} rotation-y={worldYaw(green)}>
      {TRAMPOLINES.map(t => (
        <TrampolineLook key={t.power} trampoline={t} y={height(t.at)} />
      ))}
      <group
        position={[PUBLIC_SCREEN.at.x, height(PUBLIC_SCREEN.at), PUBLIC_SCREEN.at.z]}
        rotation-y={PUBLIC_SCREEN.yaw}
      >
        <PublicScreen media={game.media} />
      </group>
      <group position={[SIGNPOST.x, height(SIGNPOST), SIGNPOST.z]} rotation-y={-Math.PI / 2}>
        <Signpost directions={directions} />
      </group>
    </group>
  );
}

/** The rim, and the mat a little above it. */
const trampoline = (radius: number): THREE.BufferGeometry =>
  merged([
    tint(new THREE.CylinderGeometry(radius + RIM, radius + RIM, 0.3, 16), '#4f8fd0', 'PLAIN').translate(0, 0.05, 0),
    tint(new THREE.CylinderGeometry(radius, radius, 0.02, 16), '#33343d', 'PLAIN').translate(0, MAT_HEIGHT - 0.01, 0),
  ]);

function TrampolineLook({ trampoline: { at, radius }, y }: { trampoline: Trampoline; y: number }) {
  const geometry = useMemo(() => trampoline(radius), [radius]);
  return (
    <group position={[at.x, y, at.z]}>
      <Thing geometry={geometry} />
    </group>
  );
}
