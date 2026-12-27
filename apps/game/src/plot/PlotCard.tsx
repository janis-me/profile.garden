// The card over what the player is at, a plot, a character or a screen (focus.ts): the account's name and a menu of
// what can be done there (CardMenu.tsx). It fades and springs in when the player comes close and fades out when they leave. E is the main action, F the
// second: a character is there to talk to (E messages them, F opens their profiles in other apps), a plot shows its
// owner's profiles (E), and your own plot can be edited (E) with your profiles second (F). Where the owner is not around
// in person, their plot takes messages for them (F). L likes the plot. A screen opens what it shows (E) and its owner's
// profiles (F). The profiles are a page of the menu: 1 to 8 open one, 9 and 0 turn the pages, B or Esc go
// back. On touch screens the card is smaller and its rows are buttons without key hints and second lines (plot.css).

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Game } from '../app/load.ts';
import { useUi } from '../app/ui.ts';
import type { Characters } from '../avatar/Characters.ts';
import type { Marks } from '../map/marks.ts';
import { KEYS } from '../player/keys.ts';
import { SignCard } from '../playground/SignCard.tsx';
import type { ProfileFeed } from '../profiles/ProfileFeed.ts';
import type { Profile } from '../profiles/ProfileStore.ts';
import { isFeed, type ScreenApp, screenApp } from '../screens/Media.ts';
import { PublicCard } from '../screens/PublicCard.tsx';
import { openScreen } from '../screens/screenWindow.ts';
import { CardFrame } from './CardFrame.tsx';
import { NO_MESSAGES, openChat, useReachable } from './chat.ts';
import type { PlotEditor } from './editor.ts';
import { type AccountFocus, useFocus } from './focus.ts';
import { actions, type MenuItem, type MenuPage } from './menu.ts';
import { useStore } from './store.ts';
import { useProfilesPage } from './useProfilesPage.ts';

const PROFILE_POLL_MS = 250;
/** Length of the fade-out when the player walks away (ms); matches `card-out` in plot.css. */
const LEAVE_MS = 180;

type View = 'actions' | 'profiles';

interface Props {
  profiles: ProfileFeed;
  characters: Characters;
  editor: PlotEditor;
  marks: Marks;
}

export function PlotCard({ game }: { game: Game }) {
  const { profiles, characters, editor, marks } = game;
  const focus = useFocus(s => s.focus);
  // the last one stays a moment after the focus is gone, for the fade-out
  const [shown, setShown] = useState(focus);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (focus) {
      setShown(focus);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    const id = setTimeout(() => {
      setShown(null);
      setLeaving(false);
    }, LEAVE_MS);
    return () => clearTimeout(id);
  }, [focus]);
  if (!shown) {
    return null;
  }
  if (shown.kind === 'public') {
    return <PublicCard key={shown.id} leaving={leaving} />;
  }
  if (shown.kind === 'sign') {
    return <SignCard key={shown.id} game={game} leaving={leaving} />;
  }
  return (
    // keyed, so the entrance plays again for everything new
    <Card
      key={shown.id}
      focus={shown}
      leaving={leaving}
      profiles={profiles}
      characters={characters}
      editor={editor}
      marks={marks}
    />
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

const watchItem = (app: ScreenApp): Pick<MenuItem, 'label' | 'detail'> =>
  isFeed(app)
    ? { label: `Browse ${app.feed.title.toLowerCase()}`, detail: `From ${app.name}` }
    : { label: 'Watch', detail: `Live streams on ${app.name}` };

function Card({
  focus,
  leaving,
  profiles,
  characters,
  editor,
  marks,
}: Props & { focus: AccountFocus; leaving: boolean }) {
  const { did, kind } = focus;
  const app = focus.kind === 'screen' ? screenApp(focus.source) : null;
  const profile = useProfile(profiles, did);
  const account = useStore(editor.store, s => s.account);
  const own = account?.did === did;
  const around = useStore(characters.here, s => s.dids.has(did));
  // a plot whose owner is around has no message row
  const reachable = useReachable(kind === 'character' || !around ? account : null, did);
  const liked = useStore(marks.store, s => s.likes.has(did));
  const [view, setView] = useState<View>('actions');

  const showActions = useCallback(() => setView('actions'), []);

  const profilesPage = useProfilesPage(
    profile ? { did, handle: profile.handle } : null,
    view === 'profiles',
    own ? 'Your profiles' : 'Profiles',
    showActions,
  );

  const page = useMemo((): MenuPage | null => {
    if (!profile) {
      return null;
    }
    if (profilesPage) {
      return profilesPage;
    }
    const profilesItem: MenuItem = {
      id: 'profiles',
      label: 'Profiles',
      detail: own ? 'Your pages in other atproto apps' : 'Their pages in other atproto apps',
      symbol: 'person',
      opens: true,
      run: () => setView('profiles'),
    };
    const closed = reachable === false;
    const chat = closed ? NO_MESSAGES : 'A chat on Bluesky';
    const messageItem: MenuItem = {
      id: 'message',
      label: 'Message',
      detail: account ? chat : 'Sign in to write to them',
      disabled: closed,
      symbol: 'chat',
      run: () => (account ? void openChat(account, did) : useUi.getState().openWindow('account')),
    };
    const editItem: MenuItem = {
      id: 'edit',
      label: 'Edit plot',
      detail: 'Fence, ground and items',
      symbol: 'pencil',
      run: () => void editor.open(),
    };
    if (app) {
      const owner = { did, handle: profile.handle, name: profile.displayName || profile.handle };
      const item = { id: 'watch', symbol: 'screen' as const, run: () => openScreen({ app, owner }) };
      return actions({ ...watchItem(app), ...item }, profilesItem);
    }
    if (own) {
      return actions(editItem, profilesItem);
    }
    if (kind === 'character') {
      return actions(messageItem, profilesItem);
    }
    const likeItem: MenuItem = {
      id: 'like',
      key: KEYS.like,
      label: liked ? 'You like this garden' : 'Like this garden',
      detail: liked ? 'Press again to take it back' : 'It gets a heart on your map',
      symbol: 'heart',
      run: () => marks.toggleLike(did),
    };
    return actions(profilesItem, around ? null : messageItem, [likeItem]);
  }, [profile, profilesPage, app, own, kind, around, account, reachable, liked, did, editor, marks]);

  if (!(profile && page)) {
    return null;
  }
  const name = profile.displayName || profile.handle;
  const label = { plot: `Plot of ${name}`, character: name, screen: `Screen of ${name}` }[kind];
  const head = (
    <header className="plot-card__head">
      <h2 className="plot-card__name">{name}</h2>
      {profile.displayName || own ? (
        <p className="plot-card__handle">
          {profile.displayName ? `@${profile.handle}` : null}
          {own && kind === 'plot' ? <span className="plot-card__badge">Your plot</span> : null}
        </p>
      ) : null}
    </header>
  );
  return <CardFrame kind={kind} label={label} leaving={leaving} page={page} head={head} />;
}
