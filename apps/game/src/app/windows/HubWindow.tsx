// The hub (Esc): who is playing, and everything that can be done from here. The game's own places come first, the
// settings and the help after them.
import { type ReactNode, useCallback } from 'react';
import { usePlayerFigure } from '../../avatar/usePlayerFigure.ts';
import { toPlot } from '../../map/flight.ts';
import { useStore } from '../../plot/store.ts';
import { useProfile } from '../../profiles/useProfiles.ts';
import { usePrefs } from '../../settings.ts';
import { Button } from '../../ui/Button.tsx';
import { Icon } from '../../ui/Icon.tsx';
import type { IconName } from '../../ui/icons.ts';
import { ListRow } from '../../ui/ListRow.tsx';
import { Kbd, Panel } from '../../ui/Panel.tsx';
import type { Game } from '../load.ts';
import { goTo } from '../travel.ts';
import { useUi } from '../ui.ts';
import { WINDOW_KEYS } from '../windowKeys.ts';
import { topWindow, type WindowId } from '../windowStack.ts';

const resume = () => useUi.getState().closeWindows();

export function HubWindow({ game }: { game: Game }) {
  return (
    <Panel title="profile.garden" icon="flower" className="hub" onClose={resume}>
      <PlayerCard game={game} />
      <nav aria-label="Menu">
        <ul className="ui-list">
          <ListRow icon="leaf" label="Back to the garden" aside={<Kbd>Esc</Kbd>} onClick={resume} />
          <WindowRow window="map" icon="map" label="Map" detail="Search, explore and travel" />
          <HomeRow game={game} />
          <WindowRow window="photo" icon="camera" label="Camera" detail="Take a picture and share it" />
          <WindowRow window="character" icon="person" label="Character" detail="Who you walk around as" />
        </ul>
        <hr className="hub__line" />
        <ul className="ui-list">
          <SoundRow />
          <WindowRow window="settings" icon="gear" label="Settings" detail="Graphics, sound and views" />
          <WindowRow window="help" icon="book" label="Help" detail="How to play" />
          <WindowRow window="credits" icon="star" label="Credits" detail="Art, data and code by others" />
        </ul>
      </nav>
    </Panel>
  );
}

function PlayerCard({ game }: { game: Game }) {
  const account = useStore(game.editor.store, s => s.account);
  const profile = useProfile(game, account?.did ?? null);
  const me = usePlayerFigure(game);
  const signIn = useCallback(() => useUi.getState().selectWindow('account'), []);
  return (
    <div className="player-card">
      <span className="player-card__portrait">{me ? <img src={me.figure.picture} alt="" /> : null}</span>
      <div className="player-card__text">
        <strong className="player-card__name">{account ? profile?.displayName || 'Gardener' : 'Visitor'}</strong>
        <span className="player-card__detail">
          {account ? `@${profile?.handle ?? '...'}` : 'Looking around without an account'}
        </span>
        <Button size="small" variant={account ? 'default' : 'primary'} onClick={signIn}>
          <Icon name="key" />
          {account ? 'Account' : 'Sign in'}
        </Button>
      </div>
    </div>
  );
}

/** Goes to the account's own plot; without an account, to the sign-in. */
function HomeRow({ game }: { game: Game }) {
  const account = useStore(game.editor.store, s => s.account);
  const home = useStore(game.editor.store, s => s.home);
  const go = useCallback(() => {
    if (account) {
      resume();
      if (home) {
        goTo(game, toPlot(game.snapshot, account.did, home));
      }
    } else {
      useUi.getState().selectWindow('account');
    }
  }, [account, home, game]);
  let detail = 'Sign in to find it';
  if (account) {
    detail = home ? 'Go there to edit it' : 'Your account is not on this map yet';
  }
  return <ListRow icon="house" label="My plot" detail={detail} disabled={account !== null && !home} onClick={go} />;
}

function SoundRow() {
  const on = usePrefs(s => s.sound);
  const toggle = useCallback(() => usePrefs.getState().setSound(!on), [on]);
  return (
    <ListRow
      icon={on ? 'sound' : 'silent'}
      label={on ? 'Turn off the sounds' : 'Turn on the sounds'}
      aside={<Kbd>N</Kbd>}
      onClick={toggle}
    />
  );
}

function WindowRow({
  window: id,
  icon,
  label,
  detail,
}: {
  window: WindowId;
  icon: IconName;
  label: string;
  detail: string;
}) {
  const current = useUi(s => topWindow(s.windows) === id);
  const open = useCallback(() => useUi.getState().selectWindow(id), [id]);
  const key = WINDOW_KEYS[id];
  const aside: ReactNode = key ? <Kbd>{key.label}</Kbd> : <Icon name="next" />;
  return <ListRow icon={icon} label={label} detail={detail} current={current} aside={aside} onClick={open} />;
}
