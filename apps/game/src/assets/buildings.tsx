import { useMemo } from 'react';
import * as THREE from 'three/webgpu';
import { type AssetProps, Block, Body, Paint, Surface } from './parts.tsx';

const BARN_WALLS = '#b04a36';
const BARN_ROOF = '#46403e';
const SHED_WALLS = '#a8794c';
const SHED_ROOF = '#7a4a3a';
const TRIM = '#e4dcc8';
const GATE = '#7a3226';
const IRON = '#3c3e42';
const GLASS = '#8fc3d0';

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
      <Surface of="BARK">
        <Block from={[-7, -0.5, -4.5]} to={[7, 3.4, 4.5]} color={BARN_WALLS} />
      </Surface>
      <Surface of="WOOD">
        {detail < 2 && <Gable length={14.8} width={9.8} rise={2.6} y={3.4} color={BARN_ROOF} />}
      </Surface>
      {detail === 0 && <BarnTrim />}
    </Body>
  );
}

/** White frames, a gate and a hatch on the front. */
function BarnTrim() {
  return (
    <Surface of="WOOD">
      {[-4.52, 4.52].map(z => (
        <group key={z}>
          <Block from={[-1.7, 0, z - 0.06]} to={[1.7, 2.7, z + 0.06]} color={TRIM} />
          <Block from={[-1.5, 0, z - 0.09]} to={[-0.06, 2.5, z + 0.09]} color={GATE} />
          <Block from={[0.06, 0, z - 0.09]} to={[1.5, 2.5, z + 0.09]} color={GATE} />
          {[-6.9, 6.9].map(x => (
            <Block key={x} from={[x - 0.15, 0, z - 0.05]} to={[x + 0.15, 3.4, z + 0.05]} color={TRIM} />
          ))}
        </group>
      ))}
    </Surface>
  );
}

export function Shed({ detail }: AssetProps) {
  return (
    <Body>
      <Surface of="BARK">
        <Block from={[-1.6, -0.3, -1.2]} to={[1.6, 2.2, 1.2]} color={SHED_WALLS} />
      </Surface>
      <Surface of="WOOD">
        <Block from={[-1.8, 2.2, -1.45]} to={[1.8, 2.4, 1.45]} color={SHED_ROOF} />
        {detail === 0 ? (
          <>
            <Block from={[1.58, 0, -0.42]} to={[1.64, 1.75, 0.42]} color={TRIM} />
            <Block from={[1.6, 0, -0.34]} to={[1.68, 1.67, 0.34]} color={GATE} />
            <Block from={[1.66, 0.8, 0.18]} to={[1.72, 0.9, 0.26]} color={IRON} />
            <Block from={[-0.5, 1, 1.18]} to={[0.5, 1.7, 1.24]} color={TRIM} />
          </>
        ) : null}
      </Surface>
      {detail === 0 ? <Block from={[-0.4, 1.1, 1.2]} to={[0.4, 1.6, 1.26]} color={GLASS} /> : null}
    </Body>
  );
}
