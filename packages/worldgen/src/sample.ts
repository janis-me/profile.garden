// Layer "ground": height and ground fields at a world point, combining the layers in order:
//   terrain (natural height, climate) -> districts (city weight, farmland weight from the macro distance)
//   -> streets and lots (city.ts) -> fields (fields.ts) -> planned land (landforms.ts) -> roads.
// Features and scatter read the result through `sample` (directly or via the rule grid).
import { type P2, ROAD_FALLOFF, toLattice } from '@profile-garden/core';
import { type BiomeBlend, newBlend } from './biomes.ts';
import { cityGround, cityWeight } from './city.ts';
import type { Ctx } from './ctx.ts';
import { EDGE, FIELD, FIELD_KINDS, fieldKind, type NearestEdge, nearestEdge, newParcel, parcelAt } from './fields.ts';
import { greenWeight, spawnDistance, spawnGround } from './landforms.ts';
import { LOT } from './lots.ts';
import { type MacroSample, newMacroSample, sampleMacro } from './macro.ts';
import { clamp01, smooth } from './math.ts';
import { SURF } from './surfaces.ts';
import { climate, naturalWith, type World } from './terrain.ts';

export interface Sample {
  h: number;
  /** 1 on city ground (lots, streets), fading to 0 over CITY_FADE. */
  city: number;
  /** Paved strip of streets and roads (path texture layer). */
  paved: number;
  /** Any street strip (paved or dirt), and its kind (-1: none). */
  street: number;
  streetKind: number;
  /** Road surface and the road's flattening weight. */
  road: number;
  roadW: number;
  /** 1 inside a plot pad. */
  pad: number;
  /** Lot kind of the block under the point (LOT.NONE outside the city). */
  lot: number;
  /** Top surface painted by lots, fields and dirt streets, and its coverage. */
  surf: number;
  cover: number;
  /** A small surface painted over the lot surface (garden paths and beds, worn paths), and its coverage. */
  mark: number;
  markCover: number;
  /** Edge wobble of painted surfaces near the city, about -1 to 1 (noise.edges). */
  jitter: number;
  farm: number;
  /** Field kind, or -1. */
  field: number;
  /** Distance to the parcel border (m) and the border's kind. */
  fieldEdge: number;
  edgeKind: number;
  blend: BiomeBlend;
}

export function newSample(): Sample {
  return {
    h: 0,
    city: 0,
    paved: 0,
    street: 0,
    streetKind: -1,
    road: 0,
    roadW: 0,
    pad: 0,
    lot: 0,
    surf: 0,
    cover: 0,
    mark: 0,
    markCover: 0,
    jitter: 0,
    farm: 0,
    field: -1,
    fieldEdge: 0,
    edgeKind: 0,
    blend: newBlend(),
  };
}

/** The lattice point is evaluated only below this macro distance (streets, lots, fields). */
const FARM_MAX = 720;
/** City weight is evaluated only below this macro distance. */
const CITY_MAX = 200;
/** Farmland starts this far (macro distance) from dense blocks. */
const FARM_MIN = 12;
const TRACK_WIDTH = 1.4;

const ms = newMacroSample();
const lp: P2 = { x: 0, z: 0 };

export function sample(ctx: Ctx, x: number, z: number, s: Sample): Sample {
  const { world } = ctx;
  sampleMacro(world.macro, x, z, ms);
  climate(world, x, z, ms, s.blend);
  reset(s);
  const near = ms.dist < FARM_MAX;
  if (near) {
    toLattice(world.seed, x, z, lp);
    s.jitter = world.noise.edges(x, z);
  }
  const city = ms.dist < CITY_MAX ? cityWeight(ctx, lp.x, lp.z) : 0;
  let h: number;
  if (city > 0) {
    const g = cityGround(ctx, lp.x, lp.z, s);
    s.city = city;
    h = city === 1 ? g : naturalWith(world.noise, x, z, ms, s.blend.amp) * (1 - city) + g * city;
    s.street *= city;
    s.paved *= city;
    s.pad *= city;
    s.cover *= city;
    s.markCover *= city;
  } else {
    h = naturalWith(world.noise, x, z, ms, s.blend.amp);
  }
  const sp = world.spawn;
  const sd = sp ? spawnDistance(sp, x, z) : -1;
  if (near && ms.dist > FARM_MIN && s.city < 1) {
    fields(world, x, z, ms, s, sp ? greenWeight(sp, sd) : 0);
  }
  if (sp && sd >= 0) {
    spawnGround(sp, world.noise, x, z, sd, s);
  }
  h = roads(ctx, x, z, h, s);
  s.h = Math.fround(h);
  return s;
}

const hs = newSample();
export const height = (ctx: Ctx, x: number, z: number): number => sample(ctx, x, z, hs).h;

function reset(s: Sample): void {
  s.city = 0;
  s.street = 0;
  s.streetKind = -1;
  s.paved = 0;
  s.pad = 0;
  s.lot = LOT.NONE;
  s.surf = SURF.NONE;
  s.cover = 0;
  s.mark = SURF.NONE;
  s.markCover = 0;
  s.jitter = 0;
  s.field = -1;
  s.fieldEdge = 1e9;
  s.edgeKind = EDGE.OPEN;
  s.farm = 0;
}

/** Farmland: a band around cities (macro distance to dense blocks), its outer edge varied by noise. */
function farmWeight(world: World, x: number, z: number, m: MacroSample): number {
  const edge = 330 + 220 * world.noise.forest(x * 0.4, z * 0.4);
  const inner = smooth(clamp01((m.dist - FARM_MIN) / 60));
  const outer = 1 - smooth(clamp01((m.dist - edge) / 160));
  return inner * outer * (1 - clamp01(m.mtn * 3));
}

const parcel = newParcel();
const edge: NearestEdge = { d: 0, kind: 0 };

/** Fields where the city and the spawn green (weight `green`) leave room: parcel, field kind, border distance and the painted surface. */
function fields(world: World, x: number, z: number, m: MacroSample, s: Sample, green: number): void {
  const farm = farmWeight(world, x, z, m) * (1 - s.city) * (1 - green);
  s.farm = farm;
  if (farm <= 0.02) {
    return;
  }
  parcelAt(world.seed, lp.x, lp.z, parcel);
  const fk = fieldKind(world.seed, parcel.i, parcel.j);
  nearestEdge(world.seed, lp.x, lp.z, parcel, edge);
  s.field = fk;
  s.fieldEdge = edge.d;
  s.edgeKind = edge.kind;
  if (s.cover >= farm) {
    return;
  }
  if (edge.kind === EDGE.TRACK && edge.d < TRACK_WIDTH) {
    s.surf = SURF.DIRT;
    s.cover = farm * smooth(clamp01((TRACK_WIDTH - edge.d + s.jitter * 0.5) / 0.6));
  } else if (fk !== FIELD.COPSE) {
    s.surf = FIELD_KINDS[fk].surface;
    s.cover = farm * smooth(clamp01((edge.d - 1.2 + s.jitter * 0.6) / 1.5));
  }
}

/** Roads flatten the ground towards their baked height, outside the city. Returns the new height. */
function roads(ctx: Ctx, x: number, z: number, height0: number, s: Sample): number {
  let h = height0;
  let road = 0;
  let roadW = 0;
  const r = ctx.roads;
  for (let k = 0; k < r.length; k += 7) {
    const x0 = r[k];
    const z0 = r[k + 1];
    const dx = r[k + 3] - x0;
    const dz = r[k + 4] - z0;
    const hw = r[k + 6];
    const reach = hw + ROAD_FALLOFF;
    const len2 = dx * dx + dz * dz;
    const t = clamp01(len2 > 0 ? ((x - x0) * dx + (z - z0) * dz) / len2 : 0);
    const px = x - (x0 + dx * t);
    const pz = z - (z0 + dz * t);
    const d2 = px * px + pz * pz;
    if (d2 >= reach * reach) {
      continue;
    }
    const d = Math.sqrt(d2);
    const w = smooth(clamp01(1 - (d - hw) / ROAD_FALLOFF)) * (1 - s.city);
    const rh = r[k + 2] + (r[k + 5] - r[k + 2]) * t;
    h = h * (1 - w) + rh * w;
    if (d < hw + 1) {
      road = Math.max(road, (1 - s.city) * clamp01(hw + 1 - d));
    }
    if (w > roadW) {
      roadW = w;
    }
  }
  s.road = road;
  s.roadW = roadW;
  if (road > s.paved) {
    s.paved = road;
  }
  return h;
}
