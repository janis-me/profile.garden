// The playground in the walker's physics: solid ramps, trampolines that throw the player up, and balls to kick.
import { useFrame } from '@react-three/fiber';
import {
  BallCollider,
  ConvexHullCollider,
  CuboidCollider,
  CylinderCollider,
  type RapierRigidBody,
  RigidBody,
} from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import { atan, floor, mix, mod, positionGeometry, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { Rising } from '../app/Rising.tsx';
import { type GroundSource, terrainHeight } from '../avatar/ground.ts';
import { FEET } from '../player/body.ts';
import type { PlayerState } from '../player/state.ts';
import type { Snapshot } from '../snapshot/snapshot.ts';
import { sound } from '../sound/engine.ts';
import {
  BALLS,
  MAT_HEIGHT,
  matUnder,
  PUBLIC_SCREEN,
  RAMPS,
  RIM,
  rampPoints,
  type ScreenPart,
  TRAMPOLINES,
} from './layout.ts';
import { useGreenReady } from './usePlayground.ts';

const REACH = 21;
/** Half as high as the bodies of the trampolines, which reach into the ground (m). */
const MAT_HALF = 0.3;
/** A fast landing on a trampoline adds this share of its speed. */
const REBOUND = 0.25;
/** No second launch within this time (s). */
const PAUSE = 0.25;

const BALL_RADIUS = 0.42;
/** A ball farther than this from the middle of the green comes back to its place (m). */
const BALL_REACH = 60;
const BALL_DROP = 1.5;

interface PlaygroundProps {
  manager: GroundSource;
  snapshot: Snapshot;
  player: PlayerState;
}

/** A box as Rapier takes it: half its size, around its middle. */
const cuboid = ({ from, to }: ScreenPart): { args: [number, number, number]; position: [number, number, number] } => ({
  args: [(to[0] - from[0]) / 2, (to[1] - from[1]) / 2, (to[2] - from[2]) / 2],
  position: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
});

export function PlaygroundBodies(props: PlaygroundProps) {
  const green = useGreenReady(props, REACH);
  const pause = useRef(0);
  const fall = useRef(0);
  const height = (p: { x: number; z: number }) =>
    green ? (terrainHeight(props.manager, { x: green.x + p.x, z: green.z + p.z }) ?? 0) : 0;
  useFrame((_, delta) => {
    const { player } = props;
    pause.current -= delta;
    const { grounded, climb } = player.pose;
    if (!grounded) {
      fall.current = Math.max(0, -climb);
      return;
    }
    if (!green || pause.current > 0) {
      return;
    }
    // over the mat is not on it: the feet have to touch it, on the way down or standing
    const at = { x: player.x - green.x, z: player.z - green.z };
    const on = matUnder(at, t => player.y - FEET - height(t.at) - MAT_HEIGHT);
    if (on) {
      pause.current = PAUSE;
      player.launch = on.power + fall.current * REBOUND;
      fall.current = 0;
      sound.play('boing');
    }
  });
  if (!green) {
    return null;
  }
  const place = (p: { x: number; z: number }): [number, number, number] => [green.x + p.x, height(p), green.z + p.z];
  return (
    <>
      {RAMPS.map(r => (
        <RigidBody key={r.yaw} type="fixed" colliders={false} position={place(r.at)} rotation={[0, r.yaw, 0]}>
          <ConvexHullCollider args={[rampPoints(r)]} />
        </RigidBody>
      ))}
      <RigidBody type="fixed" colliders={false} position={place(PUBLIC_SCREEN.at)} rotation={[0, PUBLIC_SCREEN.yaw, 0]}>
        {PUBLIC_SCREEN.parts.map(p => (
          <CuboidCollider key={p.from.join()} {...cuboid(p)} />
        ))}
      </RigidBody>
      {TRAMPOLINES.map(t => (
        <RigidBody key={t.power} type="fixed" colliders={false} position={place(t.at)}>
          <CylinderCollider args={[MAT_HALF, t.radius + RIM]} position={[0, MAT_HEIGHT - MAT_HALF, 0]} />
        </RigidBody>
      ))}
      {BALLS.map((b, i) => (
        <Ball key={b.x} home={place(b)} centre={green} hue={i} />
      ))}
    </>
  );
}

const PANELS = ['#f4efe2', '#e8604c', '#f4efe2', '#4f8fd0', '#f4efe2', '#f2c53d'];

/** A beach ball in the pixels of the world. */
function ballMaterial(shift: number): THREE.Material {
  const m = new THREE.MeshLambertNodeMaterial();
  const cube = floor(positionGeometry.mul(16)).add(0.5);
  const panel = floor(
    mod(
      atan(cube.z, cube.x)
        .div(Math.PI * 2)
        .add(1)
        .mul(PANELS.length)
        .add(shift),
      PANELS.length,
    ),
  );
  let colour: THREE.Node<'vec3'> = vec3(1);
  PANELS.forEach((hex, i) => {
    const c = new THREE.Color(hex);
    colour = mix(colour, vec3(c.r, c.g, c.b), panel.sub(i).abs().lessThan(0.5).select(1, 0));
  });
  m.colorNode = colour;
  return m;
}

/** A contact this strong is heard. */
const LOUD = 6;
const kicked = ({ totalForceMagnitude }: { totalForceMagnitude: number }) => {
  if (totalForceMagnitude > LOUD) {
    sound.play('kick');
  }
};

function Ball({
  home,
  centre,
  hue,
}: {
  home: [number, number, number];
  centre: { x: number; z: number };
  hue: number;
}) {
  const body = useRef<RapierRigidBody>(null);
  const material = useMemo(() => ballMaterial(hue * 2), [hue]);
  useEffect(() => () => material.dispose(), [material]);
  const [x, y, z] = home;
  useFrame(() => {
    const b = body.current;
    if (!b) {
      return;
    }
    const p = b.translation();
    if (Math.hypot(p.x - centre.x, p.z - centre.z) > BALL_REACH || p.y < y - 30) {
      b.setTranslation({ x, y: y + BALL_DROP, z }, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  });
  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={[x, y + BALL_DROP, z]}
      linearDamping={0.35}
      angularDamping={0.6}
      ccd
      onContactForce={kicked}
    >
      <BallCollider args={[BALL_RADIUS]} mass={0.12} restitution={0.75} friction={0.6} />
      <Rising>
        <mesh material={material} castShadow receiveShadow>
          <sphereGeometry args={[BALL_RADIUS, 20, 14]} />
        </mesh>
      </Rising>
    </RigidBody>
  );
}
