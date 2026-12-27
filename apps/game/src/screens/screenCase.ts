// The case of the public screen: a television like those on plots, grown to the size of a garden house. It is meant to
// be seen from all around, so it has a back with planks, a hatch and vents, and flowers on both sides.
import type { Box } from '../playground/box.ts';
import { FOOT, PUBLIC_SCREEN } from '../playground/layout.ts';

/** The lit glass: its size, its middle above the ground, and how far it is in front of the middle of the case (m). */
export const PUBLIC_GLASS = { width: 6, height: 3.375, x: 0.52, y: 2.85 } as const;

const WOOD = '#a5683c';
const FRAME = '#8c5430';
const PLANK = '#94602f';
const RAIL = '#6d4326';
const ROOF = '#c25a45';
const RIDGE = '#a34635';
const DARK = '#3b2a20';
const IRON = '#3c3e42';
const BRASS = '#d9b36a';
const LIGHT = '#fae4a0';
const SOIL = '#5b4030';
const LEAF = '#5f9e4a';
const PETALS = ['#f2c53d', '#e8604c', '#f4efe2', '#c58be0'] as const;

const W = PUBLIC_SCREEN.width / 2 - 0.3;
const BOTTOM = PUBLIC_GLASS.y - PUBLIC_GLASS.height / 2;
const TOP = PUBLIC_GLASS.y + PUBLIC_GLASS.height / 2;
const [G, FRONT, BACK] = [PUBLIC_GLASS.width / 2, 0.48, -0.75];
const [LOW, HIGH] = [BOTTOM - 0.36, TOP + 0.3];
const SIDES = [-1, 1] as const;

const body: Box[] = [
  { from: [BACK, LOW, -W], to: [FRONT, HIGH, W], colour: WOOD },
  // the roof hangs over on all sides, and its ridge lies on it
  { from: [BACK - 0.35, HIGH, -W - 0.3], to: [FRONT + 0.4, HIGH + 0.16, W + 0.3], colour: ROOF },
  { from: [BACK - 0.05, HIGH + 0.16, -W - 0.05], to: [FRONT + 0.1, HIGH + 0.32, W + 0.05], colour: RIDGE },
  ...SIDES.flatMap(s =>
    [BACK + 0.2, FRONT - 0.2].map(
      (x): Box => ({
        from: [x - 0.14, -FOOT, s * (W - 0.5) - 0.14],
        to: [x + 0.14, LOW, s * (W - 0.5) + 0.14],
        colour: RAIL,
      }),
    ),
  ),
];

/** Raised boards around the glass. */
const frame: Box[] = [
  ...SIDES.map((s): Box => {
    const [a, b] = [s * G, s * W].sort((p, q) => p - q) as [number, number];
    return { from: [FRONT, LOW, a], to: [FRONT + 0.12, HIGH, b], colour: FRAME, loose: true };
  }),
  { from: [FRONT, TOP, -G], to: [FRONT + 0.12, HIGH, G], colour: FRAME, loose: true },
  { from: [FRONT, LOW, -G], to: [FRONT + 0.12, BOTTOM, G], colour: FRAME, loose: true },
  ...[0.35, 0.75, 1.15].map(
    (z): Box => ({
      from: [FRONT + 0.12, LOW + 0.1, -G + z - 0.09],
      to: [FRONT + 0.2, LOW + 0.28, -G + z + 0.09],
      colour: BRASS,
      of: 'PLAIN',
      loose: true,
    }),
  ),
  // the cloth of the loudspeaker
  ...Array.from({ length: 5 }, (_, i): Box => {
    const z = G - 0.3 - i * 0.16;
    return {
      from: [FRONT + 0.11, LOW + 0.08, z - 0.04],
      to: [FRONT + 0.14, LOW + 0.3, z + 0.04],
      colour: DARK,
      of: 'PLAIN',
      loose: true,
    };
  }),
];

/** Rails and a vent on both ends. */
const ends: Box[] = SIDES.flatMap(s => {
  const [near, far] = [s * W, s * (W + 0.07)].sort((p, q) => p - q) as [number, number];
  return [
    ...[LOW + 0.3, HIGH - 0.5].map(
      (y): Box => ({ from: [BACK, y, near], to: [FRONT, y + 0.2, far], colour: RAIL, loose: true }),
    ),
    ...Array.from(
      { length: 5 },
      (_, i): Box => ({
        from: [-0.45, 2.5 + i * 0.2, near],
        to: [0.2, 2.6 + i * 0.2, far - s * 0.02],
        colour: DARK,
        of: 'PLAIN',
        loose: true,
      }),
    ),
  ];
});

const PLANKS = 11;
const planks: Box[] = Array.from({ length: PLANKS }, (_, i) => {
  const wide = (2 * W - 0.3) / PLANKS;
  const z = -W + 0.15 + i * wide;
  // no two planks stand out equally far
  const out = 0.06 + 0.03 * ((i * 7) % 3);
  return {
    from: [BACK - out, LOW + 0.12, z + 0.02],
    to: [BACK, HIGH - 0.12, z + wide - 0.02],
    colour: i % 2 ? PLANK : WOOD,
    loose: true,
  };
});

/** A flower in squares, like the one on the menu button: 5 x 5, `o` a petal and `x` the middle. */
const EMBLEM = ['.o.o.', 'ooooo', '.oxo.', 'ooooo', '.o.o.'];
const PIXEL = 0.2;

const back: Box[] = [
  ...planks,
  ...[LOW + 0.45, HIGH - 0.65].map(
    (y): Box => ({ from: [BACK - 0.2, y, -W + 0.1], to: [BACK - 0.1, y + 0.22, W - 0.1], colour: RAIL, loose: true }),
  ),
  // vents at the left, a hatch with a handle at the right
  { from: [BACK - 0.17, 1.95, -2.75], to: [BACK - 0.1, 3.35, -1.35], colour: RAIL, loose: true },
  ...Array.from(
    { length: 6 },
    (_, i): Box => ({
      from: [BACK - 0.19, 2.05 + i * 0.21, -2.62],
      to: [BACK - 0.16, 2.15 + i * 0.21, -1.48],
      colour: DARK,
      of: 'PLAIN',
      loose: true,
    }),
  ),
  { from: [BACK - 0.19, 1.95, 1.45], to: [BACK - 0.1, 3.35, 2.65], colour: ROOF, loose: true },
  { from: [BACK - 0.25, 2.55, 1.6], to: [BACK - 0.19, 2.75, 1.7], colour: BRASS, of: 'PLAIN', loose: true },
  ...EMBLEM.flatMap((line, j) =>
    [...line].flatMap((c, i): Box[] =>
      c === '.'
        ? []
        : [
            {
              from: [BACK - 0.19, 3.2 - (j + 1) * PIXEL, (i - 2.5) * PIXEL],
              to: [BACK - 0.1, 3.2 - j * PIXEL, (i - 1.5) * PIXEL],
              colour: c === 'x' ? PETALS[0] : PETALS[2],
              of: 'PLAIN',
              loose: true,
            },
          ],
    ),
  ),
];

/** Two rods with a ball on each, spread like those of the televisions on plots. */
const antennas: Box[] = SIDES.flatMap(s => {
  const [lean, length, foot] = [s * 0.5, 1.7, HIGH + 0.3];
  const middle = { y: foot + (Math.cos(lean) * length) / 2, z: s * 0.12 + (Math.sin(lean) * length) / 2 };
  const tip = { y: foot + Math.cos(lean) * length, z: s * 0.12 + Math.sin(lean) * length };
  return [
    {
      from: [-0.2, middle.y - length / 2, middle.z - 0.035],
      to: [-0.13, middle.y + length / 2, middle.z + 0.035],
      tilt: lean,
      colour: IRON,
      of: 'PLAIN',
      loose: true,
    },
    {
      from: [-0.25, tip.y - 0.08, tip.z - 0.08],
      to: [-0.08, tip.y + 0.08, tip.z + 0.08],
      colour: BRASS,
      of: 'PLAIN',
      loose: true,
    },
  ] satisfies Box[];
});

/** Lanterns under the corners of the roof. */
const lanterns: Box[] = SIDES.flatMap(s =>
  [BACK - 0.2, FRONT + 0.25].flatMap((x): Box[] => {
    const z = s * (W + 0.17);
    return [
      {
        from: [x - 0.02, HIGH - 0.35, z - 0.02],
        to: [x + 0.02, HIGH, z + 0.02],
        colour: IRON,
        of: 'PLAIN',
        loose: true,
      },
      {
        from: [x - 0.11, HIGH - 0.7, z - 0.11],
        to: [x + 0.11, HIGH - 0.4, z + 0.11],
        colour: LIGHT,
        of: 'PLAIN',
        loose: true,
      },
      {
        from: [x - 0.14, HIGH - 0.4, z - 0.14],
        to: [x + 0.14, HIGH - 0.34, z + 0.14],
        colour: IRON,
        of: 'PLAIN',
        loose: true,
      },
    ];
  }),
);

/** A box of flowers around x, from z = `a` to `b`. */
function flowerBox(x: number, a: number, b: number): Box[] {
  const count = Math.floor((b - a) / 0.24);
  return [
    { from: [x - 0.24, -FOOT, a], to: [x + 0.24, 0.42, b], colour: FRAME },
    { from: [x - 0.18, 0.4, a + 0.06], to: [x + 0.18, 0.45, b - 0.06], colour: SOIL, loose: true },
    ...Array.from({ length: count }, (_, i): Box[] => {
      const z = a + 0.16 + i * 0.24;
      const at = x + (i % 2 ? 0.08 : -0.08);
      const high = 0.68 + 0.12 * ((i * 5) % 3);
      return [
        {
          from: [at - 0.09, 0.42, z - 0.09],
          to: [at + 0.09, high - 0.1, z + 0.09],
          colour: LEAF,
          of: 'PLAIN',
          loose: true,
        },
        {
          from: [at - 0.08, high - 0.1, z - 0.08],
          to: [at + 0.08, high + 0.05, z + 0.08],
          colour: PETALS[(i * 3) % PETALS.length] ?? PETALS[0],
          of: 'PLAIN',
          loose: true,
        },
      ];
    }).flat(),
  ];
}

export const SCREEN_CASE: readonly Box[] = [
  ...body,
  ...frame,
  ...back,
  ...ends,
  ...antennas,
  ...lanterns,
  ...flowerBox(FRONT + 0.2, -W + 0.1, -1.1),
  ...flowerBox(FRONT + 0.2, 1.1, W - 0.1),
  ...flowerBox(BACK - 0.3, -1.6, 1.6),
];
