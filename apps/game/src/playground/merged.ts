import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type * as THREE from 'three/webgpu';

/** Merges the parts into one geometry and frees them. */
export function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geometry = mergeGeometries(parts);
  for (const p of parts) {
    p.dispose();
  }
  return geometry;
}
