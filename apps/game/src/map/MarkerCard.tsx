// A marker of the player, chosen on the map.
import { useCallback, useMemo } from 'react';
import type { Game } from '../app/load.ts';
import { KEYS } from '../player/keys.ts';
import { useStore } from '../plot/store.ts';
import { Button } from '../ui/Button.tsx';
import { Kbd } from '../ui/Panel.tsx';
import { useCardKeys } from './cardKeys.ts';
import { distanceTo } from './distance.ts';
import type { Selection } from './flight.ts';
import { MapCard } from './MapCard.tsx';
import { MarkerSign } from './MarkerSign.tsx';
import { editMarker } from './markerDraft.ts';
import { lookOf, markerName } from './markerLook.ts';
import { nearestPlace } from './places.ts';

export function MarkerCard({
  game,
  selection,
  onTravel,
}: {
  game: Game;
  selection: Extract<Selection, { kind: 'marker' }>;
  onTravel: () => void;
}) {
  const { marks, places, player } = game;
  const { rkey, x, z } = selection;
  const marker = useStore(marks.store, s => s.markers.find(m => m.rkey === rkey));
  const edit = useCallback(() => editMarker(marks, rkey), [marks, rkey]);
  useCardKeys(useMemo(() => ({ [KEYS.secondary]: edit }), [edit]));
  // removed, here or in another tab
  if (!marker) {
    return null;
  }
  const name = markerName(marker.record);
  const near = nearestPlace(places, 2, x, z) ?? nearestPlace(places, 1, x, z);
  const moved = marker.spot.state === 'found' && marker.spot.moved;
  return (
    <MapCard
      label={name}
      picture={<MarkerSign look={lookOf(marker.record)} scale={3} />}
      onTravel={onTravel}
      actions={
        <Button onClick={edit}>
          <Kbd>F</Kbd>
          Change
        </Button>
      }
    >
      <strong className="map-card__title">{name}</strong>
      <span className="map-card__detail">
        {near ? `near ${near.name}` : 'out in the open'}, {distanceTo(player, selection)}
      </span>
      {moved ? <p className="map-card__about">The map is a new one. This is about where your marker was.</p> : null}
    </MapCard>
  );
}
