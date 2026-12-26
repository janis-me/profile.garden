// The map over the game (M, or from the hub). It is on screen from the start of the camera's climb to the end of its
// way down (flight.ts), and fades by how far the camera is up. Keys: the movement keys move the map, + and - zoom,
// E travels to what is chosen, F opens the profiles of the chosen gardener (SelectionCard.tsx) or, without one, goes back
// to the player, Enter or the menu key opens the menu of a right click.
import { cellAt } from '@profile-garden/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from '../app/load.ts';
import { arrive } from '../app/travel.ts';
import { notify, useUi } from '../app/ui.ts';
import { topWindow } from '../app/windowStack.ts';
import { errorText } from '../errorText.ts';
import { KEYS } from '../player/keys.ts';
import { typing } from '../player/state.ts';
import { usePrefs } from '../settings.ts';
import { Button } from '../ui/Button.tsx';
import { ContextMenu } from '../ui/ContextMenu.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Panel } from '../ui/Panel.tsx';
import { MapControl } from './control.ts';
import { climb, groundRadius, groundScale, mapOpacity, type Selection, topHeight, useFlight } from './flight.ts';
import { gardenAt } from './gardens.ts';
import { travelTo } from './journey.ts';
import { MapCanvas } from './MapCanvas.tsx';
import { MapSide } from './MapSide.tsx';
import { putDraft } from './markerDraft.ts';
import { PlacingBar } from './PlacingBar.tsx';
import { type MapPress, PLOT_SCALE } from './pointer.ts';
import { SelectionCard } from './SelectionCard.tsx';
import { useMapMenu } from './useMapMenu.ts';
import type { View } from './view.ts';

/** Field of view of the game's camera (App.tsx), degrees. */
const FOV = 60;
/** Scales (m per pixel): around the player when the map opens, and to look at a garden or a place of each level. */
const AROUND = 1;
const GARDEN = 0.6;
const PLACE = [20, 6, 1.6] as const;
/** Longest flight back to the player when the map closes, and to the end of a journey (s). */
const BACK_S = 0.7;
const JOURNEY_S = 1.4;
const BUTTON_ZOOM = 1.8;
/** Speed of the movement keys (pixels per second). */
const KEY_SPEED = 900;
const MOVE: Readonly<Record<string, readonly [number, number]>> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

const close = () => useUi.getState().closeWindows();

export function MapOverlay({ game }: { game: Game }) {
  const away = useFlight(s => s.phase === 'away');
  return away ? null : <MapWindow game={game} />;
}

function MapWindow({ game }: { game: Game }) {
  const { player } = game;
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [control] = useState(() => new MapControl(game.snapshot.manifest.bounds, { x: player.x, z: player.z, s: 1 }));
  const phase = useFlight(s => s.phase);
  // a journey from the game shows only the map
  const [journey] = useState(() => useFlight.getState().destination !== null);
  const selection = useFlight(s => s.selection);
  const placing = useFlight(s => s.placing !== null);

  /** The view that shows the ground where the camera at the top of its climb shows it. */
  const cameraView = useCallback((at: { x: number; z: number }): View => {
    const s = groundScale(topHeight(usePrefs.getState().viewDistance), FOV, innerHeight);
    const r = stage.current?.getBoundingClientRect();
    const dx = r ? r.left + r.width / 2 - innerWidth / 2 : 0;
    const dy = r ? r.top + r.height / 2 - innerHeight / 2 : 0;
    return { x: at.x + dx * s, z: at.z + dy * s, s };
  }, []);

  usePhases(game, control, cameraView);
  const menu = useMapMenu(game, control);
  const { follow } = menu;
  const held = useMapKeys(game, control, menu.onKey);
  useEffect(() => void game.marks.refresh(), [game]);

  const frame = useCallback(
    (dt: number) => {
      const now = useFlight.getState().phase;
      follow();
      if (box.current) {
        box.current.style.opacity = String(mapOpacity(climb.t));
      }
      if (now === 'rising' || now === 'falling') {
        control.set(cameraView(player));
      } else if (now === 'open') {
        for (const code of held.current) {
          const [x, y] = MOVE[code] ?? [0, 0];
          control.push(x * KEY_SPEED * dt, y * KEY_SPEED * dt);
        }
      }
    },
    [control, cameraView, player, held, follow],
  );

  const choose = useCallback(
    (s: Selection) => {
      useFlight.getState().select(s);
      const scale = s.kind === 'place' ? PLACE[s.place.level] : GARDEN;
      void control.flyTo({ x: s.x, z: s.z, s: scale });
      // on a phone the list lies over the map
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setListOpen(false);
    },
    [control],
  );
  const [listOpen, setListOpen] = useState(false);
  const toggleList = useCallback(() => setListOpen(v => !v), []);
  const closeList = useCallback(() => setListOpen(false), []);

  const click = useCallback(
    ({ x, z, sign, place }: MapPress) => {
      setListOpen(false);
      const state = useFlight.getState();
      const draft = state.selection?.kind === 'draft' ? state.selection : state.placing;
      if (sign && !draft) {
        choose(sign);
        return;
      }
      if (place && !draft) {
        choose({ kind: 'place', place, x: place.x, z: place.z });
        return;
      }
      if (control.view.s > PLOT_SCALE) {
        // too far away to point at a garden: closer first
        void control.flyTo({ x, z, s: Math.min(AROUND, control.view.s) });
        return;
      }
      const { seed } = game.snapshot.manifest;
      const cell = cellAt(seed, x, z);
      const find = cell ? gardenAt(game.snapshot, cell) : Promise.resolve(null);
      find.then(
        g => (draft ? putDraft(draft, { x, z }, g) : useFlight.getState().select(g)),
        (e: unknown) => notify(`Could not look into this garden: ${errorText(e)}`),
      );
    },
    [game, control, choose],
  );

  const toPlayer = useCallback(() => {
    setListOpen(false);
    void control.flyTo({ x: player.x, z: player.z, s: AROUND });
  }, [control, player]);
  const travel = useCallback(() => void travelToSelection(game), [game]);
  const closer = useCallback(() => control.zoom(BUTTON_ZOOM), [control]);
  const farther = useCallback(() => control.zoom(1 / BUTTON_ZOOM), [control]);

  return (
    <div ref={box} className="map" data-phase={phase} data-journey={journey || undefined} style={{ opacity: 0 }}>
      <Panel title="Map" icon="map" className="map__panel" onClose={close}>
        <div ref={stage} className="map__stage">
          <MapCanvas game={game} control={control} onClick={click} onMenu={menu.onPress} onFrame={frame} />
          <div className="map__tools">
            <Button iconOnly aria-label="Zoom in" title="Zoom in (+)" onClick={closer}>
              <Icon name="plus" />
            </Button>
            <Button iconOnly aria-label="Zoom out" title="Zoom out (-)" onClick={farther}>
              <Icon name="minus" />
            </Button>
            <Button iconOnly aria-label="Where I am" title="Where I am (F)" onClick={toPlayer}>
              <Icon name="target" />
            </Button>
          </div>
          {selection && !journey ? <SelectionCard game={game} selection={selection} onTravel={travel} /> : null}
          {placing ? <PlacingBar /> : null}
          {menu.open ? <ContextMenu label="What to do here" {...menu.open} onClose={menu.close} /> : null}
        </div>
        {journey ? null : (
          <aside className="map__side" data-open={listOpen || undefined} aria-label="Search and explore">
            <MapSide game={game} onChoose={choose} onHome={toPlayer} onPlacing={closeList} />
            <Button className="map__more" pressed={listOpen} onClick={toggleList}>
              <Icon name="book" />
              Explore
            </Button>
          </aside>
        )}
      </Panel>
    </div>
  );
}

async function travelToSelection(game: Game): Promise<void> {
  const { selection } = useFlight.getState();
  if (selection && selection.kind !== 'draft') {
    await travelTo(game, selection);
  }
}

/** What the map does in each phase: look around when it opens, and fly down to the ground before the camera does. */
function usePhases(game: Game, control: MapControl, cameraView: (at: { x: number; z: number }) => View): void {
  const phase = useFlight(s => s.phase);
  const wanted = useUi(s => topWindow(s.windows) === 'map');
  const destination = useFlight(s => s.destination);

  useEffect(() => {
    const { setPhase } = useFlight.getState();
    if (phase === 'open' && (destination || !wanted)) {
      setPhase('landing');
    } else if (phase === 'landing' && wanted && !destination) {
      setPhase('open');
    }
  }, [phase, wanted, destination]);

  useEffect(() => {
    game.manager.hurried = phase === 'landing' || phase === 'falling';
    return () => {
      game.manager.hurried = false;
    };
  }, [game, phase]);

  useEffect(() => {
    const { player } = game;
    if (phase === 'open') {
      void control.flyTo({ x: player.x, z: player.z, s: AROUND });
      return;
    }
    if (phase !== 'landing') {
      return;
    }
    let current = true;
    const land = async () => {
      const { destination: to, arrived, setPhase, select } = useFlight.getState();
      if (to) {
        // the world is needed as far as the camera sees it from the top; the rest comes in while it goes down
        const height = topHeight(usePrefs.getState().viewDistance);
        const radius = groundRadius(height, FOV, { w: innerWidth, h: innerHeight });
        try {
          await Promise.all([
            arrive(game, to, radius),
            control.flyTo(cameraView(to), { free: true, within: JOURNEY_S }),
          ]);
        } catch (e) {
          notify(`Could not go there: ${errorText(e)}`);
          await control.flyTo(cameraView(player), { free: true });
        }
        arrived();
        select(null);
      } else {
        await control.flyTo(cameraView(player), { free: true, within: BACK_S });
      }
      if (current) {
        setPhase('falling');
      }
    };
    void land();
    return () => {
      current = false;
    };
  }, [phase, game, control, cameraView]);
}

/** The keys of the map; returns the movement keys that are down. */
function useMapKeys(game: Game, control: MapControl, openMenu: () => void): { current: Set<string> } {
  const held = useRef(new Set<string>());
  useEffect(() => {
    const keys = held.current;
    const actions: Readonly<Record<string, () => void>> = {
      [KEYS.primary]: () => void travelToSelection(game),
      [KEYS.secondary]: () => void control.flyTo({ x: game.player.x, z: game.player.z, s: AROUND }),
      Equal: () => control.zoom(BUTTON_ZOOM),
      NumpadAdd: () => control.zoom(BUTTON_ZOOM),
      Minus: () => control.zoom(1 / BUTTON_ZOOM),
      NumpadSubtract: () => control.zoom(1 / BUTTON_ZOOM),
      ContextMenu: openMenu,
    };
    const down = (e: KeyboardEvent) => {
      if (typing() || e.ctrlKey || e.metaKey || e.altKey || useFlight.getState().phase !== 'open') {
        return;
      }
      const focused = document.activeElement;
      const list = focused?.closest('.map__side');
      if ((e.code === 'Enter' && focused === document.body) || (e.code === 'F10' && e.shiftKey)) {
        e.preventDefault();
        openMenu();
      } else if (MOVE[e.code] && !(list && e.code.startsWith('Arrow'))) {
        e.preventDefault();
        keys.add(e.code);
      } else if (!e.repeat) {
        actions[e.code]?.();
      }
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const lost = () => keys.clear();
    // Esc and B leave the placing of a marker before they close the map; Esc also from the field of its name
    const leave = (e: KeyboardEvent) => {
      const { placing, selection, select } = useFlight.getState();
      const back = e.code === 'Escape' || (e.code === KEYS.back && !typing());
      const inSearch = document.activeElement?.closest('.map__side') && typing();
      if (back && !inSearch && (placing || selection?.kind === 'draft')) {
        e.stopPropagation();
        select(null);
      }
    };
    window.addEventListener('keydown', leave, { capture: true });
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', lost);
    return () => {
      window.removeEventListener('keydown', leave, { capture: true });
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', lost);
      keys.clear();
    };
  }, [game, control, openMenu]);
  return held;
}
