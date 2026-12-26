// The camera's way up to the map and back (flight.ts). It takes the shared camera over from the walker or the free
// camera, which keep running, and gives it back in the same view, behind the player wherever they are by then.
import type { CameraControlsImpl } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { useUi } from '../app/ui.ts';
import { topWindow } from '../app/windowStack.ts';
import { applyRig, RIGS, useCamera } from '../player/camera.ts';
import type { PlayerState } from '../player/state.ts';
import { usePrefs } from '../settings.ts';
import { climb, topHeight, useFlight } from './flight.ts';

const RISE_S = 1.25;
const FALL_S = 1.35;
/** Angle from straight above at the top: exactly above, the camera would have no up direction. */
const TOP_POLAR = 0.0005;
/** Behind the walker after a journey: a little from above. */
const ARRIVAL_POLAR = 1.23;
/** Longest frame step (s), so the climb does not jump over a slow frame. */
const MAX_DT = 0.05;
/** Zooming by the logarithm of the distance looks even; this keeps it even from the eyes of the player too. */
const NEAR = 2;

const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The view on the ground, relative to the player. */
interface Ground {
  dx: number;
  dy: number;
  dz: number;
  azimuth: number;
  polar: number;
  distance: number;
}

const target = new THREE.Vector3();

/** The way the camera looks now. */
function groundView(controls: CameraControlsImpl, player: PlayerState): Ground {
  controls.normalizeRotations();
  controls.getTarget(target);
  return {
    dx: target.x - player.x,
    dy: target.y - player.y,
    dz: target.z - player.z,
    azimuth: controls.azimuthAngle,
    polar: controls.polarAngle,
    distance: controls.distance,
  };
}

/** Moves on to the phase that fits: whether the map is wanted, and whether the camera has arrived. */
function nextPhase(): void {
  const { phase, destination, setPhase } = useFlight.getState();
  const wanted = destination !== null || topWindow(useUi.getState().windows) === 'map';
  if (phase === 'falling' && wanted) {
    setPhase('rising');
  } else if (phase === 'rising' && !wanted) {
    setPhase('falling');
  } else if (phase === 'rising' && climb.t === 1) {
    setPhase('open');
  }
}

/** Puts the camera at a point of the climb. */
function placeCamera(controls: CameraControlsImpl, player: PlayerState, g: Ground): void {
  // the camera arrives a little before the map has faded in, so both show the same ground
  const t = ease(Math.min(1, climb.t / 0.86));
  const top = topHeight(usePrefs.getState().viewDistance);
  const distance = Math.exp(lerp(Math.log(g.distance + NEAR), Math.log(top + NEAR), t)) - NEAR;
  // north ends up at the top, the short way round
  const azimuth = Math.atan2(Math.sin(g.azimuth), Math.cos(g.azimuth)) * (1 - t);
  void controls.rotateTo(azimuth, lerp(g.polar, TOP_POLAR, t), false);
  void controls.dollyTo(distance, false);
  void controls.moveTo(player.x + g.dx * (1 - t), player.y + g.dy, player.z + g.dz * (1 - t), false);
  // the controls ran before this; without it the picture would be one frame behind
  controls.update(0);
}

export function MapCamera({ player }: { player: PlayerState }) {
  const controls = useCamera();
  const ground = useRef<Ground | null>(null);

  // a journey ends looking at the plot, not back the way the player looked before
  useEffect(
    () =>
      useFlight.subscribe((s, prev) => {
        const g = ground.current;
        if (!(prev.destination && !s.destination && g)) {
          return;
        }
        const { camera, firstPerson } = useUi.getState();
        g.azimuth = player.heading;
        if (camera === 'walk') {
          g.polar = firstPerson ? Math.PI / 2 : ARRIVAL_POLAR;
        }
      }),
    [player],
  );

  useFrame((_, delta) => {
    const { phase, destination, setPhase } = useFlight.getState();
    const ui = useUi.getState();
    if (!controls) {
      return;
    }
    if (phase === 'away') {
      if (destination || topWindow(ui.windows) === 'map') {
        ground.current = groundView(controls, player);
        applyRig(controls, RIGS.map);
        ui.setCameraTaken(true);
        setPhase('rising');
      }
      return;
    }
    if (!ground.current) {
      return;
    }
    const step = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(delta, MAX_DT);
    if (phase === 'rising') {
      climb.t = Math.min(1, climb.t + step / RISE_S);
    } else if (phase === 'falling') {
      climb.t = Math.max(0, climb.t - step / FALL_S);
    }
    placeCamera(controls, player, ground.current);
    if (phase === 'falling' && climb.t === 0) {
      ground.current = null;
      setPhase('away');
      ui.setCameraTaken(false);
    } else {
      nextPhase();
    }
  });
  return null;
}
