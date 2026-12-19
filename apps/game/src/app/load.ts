// Loading in two parts: the world data (snapshot, spawn, signs) needs the network; streaming also needs the asset
// templates, which the canvas makes from the asset components (assets/TemplateBaker.tsx).
import type { TemplateSet } from '@profile-garden/assets';
import { type AtprotoClient, createPublicClient } from '@profile-garden/core';
import { createPlayerState, FLY_HEIGHT, type PlayerState } from '../player/state.ts';
import type { Settings } from '../settings.ts';
import { appViewSource, type ProfileSource, ProfileStore } from '../signs/ProfileStore.ts';
import { SignPool } from '../signs/SignPool.ts';
import { groundAt } from '../snapshot/groundHeight.ts';
import { loadSnapshot, type Snapshot } from '../snapshot/snapshot.ts';
import { resolveSpawn } from '../snapshot/spawn.ts';
import { ChunkManager } from '../world/ChunkManager.ts';
import { GroundControl } from '../world/ground/control.ts';
import { GroundCover } from '../world/ground/cover.ts';
import { createTerrainMaterial, loadGroundTextures } from '../world/ground/material.ts';
import { createPropMaterial } from '../world/materials.ts';

/**
 * Grass around the player at high quality: a 112 m patch, 14 blades per square metre (about 176k blades). Its half
 * side must stay below one chunk (72 m), so the patch stays inside the near-ground textures of the 3 x 3 chunks.
 */
const GRASS = { patch: 112, density: 14 };

export interface WorldData {
  snapshot: Snapshot;
  client: AtprotoClient;
  player: PlayerState;
  signs: SignPool;
  /** Shown to the player, for example when the requested account has no plot. */
  note: string | null;
}

export interface Streaming {
  manager: ChunkManager;
  /** Grass and other ground cover near the player; null at low quality. */
  cover: GroundCover | null;
  /** Frees the workers and everything the streaming put on the GPU. */
  dispose(): void;
}

export interface Game extends WorldData, Streaming {}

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

export async function startStreaming(world: WorldData, settings: Settings, templates: TemplateSet): Promise<Streaming> {
  const textures = await loadGroundTextures();
  // the manager owns the control atlas and both materials; the ground textures are shared with the grass
  const ground = new GroundControl();
  const manager = new ChunkManager({
    snapshot: world.snapshot,
    templates,
    ground,
    terrainMaterial: createTerrainMaterial(textures, ground.texture),
    propMaterial: createPropMaterial(),
    viewDistance: settings.viewDistance,
  });
  let cover: GroundCover | null = null;
  const dispose = () => {
    manager.dispose();
    cover?.dispose();
    textures.color.dispose();
    textures.data.dispose();
  };
  try {
    await manager.init();
  } catch (e) {
    dispose();
    throw e;
  }
  cover = settings.quality === 'high' ? new GroundCover(textures, GRASS) : null;
  return { manager, cover, dispose };
}
