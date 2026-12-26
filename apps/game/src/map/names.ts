// Names for places that have none yet: the grouping step of the bake names its groups later, and until then every
// group gets a made-up garden name that stays the same for the same id.
import { fnv1aString, type GroupLabel } from '@profile-garden/core';

type Level = GroupLabel['level'];

const FIRST: readonly string[] = [
  'Apple',
  'Aster',
  'Bee',
  'Birch',
  'Bramble',
  'Briar',
  'Butter',
  'Cherry',
  'Clover',
  'Daisy',
  'Elder',
  'Fennel',
  'Fern',
  'Finch',
  'Fox',
  'Hazel',
  'Heather',
  'Holly',
  'Honey',
  'Iris',
  'Ivy',
  'Juniper',
  'Laurel',
  'Lavender',
  'Lily',
  'Linden',
  'Maple',
  'Marigold',
  'Mint',
  'Moss',
  'Mulberry',
  'Nettle',
  'Olive',
  'Pear',
  'Peony',
  'Plum',
  'Poppy',
  'Primrose',
  'Quince',
  'Robin',
  'Rose',
  'Rowan',
  'Sage',
  'Sorrel',
  'Thistle',
  'Thyme',
  'Tulip',
  'Violet',
  'Willow',
  'Wren',
];

const LAST: Readonly<Record<Level, readonly string[]>> = {
  0: [' Reach', ' Vale', ' Downs', ' March', ' Shire', ' Weald', ' Hollows', ' Plains'],
  1: ['ton', 'bridge', 'ford', 'field', 'stead', 'wick', 'mere', 'bury', 'dale', 'haven', 'brook', 'worth'],
  2: [' Row', ' Corner', ' Green', ' Yard', ' Lane', ' Patch', ' Gate', ' Hill', ' End', ' Court', ' Bank', ' Walk'],
};

/** A name per group, in order. Two groups of the same level never share a made-up name while there are enough. */
export function placeNames(groups: readonly Pick<GroupLabel, 'id' | 'level' | 'name'>[]): string[] {
  const taken = new Set(groups.map(g => `${g.level}${g.name}`));
  return groups.map(g => {
    if (g.name) {
      return g.name;
    }
    const last = LAST[g.level];
    const count = FIRST.length * last.length;
    const start = fnv1aString(g.id) % count;
    let name = '';
    for (let k = 0; k < count; k++) {
      const i = (start + k) % count;
      name = `${FIRST[i % FIRST.length] ?? ''}${last[Math.floor(i / FIRST.length)] ?? ''}`;
      if (!taken.has(`${g.level}${name}`)) {
        break;
      }
    }
    taken.add(`${g.level}${name}`);
    return name;
  });
}
