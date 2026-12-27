import { fromSpawn, PLAZA_RADIUS, RING_RADIUS, ROAD_DIRECTION, ROAD_HALF } from '@profile-garden/worldgen';
import { describe, expect, it } from 'vitest';
import { dayOf, guestsOf } from '../src/avatar/guests.ts';
import { BALLS, matUnder, obstacles, PUBLIC_SCREEN, RIM, SIGNPOST, TRAMPOLINES } from '../src/playground/layout.ts';
import { PUBLIC_GLASS, SCREEN_CASE } from '../src/screens/screenCase.ts';

describe('guestsOf', () => {
  it('has the same visitors for everybody on a day, and others on another', () => {
    const day = dayOf(Date.UTC(2026, 11, 25, 12));
    const guests = guestsOf(day);
    expect(guests.length).toBeGreaterThan(8);
    expect(new Set(guests).size).toBe(guests.length);
    expect(guestsOf(dayOf(Date.UTC(2026, 11, 25, 23)))).toEqual(guests);
    const next = guestsOf(day + 1);
    expect(new Set(next)).toEqual(new Set(guests));
    expect(new Set(next.slice(0, 8))).not.toEqual(new Set(guests.slice(0, 8)));
  });
});

/** The green at (100, 200), turned so that local +x points to +z of the world. */
const green = { x: 100, z: 200, cos: 0, sin: 1 };

describe('matUnder', () => {
  const mat = TRAMPOLINES[0];
  if (!mat) {
    throw new Error('no trampoline');
  }
  const at = fromSpawn(green, mat.at);

  it('is the trampoline under feet that touch it', () => {
    expect(at.x).toBeCloseTo(100 - mat.at.z);
    expect(at.z).toBeCloseTo(200 + mat.at.x);
    expect(matUnder(green, at, () => 0)).toBe(mat);
    expect(matUnder(green, at, () => -0.05)).toBe(mat);
  });

  it('is nothing in the air above it, and nothing beside it', () => {
    expect(matUnder(green, at, () => 0.8)).toBeUndefined();
    expect(matUnder(green, { x: at.x + mat.radius + 0.1, z: at.z }, () => 0)).toBeUndefined();
  });
});

describe('the playground', () => {
  const things = [
    ...TRAMPOLINES.map(t => ({ at: t.at, radius: t.radius + RIM })),
    { at: SIGNPOST, radius: 1.6 },
    { at: PUBLIC_SCREEN.at, radius: PUBLIC_SCREEN.width / 2 },
  ];

  it('stands between the plaza and the old trees, off the start and off each other', () => {
    things.forEach(({ at, radius }, i) => {
      const d = Math.hypot(at.x, at.z);
      expect(d - radius).toBeGreaterThan(PLAZA_RADIUS - 0.1);
      expect(d + radius).toBeLessThan(24);
      expect(Math.hypot(at.x, at.z - (PLAZA_RADIUS + 5)) - radius).toBeGreaterThan(3);
      for (const other of things.slice(i + 1)) {
        expect(Math.hypot(at.x - other.at.x, at.z - other.at.z)).toBeGreaterThan(radius + other.radius);
      }
    });
    for (const b of BALLS) {
      expect(Math.hypot(b.x, b.z)).toBeLessThan(RING_RADIUS);
    }
  });

  it('puts the post of the sign beside the road, not on it', () => {
    const beside = SIGNPOST.x * ROAD_DIRECTION.z - SIGNPOST.z * ROAD_DIRECTION.x;
    expect(Math.abs(beside)).toBeGreaterThan(ROAD_HALF + 0.3);
  });

  it('turns the public screen to the middle of the green, with its glass in front of the case', () => {
    const { at, yaw } = PUBLIC_SCREEN;
    const d = Math.hypot(at.x, at.z);
    // local +x after a turn around the vertical axis
    expect(Math.cos(yaw)).toBeCloseTo(-at.x / d);
    expect(-Math.sin(yaw)).toBeCloseTo(-at.z / d);
    const { width, height, y, x } = PUBLIC_GLASS;
    const covers = SCREEN_CASE.filter(
      ({ from, to }) =>
        to[0] > x &&
        Math.max(from[2], -width / 2) < Math.min(to[2], width / 2) - 1e-6 &&
        Math.max(from[1], y - height / 2) < Math.min(to[1], y + height / 2) - 1e-6,
    );
    expect(covers).toEqual([]);
  });

  it('gives strollers something to walk around, where it stands in the world', () => {
    const rows = obstacles(green);
    expect(rows).toHaveLength(things.length);
    for (const { at } of things) {
      const p = fromSpawn(green, at);
      expect(rows.some(r => Math.hypot((r[1] ?? 0) - p.x, (r[3] ?? 0) - p.z) < 1e-6)).toBe(true);
    }
  });
});
