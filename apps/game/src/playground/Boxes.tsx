// Draws a thing made of boxes (box.ts) as one mesh.
import { useMemo } from 'react';
import * as THREE from 'three/webgpu';
import { tint } from '../world/materials.ts';
import { type Box, cuboid } from './box.ts';
import { merged } from './merged.ts';
import { Thing } from './Thing.tsx';

function part(b: Box): THREE.BufferGeometry {
  const { args, position } = cuboid(b);
  const box = new THREE.BoxGeometry(args[0] * 2, args[1] * 2, args[2] * 2);
  return tint(box, b.colour, b.of ?? 'WOOD')
    .rotateX(b.tilt ?? 0)
    .translate(...position);
}

export function Boxes({ boxes }: { boxes: readonly Box[] }) {
  const geometry = useMemo(() => merged(boxes.map(part)), [boxes]);
  return <Thing geometry={geometry} />;
}
