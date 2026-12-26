// Everybody who is live and fit for a public place: one to watch, the others to switch to, and the way to the garden of
// the one on screen.
import { useCallback, useState } from 'react';
import type { Game } from '../app/load.ts';
import { goTo } from '../app/travel.ts';
import { useUi } from '../app/ui.ts';
import { toPlot } from '../map/flight.ts';
import { findPlot } from '../snapshot/snapshot.ts';
import { AvatarPicture } from '../ui/AvatarPicture.tsx';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { ListRow } from '../ui/ListRow.tsx';
import { Section } from '../ui/Panel.tsx';
import { LivePlayer, PlayerPlaceholder } from './LivePlayer.tsx';
import type { PublicBroadcast } from './Media.ts';
import { Failed, Quiet } from './parts.tsx';
import { useLoaded } from './useLoaded.ts';

export function PublicStreams({ game, first }: { game: Game; first: string | null }) {
  const load = useCallback(() => game.media.publicBroadcasts(), [game]);
  const [live, retry] = useLoaded(load);
  if (live.state === 'loading') {
    return <PlayerPlaceholder />;
  }
  if (live.state === 'failed') {
    return <Failed what="The streams" onRetry={retry} />;
  }
  const [any] = live.value;
  if (!any) {
    return (
      <Quiet>
        <p>Nobody is live right now. Come back later.</p>
      </Quiet>
    );
  }
  return <Streams game={game} all={live.value} start={live.value.find(b => b.stream.did === first) ?? any} />;
}

function Streams({ game, all, start }: { game: Game; all: readonly PublicBroadcast[]; start: PublicBroadcast }) {
  const [shown, setShown] = useState(start);
  const [watching, setWatching] = useState(false);
  const played = useCallback(() => setWatching(true), []);
  return (
    <>
      <LivePlayer key={shown.stream.did} broadcast={shown} playing={watching} onPlay={played} />
      <GardenButton key={`${shown.stream.did} garden`} game={game} did={shown.stream.did} />
      <Section title="On air">
        <ul className="ui-list">
          {all.map(b => (
            <StreamRow key={b.stream.did} broadcast={b} current={b === shown} onShow={setShown} />
          ))}
        </ul>
      </Section>
    </>
  );
}

function StreamRow({
  broadcast,
  current,
  onShow,
}: {
  broadcast: PublicBroadcast;
  current: boolean;
  onShow: (b: PublicBroadcast) => void;
}) {
  const show = useCallback(() => onShow(broadcast), [onShow, broadcast]);
  return (
    <ListRow
      picture={<AvatarPicture url={broadcast.avatar} />}
      label={broadcast.name}
      detail={broadcast.stream.title}
      current={current}
      onClick={show}
    />
  );
}

/** Travels to the streamer's plot. It keeps its place for streamers who have none. */
function GardenButton({ game, did }: { game: Game; did: string }) {
  const find = useCallback(() => findPlot(game.snapshot, did), [game, did]);
  const [cell] = useLoaded(find);
  const home = cell.state === 'ready' ? cell.value : null;
  const go = useCallback(() => {
    if (home) {
      useUi.getState().closeWindows();
      goTo(game, toPlot(game.snapshot, did, home));
    }
  }, [game, did, home]);
  return (
    <Button disabled={!home} onClick={go}>
      <Icon name="house" />
      {cell.state === 'ready' && !home ? 'They have no garden here' : 'Go to their garden'}
    </Button>
  );
}
