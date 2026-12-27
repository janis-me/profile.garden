// What is chosen on the map: the start, a place with what it is about, a garden with its owner, whose profiles open in
// the card, a marker of the player, or one they are placing. The card has one width, and a garden's lines keep their
// height, so nothing moves when the owner's name arrives.
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import type { Game } from '../app/load.ts';
import { KEYS } from '../player/keys.ts';
import { CardMenu } from '../plot/CardMenu.tsx';
import { useStore } from '../plot/store.ts';
import { useProfilesPage } from '../plot/useProfilesPage.ts';
import { publicProfile, useProfiles } from '../profiles/useProfiles.ts';
import { AvatarPicture } from '../ui/AvatarPicture.tsx';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Kbd } from '../ui/Panel.tsx';
import { Skeleton } from '../ui/Skeleton.tsx';
import { mapBusy, useCardKeys } from './cardKeys.ts';
import { DraftCard } from './DraftCard.tsx';
import { distanceTo } from './distance.ts';
import type { Selection } from './flight.ts';
import { LikeButton } from './LikeButton.tsx';
import { MapCard } from './MapCard.tsx';
import { MarkerCard } from './MarkerCard.tsx';
import { gardens, nearestPlace, PLACE_KIND } from './places.ts';
import { Tags } from './Tags.tsx';

interface Props<S = Selection> {
  game: Game;
  selection: S;
  onTravel: () => void;
}

export function SelectionCard({ game, selection, onTravel }: Props) {
  // keyed, so the entrance plays again for everything new
  switch (selection.kind) {
    case 'place':
      return <PlaceCard key={selection.place.id} game={game} selection={selection} onTravel={onTravel} />;
    case 'plot':
      return <GardenCard key={selection.did} game={game} selection={selection} onTravel={onTravel} />;
    case 'start':
      return <StartCard key="start" game={game} selection={selection} onTravel={onTravel} />;
    case 'marker':
      return <MarkerCard key={selection.rkey} game={game} selection={selection} onTravel={onTravel} />;
    default:
      return <DraftCard key={selection.rkey} marks={game.marks} draft={selection} />;
  }
}

function StartCard({ game, selection, onTravel }: Props<Extract<Selection, { kind: 'start' }>>) {
  return (
    <MapCard label="The green" picture={<Icon name="flower" scale={3} />} onTravel={onTravel}>
      <strong className="map-card__title">The green</strong>
      <span className="map-card__detail">Where everybody starts, {distanceTo(game.player, selection)}</span>
    </MapCard>
  );
}

function PlaceCard({ game, selection, onTravel }: Props<Extract<Selection, { kind: 'place' }>>) {
  const { place } = selection;
  return (
    <MapCard label={place.name} picture={<Icon name="pin" scale={3} />} onTravel={onTravel}>
      <strong className="map-card__title">{place.name}</strong>
      <span className="map-card__detail">
        {PLACE_KIND[place.level]}, {gardens(place.size)}, {distanceTo(game.player, selection)}
      </span>
      {place.description ? <p className="map-card__about">{place.description}</p> : null}
      <Tags tags={place.keywords} />
    </MapCard>
  );
}

function GardenCard({ game, selection, onTravel }: Props<Extract<Selection, { kind: 'plot' }>>) {
  const { did, x, z } = selection;
  const { marks } = game;
  const profiles = useProfiles(game, [did]);
  const loading = !profiles.has(did);
  const profile = publicProfile(profiles.get(did));
  const near = nearestPlace(game.places, 2, x, z) ?? nearestPlace(game.places, 1, x, z);
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen(o => !o), []);
  const back = useCallback(() => setOpen(false), []);
  const page = useProfilesPage(profile, open, 'Profiles', back);
  const known = profile !== null;
  const own = useStore(game.editor.store, s => s.account?.did === did);
  const liked = useStore(marks.store, s => s.likes.has(did));
  // a like can always be taken back
  const canLike = !own && (known || liked);
  const like = useCallback(() => marks.toggleLike(did), [marks, did]);

  useCardKeys(
    useMemo(
      () => ({
        // also without a profile: this key would go back to the player else
        [KEYS.secondary]: () => known && toggle(),
        [KEYS.like]: () => canLike && like(),
      }),
      [known, toggle, canLike, like],
    ),
  );

  const name = profile ? profile.displayName || profile.handle : 'A quiet garden';
  let title: ReactNode = name;
  let subtitle: ReactNode = profile ? `@${profile.handle}` : 'No profile to show';
  if (loading) {
    title = <Skeleton width="60%" />;
    subtitle = <Skeleton width="42%" />;
  }
  return (
    <MapCard
      label={loading ? 'A garden' : name}
      busy={loading}
      picture={loading ? <Skeleton className="map-card__face" /> : <AvatarPicture url={profile?.avatar} />}
      onTravel={onTravel}
      actions={
        <>
          <Button disabled={!known} pressed={open} onClick={toggle}>
            <Kbd>F</Kbd>
            Profiles
          </Button>
          {canLike ? <LikeButton marks={marks} did={did} onClick={like} /> : null}
        </>
      }
      below={page ? <CardMenu page={page} live blocked={mapBusy} /> : null}
    >
      <strong className="map-card__title">{title}</strong>
      <span className="map-card__detail">{subtitle}</span>
      <span className="map-card__detail">
        {near ? `near ${near.name}` : 'out in the open'}, {distanceTo(game.player, selection)}
      </span>
    </MapCard>
  );
}
