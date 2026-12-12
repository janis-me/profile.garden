// Loading in two parts: the world data (snapshot, spawn, signs) needs the network; streaming also needs the asset
// templates, which the canvas makes from the asset components (assets/TemplateBaker.tsx).
import type { TemplateSet } from '@profile-garden/assets';
import { type AtprotoClient, createPublicClient } from '@profile-garden/core';
import { createPlayerState, FLY_HEIGHT, type PlayerState } from '../player/state.ts';
import type { Settings } from '../settings.ts';
import { appViewSource, type ProfileSource, ProfileStore } from '../signs/ProfileStore.ts';
import { SignPool } from '../signs/SignPool.ts';
import { groundAt } from '../snapshot/ground.ts';
import { loadSnapshot, type Snapshot } from '../snapshot/snapshot.ts';
import { resolveSpawn } from '../snapshot/spawn.ts';
import { ChunkManager } from '../world/ChunkManager.ts';
import { createGroundTexture, createPropMaterial, createTerrainMaterial } from '../world/materials.ts';

export interface WorldData {
  snapshot: Snapshot;
  client: AtprotoClient;
  player: PlayerState;
  signs: SignPool;
  /** Shown to the player, for example when the requested account has no plot. */
  note: string | null;
}

export interface Game extends WorldData {
  manager: ChunkManager;
}

const NO_PROFILES: ProfileSource = { fetch: () => Promise.resolve(new Map()) };

export async function loadWorld(settings: Settings, progress: (message: string) => void): Promise<WorldData> {
  progress('loading map');
  const snapshot = await loadSnapshot(settings.snapshotUrl);
  const client = createPublicClient();
  progress(settings.at ? `finding ${settings.at}` : 'finding a place to start');
  const spawn = await resolveSpawn(snapshot, settings.at, client);
  const ground = await groundAt(snapshot, spawn.x, spawn.z);
  const player = createPlayerState(spawn.x, ground + (settings.mode === 'fly' ? FLY_HEIGHT : 0), spawn.z);
  player.heading = spawn.heading ?? 0;
  const signs = new SignPool(new ProfileStore({ source: settings.appview ? appViewSource(client) : NO_PROFILES }));
  return { snapshot, client, player, signs, note: spawn.note };
}

export async function startStreaming(
  world: WorldData,
  settings: Settings,
  templates: TemplateSet,
): Promise<ChunkManager> {
  const manager = new ChunkManager({
    snapshot: world.snapshot,
    templates,
    terrainMaterial: createTerrainMaterial(await createGroundTexture()),
    propMaterial: createPropMaterial(),
    viewDistance: settings.viewDistance,
  });
  await manager.init();
  return manager;
}
