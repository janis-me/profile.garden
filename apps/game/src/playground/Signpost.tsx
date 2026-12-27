// The signpost where the road to the town begins. Its boards are arrows with a name, readable from both sides.
import { useCallback, useMemo } from 'react';
import { usePainted } from '../world/usePainted.ts';
import { Boxes } from './Boxes.tsx';
import type { Box } from './box.ts';
import { FOOT } from './layout.ts';

const POST = '#7d4c2b';
const BOARDS = ['#c98f56', '#b87d47', '#c98f56'] as const;
const CAP = '#c25a45';
const INK = '#3b2314';
/** The boards: length, height, the first one's middle above the ground and the distance to the next (m). */
const BOARD = { length: 2.5, height: 0.46, top: 2.55, step: 0.56 } as const;
const FACE = 0.09;
/** Canvas pixels per metre: those of the props around it. */
const PIXELS = 56;

export interface Direction {
  text: string;
  /** Points to local -z, or to +z. */
  to: 'left' | 'right';
}

/** The front is at +x, where local -z is to the right of the reader. */
const pointing = (to: Direction['to']): 1 | -1 => (to === 'left' ? 1 : -1);

function boxesOf(directions: readonly Direction[]): Box[] {
  return [
    { from: [-0.09, -FOOT, -0.09], to: [0.09, 2.95, 0.09], colour: POST },
    { from: [-0.14, 2.95, -0.14], to: [0.14, 3.05, 0.14], colour: CAP },
    ...directions.flatMap(({ to }, i): Box[] => {
      const y = BOARD.top - i * BOARD.step;
      const colour = BOARDS[i % BOARDS.length] ?? POST;
      const s = pointing(to);
      const middle = s * 0.35;
      const half = BOARD.height / 2;
      const span = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)] as const;
      // the tip narrows in two steps
      const steps = [
        [middle - (s * BOARD.length) / 2, middle + (s * BOARD.length) / 2, half],
        [middle + (s * BOARD.length) / 2, middle + s * (BOARD.length / 2 + 0.12), half * 0.62],
        [middle + s * (BOARD.length / 2 + 0.12), middle + s * (BOARD.length / 2 + 0.24), half * 0.26],
      ] as const;
      return steps.map(([a, b, high]): Box => {
        const [z0, z1] = span(a, b);
        return { from: [-FACE, y - high, z0], to: [FACE, y + high, z1], colour, loose: true };
      });
    }),
  ];
}

const LABEL = { width: BOARD.length - 0.2, height: BOARD.height - 0.06 };
const CANVAS = { width: Math.round(LABEL.width * PIXELS), height: Math.round(LABEL.height * PIXELS) };

function write(c: CanvasRenderingContext2D, text: string): void {
  const { width, height } = CANVAS;
  c.clearRect(0, 0, width, height);
  c.font = `${height}px "Jersey 10", system-ui, sans-serif`;
  c.fillStyle = INK;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, width / 2, height / 2, width);
}

function Label({ direction: { text, to }, y }: { direction: Direction; y: number }) {
  const paint = useCallback((c: CanvasRenderingContext2D) => write(c, text), [text]);
  const material = usePainted(CANVAS, paint);
  return [1, -1].map(side => (
    <mesh
      key={side}
      material={material}
      position={[side * (FACE + 0.006), y, pointing(to) * 0.35]}
      rotation-y={(side * Math.PI) / 2}
    >
      <planeGeometry args={[LABEL.width, LABEL.height]} />
    </mesh>
  ));
}

export function Signpost({ directions }: { directions: readonly Direction[] }) {
  const boxes = useMemo(() => boxesOf(directions), [directions]);
  return (
    <>
      <Boxes boxes={boxes} />
      {directions.map((d, i) => (
        <Label key={d.text} direction={d} y={BOARD.top - i * BOARD.step} />
      ))}
    </>
  );
}
