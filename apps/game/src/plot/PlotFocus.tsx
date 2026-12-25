// In the scene: picks the focused plot a few times a second and moves the plot card's element over its anchor (the
// post beside the gate) every frame. Plots whose owner has no profile to show get no card.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three/webgpu';
import type { PlayerState } from '../player/state.ts';
import type { ProfileFeed } from '../profiles/ProfileFeed.ts';
import type { ChunkManager } from '../world/ChunkManager.ts';
import { cardAnchor, pickFocus, RELEASE_RADIUS, useFocus } from './focus.ts';

const PICK_MS = 120;
/** The card's peg sits this far above the top of the post (m). */
const LIFT = 0.35;
/** The card stays this far (px) inside the left and right edges; it is at most 332 px wide with its frame. */
const EDGE_X = 170;
/** Its top stays below the menu button of touch screens (px); the anchor is the card's peg, 18 px below it. */
const EDGE_TOP = 60;
const POINTER = 18;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

export function PlotFocus({
  manager,
  profiles,
  player,
}: {
  manager: ChunkManager;
  profiles: ProfileFeed;
  player: PlayerState;
}) {
  const { camera, size } = useThree();
  const last = useRef(0);
  const [v] = useState(() => new THREE.Vector3());

  useEffect(() => () => useFocus.getState().setAnchor(null), []);

  useFrame(() => {
    const focus = useFocus.getState();
    const now = performance.now();
    if (now - last.current > PICK_MS) {
      last.current = now;
      // owners without a profile (deleted, hidden or unknown accounts) are passed over
      const anchors = manager
        .anchorsNear(player.x, player.z, RELEASE_RADIUS)
        .filter(a => profiles.profile(a.did) !== null);
      const next = pickFocus(anchors, focus.anchor, player.x, player.z);
      if (next !== focus.anchor) {
        focus.setAnchor(next);
      }
    }
    const el = cardAnchor.el;
    const anchor = useFocus.getState().anchor;
    if (!(el && anchor)) {
      return;
    }
    v.set(anchor.x, anchor.y + LIFT, anchor.z).project(camera);
    // behind the camera or off screen: hide the card instead of mirroring it
    const shown = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    el.style.visibility = shown ? 'visible' : 'hidden';
    if (shown) {
      const x = clamp(((v.x + 1) / 2) * size.width, EDGE_X, size.width - EDGE_X);
      // the card grows upward from the anchor, by its current height (the list of profiles is taller)
      const card = el.firstElementChild instanceof HTMLElement ? el.firstElementChild.offsetHeight : 0;
      const y = clamp(((1 - v.y) / 2) * size.height, EDGE_TOP + card + POINTER, size.height);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  });
  return null;
}
