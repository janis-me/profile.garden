import { describe, expect, it } from 'vitest';
import { cloudPixels } from '../src/look/tileable.ts';
import { WATER_TEXTURE, waterPixels } from '../src/look/waterTexture.ts';

/** The mean step between neighbours inside a repeating picture, and across its seam in x. */
function steps(pixels: Uint8Array, size: number, stride: number, channel: number): { inside: number; seam: number } {
  const at = (x: number, y: number) => pixels[(y * size + (x % size)) * stride + channel] ?? 0;
  let inside = 0;
  let seam = 0;
  for (let y = 0; y < size; y++) {
    seam += Math.abs(at(size - 1, y) - at(size, y)) / size;
    for (let x = 0; x < size - 1; x++) {
      inside += Math.abs(at(x, y) - at(x + 1, y)) / (size * (size - 1));
    }
  }
  return { inside, seam };
}

describe('computed pictures', () => {
  it('of water repeat without a seam', () => {
    const pixels = waterPixels();
    for (const channel of [0, 1, 2]) {
      const { inside, seam } = steps(pixels, WATER_TEXTURE, 4, channel);
      expect(inside).toBeGreaterThan(0);
      expect(seam).toBeLessThan(inside * 1.6);
    }
  });

  it('of clouds repeat without a seam', () => {
    const size = 64;
    const pixels = cloudPixels(size, 4, 3);
    const { inside, seam } = steps(pixels as Uint8Array, size, pixels.length / (size * size), 0);
    expect(inside).toBeGreaterThan(0);
    expect(seam).toBeLessThan(inside * 1.6);
  });
});
