import { safeParse } from '@atcute/lexicons';
import { describe, expect, it } from 'vitest';
import { GardenProfileLike, GardenProfileMarker } from '../src/index.ts';

const did = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
const createdAt = '2026-12-26T12:00:00.000Z';

describe('garden.profile.like', () => {
  const ok = (data: object) => safeParse(GardenProfileLike.mainSchema, { $type: 'garden.profile.like', ...data }).ok;

  it('needs a DID and a time', () => {
    expect(ok({ subject: did, createdAt })).toBe(true);
    expect(ok({ subject: 'alice.example.com', createdAt })).toBe(false);
    expect(ok({ subject: did })).toBe(false);
  });
});

describe('garden.profile.marker', () => {
  const ok = (place: unknown, more: object = {}) =>
    safeParse(GardenProfileMarker.mainSchema, { $type: 'garden.profile.marker', createdAt, place, ...more }).ok;
  const point = { $type: 'garden.profile.marker#point', map: '2026-12', x: -20, z: 31_000 };

  it('is at a garden or at a point', () => {
    expect(ok({ $type: 'garden.profile.marker#plot', did })).toBe(true);
    expect(ok(point)).toBe(true);
    expect(ok({ ...point, anchors: [{ did, dx: -12, dz: 40 }] })).toBe(true);
  });

  it('accepts kinds of places, icons and colours of later clients', () => {
    expect(ok({ $type: 'garden.profile.marker#route' }, { icon: 'rocket', color: 'octarine' })).toBe(true);
  });

  it('refuses half points and long names', () => {
    expect(ok({ $type: 'garden.profile.marker#point', x: 1, z: 2 })).toBe(false);
    expect(ok({ ...point, x: 1.5 })).toBe(false);
    expect(ok(point, { name: 'x'.repeat(51) })).toBe(false);
  });
});
