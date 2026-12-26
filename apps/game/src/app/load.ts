// Loading in two parts: the world data (snapshot, spawn, profiles) needs the network; streaming also needs the asset
// templates, which the canvas makes from the asset components (assets/TemplateBaker.tsx).
import type { TemplateSet } from '@profile-garden/assets';
import {
  type AtprotoClient,
  createPdsLocator,
  createPublicClient,
  fetchSprite,
  type PdsLocator,
} from '@profile-garden/core';
import { spawnOf } from '@profile-garden/worldgen';
import { Characters } from '../avatar/Characters.ts';
import { type EarlySheet, FigureStore } from '../avatar/FigureStore.ts';
import { createSeabedMaterial } from '../look/water.ts';
import { Marks } from '../map/marks.ts';
import { type Place, placesOf } from '../map/places.ts';
import { TileStore } from '../map/TileStore.ts';
import { createPlayerState, type PlayerState } from '../player/state.ts';
import { clearings } from '../playground/layout.ts';
import { rememberedAccount } from '../plot/auth.ts';
import { PlotEditor } from '../plot/editor.ts';
import { ItemGeometries } from '../plot/itemMesh.ts';
import { PlotLayer } from '../plot/PlotLayer.ts';
import { loadPublishedPlots } from '../plot/published.ts';
import { OptOuts } from '../profiles/OptOuts.ts';
import { ProfileFeed } from '../profiles/ProfileFeed.ts';
import { appViewSource, type ProfileSource, ProfileStore } from '../profiles/ProfileStore.ts';
import { Media } from '../screens/Media.ts';
import { type UrlOptions, usePrefs } from '../settings.ts';
import { groundAt } from '../snapshot/groundHeight.ts';
import { loadSnapshot, type Snapshot } from '../snapshot/snapshot.ts';
import { resolveSpawn } from '../snapshot/spawn.ts';
import { ChunkManager } from '../world/ChunkManager.ts';
import { GroundControl } from '../world/ground/control.ts';
import { GroundCover } from '../world/ground/cover.ts';
import { createTerrainMaterial, loadGroundTextures } from '../world/ground/material.ts';
import { RINGS } from '../world/lod.ts';
import { createPondMaterial, createPropMaterial } from '../world/materials.ts';

/**
 * Grass around the player (high quality only): a 112 m patch, 14 blades per square metre (about 176k blades). Its half
 * side must stay below one chunk (72 m), so the patch stays inside the near-ground textures of the 3 x 3 chunks.
 */
const GRASS = { patch: 112, density: 14 };

/** The game starts without the player's own character if it takes longer than this (ms); it comes in when it is there. */
const OWN_CHARACTER_MS = 8000;

export interface WorldData {
  snapshot: Snapshot;
  client: AtprotoClient;
  player: PlayerState;
  /** Finds the server that holds an account's records. */
  locate: PdsLocator;
  /** The sprite sheet of the player's own character, on its way since the start. Null when it is not wanted. */
  ownSheet: EarlySheet | null;
  /** Who does not want to be shown. */
  optOuts: OptOuts;
  /** Profiles of the plots around the player. */
  profiles: ProfileFeed;
  /** Shown to the player, for example when the requested account has no plot. */
  note: string | null;
}

export interface Streaming {
  manager: ChunkManager;
  /** Grass and other ground cover near the player; drawn at high quality only. */
  cover: GroundCover;
  /** The drawn tiles of the map. */
  tiles: TileStore;
  /** Regions, towns and neighbourhoods with their names. */
  places: readonly Place[];
  /** Customized plots shown in the chunks and on the map. */
  plots: PlotLayer;
  editor: PlotEditor;
  /** What the signed-in player likes and marked on the map. */
  marks: Marks;
  /** Single decorations for the editor (ghost, outlines, previews). */
  items: ItemGeometries;
  /** What screens show. */
  media: Media;
  /** What characters look like, by account. */
  figures: FigureStore;
  /** Who is walking around near the player. */
  characters: Characters;
  /** Frees the workers and everything the streaming put on the GPU. */
  dispose(): void;
}

export interface Game extends WorldData, Streaming {}

const NO_PROFILES: ProfileSource = { fetch: () => Promise.resolve(new Map()) };

export async function loadWorld(options: UrlOptions, progress: (message: string) => void): Promise<WorldData> {
  const locate = createPdsLocator();
  // asked for before everything else, so that a player who is signed in starts as their own character
  const me = options.appview && usePrefs.getState().character === null ? rememberedAccount() : null;
  const ownSheet = me === null ? null : { did: me, sheet: fetchSprite(me, locate) };
  // a failure shows where it is used (FigureStore.ts)
  ownSheet?.sheet.catch(() => undefined);
  const optOuts = options.appview ? OptOuts.live(locate) : OptOuts.none(locate);
  progress('Loading the map');
  const snapshot = await loadSnapshot(options.snapshotUrl);
  const client = createPublicClient();
  progress(options.plot ? `Finding ${options.plot}` : 'Finding a place to start');
  const spawn = await resolveSpawn(snapshot, options.plot, client, did => optOuts.hides(did));
  const ground = await groundAt(snapshot, spawn.x, spawn.z);
  const player = createPlayerState(spawn.x, ground, spawn.z);
  player.heading = spawn.heading ?? 0;
  const profiles = new ProfileFeed(
    new ProfileStore({ source: options.appview ? appViewSource(client, optOuts) : NO_PROFILES }),
  );
  return { snapshot, client, locate, ownSheet, player, optOuts, profiles, note: spawn.note };
}

export async function startStreaming(
  world: WorldData,
  options: UrlOptions,
  templates: TemplateSet,
): Promise<Streaming> {
  const { locate, ownSheet } = world;
  const figures = new FigureStore(locate, ownSheet);
  const own = ownSheet && figures.account(ownSheet.did);
  const textures = await loadGroundTextures();
  // the manager owns the control atlas and both materials; the ground textures are shared with the grass
  const ground = new GroundControl();
  const manager = new ChunkManager({
    snapshot: world.snapshot,
    templates,
    ground,
    terrainMaterial: createTerrainMaterial(textures, ground.texture),
    seabedMaterial: createSeabedMaterial(),
    propMaterial: createPropMaterial(),
    waterMaterial: createPondMaterial(),
    viewDistance: usePrefs.getState().viewDistance,
    rings: RINGS[usePrefs.getState().quality],
  });
  const tiles = new TileStore(world.snapshot);
  const places = placesOf(world.snapshot.labels);
  const plots = new PlotLayer([manager, tiles]);
  const published = new AbortController();
  const items = new ItemGeometries(templates);
  let cover: GroundCover | null = null;
  let marks: Marks | null = null;
  const dispose = () => {
    published.abort();
    items.dispose();
    figures.dispose();
    plots.dispose();
    tiles.dispose();
    manager.dispose();
    marks?.dispose();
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
  const green = spawnOf(world.snapshot.manifest.landforms);
  // made at any quality, so switching to high in the settings needs no reload
  const grass = new GroundCover(textures, GRASS, green ? clearings(green) : []);
  cover = grass;
  const editor = new PlotEditor({
    snapshot: world.snapshot,
    player: world.player,
    layer: plots,
    locate,
    optOuts: world.optOuts,
  });
  const ownMarks = new Marks({ snapshot: world.snapshot, editor, locate, optOuts: world.optOuts });
  marks = ownMarks;
  const signedIn = editor.init();
  if (own) {
    await Promise.race([Promise.all([own, signedIn]), new Promise(done => setTimeout(done, OWN_CHARACTER_MS))]);
  }
  const streaming: Streaming = {
    manager,
    cover: grass,
    tiles,
    places,
    plots,
    editor,
    marks: ownMarks,
    items,
    media: new Media(world),
    figures,
    characters: new Characters(),
    dispose,
  };
  if (import.meta.env.DEV) {
    // lets browser automation drive the game without a real sign-in, like __capture in App.tsx
    (window as { __game?: Game }).__game = { ...world, ...streaming };
  }
  if (options.appview) {
    figures.loadOwners().catch((e: unknown) => console.warn('list of characters not loaded', e));
    loadPublishedPlots(world.snapshot, plots, locate, world.optOuts, published.signal).catch((e: unknown) =>
      console.warn('published plots not loaded', e),
    );
  }
  return streaming;
}
