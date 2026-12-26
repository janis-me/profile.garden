// Walking character: ecctrl on Rapier, with heightfield colliders for the 3 x 3 render chunks around the player.
// Keys: WASD or arrows, Space jump, Shift run, or the touch controls (moveInput.ts); V first or third person.

import { SOLID, SOLID_STRIDE } from '@profile-garden/assets';
import { RENDER_CHUNK, WATER_LEVEL } from '@profile-garden/core';
import { CameraControlsImpl } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, Physics, RigidBody, useRapier } from '@react-three/rapier';
import { Ecctrl, type EcctrlHandle } from 'ecctrl';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import { inputBlocked, notify, useUi } from '../app/ui.ts';
import { Arrival } from '../avatar/Arrival.tsx';
import { Avatar } from '../avatar/Avatar.tsx';
import { Bubble } from '../avatar/Bubble.tsx';
import type { Figure } from '../avatar/FigureStore.ts';
import { CHEST_HEIGHT, EYE_HEIGHT, FIGURE_HEIGHT } from '../avatar/size.ts';
import { errorText } from '../errorText.ts';
import { usePhoto } from '../photo/store.ts';
import { PlaygroundBodies } from '../playground/Bodies.tsx';
import { groundAt } from '../snapshot/groundHeight.ts';
import type { Snapshot } from '../snapshot/snapshot.ts';
import { useTouch } from '../ui/touch.ts';
import type { ChunkManager } from '../world/ChunkManager.ts';
import { applyRig, EYE, lookFrom, RIGS, useCamera } from './camera.ts';
import { KEYS } from './keys.ts';
import { useMoveInput } from './moveInput.ts';
import { type Area, footing, playArea } from './shore.ts';
import type { PlayerState } from './state.ts';

/** The capsule is as high as the figure, less the gap that ecctrl keeps to the ground. */
const FLOAT = 0.2;
const RADIUS = 0.32;
const HALF_HEIGHT = (FIGURE_HEIGHT - FLOAT) / 2 - RADIUS;
/** The feet below the middle of the capsule. */
const FEET = HALF_HEIGHT + RADIUS + FLOAT;
const FOLLOW_DISTANCE = 5;
/**
 * How ecctrl moves the character. On the board it is faster, and slow to speed up and to stop: it keeps rolling. What
 * is left of the speed to the side goes fast, so the board follows a turn.
 */
const ON_FOOT = { maxWalkVel: 3, maxRunVel: 7, accDeltaTime: 0.2, decDeltaTime: 0.2, rejectVelFactor: 1 };
const ON_BOARD = { maxWalkVel: 7.5, maxRunVel: 13, accDeltaTime: 0.03, decDeltaTime: 0.014, rejectVelFactor: 3 };
/** Rolling downhill makes the board faster: this share of the speed downwards, per second. */
const DOWNHILL = 2.2;
/** The view gets wider with speed: degrees at the full speed of the board. */
const FOV = { still: 60, fast: 74 };
/** A launch lifts the character off the spring that holds it over the ground (m), or that would eat the speed. */
const LAUNCH_LIFT = 0.45;
/** Deeper than this in water nobody skates (m). */
const TOO_DEEP = 0.25;
/** How fast the view turns to where the stick points while walking on a touch screen (rad/s, stick fully aside). */
const TOUCH_TURN = 1.5;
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
  const ground = heights.map(footing);
  world.createCollider(rapier.ColliderDesc.heightfield(segs, segs, ground, scale, flags), body);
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

/** Half the height of the walls around the world, and half their thickness (m). */
const WALL = [500, 5] as const;

/** Invisible walls out at sea, where the world ends. */
function SeaWalls({ area }: { area: Area }) {
  const x = (area.minX + area.maxX) / 2;
  const z = (area.minZ + area.maxZ) / 2;
  const halfX = (area.maxX - area.minX) / 2;
  const halfZ = (area.maxZ - area.minZ) / 2;
  const [high, thick] = WALL;
  return (
    <RigidBody type="fixed" colliders={false}>
      <CuboidCollider args={[halfX, high, thick]} position={[x, 0, area.minZ - thick]} />
      <CuboidCollider args={[halfX, high, thick]} position={[x, 0, area.maxZ + thick]} />
      <CuboidCollider args={[thick, high, halfZ]} position={[area.minX - thick, 0, z]} />
      <CuboidCollider args={[thick, high, halfZ]} position={[area.maxX + thick, 0, z]} />
    </RigidBody>
  );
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
 * ecctrl 2.0.2 reads neither drei's KeyboardControls (despite the README) nor its own touch stick, so the movement is
 * forwarded to setMovement every frame.
 */
function MoveInput({
  target,
  player,
  running,
}: {
  target: RefObject<EcctrlHandle | null>;
  player: PlayerState;
  running: boolean;
}) {
  const read = useMoveInput();
  const touch = useTouch();
  const controls = useCamera();
  useFrame((_, delta) => {
    const { x, y, run, jump } = read();
    const e = target.current;
    if (e) {
      if (player.face !== null) {
        player.heading = player.face;
        player.face = null;
        e.setLockForward(true);
        // ecctrl's push to turn does not wake a body that has come to rest
        e.body.wakeUp();
      }
      e.setForwardDir(ahead.set(-Math.sin(player.heading), 0, -Math.cos(player.heading)));
      e.setMovement({ joystick: { x, y }, run, jump });
      // one thumb is enough to walk around: the view follows the stick. Standing still, or with a finger on the view,
      // it stays where the player turned it.
      if (touch && x !== 0 && controls?.currentAction === CameraControlsImpl.ACTION.NONE) {
        void controls.rotate(-x * TOUCH_TURN * Math.min(delta, MAX_STEP), 0, true);
      }
      if (e.lockForward && running && (x !== 0 || y !== 0)) {
        e.setLockForward(false);
      }
    }
  });
  return null;
}

/** The rotation that turns the character, which faces +z, to a heading. */
const facing = (heading: number) => new THREE.Quaternion().setFromAxisAngle(UP, heading + Math.PI);
const UP = new THREE.Vector3(0, 1, 0);
/** Which way a rotation turns +z, around the vertical axis (rad). */
const headingOf = ({ x, y, z, w }: THREE.QuaternionLike): number =>
  Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y));

/** The camera's target above the middle of the capsule. */
const lookAt = (firstPerson: boolean) => (firstPerson ? EYE_HEIGHT : CHEST_HEIGHT) - FEET;

const eye = new THREE.Vector3();
const chest = new THREE.Vector3();
const ahead = new THREE.Vector3();

/** Looks at the character from behind, slightly down, or out of its eyes. */
function startBehind(
  controls: CameraControlsImpl,
  camera: THREE.Camera,
  p: THREE.Vector3Like,
  heading: number,
  firstPerson: boolean,
): void {
  chest.set(p.x, p.y + lookAt(firstPerson), p.z);
  const back = firstPerson ? EYE : FOLLOW_DISTANCE;
  eye.set(p.x + Math.sin(heading) * back, chest.y + back * 0.35, p.z + Math.cos(heading) * back);
  lookFrom(controls, eye, chest, camera.position.distanceTo(eye) < GLIDE_DISTANCE);
}

function setFov(camera: THREE.Camera, fov: number): void {
  const c = camera as THREE.PerspectiveCamera;
  if (Math.abs(c.fov - fov) > 0.01) {
    c.fov = fov;
    c.updateProjectionMatrix();
  }
}

/** What moves the character besides its own walk: a trampoline, a slope under the board, and the water that stops it. */
function push(e: EcctrlHandle, player: PlayerState, delta: number): void {
  const { body } = e;
  const v = body.linvel();
  if (player.launch !== null) {
    const { x, y, z } = body.translation();
    body.setTranslation({ x, y: y + LAUNCH_LIFT, z }, true);
    body.setLinvel({ x: v.x, y: player.launch, z: v.z }, true);
    player.launch = null;
    return;
  }
  if (!(player.pose.riding && player.pose.grounded)) {
    return;
  }
  if (e.currPos.y - FEET < WATER_LEVEL - TOO_DEEP) {
    useUi.getState().setRiding(false);
    notify('The skateboard does not swim.');
    return;
  }
  const speed = Math.hypot(v.x, v.z);
  if (v.y < -0.4 && speed > 1) {
    const more = 1 + (-v.y * DOWNHILL * Math.min(delta, MAX_STEP)) / speed;
    body.setLinvel({ x: v.x * more, y: v.y, z: v.z * more }, true);
  }
}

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
  const pose = useRef(player.pose);
  const [greetings, setGreetings] = useState(0);
  const riding = useUi(s => s.riding);
  const lastYaw = useRef<number | null>(null);
  const camera = useThree(s => s.camera);
  const controls = useCamera();
  const [spawn] = useState((): [number, number, number] => [player.x, footing(player.y) + 1.5, player.z]);
  const [turn] = useState((): [number, number, number, number] => facing(player.heading).toArray());
  const firstPerson = useUi(s => s.firstPerson);
  // while the map has the camera, the character stands here without steering it
  const taken = useUi(s => s.cameraTaken);
  const unseen = usePhoto(s => !s.figure) && taken;
  // the character exists in the simulation only once the colliders under it do: until then physics is paused and
  // ecctrl applies no forces (paused, it would still add its impulses every frame and launch the character on start)
  const [running, setRunning] = useState(false);
  const placed = useRef<boolean>(false);
  const start = useCallback(() => setRunning(true), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || inputBlocked()) {
        return;
      }
      const ui = useUi.getState();
      if (e.code === 'KeyV') {
        ui.setFirstPerson(!ui.firstPerson);
      } else if (e.code === KEYS.board) {
        ui.setRiding(!ui.riding);
      } else if (e.code === KEYS.greet) {
        player.pose.greetings++;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player]);

  useEffect(() => {
    player.pose.riding = riding;
  }, [player, riding]);
  // the free camera and the editor have their own view
  useEffect(
    () => () => {
      setFov(camera, FOV.still);
    },
    [camera],
  );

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
    if (!controls || taken) {
      return;
    }
    applyRig(controls, firstPerson ? RIGS.eyes : RIGS.follow);
  }, [controls, firstPerson, taken]);
  useEffect(() => {
    void controls?.dollyTo(firstPerson ? EYE : FOLLOW_DISTANCE, true);
  }, [controls, firstPerson]);

  useFrame((_, delta) => {
    const e = ecctrl.current;
    if (!(e && controls)) {
      return;
    }
    const t = player.teleport;
    if (t) {
      // hold physics until the colliders at the destination exist, or the player falls through the ground
      player.teleport = null;
      setRunning(false);
      e.body.setTranslation({ x: t.x, y: footing(t.y) + 1.5, z: t.z }, true);
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      e.body.setRotation(facing(t.heading), true);
      // ecctrl turns a standing character back to where it walked last; locked to the heading, it forgets that
      e.setLockForward(true);
      player.x = t.x;
      player.y = t.y;
      player.z = t.z;
      player.heading = t.heading;
      placed.current = false;
      return;
    }
    const p = running ? e.currPos : player;
    if (!(placed.current || taken)) {
      startBehind(controls, camera, p, player.heading, firstPerson);
    }
    placed.current = true;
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
    if (running) {
      const yaw = headingOf(e.body.rotation());
      const turned = yaw - (lastYaw.current ?? yaw);
      lastYaw.current = yaw;
      const rate = Math.atan2(Math.sin(turned), Math.cos(turned)) / Math.max(delta, 1e-3);
      pose.current.turn += (rate - pose.current.turn) * (1 - Math.exp(-delta * 10));
      push(e, player, delta);
    }
    if (pose.current.greetings !== greetings) {
      setGreetings(pose.current.greetings);
    }
    if (!taken) {
      const speed = riding ? Math.min(1, pose.current.speed / ON_BOARD.maxRunVel) : 0;
      const fov = (camera as THREE.PerspectiveCamera).fov;
      setFov(camera, fov + (FOV.still + (FOV.fast - FOV.still) * speed * speed - fov) * (1 - Math.exp(-delta * 4)));
      player.heading = controls.azimuthAngle;
      void controls.moveTo(p.x, p.y + lookAt(firstPerson), p.z, true);
    }
  });

  return (
    // paused: the Stepper steps it
    <Physics timeStep="vary" paused debug={colliders}>
      <Stepper running={running} />
      <SeaWalls area={playArea(snapshot.manifest.bounds)} />
      <ChunkColliders manager={manager} player={player} onReady={start} />
      <PlaygroundBodies manager={manager} snapshot={snapshot} player={player} />
      <MoveInput target={ecctrl} player={player} running={running} />
      <Ecctrl
        ref={ecctrl}
        enable={running}
        position={spawn}
        quaternion={turn}
        // MoveInput gives the direction: the camera's may be the map's
        useCustomForward
        capsuleHalfHeight={HALF_HEIGHT}
        capsuleRadius={RADIUS}
        floatHeight={FLOAT}
        {...(riding ? ON_BOARD : ON_FOOT)}
        jumpVel={5}
        // a fast fall (a long drop, a teleport) must not pass through the thin heightfield in one step
        ccd
      >
        <group position-y={-FEET}>
          <Arrival>
            {figure ? <Avatar figure={figure} pose={pose} visible={taken ? !unseen : !firstPerson} /> : null}
          </Arrival>
          {figure ? <Bubble times={firstPerson ? 0 : greetings} height={figure.height} /> : null}
        </group>
      </Ecctrl>
    </Physics>
  );
}
