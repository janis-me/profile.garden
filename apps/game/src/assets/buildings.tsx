import { useMemo } from 'react';
import * as THREE from 'three/webgpu';
import { type AssetProps, Block, Body, Paint } from './parts.tsx';

const BARN_WALLS = '#963a2c';
const BARN_ROOF = '#46403e';
const SHED_WALLS = '#806446';
const SHED_ROOF = '#504642';

/** A gable roof: a triangular prism along x, base width `width`, ridge `rise` above the eaves at height `y`. */
function Gable({
  length,
  width,
  rise,
  y,
  color,
}: {
  length: number;
  width: number;
  rise: number;
  y: number;
  color: string;
}) {
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-width / 2, 0);
    s.lineTo(width / 2, 0);
    s.lineTo(0, rise);
    s.closePath();
    return s;
  }, [width, rise]);
  return (
    <mesh position={[-length / 2, y, 0]} rotation-y={Math.PI / 2}>
      <extrudeGeometry args={[shape, { depth: length, bevelEnabled: false }]} />
      <Paint color={color} />
    </mesh>
  );
}

/** A barn, long side along +x. */
export function Barn({ detail }: AssetProps) {
  return (
    <Body>
      <Block from={[-7, -0.5, -4.5]} to={[7, 3.4, 4.5]} color={BARN_WALLS} />
      {detail < 2 && <Gable length={14.8} width={9.8} rise={2.6} y={3.4} color={BARN_ROOF} />}
    </Body>
  );
}

export function Shed() {
  return (
    <Body>
      <Block from={[-1.6, -0.3, -1.2]} to={[1.6, 2.2, 1.2]} color={SHED_WALLS} />
      <Block from={[-1.8, 2.2, -1.45]} to={[1.8, 2.4, 1.45]} color={SHED_ROOF} />
    </Body>
  );
}
