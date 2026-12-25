// Moving the player to an account's plot (search, "My plot"), with the page URL following so it can be shared.
import { plotUrl } from '../settings.ts';
import { groundAt } from '../snapshot/groundHeight.ts';
import { resolveSpawn } from '../snapshot/spawn.ts';
import type { WorldData } from './load.ts';
import { errorText, notify } from './ui.ts';

/** Teleports the player in front of the plot of a handle or DID; a notice says why when that is not possible. */
export async function travel(world: WorldData, query: string): Promise<boolean> {
  try {
    const spawn = await resolveSpawn(world.snapshot, query, world.client);
    if (spawn.note) {
      notify(spawn.note);
      return false;
    }
    const y = await groundAt(world.snapshot, spawn.x, spawn.z);
    world.player.teleport = { x: spawn.x, y, z: spawn.z, heading: spawn.heading ?? world.player.heading };
    history.replaceState(null, '', plotUrl(location.href, query.replace(/^@/, '')));
    return true;
  } catch (e) {
    notify(`Could not go to ${query}: ${errorText(e)}`);
    return false;
  }
}
