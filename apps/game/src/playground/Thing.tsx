// A thing on the green as one mesh.
import { useEffect, useMemo } from 'react';
import type * as THREE from 'three/webgpu';
import { createThingMaterial } from '../world/materials.ts';

/** Owns the geometry it is given: frees it when it changes or the thing goes. */
export function Thing({ geometry }: { geometry: THREE.BufferGeometry }) {
  const material = useMemo(createThingMaterial, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}
