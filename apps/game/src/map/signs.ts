// The signs on the map: the spawn, the player's plot, their markers, the gardens they like, and what is chosen.
import type { P2 } from '@profile-garden/core';
import type { IconName } from '../ui/icons.ts';
import type { Selection } from './flight.ts';
import type { Garden } from './gardens.ts';
import { lookOf, type SignColour, signColour, signIcon } from './markerLook.ts';
import type { MarksState } from './marks.ts';

export interface Sign extends P2 {
  icon: IconName;
  colour: SignColour;
  /** It hops. */
  chosen?: boolean;
  /** Left out where it would cover another sign. */
  quiet?: boolean;
  /** What a click on it chooses. */
  selection?: Exclude<Selection, { kind: 'draft' }>;
}

/** A sign's board and peg, around its tip (CSS pixels). */
export const SIGN = { w: 38, h: 45 };

/** The signs that every map has: the start, and the player's own plot if they have one. */
export function landmarks(spawn: P2, home: Garden | null): Sign[] {
  const { x, z } = spawn;
  const start: Sign = { x, z, icon: 'flower', colour: 'leaf', selection: { kind: 'start', x, z } };
  return home ? [start, { x: home.x, z: home.z, icon: 'house', colour: 'leaf', selection: home }] : [start];
}

const isLandmark = (sign: Sign, chosen: Selection | null): boolean =>
  chosen?.kind === 'plot'
    ? sign.selection?.kind === 'plot' && sign.selection.did === chosen.did
    : chosen?.kind === 'start' && sign.selection?.kind === 'start';

function chosenSign(selection: Selection, likes: MarksState['likes']): Sign {
  const at = { x: selection.x, z: selection.z, chosen: true };
  if (selection.kind === 'draft') {
    return { ...at, icon: signIcon(selection.look.icon), colour: signColour(selection.look.color) };
  }
  if (selection.kind === 'plot' && likes.has(selection.did)) {
    return { ...at, icon: 'heart', colour: 'rose' };
  }
  return { ...at, icon: 'pin', colour: 'marigold' };
}

/** All signs, the most important last, which is drawn on top. */
export function signsOf(
  fixed: readonly Sign[],
  { likes, markers }: Pick<MarksState, 'likes' | 'markers'>,
  selection: Selection | null,
): Sign[] {
  const signs: Sign[] = [];
  for (const { garden } of likes.values()) {
    if (garden && !(selection?.kind === 'plot' && selection.did === garden.did)) {
      signs.push({ x: garden.x, z: garden.z, icon: 'heart', colour: 'rose', quiet: true, selection: garden });
    }
  }
  let top: Sign | null = null;
  for (const sign of fixed) {
    if (isLandmark(sign, selection)) {
      top = { ...sign, chosen: true };
    } else {
      signs.push(sign);
    }
  }
  for (const { rkey, record, spot } of markers) {
    if (spot.state !== 'found') {
      continue;
    }
    const look = lookOf(record);
    const { x, z, garden } = spot;
    const sign: Sign = {
      x,
      z,
      icon: signIcon(look.icon),
      colour: signColour(look.color),
      selection: { kind: 'marker', rkey, garden, x, z },
    };
    if (selection?.kind === 'marker' && selection.rkey === rkey) {
      top = { ...sign, chosen: true };
    } else if (!(selection?.kind === 'draft' && selection.rkey === rkey)) {
      signs.push(sign);
    }
  }
  if (selection && !top) {
    top = chosenSign(selection, likes);
  }
  return top ? [...signs, top] : signs;
}

/** The signs in view with the place of their tip on the screen; quiet ones only where they cover no other. */
export function placeSigns(
  signs: readonly Sign[],
  size: { w: number; h: number },
  toScreen: (x: number, z: number) => readonly [number, number],
): { sign: Sign; x: number; y: number }[] {
  const inView = signs
    .map(sign => {
      const [x, y] = toScreen(sign.x, sign.z);
      return { sign, x, y };
    })
    .filter(p => p.x > -SIGN.w && p.x < size.w + SIGN.w && p.y > 0 && p.y < size.h + SIGN.h);
  const taken = inView.filter(p => !p.sign.quiet);
  const free = (p: { x: number; y: number }) =>
    taken.every(o => Math.abs(o.x - p.x) >= SIGN.w || Math.abs(o.y - p.y) >= SIGN.h);
  return inView.filter(p => {
    if (!p.sign.quiet) {
      return true;
    }
    const shown = free(p);
    if (shown) {
      taken.push(p);
    }
    return shown;
  });
}
