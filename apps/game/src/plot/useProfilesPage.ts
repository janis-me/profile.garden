// The menu page with an account's profiles in other atproto apps: for the plot card, and the card on the map. The apps
// are asked for when the card appears, so the list is mostly there when the page opens. Until then the page holds the
// place of its rows, and the list comes in as a whole.
import type { AtprotoApp } from '@profile-garden/core';
import { useEffect, useMemo, useState } from 'react';
import { releaseLook } from '../app/ui.ts';
import { useTouch } from '../ui/touch.ts';
import { type MenuPage, numberKey, partOf } from './menu.ts';
import { profileApps } from './profileApps.ts';

/** A card that is on screen for a shorter time than this (ms) asks for nothing: the player only passes by. */
const PASSING_MS = 400;
/** Rows the page has room for before the list is known: most accounts are on Bluesky only (docs/research/24). */
const ROWS = 1;
/** Rows of one page; on a touch screen the card is small. */
const PAGE = 8;
const TOUCH_PAGE = 4;

/** Opens a page in a new tab; the tab takes the focus, and with it the pointer lock. */
function openTab(url: string): void {
  releaseLook();
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** The account's apps, or null while they are not known. */
function useApps(did: string | undefined, open: boolean): AtprotoApp[] | null {
  const [apps, setApps] = useState<AtprotoApp[] | null>(null);
  useEffect(() => {
    if (!did || apps) {
      return;
    }
    let current = true;
    const ask = () => void profileApps.load(did).then(a => current && setApps(a));
    const id = setTimeout(ask, open ? 0 : PASSING_MS);
    return () => {
      current = false;
      clearTimeout(id);
    };
  }, [did, open, apps]);
  return apps ?? (did ? profileApps.get(did) : null);
}

/** The page while it is `open`, else null. */
export function useProfilesPage(
  account: { did: string; handle: string } | null,
  open: boolean,
  title: string,
  back: () => void,
): MenuPage | null {
  const did = account?.did;
  const handle = account?.handle;
  const apps = useApps(did, open);
  const size = useTouch() ? TOUCH_PAGE : PAGE;
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!open) {
      setAt(0);
    }
  }, [open]);
  return useMemo(() => {
    if (!(open && did && handle)) {
      return null;
    }
    const part = partOf(apps ?? [], at, size);
    const long = part.of > 1;
    return {
      id: `profiles-${part.at}`,
      title,
      items: part.items.map((app, i) => {
        const url = app.url({ did, handle });
        return {
          id: app.id,
          key: numberKey(i),
          label: app.name,
          detail: `${app.about}, ${new URL(url).host}`,
          icon: app.name.charAt(0).toUpperCase(),
          run: () => openTab(url),
        };
      }),
      // the last page is as large as the others, so the keys to turn them stay in place
      rows: long ? size : ROWS,
      ...(long ? { parts: { at: part.at, of: part.of, to: setAt } } : {}),
      loading: apps === null,
      back,
    };
  }, [open, did, handle, apps, at, size, title, back]);
}
