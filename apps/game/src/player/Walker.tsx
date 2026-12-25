// Walking character: ecctrl on Rapier, with heightfield colliders for the 3 x 3 render chunks around the player.
// Keys: WASD or arrows, Space jump, Shift run (keys.ts), V first or third person.

import { SOLID, SOLID_STRIDE } from '@profile-garden/assets';
import { RENDER_CHUNK } from '@profile-garden/core';
import { useKeyboardControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Physics, useRapier } from '@react-three/rapier';
import { Ecctrl, type EcctrlHandle } from 'ecctrl';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import { errorText, inputBlocked, notify } from '../app/ui.ts';
import { Avatar } from '../avatar/Avatar.tsx';
import type { Figure } from '../avatar/FigureStore.ts';
import type { Pose } from '../avatar/gait.ts';
import { groundAt } from '../snapshot/groundHeight.ts';
import type { Snapshot } from '../snapshot/snapshot.ts';
import type { ChunkManager } from '../world/ChunkManager.ts';
import { applyRig, EYE, lookFrom, RIGS, useCamera } from './camera.ts';
import type { PlayerState } from './state.ts';

/** 2 * (0.45 + 0.35) = 1.6 m capsule plus 0.2 m float height = 1.8 m. */
const HALF_HEIGHT = 0.45;
const RADIUS = 0.35;
/** The feet below the middle of the capsule. */
const FEET = HALF_HEIGHT + RADIUS + 0.2;
const FOLLOW_DISTANCE = 6;
/** A new place this near (m) is glided to, from the plot editor or the free camera; a farther one is a cut. */
const GLIDE_DISTANCE = 120;
/**
 * Longest physics step (s). The world steps once per frame by the frame's time (see `Stepper`), but no further than
 * this: ecctrl's float spring becomes unstable on long steps (a slow frame while chunks load) and throws the character
 * through the ground. Below 30 fps the game runs slower instead.
 */
const MAX_STEP = 1 / 30;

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
 * Steps the world once per rendered frame. ecctrl runs its controller once per frame and scales it by
 * `world.timestep`, so a step must match each frame: a fixed step applies its float spring several times per step on
 * a fast display (it pulled the character back down in a jump) and none on others.
 */
function Stepper({ running }: { running: boolean }) {
  const { step } = useRapier();
  useFrame((_, delta) => {
    if (running) {
      step(Math.min(delta, MAX_STEP));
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

/** The rotation that turns the character, which faces +z, to a heading. */
const facing = (heading: number) => new THREE.Quaternion().setFromAxisAngle(UP, heading + Math.PI);
const UP = new THREE.Vector3(0, 1, 0);

const eye = new THREE.Vector3();
const chest = new THREE.Vector3();

export function Walker({
  manager,
  snapshot,
  player,
  figure,
  colliders,
}: {
  manager: ChunkManager;
  snapshot: Snapshot;
  player: PlayerState;
  /** What the character looks like, once that is known. */
  figure: Figure | null;
  /** Draws the physics shapes (debug). */
  colliders: boolean;
}) {
  const ecctrl = useRef<EcctrlHandle>(null);
  const pose = useRef<Pose>({ speed: 0, climb: 0, grounded: true });
  const camera = useThree(s => s.camera);
  const controls = useCamera();
  const [spawn] = useState((): [number, number, number] => [player.x, player.y + 1.5, player.z]);
  const [turn] = useState((): [number, number, number, number] => facing(player.heading).toArray());
  const [firstPerson, setFirstPerson] = useState(false);
  // the character exists in the simulation only once the colliders under it do: until then physics is paused and
  // ecctrl applies no forces (paused, it would still add its impulses every frame and launch the character on start)
  const [running, setRunning] = useState(false);
  const placed = useRef<boolean>(false);
  const start = useCallback(() => setRunning(true), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyV' && !inputBlocked()) {
        setFirstPerson(v => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // coming down from the free camera: onto the ground below it
  useEffect(() => {
    if (!player.flying) {
      return;
    }
    player.flying = false;
    const { x, z, heading } = player;
    groundAt(snapshot, x, z)
      .then(y => {
        player.teleport = { x, y, z, heading };
      })
      .catch((e: unknown) => notify(`Could not find the ground here: ${errorText(e)}`));
  }, [player, snapshot]);

  useEffect(() => {
    if (!controls) {
      return;
    }
    applyRig(controls, firstPerson ? RIGS.eyes : RIGS.follow);
    void controls.dollyTo(firstPerson ? EYE : FOLLOW_DISTANCE, true);
  }, [controls, firstPerson]);

  useFrame(() => {
    const e = ecctrl.current;
    if (!(e && controls)) {
      return;
    }
    const t = player.teleport;
    if (t) {
      // hold physics until the colliders at the destination exist, or the player falls through the ground
      player.teleport = null;
      setRunning(false);
      e.body.setTranslation({ x: t.x, y: t.y + 1.5, z: t.z }, true);
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      e.body.setRotation(facing(t.heading), true);
      player.x = t.x;
      player.y = t.y;
      player.z = t.z;
      player.heading = t.heading;
      placed.current = false;
      return;
    }
    const p = running ? e.currPos : player;
    if (!placed.current) {
      // start behind the player, facing its heading and looking slightly down
      placed.current = true;
      chest.set(p.x, p.y + (firstPerson ? 0.7 : 0.4), p.z);
      const back = firstPerson ? EYE : FOLLOW_DISTANCE;
      eye.set(p.x + Math.sin(player.heading) * back, chest.y, p.z + Math.cos(player.heading) * back);
      eye.y += back * 0.35;
      lookFrom(controls, eye, chest, camera.position.distanceTo(eye) < GLIDE_DISTANCE);
    }
    if (running) {
      // while physics waits for colliders, ecctrl may still report the old position
      player.x = p.x;
      player.y = p.y;
      player.z = p.z;
    }
    // rolling over uneven ground lifts the feet for a moment; only a real jump or fall counts as being in the air
    pose.current.grounded = !running || e.isOnGround || Math.abs(e.verticalSpeed) < 1;
    pose.current.speed = running ? e.moveSpeed : 0;
    pose.current.climb = e.verticalSpeed;
    player.heading = controls.azimuthAngle;
    // eye height in first person, chest height when following
    void controls.moveTo(p.x, p.y + (firstPerson ? 0.7 : 0.4), p.z, true);
  });

  return (
    // paused: the Stepper steps it
    <Physics timeStep="vary" paused debug={colliders}>
      <Stepper running={running} />
      <ChunkColliders manager={manager} player={player} onReady={start} />
      <KeyboardInput target={ecctrl} />
      <Ecctrl
        ref={ecctrl}
        enable={running}
        position={spawn}
        quaternion={turn}
        capsuleHalfHeight={HALF_HEIGHT}
        capsuleRadius={RADIUS}
        maxWalkVel={3}
        maxRunVel={7}
        jumpVel={5}
        // a fast fall (a long drop, a teleport) must not pass through the thin heightfield in one step
        ccd
      >
        <group position-y={-FEET}>
          {figure ? <Avatar figure={figure} pose={pose} visible={!firstPerson} /> : null}
        </group>
      </Ecctrl>
    </Physics>
  );
}
