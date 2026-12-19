import { describe, expect, it } from 'vitest';
import { readSettings } from '../src/settings.ts';
import { lodFor } from '../src/world/lod.ts';

describe('readSettings', () => {
  it('has defaults for an empty query', () => {
    expect(readSettings('', 'https://garden.test/play/')).toEqual({
      mode: 'fly',
      at: null,
      forceWebGL: false,
      appview: true,
      viewDistance: 760,
      snapshotUrl: 'https://garden.test/play/snapshot/',
      quality: 'high',
    });
  });

  it('reads every option and clamps the view distance', () => {
    const s = readSettings(
      '?walk&at=alice.test&webgl&appview=off&view=99999&snapshot=/maps/v2/&quality=low',
      'https://garden.test/',
    );
    expect(s).toEqual({
      mode: 'walk',
      at: 'alice.test',
      forceWebGL: true,
      appview: false,
      viewDistance: 1500,
      snapshotUrl: 'https://garden.test/maps/v2/',
      quality: 'low',
    });
  });
});

describe('lodFor', () => {
  it('uses full detail next to the player and less with distance', () => {
    expect([0, 1, 2, 3, 4, 10].map(lodFor)).toEqual([0, 0, 1, 1, 2, 2]);
  });
});
