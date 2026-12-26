// The menu page with an account's profiles in other atproto apps: for the plot card, and the card on the map.
import { type AtprotoApp, appsUsed } from '@profile-garden/core';
import { useEffect, useMemo, useState } from 'react';
import { releaseLook } from '../app/ui.ts';
import { type MenuPage, numberKey } from './menu.ts';
import { appsOf } from './profileApps.ts';

/** Opens a page in a new tab; the tab takes the focus, and with it the pointer lock. */
function openTab(url: string): void {
  releaseLook();
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** The page while it is `open`, else null. The account's apps are read when it opens first. */
export function useProfilesPage(
  account: { did: string; handle: string } | null,
  open: boolean,
  title: string,
  back: () => void,
): MenuPage | null {
  const did = account?.did;
  const handle = account?.handle;
  const [apps, setApps] = useState<AtprotoApp[] | null>(null);
  useEffect(() => {
    if (!(open && did) || apps) {
      return;
    }
    let current = true;
    void appsOf(did).then(a => {
      if (current) {
        setApps(a);
      }
    });
    return () => {
      current = false;
    };
  }, [open, apps, did]);
  return useMemo(() => {
    if (!(open && did && handle)) {
      return null;
    }
    return {
      id: 'profiles',
      title,
      items: (apps ?? appsUsed([])).map((app, i) => {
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
      ...(apps ? {} : { loading: 'Looking for other apps...' }),
      back,
    };
  }, [open, did, handle, apps, title, back]);
}
