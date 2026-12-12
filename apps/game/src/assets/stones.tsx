import { type AssetProps, Blob, Body } from './parts.tsx';

const STONE = '#8a8880';
const SHAPES: [number, number, number][] = [
  [1.1, 0.65, 0.85],
  [0.85, 0.6, 1.15],
];

function Stone({ radius, variant }: { radius: number; variant: number }) {
  const [x, y, z] = SHAPES[variant] ?? [1, 0.65, 1];
  return (
    <Body>
      <Blob at={[0, 0.15 * radius, 0]} radii={[x * radius, y * radius, z * radius]} color={STONE} />
    </Body>
  );
}

/** Small rocks are only drawn near the player. */
export const Rock = ({ detail, variant }: AssetProps) =>
  detail === 0 ? <Stone radius={0.9} variant={variant} /> : null;
export const Boulder = ({ variant }: AssetProps) => <Stone radius={1} variant={variant} />;
