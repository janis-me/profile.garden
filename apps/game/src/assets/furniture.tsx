// Street and square furniture. Point assets face +x.
import { type AssetProps, Block, Body, Disc, Frustum, Surface } from './parts.tsx';

const IRON = '#3c3e42';
const LIGHT = '#fae4a0';
const BENCH = '#8c623c';
const LEGS = '#464646';
const STONE = '#8a8880';
const WATER = '#467896';

/** Invisible: the game shows the plot's card there (plot/PlotFocus.tsx). */
export function PlotAnchor(_: AssetProps) {
  return null;
}

export function Lamp({ detail }: AssetProps) {
  return (
    <Body>
      <Block from={[-0.07, 0, -0.07]} to={[0.07, 3.6, 0.07]} color={IRON} />
      {detail < 2 && <Block from={[-0.22, 3.6, -0.22]} to={[0.22, 4, 0.22]} color={LIGHT} />}
    </Body>
  );
}

/** For two (avatar/size.ts). */
export function Bench({ detail }: AssetProps) {
  if (detail === 2) {
    return null;
  }
  return (
    <Body>
      <Surface of="WOOD">
        <Block from={[-0.28, 0.36, -1.1]} to={[0.28, 0.44, 1.1]} color={BENCH} />
        <Block from={[-0.34, 0.44, -1.1]} to={[-0.26, 0.9, 1.1]} color={BENCH} />
      </Surface>
      {[-0.95, 0.95].map(z => (
        <Block key={z} from={[-0.2, 0, z - 0.05]} to={[0.2, 0.36, z + 0.05]} color={LEGS} />
      ))}
    </Body>
  );
}

export function Fountain({ detail }: AssetProps) {
  return (
    <Body>
      <Surface of="STONE">
        <Frustum y0={0} y1={0.6} r0={3.2} r1={3.2} sides={8} color={STONE} />
        <Frustum y0={0} y1={1.8} r0={0.35} r1={0.25} sides={6} color={STONE} />
        <Frustum y0={1.7} y1={2} r0={0.6} r1={1.05} sides={8} color={STONE} />
        {detail === 0 ? <Frustum y0={2} y1={2.7} r0={0.16} r1={0.12} sides={6} color={STONE} /> : null}
      </Surface>
      <Surface of="WATER">
        <Disc y={0.62} radius={2.8} sides={8} color={WATER} />
        <Disc y={2.02} radius={0.9} sides={8} color={WATER} />
      </Surface>
      {detail === 0 ? (
        <Surface of="FALL">
          <Frustum y0={0.62} y1={2.02} r0={1.42} r1={1.04} sides={16} color={WATER} />
          <Frustum y0={2.65} y1={3} r0={0.3} r1={0.04} sides={10} color={WATER} />
          <Frustum y0={2.02} y1={2.65} r0={0.46} r1={0.3} sides={10} color={WATER} />
        </Surface>
      ) : null}
    </Body>
  );
}

/** A unit disc; the placement stretches it to the pond's radii. */
export function Pond() {
  return (
    <Body>
      <Surface of="WATER">
        <Disc y={0} radius={1} sides={20} color={WATER} />
      </Surface>
    </Body>
  );
}
