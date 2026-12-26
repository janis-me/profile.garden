// Streams render chunks around a focus point, outside React: a pool of workers builds them (nearest first), and the
// main thread integrates a few finished chunks per frame. Every chunk is one terrain mesh plus one merged prop mesh
// (and a small one of water where it has ponds or basins), and its ground control map in a slot of the shared control
// atlas. Far away, one such mesh is a far tile of many chunks (lod.ts says what is wanted where).
import {
  FAR_TILE,
  LODS,
  type Lod,
  lodSize,
  type PlotAnchor,
  type TemplateSet,
  terrainIndex,
} from '@profile-garden/assets';
import { AXIS_X, AXIS_Z, CELL, cellStart, type P2, RENDER_CHUNK, toWorld, WATER_LEVEL } from '@profile-garden/core';
import type { CustomPlots } from '@profile-garden/worldgen';
import * as Comlink from 'comlink';
import * as THREE from 'three/webgpu';
import { DEEP } from '../look/water.ts';
import type { Snapshot } from '../snapshot/snapshot.ts';
import type { BuildResult, ChunkWorkerApi } from './chunk.worker.ts';
import type { ControlSlot, GroundControl } from './ground/control.ts';
import type { TerrainUserData } from './ground/material.ts';
import { chunkKey, chunksOfTile, type Piece, pieceKey, piecesAround, RINGS, type Rings, tileOfChunk } from './lod.ts';

export interface ChunkManagerOptions {
  snapshot: Snapshot;
  /** Asset templates from the asset components (assets/TemplateBaker.tsx). */
  templates: TemplateSet;
  /** The control atlas the terrain material reads. */
  ground: GroundControl;
  terrainMaterial: THREE.Material;
  /** For chunks that lie deep below the water as a whole; much cheaper. */
  seabedMaterial: THREE.Material;
  propMaterial: THREE.Material;
  /** The surface of ponds and basins, the same as that of the sea. */
  waterMaterial: THREE.Material;
  /** Meters from the focus to the farthest chunk. */
  viewDistance: number;
  /** How far the detailed chunks reach. */
  rings?: Rings;
  /** Finished chunks integrated per frame; bounds the main-thread cost of streaming. */
  uploadBudget?: number;
  workers?: number;
}

interface Loaded {
  cx: number;
  cz: number;
  lod: Lod;
  /** The custom-plot generation it was built under. */
  generation: number;
  terrain: THREE.Mesh;
  slot: ControlSlot;
  props: THREE.Mesh | null;
  water: THREE.Mesh | null;
  anchors: PlotAnchor[];
  heightfield: Float32Array | null;
  solids: Float32Array;
  /** LOD 0 only: the grid's control texels and tint (4 bytes per vertex each), for ground cover. */
  ground: { control: Uint8Array; tint: Uint8Array } | null;
}

/** What ground cover needs from a chunk at full detail. */
export interface NearChunk {
  /** Rapier order (z + x * n), n = LODS[0] + 1. */
  heightfield: Float32Array;
  /** Row major (z rows, x columns), 4 bytes per texel. */
  control: Uint8Array;
  tint: Uint8Array;
}

/** A finished build and the custom-plot generation it was dispatched under. */
interface Ready {
  res: BuildResult;
  generation: number;
}

const JOBS_PER_WORKER = 2;
/** Main-thread time (ms) per frame for finished chunks while the manager is in a hurry. */
const HURRY_MS = 8;

export class ChunkManager {
  public readonly group = new THREE.Group();
  private readonly workers: { api: Comlink.Remote<ChunkWorkerApi>; worker: Worker; busy: number }[] = [];
  private readonly ready: Ready[] = [];
  private readonly loaded = new Map<string, Loaded>();
  private readonly wanted = new Map<string, Piece>();
  /** The same, the nearest first, and how many of them from the start are known to be there. */
  private pieces: readonly Piece[] = [];
  private there = 0;
  /** Loaded, no longer wanted, and shown until the chunks or the far tile in their place have arrived. */
  private readonly leaving = new Set<string>();
  private readonly inFlight = new Map<string, Lod>();
  private readonly indices: THREE.BufferAttribute[];
  private readonly options: Required<ChunkManagerOptions>;
  private queue: Piece[] = [];
  private centre = { cx: Number.NaN, cz: Number.NaN };
  private disposed: boolean = false;
  /** Counts setCustomPlots calls. A chunk built under an older generation than its `staleBefore` entry is shown until
   * its rebuild arrives. */
  private generation = 0;
  private readonly staleBefore = new Map<string, number>();
  /** Changes whenever a chunk at LOD 0 arrives or leaves, so ground cover knows when to refresh. */
  public nearVersion = 0;
  /**
   * Set on a journey, while the map covers the world: finished chunks come in as fast as they are built instead of a
   * few per frame, because nobody sees a slow frame of the world then.
   */
  public hurried: boolean = false;

  public constructor(options: ChunkManagerOptions) {
    this.options = {
      rings: RINGS.high,
      uploadBudget: 2,
      workers: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)),
      ...options,
    };
    this.indices = LODS.map(segs => new THREE.BufferAttribute(terrainIndex(segs), 1));
  }

  public async init(): Promise<void> {
    const { snapshot } = this.options;
    await Promise.all(
      Array.from({ length: this.options.workers }, async () => {
        const worker = new Worker(new URL('./chunk.worker.ts', import.meta.url), { type: 'module' });
        const api = Comlink.wrap<ChunkWorkerApi>(worker);
        // listed before init resolves, so dispose() also stops a worker whose init failed
        this.workers.push({ api, worker, busy: 0 });
        await api.init(
          snapshot.url,
          snapshot.manifest.chunks,
          snapshot.manifest.seed,
          snapshot.macro.slice(0),
          snapshot.manifest.landforms,
          this.options.templates,
        );
      }),
    );
  }

  public dispose(): void {
    this.disposed = true;
    for (const w of this.workers) {
      w.api[Comlink.releaseProxy]();
      w.worker.terminate();
    }
    for (const [k, l] of this.loaded) {
      this.unload(k, l);
    }
    this.options.ground.dispose();
    this.options.terrainMaterial.dispose();
    this.options.seabedMaterial.dispose();
    this.options.propMaterial.dispose();
    this.options.waterMaterial.dispose();
  }

  /** Chunks still to build or integrate. */
  public get pending(): number {
    return this.queue.length + this.inFlight.size + this.ready.length;
  }

  /** Whether every piece within `radius` of the focus is there in its final detail, and (x, z) is where the focus is. */
  public isBuilt(x: number, z: number, radius: number): boolean {
    if (this.centre.cx !== Math.floor(x / RENDER_CHUNK) || this.centre.cz !== Math.floor(z / RENDER_CHUNK)) {
      return false;
    }
    return this.pieces.every(p => p.d2 > radius * radius || this.loaded.get(p.key)?.lod === p.lod);
  }

  /** How far from the focus the world is there without a gap (m); infinite when all of it is. */
  public get builtRadius(): number {
    while (this.there < this.pieces.length && this.loaded.has(this.pieces[this.there].key)) {
      this.there++;
    }
    const missing = this.pieces[this.there];
    if (missing) {
      return Math.sqrt(missing.d2);
    }
    return this.pieces.length > 0 ? Number.POSITIVE_INFINITY : 0;
  }

  public get loadedCount(): number {
    return this.loaded.size;
  }

  /** Heightfield of a chunk loaded at LOD 0, or null. */
  public heightfield(cx: number, cz: number): Float32Array | null {
    return this.loaded.get(chunkKey(cx, cz))?.heightfield ?? null;
  }

  /** Heights, control texels and tint of a chunk loaded at LOD 0, or null. */
  public nearChunk(cx: number, cz: number): NearChunk | null {
    const l = this.loaded.get(chunkKey(cx, cz));
    return l?.heightfield && l.ground ? { heightfield: l.heightfield, ...l.ground } : null;
  }

  /** Trunk and boulder shapes of a chunk loaded at LOD 0, or null. */
  public solids(cx: number, cz: number): Float32Array | null {
    const l = this.loaded.get(chunkKey(cx, cz));
    return l?.lod === 0 ? l.solids : null;
  }

  /** Triangles of the ponds and basins of a loaded chunk, or null. */
  public water(cx: number, cz: number): Float32Array | null {
    const position = this.loaded.get(chunkKey(cx, cz))?.water?.geometry.getAttribute('position');
    return (position?.array as Float32Array | undefined) ?? null;
  }

  /** The plot anchors of the chunks within `radius` of (x, z) (whole chunks, so some lie a little farther). */
  public anchorsNear(x: number, z: number, radius: number): PlotAnchor[] {
    const out: PlotAnchor[] = [];
    const r = Math.ceil(radius / RENDER_CHUNK);
    const cx = Math.floor(x / RENDER_CHUNK);
    const cz = Math.floor(z / RENDER_CHUNK);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const l = this.loaded.get(chunkKey(cx + dx, cz + dz));
        if (l) {
          out.push(...l.anchors);
        }
      }
    }
    return out;
  }

  /** Changes how far chunks stream; the next update loads or drops chunks to match. */
  public setViewDistance(meters: number): void {
    if (meters !== this.options.viewDistance) {
      this.options.viewDistance = meters;
      this.centre = { cx: Number.NaN, cz: Number.NaN };
    }
  }

  /** Changes how far the detailed chunks reach; the next update rebuilds the ones that change. */
  public setRings(rings: Rings): void {
    if (rings !== this.options.rings) {
      this.options.rings = rings;
      this.centre = { cx: Number.NaN, cz: Number.NaN };
    }
  }

  /**
   * Hands the customized plots to the workers and rebuilds the loaded chunks that touch the given cells, at their
   * current detail. The old chunk stays until its replacement arrives.
   */
  public setCustomPlots(plots: CustomPlots, cells: readonly { cx: number; cz: number }[]): void {
    this.generation++;
    // Comlink posts the call now; each worker handles it before any build dispatched after this line
    for (const w of this.workers) {
      void w.api.setCustom(plots);
    }
    const seed = this.options.snapshot.manifest.seed;
    const keys = new Set<string>();
    for (const cell of cells) {
      for (const [cx, cz] of chunksOfCell(seed, cell.cx, cell.cz)) {
        keys.add(chunkKey(cx, cz));
        keys.add(tileOfChunk(cx, cz));
      }
    }
    for (const k of keys) {
      this.staleBefore.set(k, this.generation);
      const piece = this.wanted.get(k);
      if (!piece || !(this.loaded.has(k) || this.inFlight.has(k))) {
        // not loaded yet: the normal queue builds it with the new plots
        continue;
      }
      if (this.inFlight.get(k) === piece.lod) {
        // the build on its way is older than the new plots; integrate() queues it again when it arrives
        continue;
      }
      this.queue = this.queue.filter(j => j.key !== k);
      this.queue.unshift(piece);
    }
  }

  /** Call once per frame with the point the world should be built around; the renderer uploads control maps. */
  public update(x: number, z: number, renderer: THREE.WebGPURenderer): void {
    const cx = Math.floor(x / RENDER_CHUNK);
    const cz = Math.floor(z / RENDER_CHUNK);
    if (cx !== this.centre.cx || cz !== this.centre.cz) {
      this.retarget(cx, cz, x, z);
    }
    this.dispatch();
    this.integrate(renderer);
  }

  private retarget(cx: number, cz: number, x: number, z: number): void {
    this.centre = { cx, cz };
    const pieces = piecesAround(x, z, this.options.viewDistance, this.options.rings);
    this.pieces = pieces;
    this.there = 0;
    this.wanted.clear();
    for (const p of pieces) {
      this.wanted.set(p.key, p);
    }
    this.queue = pieces.filter(({ key, lod }) => !this.fresh(key, lod) && this.inFlight.get(key) !== lod);
    this.leaving.clear();
    for (const k of this.loaded.keys()) {
      if (!this.wanted.has(k)) {
        this.leaving.add(k);
      }
    }
    this.unloadReplaced();
  }

  /** Drops what is no longer wanted, except where the ground would be missing until its replacement arrives. */
  private unloadReplaced(): void {
    const missing = (k: string) => this.wanted.has(k) && !this.loaded.has(k);
    for (const k of this.leaving) {
      const l = this.loaded.get(k);
      if (!l) {
        this.leaving.delete(k);
        continue;
      }
      const instead = l.lod === FAR_TILE ? chunksOfTile(l.cx, l.cz) : [tileOfChunk(l.cx, l.cz)];
      if (!instead.some(missing)) {
        this.leaving.delete(k);
        this.unload(k, l);
      }
    }
  }

  private dispatch(): void {
    while (this.queue.length) {
      const w = this.workers.reduce<(typeof this.workers)[number] | undefined>(
        (best, x) => (best && best.busy <= x.busy ? best : x),
        undefined,
      );
      const job = this.queue[0];
      if (!(w && job) || w.busy >= JOBS_PER_WORKER) {
        return;
      }
      this.queue.shift();
      w.busy++;
      this.inFlight.set(job.key, job.lod);
      const generation = this.generation;
      w.api
        .build(job.cx, job.cz, job.lod)
        .then(res => {
          this.ready.push({ res, generation });
        })
        .catch((e: unknown) => {
          // the chunk is requested again the next time the focus moves to another chunk
          this.inFlight.delete(job.key);
          console.warn(`chunk ${job.key} failed`, e);
        })
        .finally(() => {
          w.busy--;
        });
    }
  }

  private integrate(renderer: THREE.WebGPURenderer): void {
    const end = this.hurried ? performance.now() + HURRY_MS : 0;
    for (let n = 0; !this.disposed && (n < this.options.uploadBudget || performance.now() < end); ) {
      const next = this.ready.shift();
      if (!next) {
        return;
      }
      const { res, generation } = next;
      const { mesh } = res;
      const k = pieceKey(mesh.cx, mesh.cz, mesh.lod);
      if (this.inFlight.get(k) === mesh.lod) {
        this.inFlight.delete(k);
      }
      const piece = this.wanted.get(k);
      if (piece?.lod === mesh.lod) {
        this.add(k, res, generation, renderer);
        this.unloadReplaced();
        n++;
        if (generation < (this.staleBefore.get(k) ?? 0) && !this.queue.some(j => j.key === k)) {
          // built before the plots changed: rebuild it
          this.queue.unshift(piece);
        }
      }
    }
  }

  private fresh(k: string, lod: Lod): boolean {
    const l = this.loaded.get(k);
    return l?.lod === lod && l.generation >= (this.staleBefore.get(k) ?? 0);
  }

  private add(k: string, { mesh }: BuildResult, generation: number, renderer: THREE.WebGPURenderer): void {
    const old = this.loaded.get(k);
    if (old) {
      this.unload(k, old);
    }
    const t = mesh.terrain;
    const slot = this.options.ground.upload(renderer, mesh.lod, t.control);
    if (!slot) {
      console.warn(`chunk ${k}: the ground control atlas is full`);
      return;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(t.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(t.normal, 3));
    geo.setAttribute('tint', new THREE.BufferAttribute(t.tint, 4, true));
    const index = this.indices[mesh.lod];
    if (index) {
      geo.setIndex(index);
    }
    const size = lodSize(mesh.lod);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(0, t.minY, 0), new THREE.Vector3(size, t.maxY, size));
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    const { terrainMaterial, seabedMaterial } = this.options;
    const material = t.maxY < WATER_LEVEL - DEEP ? seabedMaterial : terrainMaterial;
    const terrain = this.place(new THREE.Mesh(geo, material), mesh.cx, mesh.cz);
    terrain.userData = { groundSlot: slot } satisfies TerrainUserData;
    terrain.receiveShadow = true;
    // hills shade the ground only near the player; the far rings are past the last shadow cascade anyway
    terrain.castShadow = mesh.lod === 0;
    let props: THREE.Mesh | null = null;
    const p = mesh.props;
    if (p.position.length) {
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
      pg.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3));
      pg.setAttribute('color', new THREE.BufferAttribute(p.color, 4, true));
      pg.computeBoundingSphere();
      props = this.place(new THREE.Mesh(pg, this.options.propMaterial), mesh.cx, mesh.cz);
      props.castShadow = mesh.lod < 2;
      props.receiveShadow = true;
    }
    let water: THREE.Mesh | null = null;
    if (mesh.water.length) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.BufferAttribute(mesh.water, 3));
      wg.computeBoundingSphere();
      water = this.place(new THREE.Mesh(wg, this.options.waterMaterial), mesh.cx, mesh.cz);
    }
    this.loaded.set(k, {
      cx: mesh.cx,
      cz: mesh.cz,
      lod: mesh.lod,
      generation,
      terrain,
      slot,
      props,
      water,
      anchors: mesh.anchors,
      heightfield: mesh.heightfield,
      solids: mesh.solids,
      ground: mesh.lod === 0 ? { control: t.control, tint: t.tint } : null,
    });
    if (mesh.lod === 0 || old?.lod === 0) {
      this.nearVersion++;
    }
  }

  private place(m: THREE.Mesh, cx: number, cz: number): THREE.Mesh {
    m.position.set(cx * RENDER_CHUNK, 0, cz * RENDER_CHUNK);
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    this.group.add(m);
    return m;
  }

  private unload(k: string, l: Loaded): void {
    this.group.remove(l.terrain);
    // the index buffer is shared per LOD; dispose() would delete its GPU buffer for every chunk
    l.terrain.geometry.setIndex(null);
    l.terrain.geometry.dispose();
    this.options.ground.release(l.lod, l.slot);
    for (const m of [l.props, l.water]) {
      if (m) {
        this.group.remove(m);
        m.geometry.dispose();
      }
    }
    this.loaded.delete(k);
    if (l.lod === 0) {
      this.nearVersion++;
    }
  }
}

const corner: P2 = { x: 0, z: 0 };

/** The render chunks a cell's ground or props can reach: the box around its warped corners, plus 1 m. */
function chunksOfCell(seed: number, cx: number, cz: number): [cx: number, cz: number][] {
  let x0 = Number.POSITIVE_INFINITY;
  let z0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let z1 = Number.NEGATIVE_INFINITY;
  const lx = cellStart(AXIS_X, cx);
  const lz = cellStart(AXIS_Z, cz);
  for (const [dx, dz] of [
    [0, 0],
    [CELL, 0],
    [0, CELL],
    [CELL, CELL],
  ] as const) {
    toWorld(seed, lx + dx, lz + dz, corner);
    x0 = Math.min(x0, corner.x - 1);
    z0 = Math.min(z0, corner.z - 1);
    x1 = Math.max(x1, corner.x + 1);
    z1 = Math.max(z1, corner.z + 1);
  }
  const out: [cx: number, cz: number][] = [];
  for (let z = Math.floor(z0 / RENDER_CHUNK); z <= Math.floor(z1 / RENDER_CHUNK); z++) {
    for (let x = Math.floor(x0 / RENDER_CHUNK); x <= Math.floor(x1 / RENDER_CHUNK); x++) {
      out.push([x, z]);
    }
  }
  return out;
}
