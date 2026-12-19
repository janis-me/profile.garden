// Streams render chunks around a focus point, outside React: a pool of workers builds them (nearest first), and the
// main thread integrates a few finished chunks per frame. Every chunk is one terrain mesh plus one merged prop mesh,
// and its ground control map in a slot of the shared control atlas.
import { LODS, type Lod, type SignAnchor, type TemplateSet, terrainIndex } from '@profile-garden/assets';
import { RENDER_CHUNK } from '@profile-garden/core';
import * as Comlink from 'comlink';
import * as THREE from 'three/webgpu';
import type { Snapshot } from '../snapshot/snapshot.ts';
import type { BuildResult, ChunkWorkerApi } from './chunk.worker.ts';
import type { ControlSlot, GroundControl } from './ground/control.ts';
import type { TerrainUserData } from './ground/material.ts';
import { lodFor } from './lod.ts';

export interface ChunkManagerOptions {
  snapshot: Snapshot;
  /** Asset templates from the asset components (assets/TemplateBaker.tsx). */
  templates: TemplateSet;
  /** The control atlas the terrain material reads. */
  ground: GroundControl;
  terrainMaterial: THREE.Material;
  propMaterial: THREE.Material;
  /** Meters from the focus to the farthest chunk. */
  viewDistance: number;
  /** Finished chunks integrated per frame; bounds the main-thread cost of streaming. */
  uploadBudget?: number;
  workers?: number;
}

interface Loaded {
  lod: Lod;
  terrain: THREE.Mesh;
  slot: ControlSlot;
  props: THREE.Mesh | null;
  signs: SignAnchor[];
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

interface Job {
  key: string;
  cx: number;
  cz: number;
  lod: Lod;
  d2: number;
}

const JOBS_PER_WORKER = 2;
const key = (cx: number, cz: number): string => `${cx},${cz}`;

export class ChunkManager {
  public readonly group = new THREE.Group();
  private readonly workers: { api: Comlink.Remote<ChunkWorkerApi>; worker: Worker; busy: number }[] = [];
  private readonly ready: BuildResult[] = [];
  private readonly loaded = new Map<string, Loaded>();
  private readonly wanted = new Map<string, Lod>();
  private readonly inFlight = new Map<string, Lod>();
  private readonly indices: THREE.BufferAttribute[];
  private readonly options: Required<ChunkManagerOptions>;
  private queue: Job[] = [];
  private centre = { cx: Number.NaN, cz: Number.NaN };
  private disposed = false;
  /** Changes whenever a chunk at LOD 0 arrives or leaves, so ground cover knows when to refresh. */
  public nearVersion = 0;

  public constructor(options: ChunkManagerOptions) {
    this.options = {
      uploadBudget: 2,
      workers: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)),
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
    this.options.propMaterial.dispose();
  }

  /** Chunks still to build or integrate. */
  public get pending(): number {
    return this.queue.length + this.inFlight.size + this.ready.length;
  }

  public get loadedCount(): number {
    return this.loaded.size;
  }

  /** Heightfield of a chunk loaded at LOD 0, or null. */
  public heightfield(cx: number, cz: number): Float32Array | null {
    return this.loaded.get(key(cx, cz))?.heightfield ?? null;
  }

  /** Heights, control texels and tint of a chunk loaded at LOD 0, or null. */
  public nearChunk(cx: number, cz: number): NearChunk | null {
    const l = this.loaded.get(key(cx, cz));
    return l?.heightfield && l.ground ? { heightfield: l.heightfield, ...l.ground } : null;
  }

  /** Trunk and boulder shapes of a chunk loaded at LOD 0, or null. */
  public solids(cx: number, cz: number): Float32Array | null {
    const l = this.loaded.get(key(cx, cz));
    return l?.lod === 0 ? l.solids : null;
  }

  public signsNear(x: number, z: number, radius: number): SignAnchor[] {
    const out: SignAnchor[] = [];
    const r = Math.ceil(radius / RENDER_CHUNK);
    const cx = Math.floor(x / RENDER_CHUNK);
    const cz = Math.floor(z / RENDER_CHUNK);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const l = this.loaded.get(key(cx + dx, cz + dz));
        if (l) {
          out.push(...l.signs);
        }
      }
    }
    return out;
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
    const view = this.options.viewDistance;
    const r = Math.ceil(view / RENDER_CHUNK);
    this.wanted.clear();
    this.queue = [];
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        // distance from the focus to the nearest point of the chunk
        const x0 = (cx + dx) * RENDER_CHUNK;
        const z0 = (cz + dz) * RENDER_CHUNK;
        const nx = Math.max(x0, Math.min(x, x0 + RENDER_CHUNK)) - x;
        const nz = Math.max(z0, Math.min(z, z0 + RENDER_CHUNK)) - z;
        const d2 = nx * nx + nz * nz;
        if (d2 > view * view) {
          continue;
        }
        const k = key(cx + dx, cz + dz);
        const lod = lodFor(Math.max(Math.abs(dx), Math.abs(dz)));
        this.wanted.set(k, lod);
        if (this.loaded.get(k)?.lod !== lod && this.inFlight.get(k) !== lod) {
          this.queue.push({ key: k, cx: cx + dx, cz: cz + dz, lod, d2 });
        }
      }
    }
    this.queue.sort((a, b) => a.d2 - b.d2);
    for (const [k, l] of this.loaded) {
      if (!this.wanted.has(k)) {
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
      w.api
        .build(job.cx, job.cz, job.lod)
        .then(res => {
          this.ready.push(res);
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
    for (let n = 0; n < this.options.uploadBudget && !this.disposed; ) {
      const res = this.ready.shift();
      if (!res) {
        return;
      }
      const { mesh } = res;
      const k = key(mesh.cx, mesh.cz);
      if (this.inFlight.get(k) === mesh.lod) {
        this.inFlight.delete(k);
      }
      if (this.wanted.get(k) === mesh.lod) {
        this.add(k, res, renderer);
        n++;
      }
    }
  }

  private add(k: string, { mesh }: BuildResult, renderer: THREE.WebGPURenderer): void {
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
    geo.boundingBox = new THREE.Box3(
      new THREE.Vector3(0, t.minY, 0),
      new THREE.Vector3(RENDER_CHUNK, t.maxY, RENDER_CHUNK),
    );
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    const terrain = this.place(new THREE.Mesh(geo, this.options.terrainMaterial), mesh.cx, mesh.cz);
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
    this.loaded.set(k, {
      lod: mesh.lod,
      terrain,
      slot,
      props,
      signs: mesh.signs,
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
    if (l.props) {
      this.group.remove(l.props);
      l.props.geometry.dispose();
    }
    this.loaded.delete(k);
    if (l.lod === 0) {
      this.nearVersion++;
    }
  }
}
