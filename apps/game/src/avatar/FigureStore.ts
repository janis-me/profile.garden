// Solid figures of characters, by account or by built-in gardener. Figures are made once in a worker
// (figure.worker.ts); those of accounts met long ago are freed.
import {
  type CarriedSheet,
  fetchSprite,
  listSpriteOwners,
  type PdsLocator,
  type SpriteSheet,
} from '@profile-garden/core';
import * as Comlink from 'comlink';
import * as THREE from 'three/webgpu';
import type { FigureData, FigureWorkerApi } from './figure.worker.ts';
import { GARDENERS, gardenerSheet } from './gardeners.ts';
import { type Frame, type SheetLayout, sheetLayout } from './sheet.ts';
import { FIGURE_HEIGHT } from './size.ts';
import type { VoxelMesh } from './voxel.ts';

/** Figures of accounts kept; one takes about 2 MB. */
const KEEP = 24;
const GARDENER_SPEED = 150;

/** A sprite sheet that was asked for before the store existed. */
export interface EarlySheet {
  did: string;
  sheet: Promise<SpriteSheet | null>;
}

export interface Figure {
  /** One geometry per column of the sheet, in drawn pixels; `scale` makes metres of them. */
  steps: readonly THREE.BufferGeometry[];
  layout: SheetLayout;
  scale: number;
  /** From the ground to the top of the head (m). */
  height: number;
  /** URL of the front view, one image pixel per drawn pixel. */
  picture: string;
}

function geometry(m: VoxelMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(m.color, 4, true));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}

function toFigure(data: FigureData, layout: SheetLayout): Figure {
  const scale = FIGURE_HEIGHT / data.frameHeight;
  return {
    steps: data.steps.map(geometry),
    layout,
    scale,
    height: data.height * scale,
    picture: URL.createObjectURL(data.picture),
  };
}

/** Frees the GPU side; a figure still on screen is uploaded again. */
function free(f: Figure | null): void {
  for (const g of f?.steps ?? []) {
    g.dispose();
  }
}

export class FigureStore {
  private readonly locate: PdsLocator;
  private early: EarlySheet | null;
  private readonly worker: Worker;
  private readonly api: Comlink.Remote<FigureWorkerApi>;
  private readonly accounts = new Map<string, Promise<Figure | null>>();
  /** The figures of `accounts` that are made. */
  private readonly made = new Map<string, Figure | null>();
  private readonly gardeners = new Map<string, Promise<Figure | null>>();
  /** Accounts that have a character, once the list has loaded. */
  public owners: ReadonlySet<string> = new Set();

  public constructor(locate: PdsLocator, early: EarlySheet | null = null) {
    this.locate = locate;
    this.early = early;
    this.worker = new Worker(new URL('./figure.worker.ts', import.meta.url), { type: 'module' });
    this.api = Comlink.wrap<FigureWorkerApi>(this.worker);
  }

  /** Loads the list of accounts with a character. */
  public async loadOwners(): Promise<void> {
    this.owners = await listSpriteOwners();
  }

  /** The character of an account if it is there already; undefined while it is not known. */
  public ready(did: string): Figure | null | undefined {
    return this.made.get(did);
  }

  /** The character of an account; null if it has none that can be shown, or it cannot be read now. */
  public account(did: string): Promise<Figure | null> {
    let p = this.accounts.get(did);
    if (p) {
      // refresh its place in the least-recently-used order
      this.accounts.delete(did);
    } else {
      p = this.load(did);
      void p.then(f => this.accounts.has(did) && this.made.set(did, f));
    }
    this.accounts.set(did, p);
    for (const [old, figure] of this.accounts) {
      if (this.accounts.size <= KEEP) {
        break;
      }
      this.accounts.delete(old);
      this.made.delete(old);
      void figure.then(free);
    }
    return p;
  }

  private async load(did: string): Promise<Figure | null> {
    try {
      const early = this.early?.did === did ? this.early.sheet : null;
      this.early = null;
      const sheet = await (early ?? fetchSprite(did, this.locate));
      return (
        sheet && (await this.build(sheet.image, sheetLayout(sheet.columns, sheet.rows, sheet.speed), sheet.carried))
      );
    } catch (e) {
      // not cached, so the next visit tries again
      this.accounts.delete(did);
      console.warn(`character of ${did} not loaded`, e);
      return null;
    }
  }

  /** A built-in character. */
  public gardener(id: string): Promise<Figure | null> {
    let p = this.gardeners.get(id);
    if (!p) {
      const g = GARDENERS.find(x => x.id === id) ?? GARDENERS[0];
      p = g ? this.build(gardenerSheet(g), sheetLayout(3, 4, GARDENER_SPEED)) : Promise.resolve(null);
      this.gardeners.set(id, p);
    }
    return p;
  }

  private async build(
    sheet: Frame | Blob,
    layout: SheetLayout,
    carried: readonly CarriedSheet[] = [],
  ): Promise<Figure | null> {
    const data = await this.api.build(sheet, layout, carried);
    return data && toFigure(data, layout);
  }

  public dispose(): void {
    this.worker.terminate();
    for (const p of [...this.accounts.values(), ...this.gardeners.values()]) {
      void p.then(free);
    }
    this.accounts.clear();
    this.made.clear();
    this.gardeners.clear();
  }
}
