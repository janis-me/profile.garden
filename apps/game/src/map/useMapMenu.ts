// The context menu of the map: what is at the spot, and what each row does.
import { cellAt } from '@profile-garden/core';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { Game } from '../app/load.ts';
import { notify } from '../app/ui.ts';
import { plotUrl } from '../settings.ts';
import type { ContextMenuItem } from '../ui/ContextMenu.tsx';
import type { MapControl } from './control.ts';
import { type Selection, useFlight } from './flight.ts';
import { type Garden, gardenAt } from './gardens.ts';
import { type Target, travelTo } from './journey.ts';
import { type MenuActions, mapMenuItems } from './mapMenu.ts';
import { draftAt, editMarker } from './markerDraft.ts';
import { type MapPress, PLOT_SCALE } from './pointer.ts';
import { toScreen } from './view.ts';

/** The menu closes when its spot has moved this far on the screen (px), or the map was zoomed by this share. */
const MOVED_PX = 8;
const ZOOMED = 0.05;

interface OpenMenu {
  x: number;
  y: number;
  /** The point of the ground it belongs to. */
  at: { x: number; z: number };
  /** The scale it was opened at. */
  scale: number;
  items: ContextMenuItem[];
}

export interface MapMenu {
  open: OpenMenu | null;
  /** Opens at a press on the map. */
  onPress(press: MapPress): void;
  /** Opens at what is chosen, or in the middle, for the keyboard. */
  onKey(): void;
  close(): void;
  /** Closes when the map moved away under the menu. Called every frame. */
  follow(): void;
}

async function copyLink(did: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(plotUrl(location.href, did).toString());
    notify('The link to this garden is copied.');
  } catch (e) {
    console.warn('link not copied', e);
    notify('Your browser did not let the game copy the link.');
  }
}

/** The garden at a press; a map from far away shows no single gardens. */
async function gardenUnder(game: Game, control: MapControl, { x, z, sign, place }: MapPress): Promise<Garden | null> {
  if (sign) {
    return gardenIn(sign);
  }
  const cell = place || control.view.s > PLOT_SCALE ? null : cellAt(game.snapshot.manifest.seed, x, z);
  return cell && (await gardenAt(game.snapshot, cell));
}

function gardenIn(s: Selection): Garden | null {
  if (s.kind === 'plot') {
    return s;
  }
  return s.kind === 'marker' ? s.garden : null;
}

export function useMapMenu(game: Game, control: MapControl): MapMenu {
  const [open, setOpen] = useState<OpenMenu | null>(null);
  const shown = useRef<OpenMenu | null>(null);
  const asked = useRef(0);
  const show = useCallback((menu: OpenMenu | null) => {
    asked.current++;
    shown.current = menu;
    setOpen(menu);
  }, []);
  const close = useCallback(() => show(null), [show]);

  const onPress = useCallback(
    async (press: MapPress) => {
      const { marks, editor, optOuts } = game;
      const { sign, px, py } = press;
      show(null);
      const mine = asked.current;
      const garden = await gardenUnder(game, control, press).catch(() => null);
      const hidden = garden !== null && (await optOuts.hides(garden.did));
      // another press, or the map closed
      if (mine !== asked.current || useFlight.getState().phase !== 'open') {
        return;
      }
      const at = sign ?? { x: press.x, z: press.z };
      const marker = sign?.kind === 'marker' ? sign.rkey : null;
      const target: Target = sign ?? garden ?? { kind: 'point', ...at };
      const liked = garden !== null && marks.store.get().likes.has(garden.did);
      const actions: MenuActions = {
        travel: () => void travelTo(game, target),
        placeMarker: () => draftAt(marks, at, garden),
        editMarker: rkey => editMarker(marks, rkey),
        removeMarker: rkey => {
          marks.removeMarker(rkey);
          useFlight.getState().select(null);
        },
        toggleLike: did => marks.toggleLike(did),
        copyLink: did => void copyLink(did),
      };
      const canLike = garden !== null && garden.did !== editor.store.get().account?.did && (liked || !hidden);
      show({
        x: px,
        y: py,
        at: press,
        scale: control.view.s,
        items: mapMenuItems({ ...at, garden, marker, liked, canLike }, actions),
      });
    },
    [game, control, show],
  );

  const onKey = useCallback(() => {
    const { selection } = useFlight.getState();
    const { view, size } = control;
    const middle: [number, number] = [size.w / 2, size.h / 2];
    const [px, py] = selection ? toScreen(view, size, selection.x, selection.z) : middle;
    const inView = px >= 0 && py >= 0 && px <= size.w && py <= size.h;
    const at = selection && inView ? selection : view;
    void onPress({
      x: at.x,
      z: at.z,
      sign: selection && inView && (selection.kind === 'marker' || selection.kind === 'plot') ? selection : null,
      place: null,
      px: inView ? px : middle[0],
      py: inView ? py : middle[1],
    });
  }, [control, onPress]);

  const follow = useCallback(() => {
    const menu = shown.current;
    if (menu) {
      const [x, y] = toScreen(control.view, control.size, menu.at.x, menu.at.z);
      const zoomed = Math.abs(control.view.s / menu.scale - 1) > ZOOMED;
      if (zoomed || Math.hypot(x - menu.x, y - menu.y) > MOVED_PX) {
        show(null);
      }
    }
  }, [control, show]);

  return useMemo(
    () => ({ open, onPress: press => void onPress(press), onKey, close, follow }),
    [open, onPress, onKey, close, follow],
  );
}
