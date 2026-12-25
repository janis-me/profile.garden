// The free camera: the same mouse look as in first person, flying with the movement keys. E or Space goes up, Q down,
// Shift goes faster. It starts at the view the player had.
import { useKeyboardControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three/webgpu';
import { inputBlocked } from '../app/ui.ts';
import { applyRig, EYE, lookFrom, RIGS, useCamera } from './camera.ts';
import type { MoveKeys } from './keys.ts';
import { FLY_HEIGHT, type PlayerState } from './state.ts';

const SPEED = 25;
const FAST = 120;
/** Longest frame step, so a stall does not throw the camera far away. */
const MAX_DT = 0.1;
/** Looking this far down after a teleport (m per m ahead). */
const LOOK_DOWN = 0.3;

const eye = new THREE.Vector3();
const ahead = new THREE.Vector3();
const axis = (plus: boolean | undefined, minus: boolean | undefined) => (plus ? 1 : 0) - (minus ? 1 : 0);

export function FlyCamera({ player }: { player: PlayerState }) {
  const camera = useThree(s => s.camera);
  const controls = useCamera();
  const [, keys] = useKeyboardControls();

  useEffect(() => {
    if (!controls) {
      return;
    }
    eye.copy(camera.position);
    camera.getWorldDirection(ahead).multiplyScalar(EYE).add(eye);
    applyRig(controls, RIGS.eyes);
    lookFrom(controls, eye, ahead, false);
  }, [controls, camera]);

  useFrame((_, delta) => {
    if (!controls) {
      return;
    }
    player.flying = true;
    const t = player.teleport;
    if (t) {
      player.teleport = null;
      eye.set(t.x, t.y + FLY_HEIGHT, t.z);
      ahead.set(-Math.sin(t.heading), -LOOK_DOWN, -Math.cos(t.heading)).setLength(EYE).add(eye);
      lookFrom(controls, eye, ahead, false);
    } else if (!inputBlocked()) {
      const k = keys() as MoveKeys;
      const step = (k.run ? FAST : SPEED) * Math.min(delta, MAX_DT);
      void controls.forward(step * axis(k.forward, k.backward), true);
      void controls.truck(step * axis(k.rightward, k.leftward), 0, true);
      void controls.elevate(step * axis(k.rise || k.jump, k.sink), true);
    }
    player.x = camera.position.x;
    player.y = camera.position.y;
    player.z = camera.position.z;
    player.heading = controls.azimuthAngle;
  });

  return null;
}
