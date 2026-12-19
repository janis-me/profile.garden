// Plot borders, field borders and retaining walls. Heights are in units of the instance height (y from 0 to 1).
import { type AssetProps, Block, Leafy, Post, Span } from './parts.tsx';

const WOOD = ['#a06e46', '#ebe8de'];
const HEDGES = ['#4a6e34', '#406432'];
const WALLS = ['#968c80', '#807a70', '#969288'];

export function Fence({ detail, variant }: AssetProps) {
  const wood = WOOD[variant] ?? '#a06e46';
  if (detail === 2) {
    return (
      <Span>
        <Block from={[0, 0.5, -0.05]} to={[1, 1, 0.05]} color={wood} />
      </Span>
    );
  }
  return (
    <>
      <Span>
        {[0.55, 0.92].map(y => (
          <Block key={y} from={[0, y - 0.04, -0.04]} to={[1, y + 0.04, 0.04]} color={wood} />
        ))}
      </Span>
      <Post>
        <Block from={[-0.09, 0, -0.09]} to={[0.09, 1, 0.09]} color={wood} />
      </Post>
    </>
  );
}

/** Variant 0: plot hedge, 1: field hedgerow (wider). */
export function Hedge({ detail, variant }: AssetProps) {
  const half = (variant === 1 ? 0.7 : 0.35) * (detail === 2 ? 0.8 : 1);
  return (
    <Span>
      <Leafy>
        <Block from={[0, -0.2, -half]} to={[1, 1, half]} color={HEDGES[variant] ?? '#4a6e34'} />
      </Leafy>
    </Span>
  );
}

/** Variant 0: low plot wall, 1: retaining wall between a terrace and the street, 2: dry stone field wall. */
export function Wall({ variant }: AssetProps) {
  const half = [0.22, 0.3, 0.35][variant] ?? 0.22;
  const sink = variant === 2 ? -0.3 : 0;
  return (
    <Span>
      <Block from={[0, sink, -half]} to={[1, 1, half]} color={WALLS[variant] ?? '#968c80'} />
    </Span>
  );
}
