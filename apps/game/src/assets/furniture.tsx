// Street and square furniture. Point assets face +x.
import { type AssetProps, Block, Body, Disc, Frustum } from './parts.tsx';

const POST = '#6e5032';
const BOARD = '#785a37';
const IRON = '#3c3e42';
const LIGHT = '#fae4a0';
const BENCH = '#8c623c';
const LEGS = '#464646';
const STONE = '#8a8880';
const WATER = '#467896';

/** The name label is drawn over the board by the game (signs/SignPool.ts). */
export function Sign({ detail }: AssetProps) {
  return (
    <Body>
      <Block from={[-0.06, 0, -0.06]} to={[0.06, detail === 2 ? 2 : 1.5, 0.06]} color={POST} />
      {detail < 2 && <Block from={[-0.04, 1.5, -0.9]} to={[0.04, 2, 0.9]} color={BOARD} />}
    </Body>
  );
}

export function Lamp({ detail }: AssetProps) {
  return (
    <Body>
      <Block from={[-0.07, 0, -0.07]} to={[0.07, 3.6, 0.07]} color={IRON} />
      {detail < 2 && <Block from={[-0.22, 3.6, -0.22]} to={[0.22, 4, 0.22]} color={LIGHT} />}
    </Body>
  );
}

export function Bench({ detail }: AssetProps) {
  if (detail === 2) {
    return null;
  }
  return (
    <Body>
      <Block from={[-0.22, 0.4, -0.8]} to={[0.22, 0.48, 0.8]} color={BENCH} />
      <Block from={[-0.26, 0.48, -0.8]} to={[-0.18, 0.9, 0.8]} color={BENCH} />
      {[-0.7, 0.7].map(z => (
        <Block key={z} from={[-0.05, 0, z - 0.05]} to={[0.05, 0.4, z + 0.05]} color={LEGS} />
      ))}
    </Body>
  );
}

export function Fountain() {
  return (
    <Body>
      <Frustum y0={0} y1={0.6} r0={3.2} r1={3.2} sides={8} color={STONE} />
      <Disc y={0.62} radius={2.8} sides={8} color={WATER} />
      <Frustum y0={0} y1={1.8} r0={0.35} r1={0.25} sides={6} color={STONE} />
      <Frustum y0={1.8} y1={2.1} r0={1} r1={0.9} sides={8} color={STONE} />
    </Body>
  );
}

/** A unit disc; the placement stretches it to the pond's radii. */
export function Pond() {
  return (
    <Body>
      <Disc y={0} radius={1} sides={20} color={WATER} />
    </Body>
  );
}
