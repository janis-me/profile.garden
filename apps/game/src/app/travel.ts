// Moving the player to a place, with the page URL following so it can be shared. Far journeys go over the map
// (map/flight.ts), which calls `arrive` when it is there.
import { type Destination, useFlight } from '../map/flight.ts';
import { plotUrl } from '../settings.ts';
import { groundAt } from '../snapshot/groundHeight.ts';
import type { Game } from './load.ts';

/** Nearer than this (m) the camera glides over the ground. */
const NEAR = 110;
/** Longest wait for the ground at the destination (ms). */
const PATIENCE_MS = 4000;
const POLL_MS = 60;

const sleep = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

/** Puts the player at a place, and waits until the world around it is there. */
export async function arrive(game: Game, to: Destination): Promise<void> {
  const { player, manager } = game;
  const y = await groundAt(game.snapshot, to.x, to.z);
  player.teleport = { x: to.x, y, z: to.z, heading: to.heading ?? player.heading };
  history.replaceState(null, '', plotUrl(location.href, to.did));
  const end = performance.now() + PATIENCE_MS;
  do {
    await sleep(POLL_MS);
  } while (performance.now() < end && (player.teleport || manager.pending > 0));
}

/** Goes to a place from the game. */
export function goTo(game: Game, to: Destination): void {
  if (Math.hypot(to.x - game.player.x, to.z - game.player.z) < NEAR) {
    void arrive(game, to);
  } else {
    useFlight.getState().travel(to);
  }
}
