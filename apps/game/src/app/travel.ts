// Moving the player to an account's plot (search, "Go to my plot"), with the page URL following so it can be shared.
import { plotUrl } from '../settings.ts';
import { groundAt } from '../snapshot/groundHeight.ts';
import { resolveSpawn } from '../snapshot/spawn.ts';
import type { WorldData } from './load.ts';

/** Teleports the player in front of the plot of a handle or DID. Returns why not, or null when it worked. */
export async function travelTo(world: WorldData, query: string): Promise<string | null> {
  const spawn = await resolveSpawn(world.snapshot, query, world.client);
  if (spawn.note) {
    return spawn.note;
  }
  const y = await groundAt(world.snapshot, spawn.x, spawn.z);
  world.player.teleport = { x: spawn.x, y, z: spawn.z, heading: spawn.heading ?? world.player.heading };
  history.replaceState(null, '', plotUrl(location.href, query.replace(/^@/, '')));
  return null;
}
