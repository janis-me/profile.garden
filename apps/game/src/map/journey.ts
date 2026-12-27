// Travelling from the open map to something on it: the map closes onto the place (flight.ts).
import type { P2 } from '@profile-garden/core';
import type { Game } from '../app/load.ts';
import { notify, useUi } from '../app/ui.ts';
import { errorText } from '../errorText.ts';
import { startOf } from '../snapshot/spawn.ts';
import { type Destination, type Selection, useFlight } from './flight.ts';
import { toGarden, toPlace, toPoint } from './gardens.ts';

/** Anything on the map, or a bare point of it. */
export type Target = Exclude<Selection, { kind: 'draft' }> | ({ kind: 'point' } & P2);

function destinationOf({ snapshot }: Game, target: Target): Destination | Promise<Destination | null> {
  if (target.kind === 'plot') {
    return toGarden(snapshot, target);
  }
  if (target.kind === 'place') {
    return toPlace(snapshot, target);
  }
  if (target.kind === 'start') {
    // one can stand there as it is: the game begins there
    return { ...startOf(snapshot), did: null };
  }
  const garden = target.kind === 'marker' ? target.garden : null;
  return garden ? toGarden(snapshot, garden) : toPoint(snapshot, target);
}

export async function travelTo(game: Game, target: Target): Promise<void> {
  const { selection, phase } = useFlight.getState();
  if (phase !== 'open') {
    return;
  }
  try {
    const to = await destinationOf(game, target);
    // closed or changed while it loaded
    if (useFlight.getState().phase !== 'open' || useFlight.getState().selection !== selection) {
      return;
    }
    if (to) {
      useFlight.getState().travel(to);
      useUi.getState().closeWindows();
    } else {
      notify('There is only water around here.');
    }
  } catch (e) {
    notify(`Could not find the way: ${errorText(e)}`);
  }
}
