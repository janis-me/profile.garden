// Loading in two parts: the world data (snapshot, spawn, profiles) needs the network; streaming also needs the asset
// templates, which the canvas makes from the asset components (assets/TemplateBaker.tsx).
import type { TemplateSet } from '@profile-garden/assets';
import { type AtprotoClient, createPdsLocator, createPublicClient } from '@profile-garden/core';
import { FigureStore } from '../avatar/FigureStore.ts';
import { createPlayerState, type PlayerState } from '../player/state.ts';
import { PlotEditor } from '../plot/editor.ts';
import { ItemGeometries } from '../plot/itemMesh.ts';
import { PlotLayer } from '../plot/PlotLayer.ts';
import { loadPublishedPlots } from '../plot/published.ts';
import { ProfileFeed } from '../profiles/ProfileFeed.ts';
import { appViewSource, type ProfileSource, ProfileStore } from '../profiles/ProfileStore.ts';
import { type UrlOptions, usePrefs } from '../settings.ts';
import { groundAt } from '../snapshot/groundHeight.ts';
import { loadSnapshot, type Snapshot } from '../snapshot/snapshot.ts';
import { resolveSpawn } from '../snapshot/spawn.ts';
import { ChunkManager } from '../world/ChunkManager.ts';
import { GroundControl } from '../world/ground/control.ts';
import { GroundCover } from '../world/ground/cover.ts';
import { createTerrainMaterial, loadGroundTextures } from '../world/ground/material.ts';
import { createPropMaterial } from '../world/materials.ts';

/**
 * Grass around the player (high quality only): a 112 m patch, 14 blades per square metre (about 176k blades). Its half
 * side must stay below one chunk (72 m), so the patch stays inside the near-ground textures of the 3 x 3 chunks.
 */
const GRASS = { patch: 112, density: 14 };

export interface WorldData {
  snapshot: Snapshot;
  client: AtprotoClient;
  player: PlayerState;
  /** Profiles of the plots around the player. */
  profiles: ProfileFeed;
  /** Shown to the player, for example when the requested account has no plot. */
  note: string | null;
}

export interface Streaming {
  manager: ChunkManager;
  /** Grass and other ground cover near the player; drawn at high quality only. */
  cover: GroundCover;
  /** Customized plots shown in the chunks. */
  plots: PlotLayer;
  editor: PlotEditor;
  /** Single decorations for the editor (ghost, outlines, previews). */
  items: ItemGeometries;
  /** Characters of players and plot owners. */
  figures: FigureStore;
  /** Frees the workers and everything the streaming put on the GPU. */
  dispose(): void;
}

export interface Game extends WorldData, Streaming {}

const NO_PROFILES: ProfileSource = { fetch: () => Promise.resolve(new Map()) };

export async function loadWorld(options: UrlOptions, progress: (message: string) => void): Promise<WorldData> {
  progress('Loading the map');
  const snapshot = await loadSnapshot(options.snapshotUrl);
  const client = createPublicClient();
  progress(options.plot ? `Finding ${options.plot}` : 'Finding a place to start');
  const spawn = await resolveSpawn(snapshot, options.plot, client);
  const ground = await groundAt(snapshot, spawn.x, spawn.z);
  const player = createPlayerState(spawn.x, ground, spawn.z);
  player.heading = spawn.heading ?? 0;
  const profiles = new ProfileFeed(new ProfileStore({ source: options.appview ? appViewSource(client) : NO_PROFILES }));
  return { snapshot, client, player, profiles, note: spawn.note };
}

export async function startStreaming(
  world: WorldData,
  options: UrlOptions,
  templates: TemplateSet,
): Promise<Streaming> {
  const textures = await loadGroundTextures();
  // the manager owns the control atlas and both materials; the ground textures are shared with the grass
  const ground = new GroundControl();
  const manager = new ChunkManager({
    snapshot: world.snapshot,
    templates,
    ground,
    terrainMaterial: createTerrainMaterial(textures, ground.texture),
    propMaterial: createPropMaterial(),
    viewDistance: usePrefs.getState().viewDistance,
  });
  const plots = new PlotLayer(manager);
  const published = new AbortController();
  const items = new ItemGeometries(templates);
  const locate = createPdsLocator();
  const figures = new FigureStore(locate);
  let cover: GroundCover | null = null;
  const dispose = () => {
    published.abort();
    items.dispose();
    figures.dispose();
    plots.dispose();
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
  // made at any quality, so switching to high in the settings needs no reload
  const grass = new GroundCover(textures, GRASS);
  cover = grass;
  const editor = new PlotEditor({ snapshot: world.snapshot, player: world.player, layer: plots, locate });
  void editor.init();
  if (import.meta.env.DEV) {
    // lets browser automation drive the game without a real sign-in, like __capture in App.tsx
    (window as { __game?: Game }).__game = { ...world, manager, cover: grass, plots, editor, items, figures, dispose };
  }
  if (options.appview) {
    figures.loadOwners().catch((e: unknown) => console.warn('list of characters not loaded', e));
    loadPublishedPlots(world.snapshot, plots, locate, published.signal).catch((e: unknown) =>
      console.warn('published plots not loaded', e),
    );
  }
  return { manager, cover: grass, plots, editor, items, figures, dispose };
}
