// In the scene: picks what the player is at a few times a second (focus.ts) and moves the card's element
// over it (the post beside the gate, a head, a screen) every frame. Accounts without a profile to show get no card.
import { fromSpawn } from '@profile-garden/worldgen';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import type { Game } from '../app/load.ts';
import { type Point, terrainHeight } from '../avatar/ground.ts';
import { type Green, PUBLIC_SCREEN, SIGNPOST, worldYaw } from '../playground/layout.ts';
import { useGreen } from '../playground/usePlayground.ts';
import { screenApp } from '../screens/Media.ts';
import { screensNear } from '../screens/near.ts';
import {
  cardAnchor,
  characterFocus,
  type Focus,
  focusPoint,
  pickFocus,
  plotFocus,
  publicFocus,
  RELEASE_RADIUS,
  screenFocus,
  signFocus,
  useFocus,
} from './focus.ts';

const PICK_MS = 120;
/**
 * Near an edge of the screen the card slides along its peg, which stays in place: the card keeps EDGE px to the edge,
 * and the peg stays PEG px inside the card.
 */
const EDGE = 14;
const PEG = 18;
/** The card's top stays below the buttons of touch screens (px); the anchor is the card's peg, 18 px below it. */
const EDGE_TOP = 60;
const POINTER = 18;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Everything around a point that can have a card. */
function candidates(
  { manager, characters, plots, profiles, snapshot }: Game,
  at: { x: number; z: number },
  green: Green | null,
): Focus[] {
  const screens = screensNear({ manager, plots, seed: snapshot.manifest.seed }, at, RELEASE_RADIUS);
  const owned = [
    ...manager.anchorsNear(at.x, at.z, RELEASE_RADIUS).map(plotFocus),
    ...characters.somebodyNear(at.x, at.z, RELEASE_RADIUS).map(characterFocus),
    // a source this version does not know leaves nothing to open
    ...screens.filter(s => screenApp(s.source)).map(screenFocus),
  ]
    // owners without a profile (deleted, hidden or unknown accounts) are passed over
    .filter(f => profiles.profile(f.did) !== null);
  if (!green) {
    return owned;
  }
  const onGreen = (p: Point) => {
    const spot = fromSpawn(green, p);
    const y = terrainHeight(manager, spot);
    return y === null ? null : { ...spot, y };
  };
  const [screen, sign] = [onGreen(PUBLIC_SCREEN.at), onGreen(SIGNPOST)];
  return [
    ...owned,
    ...(screen ? [publicFocus(screen, { yaw: worldYaw(green, PUBLIC_SCREEN.yaw), width: PUBLIC_SCREEN.width })] : []),
    ...(sign ? [signFocus(sign)] : []),
  ];
}

export function PlotFocus({ game }: { game: Game }) {
  const { player } = game;
  const green = useGreen(game.snapshot);
  const { camera, size } = useThree();
  const last = useRef(0);
  const [v] = useState(() => new THREE.Vector3());

  useEffect(() => () => useFocus.getState().setFocus(null), []);

  useFrame(() => {
    const store = useFocus.getState();
    const now = performance.now();
    if (now - last.current > PICK_MS) {
      last.current = now;
      const at = focusPoint(player.x, player.z, player.heading);
      const next = pickFocus(candidates(game, at, green), store.focus, at.x, at.z);
      if (next?.id !== store.focus?.id) {
        store.setFocus(next);
      }
    }
    const el = cardAnchor.el;
    const { focus } = useFocus.getState();
    if (!(el && focus)) {
      return;
    }
    const { at, lift, beside } = focus;
    v.set(at.x + (beside?.x ?? 0), at.y + lift, at.z + (beside?.z ?? 0)).project(camera);
    // behind the camera or off screen: hide the card instead of mirroring it
    const shown = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    el.style.visibility = shown ? 'visible' : 'hidden';
    if (shown) {
      // the card grows upward from the anchor, by its current height (the list of profiles is taller)
      const card = el.firstElementChild instanceof HTMLElement ? el.firstElementChild : null;
      const half = (card?.offsetWidth ?? 0) / 2;
      const x = clamp(((v.x + 1) / 2) * size.width, EDGE + PEG, size.width - EDGE - PEG);
      const y = clamp(((1 - v.y) / 2) * size.height, EDGE_TOP + (card?.offsetHeight ?? 0) + POINTER, size.height);
      const middle = beside ? x + half - PEG : x;
      const slide = clamp(middle, EDGE + half, size.width - EDGE - half) - x;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.style.setProperty('--slide', `${slide.toFixed(1)}px`);
    }
  });
  return null;
}
