import { PLAZA_RADIUS, RING_RADIUS } from '@profile-garden/worldgen';
import { describe, expect, it } from 'vitest';
import { dayOf, guestsOf } from '../src/avatar/guests.ts';
import {
  BALLS,
  matUnder,
  obstacles,
  PUBLIC_SCREEN,
  RAMP_FOOT,
  RAMPS,
  RIM,
  rampPoints,
  TRAMPOLINES,
} from '../src/playground/layout.ts';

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

describe('matUnder', () => {
  const mat = TRAMPOLINES[0];
  if (!mat) {
    throw new Error('no trampoline');
  }

  it('is the trampoline under feet that touch it', () => {
    expect(matUnder(mat.at, () => 0)).toBe(mat);
    expect(matUnder(mat.at, () => -0.05)).toBe(mat);
  });

  it('is nothing in the air above it, and nothing beside it', () => {
    expect(matUnder(mat.at, () => 0.8)).toBeUndefined();
    expect(matUnder({ x: mat.at.x + mat.radius + 0.1, z: mat.at.z }, () => 0)).toBeUndefined();
  });
});

describe('the playground', () => {
  const things = [
    ...RAMPS.map(r => ({ at: r.at, radius: Math.max(...r.profile.map(([x]) => Math.hypot(x, r.width / 2))) })),
    ...TRAMPOLINES.map(t => ({ at: t.at, radius: t.radius + RIM })),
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
