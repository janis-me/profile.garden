import { type AssetProps, Blob, Body, Surface } from './parts.tsx';

const STONE = '#8a8880';
const SHAPES: [number, number, number][] = [
  [1.1, 0.65, 0.85],
  [0.85, 0.6, 1.15],
];

function Stone({ radius, variant, detail }: AssetProps & { radius: number }) {
  const [x, y, z] = SHAPES[variant] ?? [1, 0.65, 1];
  return (
    <Body>
      <Surface of="STONE">
        <Blob
          at={[0, 0.15 * radius, 0]}
          radii={[x * radius, y * radius, z * radius]}
          color={STONE}
          rough={detail === 0 ? 0.12 : 0}
        />
      </Surface>
    </Body>
  );
}

/** Small rocks are only drawn near the player. */
export const Rock = ({ detail, variant }: AssetProps) =>
  detail === 0 ? <Stone radius={0.9} variant={variant} detail={detail} /> : null;
export const Boulder = (props: AssetProps) => <Stone radius={1} {...props} />;
