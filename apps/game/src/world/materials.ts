// Materials of the world's props. The terrain material is in ground/material.ts.
import { BASIN_DEPTH, SURFACE, surfaceByte } from '@profile-garden/assets';
import {
  attribute,
  cameraPosition,
  Fn,
  float,
  floor,
  If,
  max,
  mix,
  mod,
  modelWorldMatrix,
  normalFlat,
  normalize,
  normalLocal,
  normalWorldGeometry,
  positionGeometry,
  positionLocal,
  positionWorld,
  select,
  transformNormalToView,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { CUBES, type Grain, grain, patches } from '../look/pixels.ts';
import { rising } from '../look/reveal.ts';
import { createWaterMaterial, FOAM, fallingWater, streams, underWater } from '../look/water.ts';
import { windOffset } from '../look/wind.ts';

type V3 = THREE.Node<'vec3'>;
type F = THREE.Node<'float'>;

/** Shadow and light of foliage: cool in the gaps, warm where the sun is. */
const LEAF_SHADES = [vec3(0.42, 0.6, 0.62), vec3(1.7, 1.45, 0.95)] as const;
/** Leaves are larger than the grain of everything else: cubes per metre. */
const LEAF_CUBES = 8;

const is = (kind: F, surface: number) => kind.sub(surface).abs().lessThan(0.5);
const leafy = (kind: F) => is(kind, SURFACE.LEAVES).or(is(kind, SURFACE.TUFT));

/** The cubes of a surface; the colour, the normal and the gaps all ask for them, so they are worked out once. */
const grainOf = (kind: F, at: V3, normal: V3): Grain =>
  grain(at, normal, select(leafy(kind), float(LEAF_CUBES), float(CUBES)).toVar());

/**
 * The colour of a prop: its own, in the shades of its surface. `at` is the point at rest, so nothing swims in wind. The
 * kinds only choose numbers for one look at the noise, which is cheaper than a branch with its own noise for each.
 * `depth` is that of the water over a BASIN (m).
 */
function surfaceColour(rgb: V3, kind: F, g: Grain, at: V3, normal: V3, depth: F): V3 {
  return Fn(() => {
    const size = vec3(0.6).toVar();
    const steps = float(5).toVar();
    const ragged = float(0.6).toVar();
    const dark = vec3(LEAF_SHADES[0]).toVar();
    const light = vec3(LEAF_SHADES[1]).toVar();
    If(is(kind, SURFACE.BARK), () => {
      size.assign(vec3(0.16, 0.9, 0.16));
      steps.assign(4);
      ragged.assign(0.5);
      dark.assign(vec3(0.68));
      light.assign(vec3(1.25));
    })
      .ElseIf(is(kind, SURFACE.WOOD), () => {
        size.assign(vec3(0.8, 0.14, 0.8));
        steps.assign(3);
        ragged.assign(0.4);
        dark.assign(vec3(0.8));
        light.assign(vec3(1.16));
      })
      .ElseIf(is(kind, SURFACE.STONE).or(is(kind, SURFACE.BASIN)), () => {
        size.assign(vec3(0.5));
        steps.assign(4);
        dark.assign(vec3(0.74, 0.76, 0.8));
        light.assign(vec3(1.16, 1.13, 1.06));
      });
    const out = rgb.mul(mix(dark, light, patches(g, size, steps, ragged))).toVar();
    If(leafy(kind), () => {
      // the lower half of a crown is in its own shade
      out.mulAssign(mix(0.6, 1.15, normal.y.mul(0.5).add(0.5)));
    })
      .ElseIf(is(kind, SURFACE.PLAIN), () => {
        out.assign(rgb.mul(mix(1, g.random.x.mul(0.16).add(0.92), g.near)));
      })
      .ElseIf(is(kind, SURFACE.BASIN), () => {
        const slope = normal.xz.length().div(max(normal.y, 0.1));
        out.assign(underWater(out, at.xz, depth, slope, cameraPosition.sub(at).length(), float(FOAM.basin)));
      })
      .ElseIf(is(kind, SURFACE.FALL), () => {
        out.assign(fallingWater(at));
      });
    return out;
  })();
}

/** Where a surface has gaps: loose leaves (fewer with distance, until none is left) and the streams of a fountain. */
const gapMask = (kind: F, g: Grain, at: V3) =>
  Fn(() => {
    const there = is(kind, SURFACE.TUFT)
      .not()
      .or(g.random.x.lessThan(g.near.mul(0.42)))
      .toVar();
    If(is(kind, SURFACE.FALL), () => {
      there.assign(streams(at).greaterThan(0));
    });
    return there;
  })();

/** Round bodies of leaves are lit by their own normals, bent a little per leaf; everything else face by face. */
const propNormal = (kind: F, g: Grain, normal: V3): V3 =>
  select(leafy(kind), transformNormalToView(normalize(normal.add(g.random.sub(0.5).mul(g.near.mul(0.7))))), normalFlat);

/** The colour of a vertex, and what its alpha says: the kind of surface and a weight. */
function vertexSurface() {
  const color = attribute('color', 'vec4');
  const byte = color.a.mul(255).round();
  // decoded per vertex: the byte itself would be interpolated across a triangle whose corners sway differently; the
  // kind is the same on every corner of a part, so it interpolates to itself
  const surface = mod(byte, 16);
  const weight = floor(byte.div(16)).div(15);
  return { color, surface, weight, kind: varying(surface), depth: varying(weight.mul(BASIN_DEPTH)) };
}

/**
 * The same look for single things that stand still in the world, at any turn; `tint` gives their geometry its colours.
 * Colour and surface have to come from the vertices: as constants every colour is a shader of its own, and the maths
 * with a constant depth is refused by Firefox (naga: "Abstract types may only appear in constant expressions").
 */
export function createThingMaterial(): THREE.Material {
  const material = new THREE.MeshLambertNodeMaterial();
  const { color, kind, depth } = vertexSurface();
  const g = grainOf(kind, positionWorld, normalWorldGeometry);
  material.normalNode = normalFlat;
  material.colorNode = vec4(surfaceColour(color.rgb, kind, g, positionWorld, normalWorldGeometry, depth), 1);
  return material;
}

/** Makes all of a geometry one colour and one surface. */
export function tint<G extends THREE.BufferGeometry>(geometry: G, colour: string, surface: keyof typeof SURFACE): G {
  const { r, g, b } = new THREE.Color(colour);
  const vertex = [r, g, b, surfaceByte(0, SURFACE[surface]) / 255];
  const count = geometry.getAttribute('position').count;
  const colours = Float32Array.from({ length: count * 4 }, (_, i) => vertex[i % 4] ?? 0);
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 4));
  return geometry;
}

/**
 * Props: flat-shaded vertex colours, one material for every stamped asset. The colour's alpha is the vertex's
 * `surfaceByte` (packages/assets template.ts): a weight and the kind of surface. The weight moves it in the wind, or is
 * the depth of the water over a basin.
 * Chunk meshes are only translated, so a world-space offset is also a local one.
 */
export function createPropMaterial(): THREE.Material {
  const material = new THREE.MeshLambertNodeMaterial();
  const { color, surface, weight, kind, depth } = vertexSurface();
  const rest = varying(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz);
  const g = grainOf(kind, rest, normalLocal);
  material.colorNode = vec4(surfaceColour(color.rgb, kind, g, rest, normalLocal, depth), 1);
  material.normalNode = propNormal(kind, g, normalLocal);
  material.maskNode = gapMask(kind, g, rest);
  const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
  const sway = select(is(surface, SURFACE.BASIN), 0, weight);
  material.positionNode = rising(positionLocal.add(windOffset(world, sway)), world);
  return material;
}

/** The water of ponds and basins, which comes out of the ground with them. The sea does not (Water.tsx). */
export function createPondMaterial(): THREE.Material {
  const material = createWaterMaterial();
  material.positionNode = rising(positionLocal, modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz);
  return material;
}
