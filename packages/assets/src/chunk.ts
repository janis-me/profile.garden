// Everything one render chunk shows, built in one step from its data chunk file: terrain mesh, the merged feature
// mesh, sign anchors and physics shapes. A chunk never appears without its fences or signs.
import { type Chunk, RENDER_CHUNK } from '@profile-garden/core';
import { buildGrid, chunkFeatures, createCtx, FEATURE_KINDS, K, STRIDE, type World } from '@profile-garden/worldgen';
import { PLACEMENTS, stampFeatures } from './placement.ts';
import { MeshWriter, type TemplateSet } from './template.ts';
import { LODS, surfaceHeight, type TerrainMesh, terrainMesh } from './terrain.ts';

export type Lod = 0 | 1 | 2;

/** A plot sign's label anchor in world space, its facing direction, and the plot's DID. */
export interface SignAnchor {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  did: string;
}

export interface PropMesh {
  position: Float32Array;
  normal: Float32Array;
  /** Linear rgba bytes. */
  color: Uint8Array;
}

export interface ChunkMesh {
  cx: number;
  cz: number;
  lod: Lod;
  terrain: TerrainMesh;
  props: PropMesh;
  signs: SignAnchor[];
  /** LOD 0 only: terrain heights in Rapier heightfield order (column major, index z + x * n). */
  heightfield: Float32Array | null;
  /** LOD 0 only: [shape (0 cylinder, 1 ball), x, y, z, radius, half height] per trunk or boulder. */
  solids: Float32Array;
  stats: { instances: number; triangles: number };
}

const PLACEMENT_BY_KIND = FEATURE_KINDS.map(k => PLACEMENTS[k.name]);

/** Height of the sign's label centre above the pad. */
const SIGN_LABEL_Y = 1.75;
export const SOLID_STRIDE = 6;

export function buildChunk(
  world: World,
  templates: TemplateSet,
  data: Chunk | null,
  cx: number,
  cz: number,
  lod: Lod,
): ChunkMesh {
  const x0 = cx * RENDER_CHUNK;
  const z0 = cz * RENDER_CHUNK;
  const ctx = createCtx(world, data, [x0, z0, x0 + RENDER_CHUNK, z0 + RENDER_CHUNK]);
  const segs = LODS[lod];
  const terrain = terrainMesh(buildGrid(ctx, x0, z0, RENDER_CHUNK, segs));

  const plots = data?.plots ?? [];
  const plotIndex = new Map<string, number>();
  plots.forEach(([pcx, pcz], i) => {
    plotIndex.set(`${pcx},${pcz}`, i);
  });
  const inst = chunkFeatures(ctx, x0, z0, RENDER_CHUNK, (pcx, pcz) => plotIndex.get(`${pcx},${pcz}`) ?? -1);

  // features stand on the rendered surface of this LOD; trunks sink 0.3 m into it
  const ground = (x: number, z: number) => surfaceHeight(terrain, segs, RENDER_CHUNK, x, z);
  const b = new MeshWriter();
  const triangles = stampFeatures(b, templates, PLACEMENT_BY_KIND, inst, x0, z0, lod, ground);
  const stats = { instances: inst.length / STRIDE, triangles };
  const signs: SignAnchor[] = [];
  const solids: number[] = [];
  for (let k = 0; k < inst.length; k += STRIDE) {
    const kind = inst[k];
    const x = inst[k + 1];
    const z = inst[k + 3];
    if (kind === K.SIGN) {
      const plot = plots[inst[k + 7]];
      if (plot) {
        const l = Math.hypot(inst[k + 4], inst[k + 5]) || 1;
        const nx = inst[k + 4] / l;
        const nz = inst[k + 5] / l;
        signs.push({ x: x + nx * 0.05, y: inst[k + 2] + SIGN_LABEL_Y, z: z + nz * 0.05, nx, nz, did: plot[2] });
      }
    } else if (lod === 0) {
      addSolid(solids, kind, x, ground(x - x0, z - z0), z, inst[k + 6]);
    }
  }
  return {
    cx,
    cz,
    lod,
    terrain,
    props: { position: new Float32Array(b.pos), normal: new Float32Array(b.nor), color: new Uint8Array(b.col) },
    signs,
    heightfield: lod === 0 ? heightfield(terrain, segs) : null,
    solids: new Float32Array(solids),
    stats,
  };
}

function addSolid(out: number[], kind: number, x: number, y: number, z: number, scale: number): void {
  const k = FEATURE_KINDS[kind];
  const collider = 'collider' in k ? k.collider : undefined;
  if (collider === 'trunk') {
    out.push(0, x, y + 1.5, z, (kind === K.FRUIT_TREE ? 0.18 : 0.32) * scale, 1.5);
  } else if (collider === 'ball') {
    out.push(1, x, y + 0.15 * scale, z, 0.75 * scale, 0);
  }
}

function heightfield(terrain: TerrainMesh, segs: number): Float32Array {
  const n = segs + 1;
  const out = new Float32Array(n * n);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      out[z + x * n] = terrain.position[(z * n + x) * 3 + 1];
    }
  }
  return out;
}

/** The buffers of a chunk mesh, for transferring it from a worker without a copy. */
export function transferables(m: ChunkMesh): ArrayBuffer[] {
  const views = [
    m.terrain.position,
    m.terrain.normal,
    m.terrain.weights,
    m.terrain.tint,
    m.props.position,
    m.props.normal,
    m.props.color,
    m.solids,
    ...(m.heightfield ? [m.heightfield] : []),
  ];
  return views.map(v => v.buffer as ArrayBuffer);
}
