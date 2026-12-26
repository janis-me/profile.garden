// The page beside the map: a search for gardeners and places, and without a search, places to explore.
import type { ProfileSummary } from '@profile-garden/core';
import {
  type ChangeEvent,
  type KeyboardEvent,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { Game } from '../app/load.ts';
import { notify } from '../app/ui.ts';
import { errorText } from '../errorText.ts';
import { useStore } from '../plot/store.ts';
import { publicProfile, searchPublicProfiles, useProfiles } from '../profiles/useProfiles.ts';
import { AvatarPicture } from '../ui/AvatarPicture.tsx';
import { Button } from '../ui/Button.tsx';
import { Icon } from '../ui/Icon.tsx';
import { ListRow } from '../ui/ListRow.tsx';
import { Hint, Section } from '../ui/Panel.tsx';
import { type Selection, useFlight } from './flight.ts';
import { anyGarden, decoratedGardens, type Garden, gardenOf, livelyGardens } from './gardens.ts';
import { MarksList } from './MarksList.tsx';
import { findPlaces, gardens, PLACE_KIND, type Place } from './places.ts';

const TYPING_PAUSE_MS = 180;
const ACCOUNTS = 8;
const PLACES = 4;
const TOWNS = 8;
const VISITS = 5;

type Choose = (selection: Selection) => void;

interface Results {
  places: Place[];
  /** null while the search runs. */
  accounts: { profile: ProfileSummary; garden: Garden | null }[] | null;
}

/** Looks for a text in the places at once, and in the accounts after a pause in typing. */
function useSearch(game: Game, text: string): Results | null {
  const [accounts, setAccounts] = useState<Results['accounts']>(null);
  const q = text.trim().replace(/^@/, '');
  useEffect(() => {
    setAccounts(null);
    if (!q) {
      return;
    }
    const stop = new AbortController();
    const run = async () => {
      const found = await searchPublicProfiles(game, q, ACCOUNTS, stop.signal);
      const homes = await Promise.all(found.map(p => gardenOf(game.snapshot, p.did).catch(() => null)));
      if (!stop.signal.aborted) {
        const list = found.map((profile, i) => ({ profile, garden: homes[i] ?? null }));
        // the ones that can be visited first
        setAccounts([...list.filter(a => a.garden), ...list.filter(a => !a.garden)]);
      }
    };
    const id = setTimeout(() => {
      run().catch((e: unknown) => {
        if (!stop.signal.aborted) {
          setAccounts([]);
          notify(`Search does not work right now: ${errorText(e)}`);
        }
      });
    }, TYPING_PAUSE_MS);
    return () => {
      clearTimeout(id);
      stop.abort();
    };
  }, [game, q]);
  return q ? { places: findPlaces(game.places, q, PLACES), accounts } : null;
}

interface SideProps {
  game: Game;
  onChoose: Choose;
  onHome: () => void;
  /** The player now chooses a place on the map. */
  onPlacing: () => void;
}

export function MapSide({ game, onChoose, onHome, onPlacing }: SideProps) {
  const [text, setText] = useState('');
  const results = useSearch(game, text);
  const field = useRef<HTMLInputElement>(null);
  const wantsSearch = useFlight(s => s.search && s.phase === 'open');

  useEffect(() => {
    if (wantsSearch) {
      field.current?.focus();
      useFlight.getState().setSearch(false);
    }
  }, [wantsSearch]);

  const change = useCallback((e: ChangeEvent<HTMLInputElement>) => setText(e.currentTarget.value), []);
  const clear = useCallback(() => setText(''), []);
  // Esc leaves the field before it closes the map
  const key = useCallback((e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      e.stopPropagation();
      setText('');
      field.current?.blur();
    }
  }, []);
  const submit = useCallback(
    (e: SyntheticEvent) => {
      e.preventDefault();
      const garden = results?.accounts?.find(a => a.garden)?.garden;
      const place = results?.places[0];
      if (garden) {
        onChoose(garden);
      } else if (place) {
        onChoose({ kind: 'place', place, x: place.x, z: place.z });
      }
      field.current?.blur();
    },
    [results, onChoose],
  );

  return (
    <div className="map-side">
      <form className="ui-field map-side__search" onSubmit={submit}>
        <Icon name="search" />
        <input
          ref={field}
          className="ui-field__input"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Gardener or place"
          aria-label="Search a gardener or a place"
          value={text}
          onChange={change}
          onKeyDown={key}
        />
        {text ? (
          <Button size="small" iconOnly aria-label="Clear" onClick={clear}>
            <Icon name="close" scale={1} />
          </Button>
        ) : null}
      </form>
      <div className="map-side__list ui-scroll">
        {results ? (
          <SearchResults results={results} onChoose={onChoose} />
        ) : (
          <Explore game={game} onChoose={onChoose} onHome={onHome} onPlacing={onPlacing} />
        )}
      </div>
    </div>
  );
}

function SearchResults({ results, onChoose }: { results: Results; onChoose: Choose }) {
  const { places, accounts } = results;
  const nothing = places.length === 0 && accounts?.length === 0;
  return (
    <>
      {places.length > 0 ? (
        <Section title="Places">
          <PlaceRows places={places} onChoose={onChoose} />
        </Section>
      ) : null}
      {accounts === null ? <Hint>Looking for gardeners...</Hint> : null}
      {accounts && accounts.length > 0 ? (
        <Section title="Gardeners">
          <ul className="ui-list">
            {accounts.map(a => (
              <AccountRow key={a.profile.did} profile={a.profile} garden={a.garden} onChoose={onChoose} />
            ))}
          </ul>
        </Section>
      ) : null}
      {nothing ? <Hint>Nobody and nothing by that name.</Hint> : null}
    </>
  );
}

function PlaceRows({ places, onChoose }: { places: readonly Place[]; onChoose: Choose }) {
  return (
    <ul className="ui-list">
      {places.map(p => (
        <PlaceRow key={p.id} place={p} onChoose={onChoose} />
      ))}
    </ul>
  );
}

function PlaceRow({ place, onChoose }: { place: Place; onChoose: Choose }) {
  const click = useCallback(() => onChoose({ kind: 'place', place, x: place.x, z: place.z }), [place, onChoose]);
  const chosen = useFlight(s => s.selection?.kind === 'place' && s.selection.place.id === place.id);
  return (
    <ListRow
      icon="pin"
      label={place.name}
      detail={place.keywords.slice(0, 3).join(', ') || `${PLACE_KIND[place.level]}, ${gardens(place.size)}`}
      current={chosen}
      onClick={click}
    />
  );
}

function AccountRow({
  profile,
  garden,
  onChoose,
}: {
  profile: ProfileSummary;
  garden: Garden | null;
  onChoose: Choose;
}) {
  const click = useCallback(() => garden && onChoose(garden), [garden, onChoose]);
  const chosen = useFlight(s => s.selection?.kind === 'plot' && s.selection.did === profile.did);
  return (
    <ListRow
      picture={<AvatarPicture url={profile.avatar} />}
      label={profile.displayName || profile.handle}
      detail={garden ? `@${profile.handle}` : 'No garden on this map yet'}
      disabled={!garden}
      current={chosen}
      onClick={click}
    />
  );
}

function Explore({ game, onChoose, onHome, onPlacing }: SideProps) {
  const home = useStore(game.editor.store, s => s.home);
  const account = useStore(game.editor.store, s => s.account);
  const myPlot = useCallback(() => {
    if (account) {
      gardenOf(game.snapshot, account.did).then(
        g => g && onChoose(g),
        (e: unknown) => notify(`Could not find your plot: ${errorText(e)}`),
      );
    }
  }, [game, account, onChoose]);
  const surprise = useCallback(() => {
    anyGarden(game.snapshot).then(
      g => g && onChoose(g),
      (e: unknown) => notify(`Could not pick a garden: ${errorText(e)}`),
    );
  }, [game, onChoose]);
  const towns = game.places.filter(p => p.level === 1).slice(0, TOWNS);
  return (
    <>
      <ul className="ui-list">
        <ListRow icon="target" label="Where I am" onClick={onHome} />
        {home ? <ListRow icon="house" label="My plot" onClick={myPlot} /> : null}
        <ListRow icon="dice" label="Surprise me" detail="Any garden of the whole map" onClick={surprise} />
      </ul>
      <MarksList game={game} onChoose={onChoose} onPlacing={onPlacing} />
      <Visits game={game} onChoose={onChoose} />
      {towns.length > 0 ? (
        <Section title="Biggest towns">
          <PlaceRows places={towns} onChoose={onChoose} />
        </Section>
      ) : null}
    </>
  );
}

/** Gardens where something is to see: their owners walk around in them or have decorated them. */
function Visits({ game, onChoose }: { game: Game; onChoose: Choose }) {
  const [list, setList] = useState<Garden[] | null>(null);
  const [round, setRound] = useState(0);
  const again = useCallback(() => setRound(n => n + 1), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another `round` picks other gardens
  useEffect(() => {
    const stop = new AbortController();
    void Promise.all([decoratedGardens(game, 2), livelyGardens(game, VISITS, stop.signal)]).then(([a, b]) => {
      if (!stop.signal.aborted) {
        const own = new Set(a.map(g => g.did));
        setList([...a, ...b.filter(g => !own.has(g.did))].slice(0, VISITS));
      }
    });
    return () => stop.abort();
  }, [game, round]);
  const profiles = useProfiles(game, list?.map(g => g.did) ?? []);
  const shown = (list ?? []).flatMap(garden => {
    const profile = publicProfile(profiles.get(garden.did));
    return profile ? [{ garden, profile }] : [];
  });
  if (list?.length === 0) {
    return null;
  }
  return (
    <Section
      title="Worth a visit"
      aside={
        <Button size="small" iconOnly aria-label="Show others" title="Show others" onClick={again}>
          <Icon name="dice" scale={1} />
        </Button>
      }
    >
      <ul className="ui-list">
        {shown.map(v => (
          <AccountRow key={v.garden.did} profile={v.profile} garden={v.garden} onChoose={onChoose} />
        ))}
      </ul>
      {shown.length === 0 ? <Hint>Looking over the hedges...</Hint> : null}
    </Section>
  );
}
