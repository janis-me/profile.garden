// Plot borders, field borders and retaining walls. Heights are in units of the instance height (y from 0 to 1).
import { type AssetProps, Block, Post, Span, Surface } from './parts.tsx';

const WOOD = ['#a06e46', '#ebe8de'];
const HEDGES = ['#4a6e34', '#406432'];
const WALLS = ['#968c80', '#807a70', '#969288'];

export function Fence({ detail, variant }: AssetProps) {
  const wood = WOOD[variant] ?? '#a06e46';
  if (detail === 2) {
    return (
      <Span>
        <Surface of="WOOD">
          <Block from={[0, 0.5, -0.05]} to={[1, 1, 0.05]} color={wood} />
        </Surface>
      </Span>
    );
  }
  return (
    <>
      <Span>
        <Surface of="WOOD">
          {[0.5, 0.86].map(y => (
            <Block key={y} from={[0, y - 0.06, -0.035]} to={[1, y + 0.06, 0.035]} color={wood} />
          ))}
        </Surface>
      </Span>
      <Post>
        <Surface of="WOOD">
          <Block from={[-0.08, 0, -0.08]} to={[0.08, 0.98, 0.08]} color={wood} />
          <Block from={[-0.1, 0.98, -0.1]} to={[0.1, 1.05, 0.1]} color={wood} />
        </Surface>
      </Post>
    </>
  );
}

/** Variant 0: plot hedge, 1: field hedgerow (wider). */
export function Hedge({ detail, variant }: AssetProps) {
  const half = (variant === 1 ? 0.7 : 0.35) * (detail === 2 ? 0.8 : 1);
  return (
    <Span>
      <Surface of="LEAVES">
        <Block from={[0, -0.2, -half]} to={[1, 1, half]} color={HEDGES[variant] ?? '#4a6e34'} />
      </Surface>
    </Span>
  );
}

/** Variant 0: low plot wall, 1: retaining wall between a terrace and the street, 2: dry stone field wall. */
export function Wall({ variant }: AssetProps) {
  const half = [0.22, 0.3, 0.35][variant] ?? 0.22;
  const sink = variant === 2 ? -0.3 : 0;
  return (
    <Span>
      <Surface of="STONE">
        <Block from={[0, sink, -half]} to={[1, 1, half]} color={WALLS[variant] ?? '#968c80'} />
      </Surface>
    </Span>
  );
}
