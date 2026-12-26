// The window of a screen: what the owner of a plot shows there, to browse or to watch, or who is live for everybody.
import { useCallback } from 'react';
import type { Game } from '../app/load.ts';
import { useUi } from '../app/ui.ts';
import { Panel } from '../ui/Panel.tsx';
import { FeedView } from './FeedView.tsx';
import { LivePlayer, PlayerPlaceholder } from './LivePlayer.tsx';
import { isFeed, type LiveApp, type Media } from './Media.ts';
import { PublicStreams } from './PublicStreams.tsx';
import { Failed, OutLink, Quiet } from './parts.tsx';
import { type OwnersScreen, type ScreenOwner, useShownScreen } from './screenWindow.ts';
import { useLoaded } from './useLoaded.ts';

const back = () => useUi.getState().back();

export function ScreenWindow({ game }: { game: Game }) {
  const shown = useShownScreen(s => s.shown);
  if (!shown) {
    return null;
  }
  return 'public' in shown ? (
    <Panel title="Live now" icon="screen" onClose={back}>
      <PublicStreams game={game} first={shown.first} />
    </Panel>
  ) : (
    <OwnerScreen media={game.media} shown={shown} />
  );
}

function OwnerScreen({ media, shown: { app, owner } }: { media: Media; shown: OwnersScreen }) {
  return (
    <Panel title={`${owner.name} on ${app.name}`} icon="screen" onClose={back}>
      {isFeed(app) ? (
        <FeedView media={media} app={app} owner={owner} />
      ) : (
        <OwnerStream media={media} app={app} owner={owner} />
      )}
    </Panel>
  );
}

function OwnerStream({ media, app, owner }: { media: Media; app: LiveApp; owner: ScreenOwner }) {
  const load = useCallback(() => media.broadcast(app, owner.did), [media, app, owner]);
  const [now, retry] = useLoaded(load);
  if (now.state === 'loading') {
    return <PlayerPlaceholder />;
  }
  if (now.state === 'failed') {
    return <Failed what="The stream" onRetry={retry} />;
  }
  if (now.value) {
    return <LivePlayer broadcast={now.value} />;
  }
  return (
    <Quiet>
      <p>{owner.name} is not live right now.</p>
      <OutLink href={app.url(owner)}>{app.name}</OutLink>
    </Quiet>
  );
}
