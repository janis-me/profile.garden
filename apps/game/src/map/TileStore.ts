// The drawn tiles of the map: asks the worker for the ones in view, nearest to the middle first, and keeps the ones
// seen last. The worker starts with the first tile.
import type { CustomPlots } from '@profile-garden/worldgen';
import * as Comlink from 'comlink';
import type { Snapshot } from '../snapshot/snapshot.ts';
import { type TileId, tileKey } from './levels.ts';
import type { TileWorkerApi } from './tile.worker.ts';

const KEEP = 600;
/** Requests in the worker at once: more than one, since detailed tiles wait for their file. */
const IN_FLIGHT = 4;
/** A tile that failed is asked for again after this long (ms). */
const RETRY_MS = 5000;

export class TileStore {
  private readonly snapshot: Snapshot;
  private worker: { worker: Worker; api: Comlink.Remote<TileWorkerApi> } | null = null;
  private readonly tiles = new Map<string, ImageBitmap>();
  private readonly busy = new Set<string>();
  private readonly failed = new Map<string, number>();
  /** Tiles drawn before a garden in them changed; they show until the new ones are there. */
  private readonly stale = new Set<string>();
  private custom: CustomPlots = new Map();
  private disposed: boolean = false;

  public constructor(snapshot: Snapshot) {
    this.snapshot = snapshot;
  }

  public get(t: TileId): ImageBitmap | undefined {
    const k = tileKey(t);
    const tile = this.tiles.get(k);
    if (tile) {
      // refresh its place in the least-recently-used order
      this.tiles.delete(k);
      this.tiles.set(k, tile);
    }
    return tile;
  }

  /** Asks for the missing tiles of a view, the most important first. Called every frame. */
  public want(list: readonly TileId[]): void {
    for (const t of list) {
      if (this.busy.size >= IN_FLIGHT) {
        return;
      }
      const k = tileKey(t);
      const missing = !this.tiles.has(k) || this.stale.has(k);
      if (missing && !this.busy.has(k) && performance.now() > (this.failed.get(k) ?? 0)) {
        void this.load(k, t);
      }
    }
  }

  /** Shows the players' own gardens (PlotLayer.ts); `cells` are the ones that changed. */
  public setCustomPlots(plots: CustomPlots, cells: readonly { cx: number; cz: number }[]): void {
    this.custom = plots;
    if (cells.length > 0 && this.worker) {
      void this.worker.api.setCustom(plots);
    }
    // a garden is drawn on the finest level only, and few change at a time: all of them are drawn again
    for (const k of this.tiles.keys()) {
      if (k.startsWith('0/')) {
        this.stale.add(k);
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.worker?.worker.terminate();
    for (const t of this.tiles.values()) {
      t.close();
    }
    this.tiles.clear();
  }

  private async load(k: string, t: TileId): Promise<void> {
    this.busy.add(k);
    this.stale.delete(k);
    try {
      this.worker ??= this.start();
      const tile = await this.worker.api.draw(t);
      if (this.disposed) {
        tile.close();
        return;
      }
      this.tiles.get(k)?.close();
      this.tiles.set(k, tile);
      this.trim();
    } catch (e) {
      this.failed.set(k, performance.now() + RETRY_MS);
      console.warn(`map tile ${k} not drawn`, e);
    } finally {
      this.busy.delete(k);
    }
  }

  private start(): { worker: Worker; api: Comlink.Remote<TileWorkerApi> } {
    const { url, manifest, macro, labels } = this.snapshot;
    const worker = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' });
    const api = Comlink.wrap<TileWorkerApi>(worker);
    // messages arrive in order, so the first tile waits for these
    const towns = labels.groups.filter(g => g.level === 1).map(({ x, z }) => ({ x, z }));
    void api.init(url, manifest.chunks, manifest.seed, macro.slice(0), manifest.landforms, towns, manifest.bounds);
    void api.setCustom(this.custom);
    return { worker, api };
  }

  private trim(): void {
    for (const [k, tile] of this.tiles) {
      if (this.tiles.size <= KEEP) {
        return;
      }
      tile.close();
      this.tiles.delete(k);
    }
  }
}
