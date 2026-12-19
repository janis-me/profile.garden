// Materials of the world's props. The terrain material is in ground/material.ts.
import { attribute, modelWorldMatrix, positionLocal, vec4 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { windOffset } from '../look/wind.ts';

/**
 * Props: flat-shaded vertex colours, one material for every stamped asset. The colour's alpha is the vertex's sway
 * weight (packages/assets template.ts), which moves it in the wind. Chunk meshes are only translated, so a world-space
 * offset is also a local one.
 */
export function createPropMaterial(): THREE.Material {
  const material = new THREE.MeshLambertNodeMaterial();
  material.flatShading = true;
  const color = attribute('color', 'vec4');
  material.colorNode = vec4(color.rgb, 1);
  const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
  material.positionNode = positionLocal.add(windOffset(world, color.a));
  return material;
}
