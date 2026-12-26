// In the scene: picks what the player is at a few times a second, a plot or a character, and moves the card's element
// over it (the post beside the gate, or the head) every frame. Accounts without a profile to show get no card.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import type { Characters } from '../avatar/Characters.ts';
import type { PlayerState } from '../player/state.ts';
import type { ProfileFeed } from '../profiles/ProfileFeed.ts';
import type { ChunkManager } from '../world/ChunkManager.ts';
import { cardAnchor, characterFocus, focusPoint, pickFocus, plotFocus, RELEASE_RADIUS, useFocus } from './focus.ts';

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

export function PlotFocus({
  manager,
  characters,
  profiles,
  player,
}: {
  manager: ChunkManager;
  characters: Characters;
  profiles: ProfileFeed;
  player: PlayerState;
}) {
  const { camera, size } = useThree();
  const last = useRef(0);
  const [v] = useState(() => new THREE.Vector3());

  useEffect(() => () => useFocus.getState().setFocus(null), []);

  useFrame(() => {
    const store = useFocus.getState();
    const now = performance.now();
    if (now - last.current > PICK_MS) {
      last.current = now;
      // owners without a profile (deleted, hidden or unknown accounts) are passed over
      const at = focusPoint(player.x, player.z, player.heading);
      const all = [
        ...manager.anchorsNear(at.x, at.z, RELEASE_RADIUS).map(plotFocus),
        ...characters.somebodyNear(at.x, at.z, RELEASE_RADIUS).map(characterFocus),
      ].filter(f => profiles.profile(f.did) !== null);
      const next = pickFocus(all, store.focus, at.x, at.z);
      if (next?.id !== store.focus?.id) {
        store.setFocus(next);
      }
    }
    const el = cardAnchor.el;
    const { focus } = useFocus.getState();
    if (!(el && focus)) {
      return;
    }
    v.set(focus.at.x, focus.at.y + focus.lift, focus.at.z).project(camera);
    // behind the camera or off screen: hide the card instead of mirroring it
    const shown = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    el.style.visibility = shown ? 'visible' : 'hidden';
    if (shown) {
      // the card grows upward from the anchor, by its current height (the list of profiles is taller)
      const card = el.firstElementChild instanceof HTMLElement ? el.firstElementChild : null;
      const half = (card?.offsetWidth ?? 0) / 2;
      const x = clamp(((v.x + 1) / 2) * size.width, EDGE + PEG, size.width - EDGE - PEG);
      const y = clamp(((1 - v.y) / 2) * size.height, EDGE_TOP + (card?.offsetHeight ?? 0) + POINTER, size.height);
      const slide = clamp(x, EDGE + half, size.width - EDGE - half) - x;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.style.setProperty('--slide', `${slide.toFixed(1)}px`);
    }
  });
  return null;
}
