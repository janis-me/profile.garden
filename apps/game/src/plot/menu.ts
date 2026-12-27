// The data of the plot card's menu (CardMenu.tsx): pages of rows.

import { KEYS } from '../player/keys.ts';
import type { IconName } from '../ui/icons.ts';

export interface MenuItem {
  readonly id: string;
  /** `KeyboardEvent.code` of the row's key; rows without one work by click only. */
  readonly key?: string | undefined;
  readonly label: string;
  /** A second line: what the row does or where it leads; for a disabled row, why it cannot run. */
  readonly detail?: string;
  /** A short mark before the label (an app's initial). */
  readonly icon?: string;
  /** Takes the place of the key on touch screens. */
  readonly symbol?: IconName;
  readonly primary?: boolean;
  /** Opens a page of the menu. */
  readonly opens?: boolean;
  readonly disabled?: boolean;
  readonly run: () => void;
}

export interface MenuPage {
  /** Changes when the page changes; the size animation and the entrance of the rows follow it. */
  readonly id: string;
  /** Shown above the rows of every page but the first. */
  readonly title?: string;
  readonly items: readonly MenuItem[];
  /** The rows are on their way: placeholders stand where they will be, and only Back works. */
  readonly loading?: boolean;
  /** Room for at least this many rows, so the card keeps its size when a short list arrives. */
  readonly rows?: number;
  /** A list too long for one page: this is part `at` (from 0) of `of`, and `to` shows another one. */
  readonly parts?: { readonly at: number; readonly of: number; readonly to: (at: number) => void };
  /** Leaves the page (the Back row, B and Esc); the first page has none. */
  readonly back?: () => void;
}

/** The first page: the main action on E, the second on F, and more that bring their own key. */
export const actions = (first: MenuItem, second?: MenuItem | null, more: readonly MenuItem[] = []): MenuPage => ({
  id: 'actions',
  items: [
    { ...first, key: KEYS.primary, primary: true },
    ...(second ? [{ ...second, key: KEYS.secondary }] : []),
    ...more,
  ],
});

/** `KeyboardEvent.code` of the number keys 1 to 8 for the rows of a list. */
export const numberKey = (i: number): string | undefined => (i < 8 ? `Digit${i + 1}` : undefined);

/** The keys beside them turn the pages of a longer list. */
export const TURN_KEYS = { previous: 'Digit9', next: 'Digit0' } as const;

/** Part `at` of a list in parts of `size`, and how many parts there are. A part that is not there is the last one. */
export function partOf<T>(
  list: readonly T[],
  at: number,
  size: number,
): { items: readonly T[]; at: number; of: number } {
  const of = Math.max(1, Math.ceil(list.length / size));
  const part = Math.min(Math.max(0, at), of - 1);
  return { items: list.slice(part * size, (part + 1) * size), at: part, of };
}
