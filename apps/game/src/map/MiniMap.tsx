// The small map beside the hub: where the player is. A click opens the big one.
import { useCallback, useState } from 'react';
import type { Game } from '../app/load.ts';
import { useUi } from '../app/ui.ts';
import { WINDOW_KEYS } from '../app/windowKeys.ts';
import { Button } from '../ui/Button.tsx';
import { Kbd, Panel } from '../ui/Panel.tsx';
import { MapControl } from './control.ts';
import { MapCanvas } from './MapCanvas.tsx';
import { gardens, nearestPlace } from './places.ts';
import { Tags } from './Tags.tsx';

/** Metres per pixel. */
const SCALE = 1;

const open = () => useUi.getState().selectWindow('map');

export function MiniMap({ game }: { game: Game }) {
  const { player, places } = game;
  const [control] = useState(
    () => new MapControl(game.snapshot.manifest.bounds, { x: player.x, z: player.z, s: SCALE }),
  );
  const click = useCallback(() => open(), []);
  const near = nearestPlace(places, 2, player.x, player.z) ?? nearestPlace(places, 1, player.x, player.z);
  const town = nearestPlace(places, 1, player.x, player.z);
  return (
    <Panel title={near?.name ?? 'You are here'} icon="map" className="mini-map">
      <button type="button" className="mini-map__view" aria-label="Open the map" onClick={click}>
        <MapCanvas game={game} control={control} />
      </button>
      <Tags tags={near?.keywords ?? []} />
      <div className="ui-row" data-align="between">
        <span>{town && town.name !== near?.name ? `in ${town.name}` : gardens(near?.size ?? 0)}</span>
        <Button variant="primary" onClick={click}>
          <Kbd>{WINDOW_KEYS.map?.label}</Kbd>
          Open the map
        </Button>
      </div>
    </Panel>
  );
}
