import { KERB_FOOT } from '@profile-garden/assets';
import { describe, expect, it } from 'vitest';
import { type Character, Characters } from '../src/avatar/Characters.ts';
import { swerve } from '../src/avatar/skate.ts';
import { BESIDE, besidePlayer } from '../src/player/beside.ts';
import { Contact } from '../src/player/contact.ts';
import { kerbPoints } from '../src/player/solidShape.ts';

const FRAME = 1 / 60;

describe('Contact', () => {
  it('is in the air for the whole jump, also at its top where nothing moves', () => {
    const c = new Contact();
    expect(c.update(true, 0, FRAME)).toBe(true);
    for (let climb = 5; climb > -5; climb -= 9.81 * FRAME) {
      expect(c.update(false, climb, FRAME), `at ${climb.toFixed(2)} m/s`).toBe(false);
    }
    expect(c.update(true, -5, FRAME)).toBe(true);
  });

  it('stands through a bump on uneven ground', () => {
    const c = new Contact();
    c.update(true, 0.4, FRAME);
    expect(c.update(false, 0.5, FRAME)).toBe(true);
    expect(c.update(false, -0.3, FRAME)).toBe(true);
    expect(c.update(true, -0.3, FRAME)).toBe(true);
  });
});

describe('the body of another character', () => {
  const player = { x: 10, z: 5 };

  it('is where the character is', () => {
    const at = { x: 12, z: 5 };
    expect(besidePlayer(at, player, BESIDE)).toBe(at);
  });

  it('stays beside the player when the character walks into them', () => {
    for (const at of [{ x: 10.2, z: 5.1 }, { ...player }]) {
      const b = besidePlayer(at, player, BESIDE);
      expect(Math.hypot(b.x - player.x, b.z - player.z)).toBeCloseTo(BESIDE);
    }
  });
});

describe('Characters', () => {
  it('finds everybody for the physics, and those with an account for the card', () => {
    const all = new Characters();
    const at = { x: 0, y: 0, z: 0 };
    const gardener: Character = { did: null, at, height: 1.5 };
    const owner: Character = { did: 'did:plc:a', at, height: 1.5 };
    all.add(gardener);
    const leave = all.add(owner);
    expect(all.near(0, 1, 2)).toEqual([gardener, owner]);
    expect(all.somebodyNear(0, 1, 2)).toEqual([owner]);
    expect([...all.here.get().dids]).toEqual(['did:plc:a']);
    leave();
    expect(all.near(0, 1, 2)).toEqual([gardener]);
  });
});

describe('kerbPoints', () => {
  it('has a flat top and a wider foot', () => {
    const p = kerbPoints(8, 0.35, 0.3);
    const level = (y: number) =>
      Array.from({ length: p.length / 3 }, (_, i) => p.subarray(i * 3, i * 3 + 3)).filter(
        q => Math.abs((q[1] ?? 0) - y) < 1e-6,
      );
    const [top, foot] = [level(0.35), level(-0.35)];
    expect([top.length, foot.length]).toEqual([4, 4]);
    expect(Math.max(...top.map(q => q[2] ?? 0))).toBeCloseTo(0.3);
    expect(Math.max(...foot.map(q => q[2] ?? 0))).toBeCloseTo(0.3 + KERB_FOOT);
  });
});

describe('swerve', () => {
  it('passes a person on the ring on the side with more room, and nobody else', () => {
    for (const outside of [-0.9, -0.2, 0, 0.4, 1.1]) {
      expect(Math.abs(swerve(0, outside) - outside), `at ${outside}`).toBeCloseTo(1.2);
      expect(Math.sign(swerve(0, outside)) * outside).toBeLessThanOrEqual(0);
    }
    expect(swerve(0, 1.5)).toBe(0);
    expect(swerve(20, 0)).toBe(0);
    expect(swerve(-20, 0)).toBe(0);
    expect(swerve(4, 0)).toBeLessThan(swerve(2, 0));
  });
});
