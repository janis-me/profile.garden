// Everything one render chunk shows, built in one step from its data chunk file: terrain mesh, the merged feature
// mesh, plot anchors and physics shapes. A chunk never appears without its fences or plot anchors.
import { type Chunk, RENDER_CHUNK } from '@profile-garden/core';
import {
  buildGrid,
  type CustomPlots,
  chunkFeatures,
  createCtx,
  FEATURE_KINDS,
  K,
  STRIDE,
  type World,
} from '@profile-garden/worldgen';
import { type Ground, PLACEMENTS, type Placement, type Solid, stampFeatures } from './placement.ts';
import { MeshWriter, type TemplateSet } from './template.ts';
import { FAR_TILE, LODS, type Lod, lodSize, surfaceHeight, type TerrainMesh, terrainMesh } from './terrain.ts';

/** Where a plot's card floats, in world space (the top of the gate post on the lattice +x side); its cell and DID. */
export interface PlotAnchor {
  x: number;
  y: number;
  z: number;
  cx: number;
  cz: number;
  did: string;
}

export interface PropMesh {
  position: Float32Array;
  normal: Float32Array;
  /** Linear rgb bytes and the `surfaceByte` (template.ts), 4 per vertex. */
  color: Uint8Array;
}

export interface ChunkMesh {
  /** The render chunk at its corner; a far tile covers FAR_TILE_CHUNKS of them along each side. */
  cx: number;
  cz: number;
  lod: Lod;
  terrain: TerrainMesh;
  props: PropMesh;
  /** Chunk-local triangles of the water surfaces of ponds and basins. */
  water: Float32Array;
  /** Empty in a far tile. */
  anchors: PlotAnchor[];
  /** LOD 0 only: terrain heights in Rapier heightfield order (column major, index z + x * n). */
  heightfield: Float32Array | null;
  /**
   * LOD 0 only: the physics shapes of the props, SOLID_STRIDE floats each: shape (SOLID), centre x, y, z, then
   * cylinder: radius, half height; ball: radius; box: half extents x, y, z and the rotation about +y (rad); kerb: the
   * same as a box for its top, while its foot is KERB_FOOT wider on every side.
   */
  solids: Float32Array;
  stats: { instances: number; triangles: number };
}

const PLACEMENT_BY_KIND: readonly Placement[] = FEATURE_KINDS.map(k => PLACEMENTS[k.name]);
/** What a far tile still draws. */
const FAR_PLACEMENTS = PLACEMENT_BY_KIND.map(p => (p.far ? p : null));
/** Asset templates have three details; far tiles use the last one too. */
const DETAIL = [0, 1, 2, 2] as const;

export const SOLID_STRIDE = 8;
export const SOLID = { CYLINDER: 0, BALL: 1, BOX: 2, KERB: 3 } as const;
/** How far the foot of a kerb reaches out (m): a toe that touches the stone is already on its way up. */
export const KERB_FOOT = 0.5;

export function buildChunk(
  world: World,
  templates: TemplateSet,
  data: Chunk | null,
  cx: number,
  cz: number,
  lod: Lod,
  custom?: CustomPlots,
): ChunkMesh {
  const x0 = cx * RENDER_CHUNK;
  const z0 = cz * RENDER_CHUNK;
  const ctx = createCtx(world, data, custom);
  const segs = LODS[lod];
  const size = lodSize(lod);
  const terrain = terrainMesh(buildGrid(ctx, x0, z0, size, segs));

  const plots = data?.plots ?? [];
  const plotIndex = new Map<string, number>();
  plots.forEach(([pcx, pcz], i) => {
    plotIndex.set(`${pcx},${pcz}`, i);
  });
  const inst = chunkFeatures(ctx, x0, z0, size, (pcx, pcz) => plotIndex.get(`${pcx},${pcz}`) ?? -1);

  // features stand on the rendered surface of this LOD; trunks sink 0.3 m into it
  const ground = (x: number, z: number) => surfaceHeight(terrain, segs, size, x, z);
  const worldGround: Ground = (wx, wz) => ground(wx - x0, wz - z0);
  const b = new MeshWriter();
  const placements = lod === FAR_TILE ? FAR_PLACEMENTS : PLACEMENT_BY_KIND;
  const triangles = stampFeatures(b, templates, placements, inst, x0, z0, DETAIL[lod], ground);
  const stats = { instances: inst.length / STRIDE, triangles };
  const anchors: PlotAnchor[] = [];
  const solids: number[] = [];
  for (let k = 0; k < inst.length; k += STRIDE) {
    const kind = inst[k];
    const x = inst[k + 1];
    const z = inst[k + 3];
    if (kind === K.PLOT_ANCHOR && lod !== FAR_TILE) {
      const plot = plots[inst[k + 7]];
      if (plot) {
        const [pcx, pcz, did] = plot;
        anchors.push({ x, y: inst[k + 2] + inst[k + 6], z, cx: pcx, cz: pcz, did });
      }
    }
    if (lod === 0) {
      addSolids(solids, PLACEMENT_BY_KIND[kind], inst, k, worldGround);
    }
  }
  return {
    cx,
    cz,
    lod,
    terrain,
    props: { position: new Float32Array(b.pos), normal: new Float32Array(b.nor), color: new Uint8Array(b.col) },
    water: new Float32Array(b.water),
    anchors,
    heightfield: lod === 0 ? heightfield(terrain, segs) : null,
    solids: new Float32Array(solids),
    stats,
  };
}

/** The physics shapes of instance k (world coordinates), one row of `solids` each. */
function addSolids(out: number[], placement: Placement, inst: Float32Array, k: number, ground: Ground): void {
  for (const solid of placement.solid?.(inst[k + 7]) ?? []) {
    addSolid(out, solid, placement.rule, inst, k, ground);
  }
}

function addSolid(
  out: number[],
  solid: Solid,
  rule: Placement['rule'],
  inst: Float32Array,
  k: number,
  ground: Ground,
): void {
  const x = inst[k + 1];
  const z = inst[k + 3];
  const ax = inst[k + 4];
  const az = inst[k + 5];
  const scale = inst[k + 6];
  // Rapier turns local +x to (cos a, 0, -sin a) for a rotation a about +y
  const yaw = Math.atan2(-az, ax);
  if (rule.shape === 'edge') {
    if (solid.shape !== 'wall' && solid.shape !== 'kerb') {
      return;
    }
    const follow = rule.follow(inst[k + 7]);
    const ya = follow ? ground(x, z) : inst[k + 2];
    const yb = follow ? ground(x + ax, z + az) : inst[k + 2];
    const base = Math.min(ya, yb);
    const half = (scale + Math.abs(ya - yb)) / 2;
    const len = Math.hypot(ax, az);
    const shape = solid.shape === 'kerb' ? SOLID.KERB : SOLID.BOX;
    out.push(shape, x + ax / 2, base + half, z + az / 2, len / 2, half, solid.thickness / 2, yaw);
    return;
  }
  const y = rule.base === 'ground' ? ground(x, z) : inst[k + 2];
  switch (solid.shape) {
    case 'cylinder': {
      const half = (solid.height * scale) / 2;
      out.push(SOLID.CYLINDER, x, y + half, z, solid.radius * scale, half, 0, 0);
      break;
    }
    case 'ball':
      out.push(SOLID.BALL, x, y + solid.lift * scale, z, solid.radius * scale, 0, 0, 0);
      break;
    case 'box': {
      const [sx, sy, sz] = solid.size;
      out.push(SOLID.BOX, x, y + (sy * scale) / 2, z, (sx * scale) / 2, (sy * scale) / 2, (sz * scale) / 2, yaw);
      break;
    }
    default:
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
    m.terrain.tint,
    m.terrain.control,
    m.props.position,
    m.props.normal,
    m.props.color,
    m.water,
    m.solids,
    ...(m.heightfield ? [m.heightfield] : []),
  ];
  return views.map(v => v.buffer as ArrayBuffer);
}
