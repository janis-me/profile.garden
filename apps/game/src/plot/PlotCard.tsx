// The card over the plot the player stands at: the owner's name and a menu of what can be done there (CardMenu.tsx).
// It fades and springs in when the player comes close and fades out when they leave. E is the main action, M the
// second: at another plot E opens the owner's profiles in other apps and M messages them (signed in); at your own plot
// E edits it and M opens your profiles. The profiles are a page of the menu: 1 to 9 open one, B or Esc go back.
// Plots whose owner has no profile to show get no card (PlotFocus.tsx passes them over).

import { isDid } from '@atcute/lexicons/syntax';
import type { PlotAnchor } from '@profile-garden/assets';
import { type AtprotoApp, appsUsed, convoUrl, convoWith } from '@profile-garden/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { releaseLook } from '../app/ui.ts';
import type { ProfileFeed } from '../profiles/ProfileFeed.ts';
import type { Profile } from '../profiles/ProfileStore.ts';
import { type Account, ensureSession } from './auth.ts';
import { CardMenu } from './CardMenu.tsx';
import type { PlotEditor } from './editor.ts';
import { cardAnchor, useFocus } from './focus.ts';
import { type MenuItem, type MenuPage, numberKey } from './menu.ts';
import { appsOf } from './profileApps.ts';
import { useStore } from './store.ts';

const PROFILE_POLL_MS = 250;
/** Length of the fade-out when the player walks away (ms); matches `card-out` in styles.css. */
const LEAVE_MS = 180;

type View = 'actions' | 'profiles';

export function PlotCard({
  profiles,
  editor,
  onNotice,
}: {
  profiles: ProfileFeed;
  editor: PlotEditor;
  onNotice: (text: string) => void;
}) {
  const anchor = useFocus(s => s.anchor);
  // the last focused plot stays a moment after the focus is gone, for the fade-out
  const [shown, setShown] = useState(anchor);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (anchor) {
      setShown(anchor);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    const id = setTimeout(() => {
      setShown(null);
      setLeaving(false);
    }, LEAVE_MS);
    return () => clearTimeout(id);
  }, [anchor]);
  const place = useCallback((el: HTMLDivElement | null) => {
    cardAnchor.el = el;
  }, []);
  if (!shown) {
    return null;
  }
  return (
    <div ref={place} className="plot-card-anchor" style={{ visibility: 'hidden' }}>
      {/* keyed by the plot, so the entrance plays again for every new plot */}
      <Card
        key={`${shown.did}@${shown.x},${shown.z}`}
        anchor={shown}
        leaving={leaving}
        profiles={profiles}
        editor={editor}
        onNotice={onNotice}
      />
    </div>
  );
}

/** The owner's profile, once the profile store has it (the profile feed asks for it). */
function useProfile(profiles: ProfileFeed, did: string): Profile | null | undefined {
  const [profile, setProfile] = useState(() => profiles.profile(did));
  useEffect(() => {
    if (profile !== undefined) {
      return;
    }
    const id = setInterval(() => setProfile(profiles.profile(did)), PROFILE_POLL_MS);
    return () => clearInterval(id);
  }, [profiles, did, profile]);
  return profile;
}

function Card({
  anchor,
  leaving,
  profiles,
  editor,
  onNotice,
}: {
  anchor: PlotAnchor;
  leaving: boolean;
  profiles: ProfileFeed;
  editor: PlotEditor;
  onNotice: (text: string) => void;
}) {
  const profile = useProfile(profiles, anchor.did);
  const account = useStore(editor.store, s => s.account);
  const own = account?.did === anchor.did;
  const [view, setView] = useState<View>('actions');
  const [apps, setApps] = useState<AtprotoApp[] | null>(null);

  const showActions = useCallback(() => setView('actions'), []);

  // the owner's other apps, read when their page opens
  useEffect(() => {
    if (view !== 'profiles' || apps) {
      return;
    }
    let current = true;
    void appsOf(anchor.did).then(a => {
      if (current) {
        setApps(a);
      }
    });
    return () => {
      current = false;
    };
  }, [view, apps, anchor.did]);

  const page = useMemo((): MenuPage | null => {
    if (!profile) {
      return null;
    }
    if (view === 'profiles') {
      const list = apps ?? appsUsed([]);
      return {
        id: 'profiles',
        title: own ? 'Your profiles' : 'Profiles',
        items: list.map((app, i) => {
          const url = app.url({ did: anchor.did, handle: profile.handle });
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
        back: showActions,
      };
    }
    const profilesItem = (key: string, primary: boolean): MenuItem => ({
      id: 'profiles',
      key,
      label: 'Profiles',
      detail: own ? 'Your pages in other atproto apps' : 'Their pages in other atproto apps',
      primary,
      opens: true,
      run: () => setView('profiles'),
    });
    const items: MenuItem[] = own
      ? [
          {
            id: 'edit',
            key: 'KeyE',
            label: 'Edit plot',
            detail: 'Fence, ground and items',
            primary: true,
            run: () => void editor.open(),
          },
          profilesItem('KeyM', false),
        ]
      : [
          profilesItem('KeyE', true),
          {
            id: 'message',
            key: 'KeyM',
            label: 'Message',
            detail: account ? 'A chat on Bluesky' : 'Sign in from the menu to send messages',
            disabled: !account,
            run: () => account && void openChat(account, anchor.did, onNotice),
          },
        ];
    return { id: 'actions', items };
  }, [profile, view, apps, own, account, anchor.did, editor, onNotice, showActions]);

  if (!(profile && page)) {
    return null;
  }
  const name = profile.displayName || profile.handle;
  const head = (
    <header className="plot-card__head">
      <h2 className="plot-card__name">{name}</h2>
      {profile.displayName || own ? (
        <p className="plot-card__handle">
          {profile.displayName ? `@${profile.handle}` : null}
          {own ? <span className="plot-card__badge">Your plot</span> : null}
        </p>
      ) : null}
    </header>
  );
  return (
    <section className="plot-card" data-leaving={leaving} aria-label={`Plot of ${name}`}>
      <CardMenu page={page} live={!leaving} head={head} />
    </section>
  );
}

/** Opens a page in a new tab; the tab takes the focus, and with it the pointer lock. */
function openTab(url: string): void {
  releaseLook();
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Opens the chat with an account on bsky.app. The tab opens at once (a popup opened after an await is blocked) and
 * gets its address when the chat service has answered.
 */
async function openChat(account: Account, did: string, onNotice: (text: string) => void): Promise<void> {
  if (!isDid(did)) {
    return;
  }
  releaseLook();
  const tab = window.open('', '_blank');
  try {
    // The agent renews an expired access token only when the PDS answers 401 with `invalid_token`; a proxied call
    // to the chat service fails with a plain error instead, so the session is brought up to date first.
    await ensureSession(account);
    const id = await convoWith(account.client, did);
    if (tab) {
      tab.opener = null;
      tab.location.href = convoUrl(id);
    } else {
      window.location.assign(convoUrl(id));
    }
  } catch (e) {
    tab?.close();
    onNotice(
      `Could not open the chat (${e instanceof Error ? e.message : String(e)}). Signing out and in again allows messages.`,
    );
  }
}
