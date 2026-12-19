// Materials of the world's props. The terrain material is in ground/material.ts.
import {
  attribute,
  Fn,
  float,
  floor,
  mix,
  mod,
  modelWorldMatrix,
  mx_cell_noise_float,
  mx_noise_float,
  mx_worley_noise_float,
  positionLocal,
  positionWorld,
  smoothstep,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { windOffset } from '../look/wind.ts';

type V3 = THREE.Node<'vec3'>;

/** Leaf clusters per metre on a hedge's surface. */
const LEAF_CLUSTERS = 7;

/**
 * Leaves on a flat-shaded surface, from world-space noise (no texture, so stretched spans stay even): clusters that
 * are bright in the middle and dark in the gaps, a little hue change per cluster, and fine speckle.
 */
const leaves = Fn(([rgb, p]: [V3, V3]) => {
  const q = p.mul(LEAF_CLUSTERS);
  const gap = smoothstep(0.1, 0.75, mx_worley_noise_float(q));
  const shade = mix(float(1.18), float(0.55), gap);
  const hue = mx_cell_noise_float(floor(q));
  const tinted = mix(rgb, rgb.mul(vec3(1.15, 1.08, 0.7)), hue.mul(0.5));
  const speckle = mx_noise_float(p.mul(40)).mul(0.12).add(1);
  return tinted.mul(shade).mul(speckle);
});

/**
 * Props: flat-shaded vertex colours, one material for every stamped asset. The colour's alpha is the vertex's
 * `surfaceByte` (packages/assets template.ts): the sway weight in the upper 7 bits, which moves it in the wind, and
 * the leafy flag in bit 0. Chunk meshes are only translated, so a world-space offset is also a local one.
 */
export function createPropMaterial(): THREE.Material {
  const material = new THREE.MeshLambertNodeMaterial();
  material.flatShading = true;
  const color = attribute('color', 'vec4');
  const byte = color.a.mul(255).round();
  // decoded per vertex: the byte itself would be interpolated across a triangle whose corners sway differently,
  // and its low bit would flip; the flag is the same on every corner of a part, so it interpolates to itself
  const leafy = varying(mod(byte, 2));
  const sway = floor(byte.div(2)).div(127);
  material.colorNode = vec4(mix(color.rgb, leaves(color.rgb, positionWorld), leafy), 1);
  const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
  material.positionNode = positionLocal.add(windOffset(world, sway));
  return material;
}
