// Street and square furniture. Point assets face +x.
import { SCREEN_FACE } from '../screens/face.ts';
import { type AssetProps, Basin, Block, Body, Disc, Frustum, Surface, Turned, Water } from './parts.tsx';

const IRON = '#3c3e42';
const LIGHT = '#fae4a0';
const BENCH = '#8c623c';
const LEGS = '#464646';
const STONE = '#8a8880';
const FALLING = '#7fd0cf';
const CASE = '#a5683c';
const GLASS = '#1c2433';
const BRASS = '#d9b36a';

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

/** The two basins of the fountain: outside and rim, the inside under water, and how high the water stands. */
const POOL = {
  level: 0.54,
  rim: [
    [3.2, 0],
    [3.2, 0.6],
    [2.8, 0.6],
    [2.75, 0.54],
  ],
  inside: [
    [2.75, 0.54],
    [2.4, 0.2],
    [0, 0.2],
  ],
} as const;
const BOWL = {
  level: 1.94,
  rim: [
    [0.25, 1.68],
    [0.6, 1.68],
    [1.05, 2],
    [0.95, 2],
    [0.92, 1.94],
  ],
  inside: [
    [0.92, 1.94],
    [0.7, 1.78],
    [0, 1.78],
  ],
} as const;

export function Fountain({ detail }: AssetProps) {
  return (
    <>
      <Body>
        <Surface of="STONE">
          <Turned profile={POOL.rim} sides={8} color={STONE} />
          <Frustum y0={0} y1={1.7} r0={0.35} r1={0.25} sides={6} color={STONE} />
          <Turned profile={BOWL.rim} sides={8} color={STONE} />
          {detail === 0 ? <Frustum y0={1.78} y1={2.7} r0={0.16} r1={0.12} sides={6} color={STONE} /> : null}
        </Surface>
        {[POOL, BOWL].map(({ level, inside }) => (
          <Basin key={level} level={level}>
            <Turned profile={inside} sides={8} color={STONE} />
          </Basin>
        ))}
        {/* A whole sheet at the edge, before it breaks into streams: it hides the dark underside of the bowl. It lies
            against the streams, as ambient occlusion blackens whatever is a little way behind them. */}
        {detail === 0 ? <Frustum y0={1.68} y1={2.019} r0={1.121} r1={1.036} sides={16} color={FALLING} open /> : null}
        {detail === 0 ? (
          <Surface of="FALL">
            <Frustum y0={0.5} y1={2.02} r0={1.42} r1={1.04} sides={16} color={FALLING} open />
            <Frustum y0={2.65} y1={3} r0={0.3} r1={0.04} sides={10} color={FALLING} open />
            <Frustum y0={1.9} y1={2.65} r0={0.46} r1={0.3} sides={10} color={FALLING} open />
          </Surface>
        ) : null}
      </Body>
      {detail < 2 ? (
        <Water>
          <Disc y={POOL.level} radius={2.75} sides={8} />
          <Disc y={BOWL.level} radius={0.92} sides={8} />
        </Water>
      ) : null}
    </>
  );
}

/**
 * An old television on legs. Its glass is dark here: what the owner chose is drawn in front of it for the ones near the
 * player (screens/PlotScreens.tsx).
 */
export function Screen({ detail }: AssetProps) {
  const { x, y, width, height } = SCREEN_FACE;
  const [w, h] = [width / 2, height / 2];
  return (
    <Body>
      <Surface of="WOOD">
        <Block from={[-0.24, y - h - 0.14, -w - 0.14]} to={[x - 0.06, y + h + 0.14, w + 0.14]} color={CASE} />
      </Surface>
      <Block from={[x - 0.07, y - h, -w]} to={[x - 0.03, y + h, w]} color={GLASS} />
      {detail < 2
        ? [-w + 0.1, w - 0.1].map(z => (
            <Block key={z} from={[-0.16, 0, z - 0.05]} to={[0.12, y - h - 0.14, z + 0.05]} color={LEGS} />
          ))
        : null}
      {detail === 0 ? (
        <>
          {[-1, 1].map(side => (
            <group key={side} position={[-0.05, y + h + 0.12, side * 0.08]} rotation-x={side * 0.55}>
              <Block from={[-0.02, 0, -0.02]} to={[0.02, 0.55, 0.02]} color={IRON} />
            </group>
          ))}
          {[w - 0.08, w - 0.26].map(z => (
            <Block key={z} from={[x - 0.06, y - h - 0.1, z - 0.04]} to={[x, y - h - 0.03, z + 0.04]} color={BRASS} />
          ))}
        </>
      ) : null}
    </Body>
  );
}

/**
 * Only the water: worldgen digs the basin and the ground shows its depth (world/ground/material.ts). A unit disc, which
 * the placement stretches to the pond's radii. From far away the colour of the ground is enough.
 */
export function Pond({ detail }: AssetProps) {
  return detail < 2 ? (
    <Water>
      <Disc y={0} radius={1} sides={20} />
    </Water>
  ) : null;
}
