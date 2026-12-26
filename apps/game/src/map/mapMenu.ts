// What can be done at a spot of the map, for its context menu.
import type { P2 } from '@profile-garden/core';
import { KEYS } from '../player/keys.ts';
import type { ContextMenuItem } from '../ui/ContextMenu.tsx';
import type { Garden } from './gardens.ts';

export interface MenuSpot extends P2 {
  garden: Garden | null;
  /** The key of the marker that stands there. */
  marker: string | null;
  liked: boolean;
  /** Not for the player's own garden, nor for accounts that do not want to be in the game. */
  canLike: boolean;
}

export interface MenuActions {
  travel(): void;
  placeMarker(): void;
  editMarker(rkey: string): void;
  removeMarker(rkey: string): void;
  toggleLike(did: string): void;
  copyLink(did: string): void;
}

export function mapMenuItems({ garden, marker, liked, canLike }: MenuSpot, to: MenuActions): ContextMenuItem[] {
  const items: ContextMenuItem[] = [
    { id: 'travel', icon: 'target', label: 'Travel here', code: KEYS.primary, primary: true, run: to.travel },
    marker === null
      ? { id: 'place', icon: 'pin', label: 'Put a marker here', code: KEYS.secondary, run: to.placeMarker }
      : {
          id: 'edit',
          icon: 'pencil',
          label: 'Rename or move marker',
          code: KEYS.secondary,
          run: () => to.editMarker(marker),
        },
  ];
  if (marker !== null) {
    items.push({ id: 'remove', icon: 'trash', label: 'Remove marker', run: () => to.removeMarker(marker) });
  }
  if (garden && canLike) {
    items.push({
      id: 'like',
      icon: 'heart',
      label: liked ? 'Take back my like' : 'Like this garden',
      code: KEYS.like,
      run: () => to.toggleLike(garden.did),
    });
  }
  if (garden) {
    items.push({ id: 'link', icon: 'link', label: 'Copy link', run: () => to.copyLink(garden.did) });
  }
  return items;
}
