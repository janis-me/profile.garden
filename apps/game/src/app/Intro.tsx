// Runs the timeline of the start (intro.ts): sees when the world is there, and moves the wave and the camera.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { Blades } from '../avatar/Blades.tsx';
import { usePlayerFigure } from '../avatar/usePlayerFigure.ts';
import { EVERYWHERE, reveal } from '../look/reveal.ts';
import { EYE, useCamera } from '../player/camera.ts';
import { advance, approachAt, intro, risenAt, stageAt, useIntro } from './intro.ts';
import type { Game } from './load.ts';
import { useUi } from './ui.ts';

/** The ground starts to appear when it is there as far as this (m). */
const NEAR = 150;
/**
 * The first frames of the world are slow, because its shaders are compiled in them. It appears once no frame has been
 * slower than `frame` for a moment (s), or after a while on a device that is never quick (s).
 */
const QUIET = { frame: 0.045, time: 0.15, patience: 1.5 };
/** Longest time from the ground on until the HUD comes without the character, whose picture is still on its way (s). */
const FIGURE_PATIENCE = 3;
/** The camera starts this much farther away from the player (m). */
const APPROACH = 3;

const ahead = new THREE.Vector3();

export function Intro({ game }: { game: Game }) {
  const { player, manager } = game;
  const camera = useThree(s => s.camera);
  const controls = useCamera();
  const figure = usePlayerFigure(game) !== null;
  const land = useRef({ quiet: 0, time: 0 });
  /** Seconds since the ground started to appear. */
  const shown = useRef(0);
  /** How much farther away the camera is because of the approach (m). */
  const away = useRef(0);

  // the camera goes to the player and keeps looking the way it did; the walker then turns it to its own view, slowly,
  // instead of cutting to another part of the sky
  useEffect(() => {
    if (!controls || useIntro.getState().stage !== 'sky') {
      return;
    }
    const eye = { x: player.x, y: player.y + 2, z: player.z };
    camera.getWorldDirection(ahead).multiplyScalar(EYE).add(eye);
    void controls.setLookAt(eye.x, eye.y, eye.z, ahead.x, ahead.y, ahead.z, false);
  }, [controls, camera, player]);

  /** Whether the land around the player and the walker are there, and are drawn without effort. */
  const landed = (delta: number): boolean => {
    const l = land.current;
    if (manager.builtRadius < NEAR) {
      return false;
    }
    // the walker looks from behind the character, or out of its eyes
    const walker = useUi.getState().firstPerson || (controls?.distance ?? 0) > 2 * EYE;
    l.time += delta;
    l.quiet = walker && delta < QUIET.frame ? l.quiet + delta : 0;
    return l.quiet > QUIET.time || l.time > QUIET.patience;
  };

  useFrame((_, delta) => {
    const { stage, hurry } = useIntro.getState();
    if (stage === 'done') {
      return;
    }
    const { t } = intro;
    if (t >= 0) {
      shown.current += delta;
    }
    const ready = { ground: t >= 0 || landed(delta), player: figure || shown.current > FIGURE_PATIENCE };
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    intro.t = calm && ready.ground ? Number.POSITIVE_INFINITY : advance(t, delta, ready, hurry);
    reveal.centre.value.set(player.x, player.z);
    reveal.risen.value = Math.min(EVERYWHERE, risenAt(intro.t));
    const { firstPerson, cameraTaken } = useUi.getState();
    if (intro.t >= 0 && !(firstPerson || cameraTaken)) {
      const left = APPROACH * approachAt(intro.t);
      // the first step out happens in the fog, where nothing shows it
      void controls?.dolly(away.current - left, t >= 0);
      away.current = left;
    }
    if (stageAt(intro.t) !== stage) {
      useIntro.setState({ stage: stageAt(intro.t) });
    }
  });
  return <Blades player={player} ground={manager} />;
}
