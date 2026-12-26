import { type AssetProps, Blob, Block, Body, Frustum, Surface, Sway } from './parts.tsx';

const BARK = '#6e4d33';
const LEAVES = ['#5f9a44', '#79a848', '#4d8c48', '#94a24a'];
const NEEDLES = ['#3b7449', '#336a45'];
const FRUIT_LEAVES = ['#6ba046', '#7aac4c'];
const FRUIT = '#d8463a';
const BUSHES = ['#6aa04a', '#80a84c', '#5c964c'];
const TIERS = [0, 1, 2, 3, 4] as const;

type Vec = [number, number, number];

/** A body of leaves; near the player it is rough, with loose leaves around it. */
function Leaves({ at, radii, color, near }: { at: Vec; radii: Vec; color: string; near: boolean }) {
  const [x, y, z] = radii;
  return (
    <>
      <Surface of="LEAVES">
        <Blob at={at} radii={radii} color={color} rough={near ? 0.13 : 0} round />
      </Surface>
      {near ? (
        <Surface of="TUFT">
          <Blob at={at} radii={[x + 0.14, y + 0.14, z + 0.14]} color={color} rough={0.13} round />
        </Surface>
      ) : null}
    </>
  );
}

/** The clumps of a crown near the player: offset from its middle and radius, in crown sizes. */
const CLUMPS: readonly (readonly [x: number, y: number, z: number, r: number])[] = [
  [1.45, 1.05, 0.2, 1.6],
  [-1.35, 0.55, 1.05, 1.6],
  [-0.35, 0.35, -1.65, 1.55],
  [0.1, 1.85, 0.25, 1.6],
];

function Crown({ detail, color, size = 1 }: { detail: AssetProps['detail']; color: string; size?: number }) {
  const cy = 4.6 * size;
  const far = detail === 2;
  const near = detail === 0;
  return (
    <>
      <Surface of="BARK">
        <Frustum
          y0={far ? 0 : -0.3}
          y1={far ? 2 * size : cy}
          r0={0.34 * size}
          r1={0.2 * size}
          sides={far ? 3 : 6}
          color={BARK}
        />
        {near ? <Frustum y0={-0.3} y1={0.45 * size} r0={0.62 * size} r1={0.3 * size} sides={5} color={BARK} /> : null}
      </Surface>
      <Sway>
        <Leaves at={[0, cy, 0]} radii={[2.5 * size, 1.9 * size, 2.5 * size]} color={color} near={near} />
        {near &&
          CLUMPS.map(([x, y, z, r]) => (
            <Leaves
              key={x}
              at={[x * size, cy + y * size, z * size]}
              radii={[r * size, r * 0.86 * size, r * size]}
              color={color}
              near
            />
          ))}
        {detail === 1 && (
          <Leaves
            at={[1.1 * size, cy + 1.3 * size, 0]}
            radii={[1.8 * size, 1.6 * size, 1.8 * size]}
            color={color}
            near={false}
          />
        )}
      </Sway>
    </>
  );
}

export function Broadleaf({ detail, variant }: AssetProps) {
  return (
    <Body>
      <Crown detail={detail} color={LEAVES[variant] ?? '#5f9a44'} />
    </Body>
  );
}

export function FruitTree({ detail, variant }: AssetProps) {
  const size = 0.55;
  return (
    <Body>
      <Crown detail={detail} color={FRUIT_LEAVES[variant] ?? '#6ba046'} size={size} />
      {detail === 0 &&
        [0, 1, 2].map(k => {
          const x = Math.cos(k * 2.1) * 1.3;
          const z = Math.sin(k * 2.1) * 1.3;
          const y = 4.6 * size - 0.4 + k * 0.3;
          return <Block key={k} from={[x - 0.12, y, z - 0.12]} to={[x + 0.12, y + 0.24, z + 0.12]} color={FRUIT} />;
        })}
    </Body>
  );
}

export function Conifer({ detail, variant }: AssetProps) {
  const height = 10;
  const near = detail === 0;
  const tiers = near ? 5 : 3;
  const needles = NEEDLES[variant] ?? '#3b7449';
  if (detail === 2) {
    return (
      <Body>
        <Surface of="LEAVES">
          <Sway amount={0.6}>
            <Frustum y0={1} y1={height} r0={2.2} r1={0} sides={5} color={needles} />
          </Sway>
        </Surface>
      </Body>
    );
  }
  return (
    <Body>
      <Surface of="BARK">
        <Frustum y0={-0.3} y1={2} r0={0.34} r1={0.24} sides={5} color={BARK} />
      </Surface>
      <Sway amount={0.6}>
        {TIERS.slice(0, tiers).map(t => {
          const at = t / tiers;
          const y0 = 1.3 + at * (height - 2.6);
          const y1 = Math.min(height, y0 + (height / tiers) * 1.75);
          const r = 2.5 - at * 1.9;
          return (
            <group key={t}>
              <Surface of="LEAVES">
                <Frustum y0={y0} y1={y1} r0={r} r1={0.12} sides={near ? 10 : 7} color={needles} />
              </Surface>
              {near ? (
                <Surface of="TUFT">
                  <Frustum y0={y0 - 0.22} y1={y1} r0={r + 0.24} r1={0.2} sides={10} color={needles} />
                </Surface>
              ) : null}
            </group>
          );
        })}
      </Sway>
    </Body>
  );
}

export function Bush({ detail, variant }: AssetProps) {
  if (detail === 2) {
    return null;
  }
  const color = BUSHES[variant] ?? '#6aa04a';
  const near = detail === 0;
  return (
    <Body>
      <Sway amount={0.5}>
        <Leaves at={[0, 0.5, 0]} radii={[0.85, 0.7, 0.85]} color={color} near={near} />
        {near ? (
          <>
            <Leaves at={[0.4, 0.72, 0.25]} radii={[0.52, 0.45, 0.52]} color={color} near />
            <Leaves at={[-0.42, 0.62, -0.2]} radii={[0.5, 0.42, 0.5]} color={color} near />
          </>
        ) : null}
      </Sway>
    </Body>
  );
}
