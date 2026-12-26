import { describe, expect, it } from 'vitest';
import { Governor } from '../src/app/governor.ts';

/** Runs a device for some seconds; `fps` says how fast it draws at a scale. */
function run(governor: Governor, seconds: number, fps: (scale: number) => number): number {
  for (let t = 0; t < seconds; ) {
    const dt = 1 / fps(governor.scale);
    governor.frame(dt);
    t += dt;
  }
  return governor.scale;
}

describe('Governor', () => {
  it('leaves a fast device alone', () => {
    expect(run(new Governor(), 60, () => 60)).toBe(1);
  });

  it('draws fewer pixels where that helps, and only as few as needed', () => {
    const limited = (scale: number) => Math.min(60, 30 / scale ** 2);
    expect(run(new Governor(), 12, limited)).toBe(0.7);
  });

  it('stays sharp where it does not help, for example at a rate fixed by the phone', () => {
    const governor = new Governor();
    let blurred = 0;
    for (let i = 0; i < 1200; i++) {
      blurred += run(governor, 0.1, () => 30) < 1 ? 1 : 0;
    }
    expect(governor.scale).toBe(1);
    expect(blurred).toBeLessThan(80);
  });

  it('gets sharp again when there is time for it', () => {
    const governor = new Governor();
    run(governor, 12, scale => Math.min(60, 30 / scale ** 2));
    expect(run(governor, 60, () => 60)).toBe(1);
  });

  it('ignores pauses', () => {
    const governor = new Governor();
    for (let i = 0; i < 20; i++) {
      governor.frame(3);
    }
    expect(governor.scale).toBe(1);
  });
});
