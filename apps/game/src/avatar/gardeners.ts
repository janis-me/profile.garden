// The game's own characters, for visitors and for players without a character on rpg.actor. They are drawn here as text,
// one letter per pixel, and assembled into the same kind of sprite sheet (sheet.ts): 3 steps x 4 directions. A gardener
// is a headgear, a face and a set of colours over the same body.
import type { Frame } from './sheet.ts';

/** A frame is as large as on rpg.actor, and as full, so a gardener has the size and the build of its characters. */
const WIDTH = 32;

type Rows = readonly string[];
type Headgear = 'straw' | 'beanie' | 'none';

const rows = (s: string): Rows => s.trim().split('\n');
const mirror = (r: Rows): Rows => r.map(line => [...line].reverse().join(''));
/** A symmetrical drawing, from its left half. */
const both = (s: string): Rows => rows(s).map(line => line + [...line].reverse().join(''));

const STRAW = both(`
...........HHHHH
.........HHHHHHH
........HHHHHHHH
.......HHHHHHHHH
.......HHHHHHHHH
.......bbbbbbbbb
.......bbbbbbbbb
...HHHHHHHHHHHHH
.HHHHHHHHHHHHHHH
..hhhhhhhhhhhhhh`);

const BEANIE = both(`
............hHHH
............HHHH
..........bbbbbb
........bbbbbbbb
......bbbbbbbbbb
.....bbbbbbbbbbb
.....bbbbbbbbbbb
....HHHHHHHHHHHH
....HHhHHhHHhHHh
....HHhHHhHHhHHh`);

const HAIR = both(`
..........rrrrrr
........rrrrRrrr
.......rrrRrrrRr
......rrRrrrrRrr
.....rrRrrrrRrrr
.....rrRrrrRrrrR
....rrRrrrrRrrRr
....rrRrrrRrrrRr`);

const TOP: Record<Headgear, { front: Rows; side: Rows; back: Rows }> = {
  straw: { front: STRAW, side: STRAW, back: STRAW },
  beanie: { front: BEANIE, side: BEANIE, back: BEANIE },
  none: {
    front: [...HAIR, '....rrRrrrRrrrRrrrrrRrrrRrrr....', '....rRrrrRrrrRrrrrsrrrrRrrRr....'],
    side: [...HAIR, '....rRrrrRrrrRrrrrRrrrrRrrr.....', '.....rrrRrrrRrrrrRrrrrRrrrr.....'],
    back: [...HAIR, ...both('....rrRrrrRrrrRr\n....rRrrrRrrrRrr')],
  },
};

/** From the forehead to the top of the legs. */
const FRONT = both(`
....rrrrsrrsssss
....rrrsssssssss
....rrssssssssss
...sSsssssewesss
...ssSssseeeesss
...ssSssseeeesss
...sSsssseeessss
....sssppsssssss
....sssppsssssmm
.....sssssssssss
......ssssssssss
.........SSSSSSS
.......cccooSSSS
.....cccccooCccc
....ccccccoocccc
....cccCccoocccc
...ccccCcyyooooo
...ccccCcyyooooo
...cccC.cooooooo
...cccC.cooOOOOO
..ccccC.ooooOooo
..cccc..ooooOooo
..ssss..ooooOOOO
..ssss..oooooooo
..ssss..oooooooo
...ss...oooooooo`);

const BACK = both(`
....rrRrrrRrrrRr
....rRrrrRrrrRrr
....rRrrrRrrrRrr
...srRrrrRrrrRrr
...ssrrrRrrrrRrr
...ssrRrRrrrRrrr
...srrRrrrRrrrRr
....rRrrrRrrrRrr
....rrRrrrRrrrRr
.....rRrrRRrrRRr
......RRRRRRRRRR
.........SSSSSSS
.......cccooCCCC
.....cccccoocccc
....ccccccoocccc
....cccCcccooccc
...ccccCccccoocc
...ccccCccccoooo
...cccC.cooooooo
...cccC.cooooooo
..ccccC.oooooooo
..cccc..oooooooo
..ssss..oOOOOooo
..ssss..ooooOooo
..ssss..oooooooo
...ss...oooooooo`);

/** Facing the viewer's left. */
const SIDE = rows(`
.....sssssssssssrrrRrrrRrrr.....
.....ssssssssssssrrrRrrrRrr.....
.....sssssssssssssrrRrrrRrr.....
.....ssseesssssssssrRrrrRr......
.....ssseessssssssssrRrrRr......
....sssseesssssssSssrRrrRr......
....sssseessssssssSsrrRrrr......
.....sssssppssssssssrRrrr.......
.....mmsssppsssssssrrrrrr.......
.....ssssssssssssssrrrrR........
......sssssssssssssrRRR.........
...........SSSSSSSSS............
..........cooccccccco...........
.........coocccccccoo...........
.........oocccCCCcccoo..........
.........ooccCccccCcoo..........
.........ooocCccccCoooo.........
.........ooooCccccCoooo.........
.........ooooCccccCoooo.........
.........ooooCccccCoooo.........
.........ooooCccccCoooo.........
.........ooooCccccCoooo.........
.........oooooSsssoooo..........
.........oooooSsssoooo..........
..........ooooSsssoooo..........
..........oooooSsooooo..........`);

const FRONT_STAND = both(`
........oooooooO
........ooooooo.
........ooooooo.
........ooooooo.
........OOOOOOO.
........OOOOOOO.
.......tttttttt.
.......tttttttt.
.......tttttttt.
.......tttttttt.
......tttttttt..
......tttttttt..`);

/** The leg on the viewer's right in front. */
const FRONT_STEP = rows(`
........oooooooOOooooooo........
........ooooooo..ooooooo........
........ooooooo..ooooooo........
........OOOOOOO..ooooooo........
.......OOOOOOOO..OOOOOOO........
.......tttttttt..OOOOOOO........
.......tttttttt..tttttttt.......
.......tttttttt..tttttttt.......
.......tttttttt..tttttttt.......
........tttttt...tttttttt.......
.................ttttttttt......
.................ttttttttt......`);

const SIDE_STAND = rows(`
..........ooooooooooo...........
..........ooooooooooo...........
...........oooooooooo...........
...........ooooooooo............
...........OOOOOOOOO............
...........OOOOOOOOO............
..........tttttttttt............
..........tttttttttt............
.........ttttttttttt............
........tttttttttttt............
........tttttttttttt............
........tttttttttttt............`);

const SIDE_STEP = rows(`
.........ooooooooooooo..........
.........ooooooooooooo..........
........ooooooooooooooo.........
........oooooooooooooooo........
.......OOOOOOOO..oooooooo.......
.......OOOOOOO....OOOOOOO.......
......tttttttt....OOOOOOO.......
......ttttttt.....ttttttttt.....
.....tttttttt......tttttttt.....
....ttttttttt.......ttttttt.....
....ttttttttt.......ttttt.......
....tttttttt....................`);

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
    ['w', [250, 244, 236]],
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
  const frameHeight = down(FRONT_STAND).length;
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
            data.set([...colour, 255], ((r * frameHeight + y) * width + c * WIDTH + x) * 4);
          }
        }
      });
    });
  });
  return { width, height, data };
}
