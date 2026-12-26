// The player's own marks beside the map: their markers and the gardens they like.
import { type ReactNode, useCallback, useState } from 'react';
import type { Game } from '../app/load.ts';
import { notify } from '../app/ui.ts';
import { errorText } from '../errorText.ts';
import { useStore } from '../plot/store.ts';
import { publicProfile, useProfiles } from '../profiles/useProfiles.ts';
import { AvatarPicture } from '../ui/AvatarPicture.tsx';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { ListRow } from '../ui/ListRow.tsx';
import { Hint, Section } from '../ui/Panel.tsx';
import { distanceTo } from './distance.ts';
import { type Selection, useFlight } from './flight.ts';
import { gardenOf } from './gardens.ts';
import { MarkerSign } from './MarkerSign.tsx';
import { choosePlace } from './markerDraft.ts';
import { lookOf, markerName } from './markerLook.ts';
import type { LikedGarden, Marker } from './marks.ts';

/** Rows shown before the player asks for all of them. */
const FEW = 5;

interface Props {
  game: Game;
  onChoose: (selection: Selection) => void;
  /** The player now chooses a place on the map. */
  onPlacing: () => void;
}

/** The first rows of a list, and a row that shows the rest. */
function useFew<T>(list: readonly T[]): { shown: readonly T[]; more: ReactNode } {
  const [all, setAll] = useState(false);
  const toggle = useCallback(() => setAll(a => !a), []);
  if (list.length <= FEW) {
    return { shown: list, more: null };
  }
  return {
    shown: all ? list : list.slice(0, FEW),
    more: (
      <Button size="small" onClick={toggle}>
        {all ? 'Show fewer' : `Show all ${list.length}`}
      </Button>
    ),
  };
}

export function MarksList({ game, onChoose, onPlacing }: Props) {
  const phase = useStore(game.marks.store, s => s.phase);
  const likes = useStore(game.marks.store, s => s.likes);
  return (
    <>
      <Section title="My markers">
        <Markers game={game} onChoose={onChoose} onPlacing={onPlacing} />
        {phase === 'loading' ? <Hint>Fetching your markers...</Hint> : null}
        {phase === 'failed' ? <Hint>Your markers and likes did not load. Open the map again to retry.</Hint> : null}
      </Section>
      {likes.size > 0 ? (
        <Section title="Gardens I like">
          <Likes game={game} likes={[...likes.values()]} onChoose={onChoose} />
        </Section>
      ) : null}
    </>
  );
}

function Markers({ game, onChoose, onPlacing }: Props) {
  const { marks } = game;
  const markers = useStore(marks.store, s => s.markers);
  const { shown, more } = useFew(markers);
  const place = useCallback(
    (rkey: string | null) => {
      choosePlace(marks, rkey);
      if (useFlight.getState().placing) {
        onPlacing();
      }
    },
    [marks, onPlacing],
  );
  const placeNew = useCallback(() => place(null), [place]);
  return (
    <>
      <ul className="ui-list">
        <ListRow icon="plus" label="New marker" onClick={placeNew} />
        {shown.map(m => (
          <MarkerRow key={m.rkey} game={game} marker={m} onChoose={onChoose} onPlace={place} />
        ))}
      </ul>
      {more}
    </>
  );
}

const SPOT_DETAIL = {
  looking: 'Looking for it...',
  unknown: 'Could not look for it. Open the map again to retry.',
  lost: 'This place has changed. Put it somewhere new?',
} as const;

function MarkerRow({
  game,
  marker,
  onChoose,
  onPlace,
}: {
  game: Game;
  marker: Marker;
  onChoose: Props['onChoose'];
  onPlace: (rkey: string) => void;
}) {
  const { marks, player } = game;
  const { rkey, record, spot } = marker;
  const chosen = useFlight(s => s.selection?.kind === 'marker' && s.selection.rkey === rkey);
  const click = useCallback(() => {
    if (spot.state === 'found') {
      onChoose({ kind: 'marker', rkey, garden: spot.garden, x: spot.x, z: spot.z });
    } else {
      onPlace(rkey);
    }
  }, [spot, rkey, onChoose, onPlace]);
  const remove = useCallback(() => marks.removeMarker(rkey), [marks, rkey]);
  let detail: string;
  if (spot.state === 'found') {
    detail = spot.moved ? `about here on the new map, ${distanceTo(player, spot)}` : distanceTo(player, spot);
  } else {
    detail = SPOT_DETAIL[spot.state];
  }
  const lost = spot.state === 'lost';
  return (
    <ListRow
      picture={<MarkerSign look={lookOf(record)} />}
      label={markerName(record)}
      detail={detail}
      wrap={lost}
      current={chosen}
      disabled={spot.state === 'looking' || spot.state === 'unknown'}
      onClick={click}
      action={lost ? <RowButton label="Remove marker" icon="trash" onClick={remove} /> : null}
    />
  );
}

function RowButton({ label, icon, onClick }: { label: string; icon: 'trash' | 'close'; onClick: () => void }) {
  return (
    <Button size="small" iconOnly aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} scale={1} />
    </Button>
  );
}

function Likes({ game, likes, onChoose }: { game: Game; likes: readonly LikedGarden[]; onChoose: Props['onChoose'] }) {
  const { shown, more } = useFew(likes);
  const profiles = useProfiles(
    game,
    shown.map(l => l.subject),
  );
  return (
    <>
      <ul className="ui-list">
        {shown.map(l => {
          const profile = publicProfile(profiles.get(l.subject));
          return (
            <LikeRow
              key={l.subject}
              game={game}
              like={l}
              name={profile ? profile.displayName || profile.handle : 'A quiet garden'}
              handle={profile && `@${profile.handle}`}
              avatar={profile?.avatar}
              onChoose={onChoose}
            />
          );
        })}
      </ul>
      {more}
    </>
  );
}

function LikeRow({
  game,
  like,
  name,
  handle,
  avatar,
  onChoose,
}: {
  game: Game;
  like: LikedGarden;
  name: string;
  handle: string | null;
  avatar: string | null | undefined;
  onChoose: Props['onChoose'];
}) {
  const { snapshot, marks } = game;
  const { subject, garden } = like;
  const chosen = useFlight(s => s.selection?.kind === 'plot' && s.selection.did === subject);
  // not every garden has been looked up yet
  const click = useCallback(() => {
    const find = garden ? Promise.resolve(garden) : gardenOf(snapshot, subject);
    find.then(
      g => (g ? onChoose(g) : notify('This gardener has no garden on this map.')),
      (e: unknown) => notify(`Could not find this garden: ${errorText(e)}`),
    );
  }, [snapshot, subject, garden, onChoose]);
  const unlike = useCallback(() => marks.toggleLike(subject), [marks, subject]);
  const gone = garden === null;
  return (
    <ListRow
      picture={<AvatarPicture url={avatar} />}
      label={name}
      detail={gone ? 'No garden on this map' : (handle ?? undefined)}
      disabled={gone}
      current={chosen}
      onClick={click}
      action={gone ? <RowButton label="Take back my like" icon="close" onClick={unlike} /> : null}
    />
  );
}
