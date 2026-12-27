import {
  CELL,
  type Chunk,
  DATA_CHUNK,
  encodeElev,
  FORMAT_VERSION,
  type Macro,
  RENDER_CHUNK,
} from '@profile-garden/core';
import { cellKey, createWorld, FEATURE_KINDS, K, paintedVariant, RAMP, SURF } from '@profile-garden/worldgen';
import { describe, expect, it } from 'vitest';
import { buildChunk, transferables } from '../src/chunk.ts';
import { type Instance, PLACEMENTS, stampInstance } from '../src/placement.ts';
import { RAMP_PROFILES } from '../src/ramps.ts';
import { addSolids, SOLID, SOLID_STRIDE } from '../src/solids.ts';
import { MeshWriter, newAffine, SURFACE, surfaceByte, type TemplatePart, type TemplateSet } from '../src/template.ts';
import { FAR_TILE, LODS, POND_DEPTH, terrainMesh } from '../src/terrain.ts';

/** Axis-aligned box from (x0, y0, z0) to (x1, y1, z1) with outward normals, as a template part. */
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): TemplatePart {
  const pos: number[] = [];
  const nor: number[] = [];
  const face = (n: number[], quad: number[][]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...(quad[k] ?? []));
      nor.push(...n);
    }
  };
  face(
    [1, 0, 0],
    [
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x1, y0, z1],
    ],
  );
  face(
    [-1, 0, 0],
    [
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
    ],
  );
  face(
    [0, 1, 0],
    [
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
    ],
  );
  face(
    [0, 0, 1],
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
  );
  face(
    [0, 0, -1],
    [
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y0, z0],
    ],
  );
  return {
    position: Float32Array.from(pos),
    normal: Float32Array.from(nor),
    color: new Uint8Array((pos.length / 3) * 3).fill(100),
  };
}

/** Share of triangles whose normal points away from (cx, cy, cz). */
function outwardShare(w: MeshWriter, cx: number, cy: number, cz: number): number {
  let out = 0;
  const tris = w.pos.length / 9;
  for (let t = 0; t < tris; t++) {
    const o = t * 9;
    const mx = (w.pos[o] + w.pos[o + 3] + w.pos[o + 6]) / 3 - cx;
    const my = (w.pos[o + 1] + w.pos[o + 4] + w.pos[o + 7]) / 3 - cy;
    const mz = (w.pos[o + 2] + w.pos[o + 5] + w.pos[o + 8]) / 3 - cz;
    if (mx * w.nor[o] + my * w.nor[o + 1] + mz * w.nor[o + 2] > 0) {
      out++;
    }
  }
  return out / tris;
}

describe('MeshWriter', () => {
  it('keeps normals outward under stretch and shear', () => {
    const w = new MeshWriter();
    const m = newAffine();
    // x stretched to 6 m and rising 2 m, y to 1.5 m, z kept
    m.set([6, 2, 0, 0, 1.5, 0, 0, 0, 1, 10, 3, 4]);
    w.stamp(box(0, 0, -0.5, 1, 1, 0.5), m, 1);
    expect(outwardShare(w, 13, 4.75, 4)).toBe(1);
  });

  it('writes the surface byte into the colour alpha, and 0 for plain parts', () => {
    const w = new MeshWriter();
    const m = newAffine();
    m.set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
    const rigid = box(0, 0, 0, 1, 1, 1);
    const leafy = { ...rigid, surface: new Uint8Array(rigid.position.length / 3).fill(200) };
    w.stamp(rigid, m, 1);
    w.stamp(leafy, m, 1);
    const alpha = w.col.filter((_, i) => i % 4 === 3);
    const half = alpha.length / 2;
    expect(alpha.slice(0, half).every(a => a === 0)).toBe(true);
    expect(alpha.slice(half).every(a => a === 200)).toBe(true);
  });

  it('packs the weight into the upper 4 bits of the surface byte and the kind into the lower 4', () => {
    expect(surfaceByte(0, SURFACE.PLAIN)).toBe(0);
    expect(surfaceByte(0, SURFACE.STONE)).toBe(SURFACE.STONE);
    expect(surfaceByte(1, SURFACE.PLAIN)).toBe(240);
    expect(surfaceByte(2, SURFACE.LEAVES)).toBe(241);
    expect(surfaceByte(0.5, SURFACE.LEAVES) >> 4).toBe(8);
  });
});

const ground = () => 2;
const inst = (over: Partial<Instance>): Instance => ({ x: 0, y: 5, z: 0, ax: 1, az: 0, scale: 1, variant: 0, ...over });

/** Every kind, every detail and variant: a body for point kinds, a span and a post for edge kinds. */
const templates: TemplateSet = FEATURE_KINDS.map(k => {
  const p = PLACEMENTS[k.name];
  const variant =
    p.rule.shape === 'point'
      ? { body: box(-0.5, 0, -0.5, 0.5, 1, 0.5) }
      : { span: box(0, 0, -0.1, 1, 1, 0.1), post: box(-0.1, 0, -0.1, 0.1, 1, 0.1) };
  return [0, 1, 2].map(() => Array.from({ length: p.variants }, () => variant));
});

describe('placement', () => {
  it('maps every instance variant to a template variant the asset has', () => {
    for (const k of FEATURE_KINDS) {
      const p = PLACEMENTS[k.name];
      for (let v = 0; v < 256; v++) {
        expect(p.variantOf(v)).toBeGreaterThanOrEqual(0);
        expect(p.variantOf(v)).toBeLessThan(p.variants);
      }
    }
  });

  it('stands point features on the ground, facing their direction', () => {
    const w = new MeshWriter();
    stampInstance(w, templates, K.BENCH, PLACEMENTS.bench, inst({ x: 10, z: 20, ax: 0, az: 3, scale: 2 }), ground, 0);
    const ys = w.pos.filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(2);
    expect(Math.max(...ys)).toBeCloseTo(4);
    expect(outwardShare(w, 10, 3, 20)).toBe(1);
  });

  it('stretches the water of a pond to its radii, apart from the solid props', () => {
    const w = new MeshWriter();
    const withWater: TemplateSet = templates.map((t, k) =>
      k === K.POND ? t.map(variants => variants.map(() => ({ water: box(-1, 0, -1, 1, 0, 1) }))) : t,
    );
    stampInstance(w, withWater, K.POND, PLACEMENTS.pond, inst({ ax: 6, az: 4 }), ground, 0);
    const along = (axis: number) => w.water.filter((_, i) => i % 3 === axis);
    expect(w.pos).toHaveLength(0);
    expect([Math.max(...along(0)), Math.max(...along(2))]).toEqual([6, 4]);
    expect(along(1).every(y => y === 5)).toBe(true);
  });

  it('stretches an edge from its start to its end and puts posts at even steps', () => {
    const w = new MeshWriter();
    const fence = inst({ x: 1, z: 1, ax: 7.4, az: 0, y: 5, scale: 1.1, variant: 1 });
    stampInstance(w, templates, K.FENCE, PLACEMENTS.fence, fence, ground, 0);
    const xs = w.pos.filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeCloseTo(0.9);
    expect(Math.max(...xs)).toBeCloseTo(8.5);
    // a span (30 vertices) and 3 posts at 0, 3.7 and 7.4 m
    expect(w.pos.length / 3).toBe(30 * 4);
  });

  it('lets field borders follow the ground at both ends', () => {
    const w = new MeshWriter();
    const slope = (x: number) => x * 0.5;
    stampInstance(w, templates, K.HEDGE, PLACEMENTS.hedge, inst({ ax: 4, variant: 255 }), slope, 0);
    const end = w.pos.findIndex((v, i) => i % 3 === 0 && v > 3.9);
    expect(w.pos[end + 1]).toBeCloseTo(2);
  });

  it('paints a fence in its colour, without shade', () => {
    const w = new MeshWriter();
    // pure red, half green: linear 1 and about 0.21
    const fence = inst({ ax: 2, scale: 1, variant: Math.fround(paintedVariant(0xff8000)) });
    stampInstance(w, templates, K.FENCE, PLACEMENTS.fence, fence, ground, 0);
    expect(w.col.length).toBeGreaterThan(0);
    const channel = (c: number) => new Set(w.col.filter((_, i) => i % 4 === c));
    expect(channel(0)).toEqual(new Set([100]));
    expect(channel(1)).toEqual(new Set([22]));
    expect(channel(2)).toEqual(new Set([0]));
  });
});

/** Ground that rises by `rise` metres per raster cell towards +x. */
function flatWorld(rise = 0) {
  const width = 16;
  const n = width * width;
  const macro: Macro = {
    width,
    height: width,
    cell: 72,
    originX: -576,
    originZ: -576,
    baseDm: Uint16Array.from({ length: n }, (_, i) => encodeElev(40 + rise * ((i % width) - width / 2))),
    dist: new Uint8Array(n),
    hill: new Uint8Array(n).fill(60),
    mtn: new Uint8Array(n),
  };
  return createWorld(1, macro, []);
}

describe('buildChunk', () => {
  const data: Chunk = {
    v: FORMAT_VERSION,
    plots: [
      [0, 0, 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'],
      [1, 1, 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'],
    ],
    blocks: [[0, 0, 410, 0b00100001]],
  };

  it('anchors one card per plot on its gate post and returns transferable buffers', () => {
    const m = buildChunk(flatWorld(), templates, data, 0, 0, 0);
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(m.anchors.map(s => s.did).sort(byName)).toEqual(data.plots.map(p => p[2]).sort(byName));
    for (const s of m.anchors) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThan(RENDER_CHUNK);
    }
    expect(m.heightfield).toHaveLength(73 * 73);
    expect(m.props.position.length).toBeGreaterThan(0);
    const buffers = transferables(m);
    expect(new Set(buffers).size).toBe(buffers.length);
  });

  it('gives plot borders solid boxes along their edges', () => {
    const m = buildChunk(flatWorld(), templates, data, 0, 0, 0);
    const boxes = [];
    for (let i = 0; i < m.solids.length; i += SOLID_STRIDE) {
      if (m.solids[i] === SOLID.BOX) {
        boxes.push(m.solids.subarray(i, i + SOLID_STRIDE));
      }
    }
    // per plot: five border pieces (the gate splits the front)
    expect(boxes.length).toBeGreaterThanOrEqual(2 * 5);
    for (const [, , y, , hx, hy, hz] of boxes) {
      expect(hx).toBeGreaterThan(0);
      expect(hy).toBeGreaterThan(0);
      expect(hz).toBeGreaterThan(0);
      expect(y).toBeGreaterThan(hy);
    }
  });

  it('gives the retaining walls of a terrace a kerb along every edge', () => {
    // steep enough that every terrace stands off its streets
    const m = buildChunk(flatWorld(4), templates, data, 0, 0, 0);
    const kerbs = [];
    for (let i = 0; i < m.solids.length; i += SOLID_STRIDE) {
      if (m.solids[i] === SOLID.KERB) {
        kerbs.push(m.solids.subarray(i, i + SOLID_STRIDE));
      }
    }
    expect(kerbs.length).toBeGreaterThan(0);
    for (const [, , , , half, height] of kerbs) {
      expect(half).toBeCloseTo(CELL / 2, 0);
      expect(height).toBeGreaterThan(0);
    }
  });

  it('makes a basin hollow: a floor below its rim, and a wall around it', () => {
    const out: number[] = [];
    const [pool] = PLACEMENTS.fountain.solid?.(0) ?? [];
    if (pool?.shape !== 'basin') {
      throw new Error('no pool');
    }
    const scale = 0.5;
    addSolids(out, PLACEMENTS.fountain, Float32Array.from([K.FOUNTAIN, 10, 5, 20, 1, 0, scale, 0]), 0, () => 0);
    const rows = Array.from({ length: out.length / SOLID_STRIDE }, (_, i) =>
      out.slice(i * SOLID_STRIDE, (i + 1) * SOLID_STRIDE),
    );
    const tops = rows.map(([, , y = 0, , , half = 0]) => y + half);
    expect(tops[0]).toBeCloseTo(5 + pool.floor * scale);
    const walls = rows.filter(r => r[0] === SOLID.BOX);
    expect(walls).toHaveLength(8);
    for (const [, x = 0, y = 0, z = 0, , height = 0, depth = 0, yaw = 0] of walls) {
      expect(y + height).toBeCloseTo(5 + pool.height * scale);
      // each stands across the line from the middle, its thin side towards it
      expect([Math.sin(yaw), Math.cos(yaw)]).toEqual([
        expect.closeTo((x - 10) / Math.hypot(x - 10, z - 20)),
        expect.closeTo((z - 20) / Math.hypot(x - 10, z - 20)),
      ]);
      expect(Math.hypot(x - 10, z - 20) + depth).toBeLessThan(pool.radius * scale);
    }
  });

  it('builds a ramp from wedges that join, along the way it faces', () => {
    const out: number[] = [];
    // facing +z
    addSolids(out, PLACEMENTS.ramp, Float32Array.from([K.RAMP, 10, 5, 20, 0, 1, 1, RAMP.TABLE]), 0, () => 0);
    const profile = RAMP_PROFILES[RAMP.TABLE] ?? [];
    const rows = Array.from({ length: out.length / SOLID_STRIDE }, (_, i) =>
      out.slice(i * SOLID_STRIDE, (i + 1) * SOLID_STRIDE),
    );
    expect(rows).toHaveLength(profile.length - 1);
    for (const [i, [shape, x, , z = 0, half = 0, low, high]] of rows.entries()) {
      const [from, start] = profile[i] ?? [];
      const [to, end] = profile[i + 1] ?? [];
      expect(shape).toBe(SOLID.WEDGE);
      expect(x).toBeCloseTo(10);
      expect([z - half - 20, z + half - 20]).toEqual([expect.closeTo(from ?? 0), expect.closeTo(to ?? 0)]);
      expect([low, high]).toEqual([start, end]);
    }
  });

  it('tells each plot anchor its plot cell', () => {
    const m = buildChunk(flatWorld(), templates, data, 0, 0, 0);
    const cells = m.anchors.map(s => `${s.did} ${s.cx},${s.cz}`).sort((a, b) => a.localeCompare(b));
    expect(cells).toEqual(data.plots.map(([cx, cz, did]) => `${did} ${cx},${cz}`).sort((a, b) => a.localeCompare(b)));
  });

  it('builds customized plots from the custom input', () => {
    const custom = new Map([
      [cellKey(0, 0), { ground: SURF.SAND, border: -1, borderHeight: 0, borderVariant: 0, props: [] }],
    ]);
    const plain = buildChunk(flatWorld(), templates, data, 0, 0, 0);
    const m = buildChunk(flatWorld(), templates, data, 0, 0, 0, custom);
    // no border and no garden on plot (0, 0): fewer props and fewer solids
    expect(m.stats.instances).toBeLessThan(plain.stats.instances);
    expect(m.solids.length).toBeLessThan(plain.solids.length);
    expect(m.terrain.control).not.toEqual(plain.terrain.control);
  });

  it('draws a whole data chunk as one far tile, with only its large things', () => {
    const m = buildChunk(flatWorld(), templates, data, 0, 0, FAR_TILE);
    const side = (axis: number) => m.terrain.position.filter((_, i) => i % 3 === axis);
    expect(Math.max(...side(0))).toBe(DATA_CHUNK);
    expect(Math.max(...side(2))).toBe(DATA_CHUNK);
    expect(m.terrain.control).toHaveLength((LODS[FAR_TILE] + 1) ** 2 * 4);
    expect(m.anchors).toHaveLength(0);
    // the same things stand there as on its 16 chunks, but the small ones are not drawn
    const chunks = Array.from({ length: 16 }, (_, i) =>
      buildChunk(flatWorld(), templates, data, i % 4, Math.floor(i / 4), 2),
    );
    expect(m.stats.instances).toBe(chunks.reduce((n, c) => n + c.stats.instances, 0));
    expect(m.stats.triangles).toBeLessThan(chunks.reduce((n, c) => n + c.stats.triangles, 0));
    expect(m.stats.triangles).toBeGreaterThan(0);
  });

  it('skips the heightfield and colliders away from the player', () => {
    const m = buildChunk(flatWorld(), templates, data, 0, 0, 2);
    expect(m.heightfield).toBeNull();
    expect(m.solids).toHaveLength(0);
  });
});

describe('terrainMesh', () => {
  it('keeps the depth of pond water over each vertex, clamped to what a byte can say', () => {
    const levels = [Number.NEGATIVE_INFINITY, 10, 9, 20];
    const mesh = terrainMesh({
      segs: 1,
      step: 1,
      heights: Float32Array.of(9, 9, 9, 9),
      normals: new Float32Array(12),
      control: new Uint8Array(16),
      tint: new Uint8Array(16),
      pond: Float32Array.from(levels),
    });
    const { min, max } = POND_DEPTH;
    const depths = [0, 1, 2, 3].map(v => ((mesh.tint[v * 4 + 3] ?? 0) / 255) * (max - min) + min);
    expect(depths[0]).toBe(min);
    expect(depths[1]).toBeCloseTo(1, 2);
    expect(depths[2]).toBeCloseTo(0, 2);
    expect(depths[3]).toBeCloseTo(max);
  });
});
