// The camera of the photo mode: takes the shared camera over from the walker or the free camera while the photo window
// is open, and gives it back in the view it had. It turns around the character, or around a point in front of the free
// camera.
import { WATER_LEVEL } from '@profile-garden/core';
import type { CameraControlsImpl } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three/webgpu';
import type { Game } from '../app/load.ts';
import { useUi } from '../app/ui.ts';
import { topWindow } from '../app/windowStack.ts';
import { type GroundSource, terrainHeight } from '../avatar/ground.ts';
import { CHEST_HEIGHT, EYE_HEIGHT } from '../avatar/size.ts';
import { applyRig, lookFrom, RIGS, useCamera } from '../player/camera.ts';
import type { PlayerState } from '../player/state.ts';
import { fovAt } from './frame.ts';
import { type Floor, liftedPolar, limitTarget } from './limits.ts';
import { usePhoto } from './store.ts';

/** The camera stays this far above the ground and the water (m). */
const CLEAR = 0.45;
/** From first person the camera steps back this far (m), and the free camera turns around a point this far ahead. */
const BACK = 4;

/** What the camera goes back to, relative to the player, and what it turns around. */
interface Before {
  eye: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  /** The middle of the picture at the start, relative to the player. */
  anchor: THREE.Vector3;
}

const eye = new THREE.Vector3();
const target = new THREE.Vector3();
const anchor = new THREE.Vector3();

function start(controls: CameraControlsImpl, player: PlayerState, fov: number): Before {
  controls.getPosition(eye);
  controls.getTarget(target);
  const before = { eye: eye.clone().sub(player), target: target.clone().sub(player), fov, anchor: new THREE.Vector3() };
  applyRig(controls, RIGS.photo);
  if (player.flying) {
    target.sub(eye).setLength(BACK).add(eye);
    lookFrom(controls, eye, target, false);
  } else if (useUi.getState().firstPerson) {
    eye.set(target.x + Math.sin(player.heading) * BACK, target.y, target.z + Math.cos(player.heading) * BACK);
    target.y += CHEST_HEIGHT - EYE_HEIGHT;
    lookFrom(controls, eye, target, true);
  }
  before.anchor.copy(target).sub(player);
  usePhoto.getState().resetLens();
  return before;
}

function stop(controls: CameraControlsImpl, player: PlayerState, before: Before): void {
  applyRig(controls, RIGS.map);
  // the map takes over from here at once
  const glide = topWindow(useUi.getState().windows) !== 'map';
  lookFrom(controls, eye.copy(before.eye).add(player), target.copy(before.target).add(player), glide);
}

function hold(controls: CameraControlsImpl, camera: THREE.Camera, middle: THREE.Vector3, ground: GroundSource): void {
  const floor: Floor = (x, z) =>
    Math.max(WATER_LEVEL, terrainHeight(ground, { x, z }) ?? Number.NEGATIVE_INFINITY) + CLEAR;
  controls.getTarget(target);
  const near = limitTarget(target, middle, floor);
  if (target.distanceTo(near) > 1e-3) {
    void controls.moveTo(near.x, near.y, near.z, true);
  }
  controls.getPosition(eye);
  const polar = liftedPolar(eye, near, floor);
  if (polar !== null) {
    void controls.rotatePolarTo(polar, true);
  }
  // on its way there the camera may still cross a rise
  camera.position.y = Math.max(camera.position.y, floor(camera.position.x, camera.position.z));
}

export function PhotoCamera({ player, manager }: Pick<Game, 'player' | 'manager'>) {
  const controls = useCamera();
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const before = useRef<Before | null>(null);

  useFrame(() => {
    if (!controls) {
      return;
    }
    const ui = useUi.getState();
    const wanted = ui.windows.includes('photo');
    const b = before.current;
    if (!b) {
      // the map may still be on its way down
      if (wanted && !ui.cameraTaken) {
        ui.setCameraTaken(true);
        before.current = start(controls, player, camera.fov);
      }
      return;
    }
    if (wanted) {
      hold(controls, camera, anchor.copy(b.anchor).add(player), manager);
    } else {
      before.current = null;
      stop(controls, player, b);
      ui.setCameraTaken(false);
    }
    const { zoom, tilt, facing } = usePhoto.getState();
    const fov = wanted ? fovAt(zoom) : b.fov;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (wanted) {
      // the controls set the direction anew before every frame
      camera.rotateZ(THREE.MathUtils.degToRad(tilt));
      if (facing) {
        player.face = Math.atan2(player.x - camera.position.x, player.z - camera.position.z);
      }
    }
  });
  return null;
}
