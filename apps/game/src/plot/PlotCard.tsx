// The card over the plot the player stands at: the owner's name and what can be done there. It fades and springs in
// when the player comes close and fades out when they leave. Keys: E edit (own plot), M message, P the owner's
// profiles in other apps, which the card morphs into (W and S or the arrows choose, Enter or 1 to 9 open, P,
// Backspace or Esc go back). Every action is also a button, so it works by touch and with a free cursor (Enter).
// Plots whose owner has no profile to show get no card (PlotFocus.tsx passes them over).

import { isDid } from '@atcute/lexicons/syntax';
import type { PlotAnchor } from '@profile-garden/assets';
import { type AtprotoApp, appsUsed, convoUrl, convoWith } from '@profile-garden/core';
import {
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { inputBlocked, pauseLook, useUi } from '../app/ui.ts';
import { typing } from '../player/state.ts';
import type { ProfileFeed } from '../profiles/ProfileFeed.ts';
import type { Profile } from '../profiles/ProfileStore.ts';
import { Button } from '../ui/Button.tsx';
import { Kbd } from '../ui/Panel.tsx';
import type { Account } from './auth.ts';
import type { PlotEditor } from './editor.ts';
import { cardAnchor, useFocus } from './focus.ts';
import { appsOf } from './profileApps.ts';
import { useStore } from './store.ts';

const PROFILE_POLL_MS = 250;
/** Length of the fade-out when the player walks away (ms); matches `card-out` in styles.css. */
const LEAVE_MS = 180;
/** Length of the size change between the card's views (ms). */
const MORPH_MS = 260;
const MORPH_EASING = 'cubic-bezier(0.2, 0.9, 0.3, 1)';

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

/** The menu, the search field or a focused button (Enter, Space) has these keys, not the profile list. */
function listKeysTaken(code: string): boolean {
  const button = (code === 'Enter' || code === 'Space') && document.activeElement instanceof HTMLButtonElement;
  return useUi.getState().menu || typing() || button;
}

/**
 * Animates an element's size from what it was before a change to what it is after: call `capture` right before the
 * state change, and the layout effect plays the change once React has updated the DOM.
 */
function useMorph(ref: RefObject<HTMLElement | null>, key: unknown): () => void {
  const from = useRef<{ w: number; h: number } | null>(null);
  const capture = useCallback(() => {
    const el = ref.current;
    if (el) {
      from.current = { w: el.offsetWidth, h: el.offsetHeight };
    }
  }, [ref]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when `key` (what changes the size) changes
  useLayoutEffect(() => {
    const el = ref.current;
    const f = from.current;
    from.current = null;
    if (!(el && f) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w !== f.w || h !== f.h) {
      el.animate(
        [
          { width: `${f.w}px`, height: `${f.h}px` },
          { width: `${w}px`, height: `${h}px` },
        ],
        { duration: MORPH_MS, easing: MORPH_EASING },
      );
    }
  }, [ref, key]);
  return capture;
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
  const [active, setActive] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const capture = useMorph(body, `${view}:${apps ? apps.length : 'loading'}`);
  const list = useMemo(() => apps ?? appsUsed([]), [apps]);

  const edit = useCallback(() => void editor.open(), [editor]);
  const message = useCallback(() => {
    if (!account) {
      onNotice('Sign in to send messages');
      return;
    }
    void openChat(account, anchor.did, onNotice);
  }, [account, anchor.did, onNotice]);
  const showProfiles = useCallback(() => {
    capture();
    setActive(0);
    setView('profiles');
  }, [capture]);
  const showActions = useCallback(() => {
    capture();
    setView('actions');
  }, [capture]);
  const openApp = useCallback(
    (app: AtprotoApp | undefined) => {
      if (app && profile) {
        // the new tab takes the focus, and with it the pointer lock
        pauseLook();
        window.open(app.url({ did: anchor.did, handle: profile.handle }), '_blank', 'noopener,noreferrer');
      }
    },
    [anchor.did, profile],
  );
  const openRow = useCallback((e: SyntheticEvent<HTMLElement>) => openApp(list[rowOf(e)]), [openApp, list]);
  const activateRow = useCallback((e: SyntheticEvent<HTMLElement>) => setActive(rowOf(e)), []);

  // the owner's other apps, read when the list opens
  useEffect(() => {
    if (view !== 'profiles' || apps) {
      return;
    }
    let current = true;
    void appsOf(anchor.did).then(a => {
      if (current) {
        capture();
        setApps(a);
      }
    });
    return () => {
      current = false;
    };
  }, [view, apps, anchor.did, capture]);

  // while the list is open it has the keys, and the player stands still
  useEffect(() => {
    if (view !== 'profiles') {
      return;
    }
    const ui = useUi.getState();
    ui.setDialog(true);
    return () => ui.setDialog(false);
  }, [view]);

  const live = profile != null && !leaving;
  useEffect(() => {
    if (!live) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const act = view === 'actions' ? actionKey(e.code) : listKey(e.code);
      if (act) {
        e.preventDefault();
        e.stopPropagation();
        act();
      }
    };
    const actionKey = (code: string): (() => void) | null => {
      if (inputBlocked()) {
        return null;
      }
      if (code === 'KeyE' && own) {
        return edit;
      }
      if (code === 'KeyM' && !own) {
        return message;
      }
      return code === 'KeyP' ? showProfiles : null;
    };
    const listKey = (code: string): (() => void) | null => {
      if (listKeysTaken(code)) {
        return null;
      }
      const n = list.length;
      const digit = /^Digit([1-9])$/.exec(code)?.[1];
      // with the pointer locked, Esc belongs to the browser (it ends mouse look and opens the menu)
      if (code === 'KeyP' || code === 'Backspace' || (code === 'Escape' && !document.pointerLockElement)) {
        return showActions;
      }
      if (code === 'ArrowDown' || code === 'KeyS') {
        return () => setActive(i => (i + 1) % n);
      }
      if (code === 'ArrowUp' || code === 'KeyW') {
        return () => setActive(i => (i - 1 + n) % n);
      }
      if (code === 'Enter' || code === 'Space') {
        return () => openApp(list[active]);
      }
      return digit ? () => openApp(list[Number(digit) - 1]) : null;
    };
    // capture: the list's keys must not reach the menu (Esc), mouse look (Enter) or the walker
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [live, view, own, edit, message, showProfiles, showActions, list, active, openApp]);

  if (profile == null) {
    return null;
  }
  const name = profile.displayName || profile.handle;
  return (
    <section className="plot-card" data-leaving={leaving} aria-label={`Plot of ${name}`}>
      <div ref={body} className="plot-card__body">
        <header className="plot-card__head">
          <h2 className="plot-card__name">{name}</h2>
          {profile.displayName ? <p className="plot-card__handle">@{profile.handle}</p> : null}
          {own && view === 'actions' ? <p className="plot-card__badge">Your plot</p> : null}
        </header>
        {view === 'actions' ? (
          <div key="actions" className="plot-card__view plot-card__actions">
            {own ? (
              <CardAction keyName="E" variant="primary" onClick={edit}>
                Edit plot
              </CardAction>
            ) : (
              <CardAction keyName="M" onClick={message}>
                Message
              </CardAction>
            )}
            <CardAction keyName="P" onClick={showProfiles}>
              Profiles
            </CardAction>
          </div>
        ) : (
          <div key="profiles" className="plot-card__view">
            <ul className="plot-card__apps">
              {list.map((app, i) => (
                <li key={app.id}>
                  <button
                    type="button"
                    className="plot-card__app"
                    data-index={i}
                    data-active={i === active}
                    onClick={openRow}
                    onPointerEnter={activateRow}
                  >
                    <span className="plot-card__icon" aria-hidden="true">
                      {app.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="plot-card__app-text">
                      <span className="plot-card__app-name">{app.name}</span>
                      <span className="plot-card__app-about">
                        {app.about}, {host(app.url({ did: anchor.did, handle: profile.handle }))}
                      </span>
                    </span>
                    {i < 9 ? <Kbd>{i + 1}</Kbd> : null}
                  </button>
                </li>
              ))}
            </ul>
            {apps === null ? <p className="plot-card__hint">Looking for other apps...</p> : null}
            <div className="plot-card__foot">
              <Button size="small" variant="ghost" onClick={showActions}>
                Back <Kbd>P</Kbd>
              </Button>
              <p className="plot-card__hint plot-card__keys">
                <Kbd>W</Kbd> <Kbd>S</Kbd> choose, <Kbd>Enter</Kbd> opens
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

const host = (url: string): string => new URL(url).host;
const rowOf = (e: SyntheticEvent<HTMLElement>): number => Number(e.currentTarget.dataset.index);

function CardAction({
  keyName,
  variant,
  onClick,
  children,
}: {
  keyName: string;
  variant?: 'primary';
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button variant={variant ?? 'default'} onClick={onClick} title={`${keyName} key`}>
      {children}
      <Kbd>{keyName}</Kbd>
    </Button>
  );
}

/**
 * Opens the chat with an account on bsky.app. The tab opens at once (a popup opened after an await is blocked) and
 * gets its address when the chat service has answered.
 */
async function openChat(account: Account, did: string, onNotice: (text: string) => void): Promise<void> {
  if (!isDid(did)) {
    return;
  }
  pauseLook();
  const tab = window.open('', '_blank');
  try {
    // The agent renews an expired access token only when the PDS answers 401 with `invalid_token`; a proxied call
    // to the chat service fails with a plain error instead, so the session is brought up to date first.
    await account.agent.getSession();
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
