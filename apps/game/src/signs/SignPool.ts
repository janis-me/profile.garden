// Name labels on plot signs: the nearest signs get a slot in one Canvas 2D atlas and a quad in one merged geometry (one
// draw call). The handle comes live from the profile store; a sign without a loaded, visible profile shows the bare
// board.
import type { SignAnchor } from '@profile-garden/assets';
import { texture, uv } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { ProfileStore } from './ProfileStore.ts';

const SLOTS = 64;
const COLS = 8;
const ROWS = SLOTS / COLS;
const SLOT_W = 256;
const SLOT_H = 64;
const QUAD_W = 1.8;
const QUAD_H = 0.45;
/** Profiles are requested only for signs this close, and not while moving faster than `maxSpeed`. */
const FETCH_RADIUS = 64;
/** A sign this close without a profile makes the next request go out without waiting for a full batch. */
const URGENT_RADIUS = 24;
const BOARD = '#f3ead7';
const INK = '#2b2118';

interface Slot {
  slot: number;
  drawn: string | null;
}

const signKey = (s: SignAnchor): string => `${s.x},${s.z}`;

export class SignPool {
  public readonly mesh: THREE.Mesh;
  private readonly profiles: ProfileStore;
  private readonly maxSpeed: number;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx2d: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly pos: THREE.BufferAttribute;
  private readonly slots = new Map<string, Slot>();
  private readonly free: number[] = [];
  private last: { x: number; z: number; t: number } | null = null;

  public constructor(profiles: ProfileStore, maxSpeed = 12) {
    this.profiles = profiles;
    this.maxSpeed = maxSpeed;
    this.canvas.width = COLS * SLOT_W;
    this.canvas.height = ROWS * SLOT_H;
    const ctx2d = this.canvas.getContext('2d');
    if (!ctx2d) {
      throw new Error('no 2D canvas context');
    }
    this.ctx2d = ctx2d;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.pos = new THREE.BufferAttribute(new Float32Array(SLOTS * 4 * 3), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    const uvs = new Float32Array(SLOTS * 4 * 2);
    const index: number[] = [];
    for (let s = 0; s < SLOTS; s++) {
      const u0 = (s % COLS) / COLS;
      const u1 = u0 + 1 / COLS;
      const v1 = 1 - Math.floor(s / COLS) / ROWS;
      const v0 = v1 - 1 / ROWS;
      uvs.set([u0, v0, u1, v0, u1, v1, u0, v1], s * 8);
      const b = s * 4;
      index.push(b, b + 1, b + 2, b, b + 2, b + 3);
      this.free.push(SLOTS - 1 - s);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(index);
    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = texture(this.tex, uv());
    material.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(geo, material);
    // the quads move every update; their bounds are not worth tracking
    this.mesh.frustumCulled = false;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.tex.dispose();
  }

  /** Assigns slots to the signs nearest to (x, y, z), asks for their profiles and redraws changed labels. */
  public update(signs: readonly SignAnchor[], x: number, y: number, z: number, now: number): void {
    const nearest = signs
      .map(s => ({ s, d2: (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y) + (s.z - z) * (s.z - z) }))
      .sort((a, b) => a.d2 - b.d2)
      .slice(0, SLOTS);
    const speed = this.last
      ? Math.hypot(x - this.last.x, z - this.last.z) / Math.max(0.001, (now - this.last.t) / 1000)
      : 0;
    this.last = { x, z, t: now };
    const slow = speed < this.maxSpeed;
    this.profiles.want(slow ? nearest.filter(e => e.d2 < FETCH_RADIUS * FETCH_RADIUS).map(e => e.s.did) : []);
    const urgent =
      slow && nearest.some(e => e.d2 < URGENT_RADIUS * URGENT_RADIUS && this.profiles.get(e.s.did) === undefined);
    this.profiles.tick(now, urgent);

    const keep = new Set(nearest.map(e => signKey(e.s)));
    for (const [k, v] of this.slots) {
      if (!keep.has(k)) {
        this.slots.delete(k);
        this.free.push(v.slot);
        this.setQuad(v.slot, null);
      }
    }
    let drew = false;
    for (const { s } of nearest) {
      const v = this.slotFor(signKey(s));
      if (!v) {
        continue;
      }
      const name = this.profiles.get(s.did)?.handle ?? null;
      if (name === v.drawn) {
        continue;
      }
      v.drawn = name;
      if (name) {
        this.draw(v.slot, name);
        drew = true;
      }
      this.setQuad(v.slot, name ? s : null);
    }
    this.pos.needsUpdate = true;
    if (drew) {
      this.tex.needsUpdate = true;
    }
  }

  private slotFor(k: string): Slot | null {
    let v = this.slots.get(k);
    if (!v) {
      const slot = this.free.pop();
      if (slot === undefined) {
        return null;
      }
      v = { slot, drawn: null };
      this.slots.set(k, v);
    }
    return v;
  }

  private draw(slot: number, text: string): void {
    const c = this.ctx2d;
    const x = (slot % COLS) * SLOT_W;
    const y = Math.floor(slot / COLS) * SLOT_H;
    c.fillStyle = BOARD;
    c.fillRect(x, y, SLOT_W, SLOT_H);
    c.fillStyle = INK;
    let size = 30;
    c.font = `600 ${size}px system-ui, sans-serif`;
    while (c.measureText(text).width > SLOT_W - 16 && size > 12) {
      size -= 2;
      c.font = `600 ${size}px system-ui, sans-serif`;
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, x + SLOT_W / 2, y + SLOT_H / 2);
  }

  private setQuad(slot: number, s: SignAnchor | null): void {
    const a = this.pos.array as Float32Array;
    if (!s) {
      a.fill(0, slot * 12, slot * 12 + 12);
      return;
    }
    // the reader looks along -n, so the text runs along (nz, -nx), across the board's long axis
    const hw = QUAD_W / 2;
    const hh = QUAD_H / 2;
    const ux = s.nz * hw;
    const uz = -s.nx * hw;
    // biome-ignore format: one vertex per row
    a.set([
      s.x - ux, s.y - hh, s.z - uz,
      s.x + ux, s.y - hh, s.z + uz,
      s.x + ux, s.y + hh, s.z + uz,
      s.x - ux, s.y + hh, s.z - uz,
    ], slot * 12);
  }
}
