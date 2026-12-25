// The game's own characters, for visitors and for players without a character on rpg.actor. They are drawn here as text,
// one letter per pixel, and assembled into the same kind of sprite sheet (sheet.ts): 3 steps x 4 directions. A gardener
// is a headgear, a face and a set of colours over the same body.
import type { Frame } from './sheet.ts';

const WIDTH = 22;
/** Empty rows above the head, so gardeners are as tall as characters drawn in a 48 px frame. */
const HEADROOM = 4;

type Rows = readonly string[];
type Headgear = 'straw' | 'beanie' | 'none';

const rows = (s: string): Rows => s.trim().split('\n');
const mirror = (r: Rows): Rows => r.map(line => [...line].reverse().join(''));

const STRAW = rows(`
........HHHHHH........
.......HHHHHHHH.......
.......HHHHHHHH.......
.......bbbbbbbb.......
...hHHHHHHHHHHHHHHh...
....hhhhhhhhhhhhhh....`);

const BEANIE = rows(`
.........HHHH.........
.......bbbbbbbb.......
......bbbbbbbbbb......
.....bbbbbbbbbbbb.....
.....bbbbbbbbbbbb.....
.....HHHHHHHHHHHH.....`);

const HAIR = rows(`
......................
........rrrrrr........
......rrrrrrrrrr......
.....rrrrrrrrrrrr.....
.....rrrrrrrrrrrr.....`);

const TOP: Record<Headgear, { front: Rows; side: Rows; back: Rows }> = {
  straw: { front: STRAW, side: STRAW, back: STRAW },
  beanie: { front: BEANIE, side: BEANIE, back: BEANIE },
  none: {
    front: [...HAIR, '.....rrrrsrrrrsrr.....'],
    side: [...HAIR, '.....srrrrrrrrrrr.....'],
    back: [...HAIR, '.....rrrrrrrrrrrr.....'],
  },
};

const FRONT = rows(`
.....rrssssssssrr.....
.....rssssssssssr.....
.....rssessssessr.....
.....rssessssessr.....
.....rspsssssspsr.....
.....rssssmmssssr.....
......ssssssssss......
........SSSSSS........
......cccooooccc......
.....cccoyooyoccc.....
.....cccooooooccc.....
.....cccooooooccc.....
.....cccoOOOOoccc.....
.....sscoOOOOocss.....
.....ss.oooooo.ss.....
.......oooooooo.......
.......oooooooo.......`);

const BACK = rows(`
.....rrrrrrrrrrrr.....
.....rrrrrrrrrrrr.....
.....rrrrrrrrrrrr.....
.....rrrrrrrrrrrr.....
.....rrrrrrrrrrrr.....
.....rRrRrRrRrRrr.....
......RRRRRRRRRR......
........SSSSSS........
......ccoccccocc......
.....cccoccccoccc.....
.....cccoccccoccc.....
.....cccooooooccc.....
.....cccooooooccc.....
.....sscoooooocss.....
.....ss.oooooo.ss.....
.......oooooooo.......
.......oooooooo.......`);

/** Facing the viewer's left. */
const SIDE = rows(`
.....ssssrrrrrrrr.....
.....sssssrrrrrrr.....
.....sessssrrrrrr.....
.....sessssssrrrr.....
.....sspsssssrrrr.....
.....sssssssrrrrr.....
......sssssssrrr......
........SSSSSS........
........occcco........
........occcco........
........occcco........
........occcco........
........occcco........
........oCCCCo........
........osssso........
........oossoo........
........oooooo........`);

const FRONT_STAND = rows(`
.......ooo..ooo.......
.......ooo..ooo.......
.......ooo..ooo.......
.......OOO..OOO.......
.......ttt..ttt.......
.......ttt..ttt.......
.......ttt..ttt.......
......tttt..tttt......`);

/** The leg on the viewer's right in front. */
const FRONT_STEP = rows(`
.......ooo..ooo.......
.......ooo..ooo.......
.......OOO..ooo.......
.......ttt..OOO.......
.......ttt..ttt.......
......tttt..ttt.......
............ttt.......
............tttt......`);

const SIDE_STAND = rows(`
.........oooo.........
.........oooo.........
.........oooo.........
.........OOOO.........
.........tttt.........
.........tttt.........
.........tttt.........
........ttttt.........`);

const SIDE_STEP = rows(`
........oooooo........
........ooooooo.......
.......ooo..ooo.......
.......OOO..OOO.......
......ttt...ttt.......
......ttt....ttt......
.....tttt....tt.......
.....tttt.............`);

interface Colours {
  /** Hat, its band, hair, skin, shirt, dungarees, boots. */
  hat: string;
  band: string;
  hair: string;
  skin: string;
  shirt: string;
  dungarees: string;
  boots: string;
}

export interface Gardener {
  id: string;
  name: string;
  headgear: Headgear;
  colours: Colours;
}

export const GARDENERS: readonly Gardener[] = [
  {
    id: 'fern',
    name: 'Fern',
    headgear: 'straw',
    colours: {
      hat: '#ecc565',
      band: '#c8503a',
      hair: '#6b3d22',
      skin: '#e8b48c',
      shirt: '#f4ead0',
      dungarees: '#5f9e58',
      boots: '#5a3a26',
    },
  },
  {
    id: 'poppy',
    name: 'Poppy',
    headgear: 'none',
    colours: {
      hat: '#e9a53a',
      band: '#ffffff',
      hair: '#2d211d',
      skin: '#9a623d',
      shirt: '#f7c64e',
      dungarees: '#c2483a',
      boots: '#3d3a44',
    },
  },
  {
    id: 'blue',
    name: 'Bluebell',
    headgear: 'beanie',
    colours: {
      hat: '#f1e6cd',
      band: '#4f7fc0',
      hair: '#d9893b',
      skin: '#f3cba6',
      shirt: '#e7e2d6',
      dungarees: '#3f5f94',
      boots: '#7a4a2a',
    },
  },
  {
    id: 'sage',
    name: 'Sage',
    headgear: 'straw',
    colours: {
      hat: '#d9b98a',
      band: '#5a7d55',
      hair: '#c9c4bb',
      skin: '#c68a5d',
      shirt: '#8fb4c9',
      dungarees: '#7b6a4c',
      boots: '#4b3323',
    },
  },
  {
    id: 'plum',
    name: 'Plum',
    headgear: 'beanie',
    colours: {
      hat: '#f0c04a',
      band: '#8b4f8f',
      hair: '#1f1a22',
      skin: '#6f4630',
      shirt: '#e9d7ec',
      dungarees: '#5a4a86',
      boots: '#2f2a33',
    },
  },
  {
    id: 'clover',
    name: 'Clover',
    headgear: 'none',
    colours: {
      hat: '#ffffff',
      band: '#ffffff',
      hair: '#b4472e',
      skin: '#f6d3b6',
      shirt: '#6fae6a',
      dungarees: '#8c6239',
      boots: '#3f4d3a',
    },
  },
];

type Rgb = readonly [number, number, number];

const rgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const shade = ([r, g, b]: Rgb, k: number): Rgb => [r * k, g * k, b * k];
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** The colour of every letter of the drawings. */
function palette(c: Colours): Map<string, Rgb> {
  const [hat, band, hair, skin] = [rgb(c.hat), rgb(c.band), rgb(c.hair), rgb(c.skin)];
  const [shirt, dungarees, boots] = [rgb(c.shirt), rgb(c.dungarees), rgb(c.boots)];
  return new Map<string, Rgb>([
    ['H', hat],
    ['h', shade(hat, 0.82)],
    ['b', band],
    ['r', hair],
    ['R', shade(hair, 0.8)],
    ['s', skin],
    ['S', shade(skin, 0.84)],
    ['p', mix(skin, [232, 96, 88], 0.4)],
    ['m', mix(skin, [120, 40, 36], 0.6)],
    ['e', [44, 28, 30]],
    ['c', shirt],
    ['C', shade(shirt, 0.85)],
    ['o', dungarees],
    ['O', shade(dungarees, 0.8)],
    ['y', [246, 212, 106]],
    ['t', boots],
  ]);
}

/** The gardener's sprite sheet: columns step, stand, step; rows down, left, right, up. */
export function gardenerSheet(g: Gardener): Frame {
  const top = TOP[g.headgear];
  const down = (legs: Rows) => [...top.front, ...FRONT, ...legs];
  const left = (legs: Rows) => [...top.side, ...SIDE, ...legs];
  // seen from behind, the leg in front is on the other side
  const up = (legs: Rows) => [...top.back, ...BACK, ...mirror(legs)];
  const cells: Rows[][] = [
    [down(FRONT_STEP), down(FRONT_STAND), down(mirror(FRONT_STEP))],
    [left(SIDE_STEP), left(SIDE_STAND), left(SIDE_STEP)],
    [mirror(left(SIDE_STEP)), mirror(left(SIDE_STAND)), mirror(left(SIDE_STEP))],
    [up(FRONT_STEP), up(FRONT_STAND), up(mirror(FRONT_STEP))],
  ];
  const frameHeight = HEADROOM + down(FRONT_STAND).length;
  const width = WIDTH * 3;
  const height = frameHeight * cells.length;
  const data = new Uint8ClampedArray(width * height * 4);
  const colours = palette(g.colours);
  cells.forEach((row, r) => {
    row.forEach((drawing, c) => {
      drawing.forEach((line, y) => {
        for (let x = 0; x < WIDTH; x++) {
          const colour = colours.get(line[x] ?? '.');
          if (colour) {
            data.set([...colour, 255], ((r * frameHeight + HEADROOM + y) * width + c * WIDTH + x) * 4);
          }
        }
      });
    });
  });
  return { width, height, data };
}
