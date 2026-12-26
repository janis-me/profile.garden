// What is chosen on the map: a place with what it is about, or a garden with its owner, whose profiles open in the card.
// The card has one width, and a garden's lines keep their height, so nothing moves when the owner's name arrives.
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { Game } from '../app/load.ts';
import { KEYS } from '../player/keys.ts';
import { typing } from '../player/state.ts';
import { CardMenu } from '../plot/CardMenu.tsx';
import { useProfilesPage } from '../plot/useProfilesPage.ts';
import { publicProfile, useProfiles } from '../profiles/useProfiles.ts';
import { AvatarPicture } from '../ui/AvatarPicture.tsx';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Kbd } from '../ui/Panel.tsx';
import { Skeleton } from '../ui/Skeleton.tsx';
import { type Selection, useFlight } from './flight.ts';
import { gardens, nearestPlace, PLACE_KIND } from './places.ts';
import { Tags } from './Tags.tsx';

const clear = () => useFlight.getState().select(null);
const mapBusy = () => typing() || useFlight.getState().phase !== 'open';

function distance(m: number): string {
  if (m < 30) {
    return 'you are here';
  }
  return m < 950 ? `${Math.round(m / 10) * 10} m away` : `${(m / 1000).toFixed(1)} km away`;
}

interface Props<S = Selection> {
  game: Game;
  selection: S;
  onTravel: () => void;
}

export function SelectionCard({ game, selection, onTravel }: Props) {
  // keyed, so the entrance plays again for everything new
  return selection.kind === 'place' ? (
    <PlaceCard key={selection.place.id} game={game} selection={selection} onTravel={onTravel} />
  ) : (
    <GardenCard key={selection.did} game={game} selection={selection} onTravel={onTravel} />
  );
}

const away = (game: Game, s: Selection) => distance(Math.hypot(s.x - game.player.x, s.z - game.player.z));

function PlaceCard({ game, selection, onTravel }: Props<Extract<Selection, { kind: 'place' }>>) {
  const { place } = selection;
  return (
    <Card label={place.name} picture={<Icon name="pin" scale={3} />} onTravel={onTravel}>
      <strong className="map-card__title">{place.name}</strong>
      <span className="map-card__detail">
        {PLACE_KIND[place.level]}, {gardens(place.size)}, {away(game, selection)}
      </span>
      {place.description ? <p className="map-card__about">{place.description}</p> : null}
      <Tags tags={place.keywords} />
    </Card>
  );
}

function GardenCard({ game, selection, onTravel }: Props<Extract<Selection, { kind: 'plot' }>>) {
  const { did, x, z } = selection;
  const profiles = useProfiles(game, [did]);
  const loading = !profiles.has(did);
  const profile = publicProfile(profiles.get(did));
  const near = nearestPlace(game.places, 2, x, z) ?? nearestPlace(game.places, 1, x, z);
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen(o => !o), []);
  const back = useCallback(() => setOpen(false), []);
  const page = useProfilesPage(profile, open, 'Profiles', back);
  const known = profile !== null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== KEYS.secondary || e.repeat || e.ctrlKey || e.metaKey || e.altKey || mapBusy()) {
        return;
      }
      // capture: without a chosen garden this key goes back to the player
      e.preventDefault();
      e.stopPropagation();
      if (known) {
        toggle();
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [known, toggle]);

  const name = profile ? profile.displayName || profile.handle : 'A quiet garden';
  let title: ReactNode = name;
  let subtitle: ReactNode = profile ? `@${profile.handle}` : 'No profile to show';
  if (loading) {
    title = <Skeleton width="60%" />;
    subtitle = <Skeleton width="42%" />;
  }
  return (
    <Card
      label={loading ? 'A garden' : name}
      busy={loading}
      picture={loading ? <Skeleton className="map-card__face" /> : <AvatarPicture url={profile?.avatar} />}
      onTravel={onTravel}
      action={
        <Button className="map-card__profiles" disabled={!known} pressed={open} onClick={toggle}>
          <Kbd>F</Kbd>
          Profiles
        </Button>
      }
      below={page ? <CardMenu page={page} live blocked={mapBusy} /> : null}
    >
      <strong className="map-card__title">{title}</strong>
      <span className="map-card__detail">{subtitle}</span>
      <span className="map-card__detail">
        {near ? `near ${near.name}` : 'out in the open'}, {away(game, selection)}
      </span>
    </Card>
  );
}

function Card({
  label,
  busy = false,
  picture,
  onTravel,
  action,
  below,
  children,
}: {
  label: string;
  busy?: boolean;
  picture: ReactNode;
  onTravel: () => void;
  action?: ReactNode;
  /** Under the whole row. */
  below?: ReactNode;
  children: ReactNode;
}) {
  const travel = useCallback(() => onTravel(), [onTravel]);
  return (
    <section className="ui-panel map-card" aria-label={label} aria-busy={busy} aria-live="polite">
      <div className="map-card__row">
        {picture}
        <div className="map-card__text">{children}</div>
        <div className="map-card__actions">
          <Button variant="primary" onClick={travel}>
            <Kbd>E</Kbd>
            Travel here
          </Button>
          {action}
        </div>
      </div>
      {below}
      <Button size="small" iconOnly aria-label="Deselect" className="map-card__close" onClick={clear}>
        <Icon name="close" scale={1} />
      </Button>
    </section>
  );
}
