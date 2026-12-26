// The menu page with an account's profiles in other atproto apps: for the plot card, and the card on the map. The apps
// are asked for when the card appears, so the list is mostly there when the page opens. Until then the page holds the
// place of its rows, and the list comes in as a whole.
import type { AtprotoApp } from '@profile-garden/core';
import { useEffect, useMemo, useState } from 'react';
import { releaseLook } from '../app/ui.ts';
import { type MenuPage, numberKey } from './menu.ts';
import { profileApps } from './profileApps.ts';

/** A card that is on screen for a shorter time than this (ms) asks for nothing: the player only passes by. */
const PASSING_MS = 400;
/**
 * Rows the page has room for before the list is known. Nearly all accounts are on Bluesky only or have one more app
 * (docs/research/24), so the card keeps its size for them, and grows once for the others.
 */
const ROWS = 2;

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
  return useMemo(() => {
    if (!(open && did && handle)) {
      return null;
    }
    return {
      id: 'profiles',
      title,
      items: (apps ?? []).map((app, i) => {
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
      rows: ROWS,
      note: 'Nothing else found',
      loading: apps === null,
      back,
    };
  }, [open, did, handle, apps, title, back]);
}
