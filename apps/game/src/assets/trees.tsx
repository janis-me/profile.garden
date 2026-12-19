import { type AssetProps, Blob, Block, Body, Frustum, Sway } from './parts.tsx';

const BARK = '#604630';
const LEAVES = ['#568038', '#688c34', '#48763c', '#808c38'];
const NEEDLES = ['#345c3a', '#2e5434'];
const FRUIT_LEAVES = ['#608c3c', '#6c9440'];
const FRUIT = '#c83c32';
const BUSHES = ['#62923e', '#749642', '#588446'];

function Crown({ detail, color, size = 1 }: { detail: AssetProps['detail']; color: string; size?: number }) {
  const cy = 4.6 * size;
  if (detail === 2) {
    return (
      <>
        <Frustum y0={0} y1={2 * size} r0={0.3 * size} r1={0.25 * size} sides={3} color={BARK} />
        <Sway>
          <Blob at={[0, cy, 0]} radii={[2.8 * size, 2.2 * size, 2.8 * size]} color={color} />
        </Sway>
      </>
    );
  }
  return (
    <>
      <Frustum y0={-0.3} y1={cy} r0={0.32 * size} r1={0.2 * size} sides={5} color={BARK} />
      <Sway>
        <Blob at={[0, cy, 0]} radii={[2.8 * size, 2.3 * size, 2.8 * size]} color={color} />
        <Blob at={[1.3 * size, cy + 1.3 * size, 0]} radii={[1.8 * size, 1.6 * size, 1.8 * size]} color={color} />
      </Sway>
    </>
  );
}

export function Broadleaf({ detail, variant }: AssetProps) {
  return (
    <Body>
      <Crown detail={detail} color={LEAVES[variant] ?? '#568038'} />
    </Body>
  );
}

export function FruitTree({ detail, variant }: AssetProps) {
  const size = 0.55;
  return (
    <Body>
      <Crown detail={detail} color={FRUIT_LEAVES[variant] ?? '#608c3c'} size={size} />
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
  const needles = NEEDLES[variant] ?? '#345c3a';
  if (detail === 2) {
    return (
      <Body>
        <Sway amount={0.6}>
          <Frustum y0={1} y1={height} r0={2.2} r1={0} sides={5} color={needles} />
        </Sway>
      </Body>
    );
  }
  return (
    <Body>
      <Frustum y0={-0.3} y1={2} r0={0.3} r1={0.22} sides={5} color={BARK} />
      <Sway amount={0.6}>
        {[0, 1, 2].map(t => {
          const y0 = 1.6 + t * (height - 2) * 0.27;
          const y1 = y0 + (height - 1.6) * (0.55 - t * 0.08);
          return <Frustum key={t} y0={y0} y1={y1} r0={2.4 - t * 0.6} r1={0} sides={7} color={needles} />;
        })}
      </Sway>
    </Body>
  );
}

export function Bush({ detail, variant }: AssetProps) {
  if (detail === 2) {
    return null;
  }
  return (
    <Body>
      <Sway amount={0.5}>
        <Blob at={[0, 0.55, 0]} radii={[0.9, 0.8, 0.9]} color={BUSHES[variant] ?? '#62923e'} />
      </Sway>
    </Body>
  );
}
