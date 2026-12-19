// Walking character: ecctrl on Rapier, with heightfield colliders for the 3 x 3 render chunks around the player.
// Keys: WASD or arrows, Space jump, Shift run, V first or third person.

import { SOLID, SOLID_STRIDE } from '@profile-garden/assets';
import { RENDER_CHUNK } from '@profile-garden/core';
import { KeyboardControls, useKeyboardControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Physics, useRapier } from '@react-three/rapier';
import { Ecctrl, type EcctrlHandle } from 'ecctrl';
import { EcctrlCameraControls, type EcctrlCameraControlsHandle } from 'ecctrl/camera';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type * as THREE from 'three/webgpu';
import { inputBlocked } from '../app/ui.ts';
import type { ChunkManager } from '../world/ChunkManager.ts';
import { MouseLook } from './MouseLook.tsx';
import { type PlayerState, typing } from './state.ts';

const KEYS = [
  { name: 'forward', keys: ['KeyW', 'ArrowUp'] },
  { name: 'backward', keys: ['KeyS', 'ArrowDown'] },
  { name: 'leftward', keys: ['KeyA', 'ArrowLeft'] },
  { name: 'rightward', keys: ['KeyD', 'ArrowRight'] },
  { name: 'jump', keys: ['Space'] },
  { name: 'run', keys: ['Shift'] },
];

/** 2 * (0.45 + 0.35) = 1.6 m capsule plus 0.2 m float height = 1.8 m. */
const HALF_HEIGHT = 0.45;
const RADIUS = 0.35;
const FOLLOW_DISTANCE = 6;
/** Below the ground by more than this, the character has fallen through and is put back on top. */
const UNDERGROUND = 2;
/** Rays for the ground check start this far above the character. */
const RAY_START = 400;
/** Fixed physics step (s). A variable step follows long loading frames, and ecctrl's float spring overshoots on them. */
const STEP = 1 / 60;

interface ActiveCollider {
  body: ReturnType<ReturnType<typeof useRapier>['world']['createRigidBody']>;
  heights: Float32Array;
}

/** Keeps one fixed body per render chunk around the player: terrain heightfield and prop shapes. */
function ChunkColliders({
  manager,
  player,
  onReady,
}: {
  manager: ChunkManager;
  player: PlayerState;
  onReady: () => void;
}) {
  const rapier = useRapier();
  const active = useRef(new Map<string, ActiveCollider>());
  const mounted = useRef<boolean>(false);

  // <Physics> frees its world when its effects are cleaned up and creates a new one on the next access (in dev,
  // StrictMode does that once right after mounting). Bodies made before the effects ran, or kept across that, would
  // belong to the freed world: the new one would have no ground, and removing their handles would hit other bodies.
  // So bodies are made only while mounted, and forgotten on cleanup; Physics frees them with its world.
  useEffect(() => {
    mounted.current = true;
    const bodies = active.current;
    return () => {
      mounted.current = false;
      bodies.clear();
    };
  }, []);

  useFrame(() => {
    if (!mounted.current) {
      return;
    }
    const cx = Math.floor(player.x / RENDER_CHUNK);
    const cz = Math.floor(player.z / RENDER_CHUNK);
    const keep = new Set<string>();
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const k = `${cx + dx},${cz + dz}`;
        keep.add(k);
        const heights = manager.heightfield(cx + dx, cz + dz);
        const current = active.current.get(k);
        if (heights && current?.heights !== heights) {
          if (current) {
            rapier.world.removeRigidBody(current.body);
          }
          active.current.set(k, chunkBody(rapier, heights, manager.solids(cx + dx, cz + dz), cx + dx, cz + dz));
        }
      }
    }
    for (const [k, c] of active.current) {
      if (!keep.has(k)) {
        rapier.world.removeRigidBody(c.body);
        active.current.delete(k);
      }
    }
    if ([...keep].every(k => active.current.has(k))) {
      onReady();
    }
  });
  return null;
}

/** One fixed body for a render chunk: its terrain heightfield and the physics shapes of its props. */
function chunkBody(
  { world, rapier }: ReturnType<typeof useRapier>,
  heights: Float32Array,
  solids: Float32Array | null,
  cx: number,
  cz: number,
): ActiveCollider {
  const ox = (cx + 0.5) * RENDER_CHUNK;
  const oz = (cz + 0.5) * RENDER_CHUNK;
  const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(ox, 0, oz));
  const segs = Math.sqrt(heights.length) - 1;
  const scale = { x: RENDER_CHUNK, y: 1, z: RENDER_CHUNK };
  const flags = rapier.HeightFieldFlags.FIX_INTERNAL_EDGES;
  world.createCollider(rapier.ColliderDesc.heightfield(segs, segs, heights, scale, flags), body);
  const s = solids ?? new Float32Array(0);
  for (let i = 0; i < s.length; i += SOLID_STRIDE) {
    const [shape = 0, x = 0, y = 0, z = 0, a = 0, b = 0, c = 0, yaw = 0] = s.subarray(i, i + SOLID_STRIDE);
    let desc = rapier.ColliderDesc.cylinder(b, a);
    if (shape === SOLID.BOX) {
      desc = rapier.ColliderDesc.cuboid(a, b, c).setRotation({
        x: 0,
        y: Math.sin(yaw / 2),
        z: 0,
        w: Math.cos(yaw / 2),
      });
    } else if (shape === SOLID.BALL) {
      desc = rapier.ColliderDesc.ball(a);
    }
    world.createCollider(desc.setTranslation(x - ox, y, z - oz), body);
  }
  return { body, heights };
}

/**
 * A safety net under the ground: if the character ends up below the colliders (a missed contact while chunks are
 * swapped), it is put back on top. A ray from high above finds the first surface over its position.
 */
function GroundGuard({ target }: { target: RefObject<EcctrlHandle | null> }) {
  const { world, rapier } = useRapier();
  const [ray] = useState(() => new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
  const [onTerrain] = useState(() => (c: { shapeType(): number }) => c.shapeType() === rapier.ShapeType.HeightField);
  useFrame(() => {
    const body = target.current?.body;
    if (!body) {
      return;
    }
    const p = body.translation();
    ray.origin = { x: p.x, y: p.y + RAY_START, z: p.z };
    // terrain only: a roof or canopy over the character is not the ground it fell through
    const hit = world.castRay(ray, RAY_START * 2, true, undefined, undefined, undefined, body, onTerrain);
    if (!hit) {
      return;
    }
    const ground = p.y + RAY_START - hit.timeOfImpact;
    if (p.y < ground - UNDERGROUND) {
      body.setTranslation({ x: p.x, y: ground + 1.5, z: p.z }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
  });
  return null;
}

/**
 * ecctrl 2.0.2 does not read drei's KeyboardControls (its built code has no keyboard handling, despite the README), so
 * the pressed keys are forwarded to setMovement every frame.
 */
function KeyboardInput({ target }: { target: RefObject<EcctrlHandle | null> }) {
  const [, getKeys] = useKeyboardControls();
  useFrame(() => {
    target.current?.setMovement(inputBlocked() ? {} : (getKeys() as Record<string, boolean>));
  });
  return null;
}

export function Walker({
  manager,
  player,
  colliders,
}: {
  manager: ChunkManager;
  player: PlayerState;
  /** Draws the physics shapes (debug). */
  colliders: boolean;
}) {
  const ecctrl = useRef<EcctrlHandle>(null);
  const cam = useRef<EcctrlCameraControlsHandle>(null);
  const body = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const [spawn] = useState((): [number, number, number] => [player.x, player.y + 1.5, player.z]);
  const [firstPerson, setFirstPerson] = useState(false);
  // physics starts once the colliders under the player exist
  const [running, setRunning] = useState(false);
  const placed = useRef<boolean>(false);
  const start = useCallback(() => setRunning(true), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyV' && !typing()) {
        setFirstPerson(v => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const c = cam.current;
    if (!c) {
      return;
    }
    c.minDistance = firstPerson ? 0.01 : 2;
    c.maxDistance = firstPerson ? 0.01 : 12;
    void c.dollyTo(firstPerson ? 0.01 : FOLLOW_DISTANCE, true);
    if (body.current) {
      body.current.visible = !firstPerson;
    }
  }, [firstPerson]);

  useFrame(() => {
    const e = ecctrl.current;
    const c = cam.current;
    if (!(e && c)) {
      return;
    }
    const t = player.teleport;
    if (t) {
      // hold physics until the colliders at the destination exist, or the player falls through the ground
      player.teleport = null;
      setRunning(false);
      e.body.setTranslation({ x: t.x, y: t.y + 1.5, z: t.z }, true);
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      player.x = t.x;
      player.y = t.y;
      player.z = t.z;
      player.heading = t.heading;
      placed.current = false;
      return;
    }
    const p = running ? e.currPos : player;
    if (!placed.current) {
      // start behind the player, facing its heading and looking slightly down; CameraControls keeps the previous
      // camera pose otherwise
      placed.current = true;
      const bx = Math.sin(player.heading) * FOLLOW_DISTANCE;
      const bz = Math.cos(player.heading) * FOLLOW_DISTANCE;
      void c.setLookAt(p.x + bx, p.y + 2.5, p.z + bz, p.x, p.y + 0.4, p.z, false);
    }
    if (running) {
      // while physics waits for colliders, ecctrl may still report the old position
      player.x = p.x;
      player.y = p.y;
      player.z = p.z;
    }
    player.heading = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
    // eye height in first person, chest height when following
    void c.moveTo(p.x, p.y + (firstPerson ? 0.7 : 0.4), p.z, true);
  });

  return (
    <Physics timeStep={STEP} paused={!running} debug={colliders}>
      <ChunkColliders manager={manager} player={player} onReady={start} />
      <GroundGuard target={ecctrl} />
      <KeyboardControls map={KEYS}>
        <KeyboardInput target={ecctrl} />
        <Ecctrl
          ref={ecctrl}
          position={spawn}
          capsuleHalfHeight={HALF_HEIGHT}
          capsuleRadius={RADIUS}
          maxWalkVel={3}
          maxRunVel={7}
          jumpVel={5}
          // a fast fall (a long drop, a teleport) must not pass through the thin heightfield in one step
          ccd
        >
          <mesh ref={body} castShadow>
            <capsuleGeometry args={[RADIUS, HALF_HEIGHT * 2, 4, 12]} />
            <meshLambertNodeMaterial color="#d9663c" />
          </mesh>
        </Ecctrl>
      </KeyboardControls>
      <EcctrlCameraControls ref={cam} makeDefault smoothTime={0.1} />
      <MouseLook controls={cam} />
    </Physics>
  );
}
