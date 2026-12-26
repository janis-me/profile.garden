import { describe, expect, it } from 'vitest';
import { fovAt, framedFov, frameOn, PICTURE_SIZE } from '../src/photo/frame.ts';
import { within } from '../src/photo/image.ts';
import { liftedPolar, limitTarget, PAN } from '../src/photo/limits.ts';
import { covers } from '../src/plot/auth.ts';

describe('frame', () => {
  it('fits on the screen in the shape of the picture', () => {
    for (const screen of [
      { width: 1600, height: 900 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      for (const aspect of ['wide', 'square', 'portrait'] as const) {
        const { width, height } = frameOn(screen, aspect);
        expect(width / height).toBeCloseTo(PICTURE_SIZE[aspect].width / PICTURE_SIZE[aspect].height);
        expect(width).toBeLessThanOrEqual(screen.width);
        expect(height).toBeLessThanOrEqual(screen.height);
        expect(width).toBeGreaterThan(200);
      }
    }
  });

  it('has the lens of the part of the screen it cuts out', () => {
    expect(fovAt(1)).toBeCloseTo(60);
    expect(fovAt(2)).toBeLessThan(fovAt(1));
    expect(framedFov(60, 900, 900)).toBeCloseTo(60);
    // half the height of the screen is a zoom of 2
    expect(framedFov(60, 900, 450)).toBeCloseTo(fovAt(2));
  });
});

describe('limits of the photo camera', () => {
  const flat = () => 10;
  const anchor = { x: 0, y: 11, z: 0 };

  it('keeps the target near the character and above the ground', () => {
    expect(limitTarget({ x: 1, y: 11, z: 1 }, anchor, flat)).toEqual({ x: 1, y: 11, z: 1 });
    expect(limitTarget({ x: 30, y: 11, z: 0 }, anchor, flat)).toEqual({ x: PAN, y: 11, z: 0 });
    expect(limitTarget({ x: 0, y: 8, z: 0 }, anchor, flat).y).toBe(10);
  });

  it('lifts a camera out of the ground at the same distance', () => {
    const eye = { x: 4, y: 8, z: 0 };
    const polar = liftedPolar(eye, anchor, flat) ?? 0;
    const distance = Math.hypot(4, 3);
    expect(anchor.y + Math.cos(polar) * distance).toBeCloseTo(10);
    expect(liftedPolar({ x: 4, y: 12, z: 0 }, anchor, flat)).toBeNull();
    // under a cliff higher than the camera can reach it looks down from above
    expect(liftedPolar(eye, anchor, () => 100)).toBeCloseTo(0.1);
  });
});

describe('size of a picture file', () => {
  const file = (size: number) => new Blob([new Uint8Array(size)]);

  it('stays as it is when it is small enough', async () => {
    const picture = file(100);
    expect(await within(picture, 100, () => Promise.reject(new Error('not needed')))).toBe(picture);
  });

  it('gets smaller step by step, and no smaller than needed', async () => {
    const tried: number[] = [];
    const smaller = (scale: number, quality: number) => {
      tried.push(scale);
      return Promise.resolve(file(Math.round(1000 * scale * scale * quality)));
    };
    expect((await within(file(1000), 600, smaller)).size).toBeLessThanOrEqual(600);
    expect(tried).toEqual([1, 1, 0.8]);
    await expect(within(file(1000), 10, smaller)).rejects.toThrow('too big');
  });
});

describe('permissions', () => {
  it('are enough when there are more than needed, in any order', () => {
    expect(covers('atproto repo:a blob:image/*', 'repo:a atproto')).toBe(true);
    expect(covers('atproto', 'atproto repo:a')).toBe(false);
    expect(covers(null, 'atproto')).toBe(false);
  });
});
