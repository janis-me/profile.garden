import type { PlotAnchor } from '@profile-garden/assets';
import { describe, expect, it } from 'vitest';
import { FOCUS_RADIUS, pickFocus, RELEASE_RADIUS } from '../src/plot/focus.ts';

const anchor = (did: string, x: number, z: number): PlotAnchor => ({ did, x, y: 0, z, cx: 0, cz: 0 });

describe('pickFocus', () => {
  const a = anchor('did:plc:a', 0, 0);
  const b = anchor('did:plc:b', 10, 0);

  it('picks the nearest anchor within reach, and none further away', () => {
    expect(pickFocus([a, b], null, 6, 0)).toBe(b);
    expect(pickFocus([a, b], null, 3, 0)).toBe(a);
    expect(pickFocus([a], null, FOCUS_RADIUS + 0.5, 0)).toBeNull();
  });

  it('keeps the current anchor halfway, and moves to a clearly nearer one', () => {
    // b is nearer at x = 5.4 by 0.8 m, less than SWITCH_MARGIN: a keeps the focus
    expect(pickFocus([a, b], a, 5.4, 0)).toBe(a);
    // nearer by 1.2 m: b takes it, although a is still within RELEASE_RADIUS
    expect(pickFocus([a, b], a, 5.6, 0)).toBe(b);
    expect(pickFocus([a, b], a, RELEASE_RADIUS + 0.5, 0)).toBe(b);
  });

  it('keeps the current anchor in release range when no other is in reach', () => {
    expect(pickFocus([a], a, FOCUS_RADIUS + 1, 0)).toBe(a);
  });

  it('drops a current anchor that is no longer among the anchors (its chunk was rebuilt or left)', () => {
    expect(pickFocus([b], a, 1, 0)).toBeNull();
  });
});
