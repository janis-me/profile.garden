// Garden props of the plots (worldgen features/gardens.ts): flowers, flower and vegetable rows, a table, a birdbath.
// They are small and many, so they stay cheap: octahedra for blooms, a plain strip for rows at mid detail, and nothing
// far away.
import {
  type AssetProps,
  Basin,
  Blob,
  Block,
  Body,
  Disc,
  Frustum,
  Paint,
  Post,
  Span,
  Surface,
  Sway,
  Turned,
  Water,
} from './parts.tsx';

/** Flower colours, by variant. */
const BLOOMS = ['#d8413c', '#f0c53a', '#f2eee4', '#8a5cc8'];
const STEM = '#4f7a32';
const LEAVES = '#5a8a3a';
const OUTER_LEAVES = '#6f9a4c';
const VEGETABLES = ['#7fa56a', '#9cc24a', '#4f8a34'];
const STAKE = '#8a6a44';
const WOOD = '#9a7448';
const IRON = '#3c3e42';
const PARASOLS = ['', '#c8463c', '#4e8a5a'];
const STONE = '#9a978e';

type Vec = [number, number, number];

/** An octahedron: the cheapest round shape (8 triangles). */
function Gem({ at, radii, color }: { at: Vec; radii: Vec; color: string }) {
  return (
    <mesh position={at} scale={radii}>
      <octahedronGeometry args={[1, 0]} />
      <Paint color={color} />
    </mesh>
  );
}

const bloomOf = (variant: number) => BLOOMS[variant] ?? '#d8413c';

/** A clump of flowers, about 0.6 m across. */
export function Flowers({ detail, variant }: AssetProps) {
  if (detail === 2) {
    return null;
  }
  const bloom = bloomOf(variant);
  if (detail === 1) {
    return (
      <Body>
        <Gem at={[0, 0.2, 0]} radii={[0.32, 0.2, 0.32]} color={LEAVES} />
        <Gem at={[0, 0.4, 0]} radii={[0.24, 0.1, 0.24]} color={bloom} />
      </Body>
    );
  }
  const stems: Vec[] = [
    [0.12, 0.5, 0.05],
    [-0.14, 0.42, 0.12],
    [0.02, 0.58, -0.16],
    [-0.08, 0.36, -0.04],
  ];
  return (
    <Body>
      <Surface of="LEAVES">
        <Gem at={[0, 0.12, 0]} radii={[0.3, 0.14, 0.3]} color={LEAVES} />
      </Surface>
      <Sway amount={0.4}>
        {stems.map(([x, y, z]) => (
          <group key={`${x},${z}`}>
            <Frustum x={x} z={z} y0={0.1} y1={y} r0={0.015} r1={0.015} sides={3} color={STEM} />
            <Gem at={[x, y, z]} radii={[0.08, 0.05, 0.08]} color={bloom} />
          </group>
        ))}
      </Sway>
    </Body>
  );
}

/** A bed row of flowers: a clump every post, a coloured strip at mid detail. */
export function FlowerRow({ detail, variant }: AssetProps) {
  if (detail === 2) {
    return null;
  }
  const bloom = bloomOf(variant);
  if (detail === 1) {
    return (
      <Span>
        <Block from={[0, 0, -0.22]} to={[1, 0.28, 0.22]} color={LEAVES} />
        <Block from={[0, 0.28, -0.16]} to={[1, 0.36, 0.16]} color={bloom} />
      </Span>
    );
  }
  return (
    <Post>
      <Surface of="LEAVES">
        <Gem at={[0, 0.14, 0]} radii={[0.22, 0.15, 0.2]} color={LEAVES} />
      </Surface>
      <Sway amount={0.4}>
        <Gem at={[0.08, 0.34, 0.06]} radii={[0.07, 0.05, 0.07]} color={bloom} />
        <Gem at={[-0.07, 0.3, -0.08]} radii={[0.07, 0.05, 0.07]} color={bloom} />
      </Sway>
    </Post>
  );
}

/** A bed row of vegetables: cabbage (0), lettuce (1) or beans on stakes (2). */
export function VegRow({ detail, variant }: AssetProps) {
  const color = VEGETABLES[variant] ?? '#7fa56a';
  const beans = variant === 2;
  if (detail === 2) {
    return null;
  }
  if (detail === 1) {
    return (
      <Span>
        <Block from={[0, 0, -0.2]} to={[1, beans ? 1.2 : 0.25, 0.2]} color={color} />
      </Span>
    );
  }
  if (beans) {
    return (
      <Post>
        <Block from={[-0.02, 0, -0.02]} to={[0.02, 1.5, 0.02]} color={STAKE} />
        <Sway amount={0.3}>
          <Gem at={[0, 0.75, 0]} radii={[0.16, 0.65, 0.16]} color={color} />
        </Sway>
      </Post>
    );
  }
  return (
    <Post>
      <Surface of="LEAVES">
        {/* a head in a collar of open leaves */}
        <Blob at={[0, 0.13, 0]} radii={variant === 0 ? [0.17, 0.16, 0.17] : [0.13, 0.12, 0.13]} color={color} round />
        <Frustum y0={0} y1={0.13} r0={0.06} r1={variant === 0 ? 0.3 : 0.24} sides={7} color={OUTER_LEAVES} />
      </Surface>
    </Post>
  );
}

/** A garden table with two chairs; variants 1 and 2 add a parasol. */
export function Table({ detail, variant }: AssetProps) {
  const parasol = PARASOLS[variant];
  const shade = parasol ? (
    <>
      <Block from={[-0.03, 0.75, -0.03]} to={[0.03, 2.2, 0.03]} color={IRON} />
      <Frustum y0={1.9} y1={2.45} r0={1.5} r1={0} sides={8} color={parasol} />
    </>
  ) : null;
  if (detail === 2) {
    return shade ? <Body>{shade}</Body> : null;
  }
  return (
    <Body>
      <Surface of="WOOD">
        <Block from={[-0.6, 0.62, -0.6]} to={[0.6, 0.68, 0.6]} color={WOOD} />
      </Surface>
      <Block from={[-0.05, 0, -0.05]} to={[0.05, 0.62, 0.05]} color={IRON} />
      {detail === 0 &&
        [-1, 1].map(side => (
          <group key={side}>
            <Surface of="WOOD">
              <Block from={[side * 0.95 - 0.28, 0.36, -0.32]} to={[side * 0.95 + 0.28, 0.41, 0.32]} color={WOOD} />
              <Block from={[side * 1.23 - 0.03, 0.41, -0.32]} to={[side * 1.23 + 0.03, 0.85, 0.32]} color={WOOD} />
            </Surface>
            <Block from={[side * 0.95 - 0.03, 0, -0.03]} to={[side * 0.95 + 0.03, 0.36, 0.03]} color={IRON} />
          </group>
        ))}
      {shade}
    </Body>
  );
}

/** The bowl of the birdbath: outside and rim, the inside under water, and how high the water stands. */
const BATH = {
  level: 0.77,
  rim: [
    [0.1, 0.6],
    [0.25, 0.62],
    [0.45, 0.8],
    [0.4, 0.8],
    [0.38, 0.77],
  ],
  inside: [
    [0.38, 0.77],
    [0.22, 0.65],
    [0, 0.65],
  ],
} as const;

export function Birdbath({ detail }: AssetProps) {
  if (detail === 2) {
    return null;
  }
  return (
    <>
      <Body>
        <Surface of="STONE">
          <Frustum y0={0} y1={0.12} r0={0.3} r1={0.28} sides={6} color={STONE} />
          <Frustum y0={0.12} y1={0.62} r0={0.12} r1={0.1} sides={6} color={STONE} />
          <Turned profile={BATH.rim} sides={8} color={STONE} />
        </Surface>
        <Basin level={BATH.level}>
          <Turned profile={BATH.inside} sides={8} color={STONE} />
        </Basin>
      </Body>
      {detail === 0 ? (
        <Water>
          <Disc y={BATH.level} radius={0.38} sides={8} />
        </Water>
      ) : null}
    </>
  );
}

const REEDS = ['#6f8a3c', '#86924a'];
const CATTAIL = '#5a3a24';

/** A clump of reeds at a pond's edge; variant 1 has cattails. */
export function Reeds({ detail, variant }: AssetProps) {
  if (detail === 2) {
    return null;
  }
  const color = REEDS[variant] ?? '#6f8a3c';
  const stems: Vec[] = [
    [0, 1.3, 0],
    [0.18, 1.05, 0.1],
    [-0.15, 1.15, 0.14],
    [0.08, 0.95, -0.18],
    [-0.12, 1.2, -0.12],
  ];
  return (
    <Body>
      <Sway amount={0.6}>
        {stems.slice(0, detail === 0 ? 5 : 3).map(([x, y, z]) => (
          <group key={`${x},${z}`}>
            <Frustum x={x} z={z} y0={-0.1} y1={y} r0={0.025} r1={0} sides={3} color={color} />
            {variant === 1 && detail === 0 && (
              <Frustum x={x} z={z} y0={y - 0.35} y1={y - 0.15} r0={0.04} r1={0.04} sides={4} color={CATTAIL} />
            )}
          </group>
        ))}
      </Sway>
    </Body>
  );
}
