import { PLAZA_RADIUS, RING_RADIUS } from '@profile-garden/worldgen';
import { describe, expect, it } from 'vitest';
import { dayOf, guestsOf } from '../src/avatar/guests.ts';
import {
  BALLS,
  obstacles,
  PUBLIC_SCREEN,
  RAMP_FOOT,
  RAMPS,
  rampPoints,
  TRAMPOLINES,
} from '../src/playground/layout.ts';

describe('guestsOf', () => {
  const accounts = Array.from({ length: 200 }, (_, i) => `did:plc:${i}`);

  it('picks the same accounts for everybody on a day, whatever their order', () => {
    const day = dayOf(Date.UTC(2026, 11, 25, 12));
    const guests = guestsOf(accounts, day, 10);
    expect(new Set(guests).size).toBe(10);
    expect(guestsOf([...accounts].reverse(), day, 10)).toEqual(guests);
    expect(guestsOf(accounts, day + 1, 10)).not.toEqual(guests);
  });

  it('takes all of a short list', () => {
    expect(new Set(guestsOf(['a', 'b'], 1, 10))).toEqual(new Set(['a', 'b']));
  });
});

describe('the playground', () => {
  const things = [
    ...RAMPS.map(r => ({ at: r.at, radius: Math.max(...r.profile.map(([x]) => Math.hypot(x, r.width / 2))) })),
    ...TRAMPOLINES.map(t => ({ at: t.at, radius: t.radius + 0.25 })),
    { at: PUBLIC_SCREEN.at, radius: PUBLIC_SCREEN.width / 2 },
  ];

  it('stands between the plaza and the old trees, off the start and off each other', () => {
    things.forEach(({ at, radius }, i) => {
      const d = Math.hypot(at.x, at.z);
      expect(d - radius).toBeGreaterThan(PLAZA_RADIUS);
      expect(d + radius).toBeLessThan(23.5);
      expect(Math.hypot(at.x, at.z - (PLAZA_RADIUS + 5)) - radius).toBeGreaterThan(3);
      for (const other of things.slice(i + 1)) {
        expect(Math.hypot(at.x - other.at.x, at.z - other.at.z)).toBeGreaterThan(radius + other.radius);
      }
    });
    for (const b of BALLS) {
      expect(Math.hypot(b.x, b.z)).toBeLessThan(RING_RADIUS);
    }
  });

  it('turns the public screen to the middle of the green, with its glass in front of the case', () => {
    const { at, yaw, glass, parts } = PUBLIC_SCREEN;
    const d = Math.hypot(at.x, at.z);
    // local +x after a turn around the vertical axis
    expect(Math.cos(yaw)).toBeCloseTo(-at.x / d);
    expect(-Math.sin(yaw)).toBeCloseTo(-at.z / d);
    expect(parts[0]?.to[0]).toBeLessThan(glass.x);
  });

  it('gives ramps feet in the ground and strollers something to walk around', () => {
    for (const r of RAMPS) {
      const p = rampPoints(r);
      expect(p.length).toBe((r.profile.length + 2) * 2 * 3);
      expect(Math.min(...p.filter((_, i) => i % 3 === 1))).toBeCloseTo(-RAMP_FOOT);
    }
    expect(obstacles({ x: 100, z: 200 })).toHaveLength(things.length);
  });
});
