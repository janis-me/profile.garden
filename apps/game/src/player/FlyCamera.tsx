// The free camera: the same mouse look as in first person, flying with the movement keys or the touch stick. Space goes
// up, Q down, Shift goes faster. It starts at the view the player had.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three/webgpu';
import { useUi } from '../app/ui.ts';
import { applyRig, EYE, lookFrom, RIGS, useCamera } from './camera.ts';
import { useMoveInput } from './moveInput.ts';
import { type Area, playArea } from './shore.ts';
import { FLY_HEIGHT, type PlayerState } from './state.ts';

const SPEED = 25;
const FAST = 120;
/** Longest frame step, so a stall does not throw the camera far away. */
const MAX_DT = 0.1;
/** Looking this far down after a teleport (m per m ahead). */
const LOOK_DOWN = 0.3;

const eye = new THREE.Vector3();
const ahead = new THREE.Vector3();

export function FlyCamera({ player, bounds }: { player: PlayerState; bounds: Area }) {
  const camera = useThree(s => s.camera);
  const controls = useCamera();
  const read = useMoveInput();
  const taken = useUi(s => s.cameraTaken);

  useEffect(() => {
    if (!controls || taken) {
      return;
    }
    eye.copy(camera.position);
    camera.getWorldDirection(ahead).multiplyScalar(EYE).add(eye);
    applyRig(controls, RIGS.eyes);
    lookFrom(controls, eye, ahead, false);
  }, [controls, camera, taken]);

  // the other modes share the camera, so the limit goes with this one
  useEffect(() => {
    if (!controls || taken) {
      return;
    }
    const { minX, minZ, maxX, maxZ } = playArea(bounds);
    controls.setBoundary(
      new THREE.Box3(
        new THREE.Vector3(minX, Number.NEGATIVE_INFINITY, minZ),
        new THREE.Vector3(maxX, Number.POSITIVE_INFINITY, maxZ),
      ),
    );
    return () => controls.setBoundary();
  }, [controls, bounds, taken]);

  useFrame((_, delta) => {
    if (!controls) {
      return;
    }
    player.flying = true;
    const t = player.teleport;
    if (t) {
      player.teleport = null;
      if (taken) {
        player.x = t.x;
        player.y = t.y + FLY_HEIGHT;
        player.z = t.z;
        player.heading = t.heading;
        return;
      }
      eye.set(t.x, t.y + FLY_HEIGHT, t.z);
      ahead.set(-Math.sin(t.heading), -LOOK_DOWN, -Math.cos(t.heading)).setLength(EYE).add(eye);
      lookFrom(controls, eye, ahead, false);
    } else if (taken) {
      return;
    } else {
      const m = read();
      const step = (m.run ? FAST : SPEED) * Math.min(delta, MAX_DT);
      void controls.forward(step * m.y, true);
      void controls.truck(step * m.x, 0, true);
      void controls.elevate(step * ((m.jump ? 1 : 0) - (m.sink ? 1 : 0)), true);
    }
    player.x = camera.position.x;
    player.y = camera.position.y;
    player.z = camera.position.z;
    player.heading = controls.azimuthAngle;
  });

  return null;
}
